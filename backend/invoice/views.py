import re

from django.db import transaction
from django.db.models import Count, F, Q
from django.http import Http404, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.utils.http import content_disposition_header
from django.views.decorators.cache import never_cache
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.viewsets import ViewSet

from documents.extraction import normalize
from documents.models import ComparisonDecision, Document, Event, Invoice
from documents.review import ReviewContext, classification_filter, comparison_evidence, comparison_review_ids, evidence_version
from documents.validation import checks, identity, invoice_vector

from .pdf import render_invoice
from .serializers import (
    InvoiceBulkDeleteSerializer,
    InvoiceListQuerySerializer,
    InvoiceListSerializer,
    InvoiceSerializer,
    InvoiceUpdateSerializer,
    InvoiceWriteSerializer,
)


def save_invoice(invoice, attributes):
    data = normalize({**invoice.data, **attributes.pop("data", {})})
    for field, value in attributes.items():
        setattr(invoice, field, value)
    invoice.data = data
    invoice.issues = checks(data)
    invoice.review = bool(invoice.issues)
    invoice.identity = identity(data)
    invoice.search_vector = invoice_vector(data)
    invoice.save()


class InvoiceViewSet(ViewSet):
    def perform_content_negotiation(self, request, force=False):
        # The PDF actions return an HttpResponse. Error responses still use JSON.
        return super().perform_content_negotiation(request, force=force or self.action in {"preview", "download"})

    def invoices(self):
        return Invoice.objects.filter(owner=self.request.user).select_related("document")

    def invoice_response(self, invoice, *, response_status=200):
        context = ReviewContext(self.request.user.pk, [invoice])
        return Response(InvoiceSerializer(invoice, context={"review": context}).data, status=response_status)

    def source_document(self, attributes):
        if "document_id" in attributes:
            document_id = attributes.pop("document_id")
            attributes["document"] = (
                get_object_or_404(Document, pk=document_id, owner=self.request.user)
                if document_id is not None else None
            )

    def list(self, request):
        payload = InvoiceListQuerySerializer(data=request.query_params)
        payload.is_valid(raise_exception=True)
        query = payload.validated_data["q"]
        offset = payload.validated_data["offset"]
        limit = payload.validated_data["limit"]
        records = self.invoices()
        excluded = Q(classification=Invoice.Classification.EXCLUDED)
        needs_review = Q(review=True) | classification_filter | Q(pk__in=comparison_review_ids(request.user.pk))
        counts = records.aggregate(
            total_count=Count("pk", filter=~excluded),
            review_count=Count("pk", filter=~excluded & needs_review),
            excluded_count=Count("pk", filter=excluded),
        )
        showing_excluded = payload.validated_data["excluded"]
        records = records.filter(excluded if showing_excluded else ~excluded)
        if payload.validated_data["review"] and not showing_excluded:
            records = records.filter(needs_review)
        records = records.order_by("-created_at", "-id")
        if query:
            records = records.filter(
                Q(name__icontains=query) | Q(purchase_order__icontains=query)
                | Q(data__icontains=query) | Q(document__name__icontains=query)
            )
        page = list(records[offset:offset + limit])
        context = ReviewContext(request.user.pk, page)
        return Response({
            **counts,
            "count": records.count(),
            "results": InvoiceListSerializer(page, many=True, context={"review": context}).data,
        })

    def create(self, request):
        payload = InvoiceWriteSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        attributes = payload.validated_data
        self.source_document(attributes)
        invoice = Invoice(owner=request.user, source="Manual entry", data={})
        save_invoice(invoice, attributes)
        return self.invoice_response(invoice, response_status=status.HTTP_201_CREATED)

    def retrieve(self, request, invoice_id):
        invoice = get_object_or_404(self.invoices(), pk=invoice_id)
        return self.invoice_response(invoice)

    def acknowledge_comparison(self, invoice, other_id, version):
        other = get_object_or_404(self.invoices(), pk=other_id)
        context = ReviewContext(invoice.owner_id, [invoice])
        comparison = next((item for item in context.comparisons(invoice) if item["invoice_id"] == str(other.pk)), None)
        if not comparison or comparison["version"] != version:
            return False
        left, right = sorted((invoice, other), key=lambda item: item.pk)
        evidence = [comparison_evidence(left), comparison_evidence(right)]
        if evidence_version(evidence) != version:
            return False
        ComparisonDecision.objects.get_or_create(left=left, right=right, version=version, defaults={"evidence": evidence})
        return True

    def partial_update(self, request, invoice_id):
        payload = InvoiceUpdateSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        attributes = payload.validated_data
        revision = attributes.pop("revision")
        records = self.invoices().filter(pk=invoice_id)
        with transaction.atomic():
            updated = records.filter(revision=revision).update(revision=F("revision") + 1)
            invoice = get_object_or_404(records)
            if not updated:
                return Response({"error": "This invoice has changed. Reload before editing."}, status=409)
            if "comparison_id" in attributes:
                if not self.acknowledge_comparison(invoice, attributes["comparison_id"], attributes["comparison_version"]):
                    transaction.set_rollback(True)
                    return Response({"error": "The comparison changed. Reload the evidence before reviewing."}, status=409)
                return self.invoice_response(invoice)
            self.source_document(attributes)
            document_changed = "document" in attributes and getattr(attributes["document"], "pk", None) != invoice.document_id
            if "classification" in attributes and (document_changed or not invoice.document_id or invoice.source == "Manual entry"):
                raise ValidationError({"classification": ["Classification requires the original extracted source."]})
            if document_changed:
                attributes.update(source="Manual entry", classification=Invoice.Classification.UNCLASSIFIED)
            before = invoice.data
            classification = attributes.get("classification")
            if set(attributes) == {"classification"}:
                invoice.classification = classification
                invoice.save(update_fields=["classification", "updated_at"])
            else:
                save_invoice(invoice, attributes)
            if invoice.document_id:
                Event.objects.create(
                    document_id=invoice.document_id,
                    kind="classified" if classification else "corrected",
                    details={"invoice_id": str(invoice.pk), "classification": classification} if classification else
                    {"invoice_id": str(invoice.pk), "before": before, "after": invoice.data},
                )
        return self.invoice_response(invoice)

    def destroy(self, request, invoice_id):
        invoice = get_object_or_404(self.invoices(), pk=invoice_id)
        invoice.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    def bulk_delete(self, request):
        payload = InvoiceBulkDeleteSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        ids = payload.validated_data["ids"]
        records = self.invoices().select_related(None).filter(pk__in=ids)
        with transaction.atomic():
            owned_ids = list(records.select_for_update().order_by("pk").values_list("pk", flat=True))
            if len(owned_ids) != len(ids):
                raise Http404("One or more selected invoices could not be found.")
            records.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @method_decorator(never_cache)
    def preview(self, request, invoice_id):
        return self.pdf_response(invoice_id, attachment=False)

    @method_decorator(never_cache)
    def download(self, request, invoice_id):
        return self.pdf_response(invoice_id, attachment=True)

    def pdf_response(self, invoice_id, *, attachment):
        invoice = get_object_or_404(self.invoices().exclude(classification=Invoice.Classification.EXCLUDED), pk=invoice_id)
        reference = re.sub(r"[^a-zA-Z0-9_-]+", "-", invoice.data.get("invoice_number") or "").strip("-")[:80] or str(invoice.pk)
        return HttpResponse(
            render_invoice(invoice),
            content_type="application/pdf",
            headers={
                "Content-Disposition": content_disposition_header(attachment, f"invoice-{reference}.pdf"),
            },
        )
