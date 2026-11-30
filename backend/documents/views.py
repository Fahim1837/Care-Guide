from uuid import uuid4

from django.db import transaction
from django.db.models import Count, F, Q, Subquery
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from rest_framework.response import Response
from rest_framework.viewsets import ViewSet

from .models import DeletionJob, Document, Event, Invoice, Source
from .serializers import (
    BulkDeleteSerializer,
    DeletionJobSerializer,
    DocumentSerializer,
    EventSerializer,
    InvoiceSerializer,
    SourceLabelSerializer,
    SourcePositionSerializer,
    SourceSerializer,
    UploadSerializer,
)
from .tasks import ACTIVE_STATUSES, publish_deletion, publish_processing
from .validation import SPREADSHEETS, differences, vector


def paging(request, default=25):
    try:
        return max(0, min(int(request.query_params.get("offset", 0)), 100_000)), max(
            1, min(100, int(request.query_params.get("limit", default))),
        )
    except ValueError:
        return 0, default


def semantic_results(invoices, query):
    search = vector(query)
    scores = {}
    for document_id, features in invoices.values_list("document_id", "search_vector").iterator():
        score = sum(weight * features.get(word, 0) for word, weight in search.items())
        if score:
            scores[document_id] = max(score, scores.get(document_id, 0))
    return scores


def status_counts(records):
    counts = {
        entry["status"]: entry["count"]
        for entry in records.order_by().values("status").annotate(count=Count("id"))
    }
    return {
        "": sum(counts.values()),
        "processing": counts.get("processing", 0) + counts.get("queued", 0),
        "completed": counts.get("completed", 0),
        "failed": counts.get("failed", 0),
    }


def filtered_documents(records, filters):
    query = filters.get("q", "").strip()[:200]
    status, kind = filters.get("status"), filters.get("kind")
    excluded = Q(invoices__classification=Invoice.Classification.EXCLUDED)
    records = records.annotate(invoice_count=Count("invoices", filter=~excluded))
    if status == "processing":
        records = records.filter(status__in=ACTIVE_STATUSES)
    elif status:
        records = records.filter(status=status)
    if kind:
        records = records.filter(kind=kind)
    if query and filters.get("mode") == "semantic":
        scores = semantic_results(Invoice.objects.filter(document__in=records), query)
        return records.filter(pk__in=scores), scores
    if query:
        sources = Source.objects.filter(document__in=records, text__icontains=query).values("document_id")
        invoices = Invoice.objects.filter(document__in=records, data__icontains=query).values("document_id")
        records = records.filter(Q(name__icontains=query) | Q(id__in=Subquery(sources)) | Q(id__in=Subquery(invoices)))
    return records, None


def invoice_result(invoice, peers):
    comparisons = []
    for other in peers:
        if other.id == invoice.id:
            continue
        mismatches = differences(invoice.data, other.data)
        if other.document_id == invoice.document_id:
            pair = "same document"
        elif "pdf" in {invoice.document.kind, other.document.kind}:
            pair = "PDF ↔ PDF" if other.document.kind == invoice.document.kind else (
                "PDF ↔ spreadsheet" if {invoice.document.kind, other.document.kind} & SPREADSHEETS else "PDF ↔ image"
            )
        else:
            pair = "other sources"
        comparisons.append({
            "document_id": other.document_id, "name": other.document.name, "invoice_id": other.id,
            "source": other.source, "type": pair,
            "status": "mismatch" if mismatches else ("duplicate" if pair != "PDF ↔ spreadsheet" else "match"),
            "fields": mismatches,
        })
    return {
        **InvoiceSerializer(invoice).data,
        "review": invoice.review or any(item["status"] != "match" for item in comparisons),
        "comparisons": comparisons,
    }


class DocumentsViewSet(ViewSet):
    def documents(self):
        return Document.objects.filter(owner=self.request.user)

    def list(self, request):
        offset, limit = paging(request)
        owned = self.documents()
        records, scores = filtered_documents(owned, request.query_params)
        if scores is None:
            page = list(records[offset:offset + limit])
        else:
            keys = sorted(scores, key=lambda key: (-scores[key], str(key)))[offset:offset + limit]
            lookup = records.in_bulk(keys)
            page = []
            for key in keys:
                if key in lookup:
                    document = lookup[key]
                    document.score = round(scores[key], 4)
                    page.append(document)
        return Response({
            "count": records.count(),
            "results": DocumentSerializer(page, many=True).data,
            "status_counts": status_counts(owned),
            "deletable_count": records.exclude(status__in=ACTIVE_STATUSES).count(),
        })

    def create(self, request):
        payload = UploadSerializer(data={"files": request.FILES.getlist("files")})
        payload.is_valid(raise_exception=True)
        documents = []
        try:
            with transaction.atomic():
                for file, kind in payload.validated_data["files"]:
                    document = Document(owner=request.user, name=file.name[:255], kind=kind)
                    document.file.save(f"{uuid4().hex}.{kind}", file, save=False)
                    documents.append(document)
                    document.save()
                    Event.objects.create(document=document, kind="queued")
                for document in documents:
                    transaction.on_commit(lambda key=document.pk: publish_processing(key, 1))
        except Exception:
            for document in documents:
                document.file.delete(save=False)
            raise
        return Response({"results": DocumentSerializer(documents, many=True).data}, status=202)

    def retrieve(self, request, document_id):
        document = get_object_or_404(self.documents(), pk=document_id)
        if "source" in request.query_params:
            payload = SourcePositionSerializer(data=request.query_params)
            payload.is_valid(raise_exception=True)
            source = get_object_or_404(document.sources, position=payload.validated_data["source"])
            return Response(SourceSerializer(source).data)
        if "source_label" in request.query_params:
            payload = SourceLabelSerializer(data=request.query_params)
            payload.is_valid(raise_exception=True)
            source = document.sources.filter(label=payload.validated_data["source_label"]).order_by("position").first()
            if source is None:
                return Response({"error": "The extracted source could not be found."}, status=404)
            return Response(SourceSerializer(source).data)
        offset, limit = paging(request, 10)
        excluded = Q(classification=Invoice.Classification.EXCLUDED)
        active = document.invoices.exclude(excluded)
        records = list(active.select_related("document").order_by("id")[offset:offset + limit])
        groups = {}
        for peer in Invoice.objects.filter(
            document__owner=request.user,
            identity__in={item.identity for item in records if item.identity},
        ).exclude(excluded).select_related("document").order_by("id"):
            groups.setdefault(peer.identity, []).append(peer)
        document.invoice_count = active.count()
        return Response({
            **DocumentSerializer(document).data,
            "source_count": document.sources.count(),
            "excluded_count": document.invoices.filter(excluded).count(),
            "invoices": [invoice_result(item, groups.get(item.identity, [])) for item in records],
            "events": EventSerializer(document.events.order_by("-id")[:25], many=True).data,
        })

    def download(self, request, document_id):
        document = get_object_or_404(self.documents(), pk=document_id)
        try:
            stream = document.file.open("rb")
        except (FileNotFoundError, ValueError):
            return Response({"error": "The original upload is unavailable."}, status=404)
        response = FileResponse(stream, as_attachment=True, filename=document.name, content_type="application/octet-stream")
        response["X-Content-Type-Options"] = "nosniff"
        return response

    def retry(self, request, document_id):
        with transaction.atomic():
            owned = self.documents().filter(pk=document_id)
            changed = owned.filter(status="failed").update(
                attempt=F("attempt") + 1, status="queued", progress=0, error="",
            )
            document = get_object_or_404(owned)
            if not changed:
                return Response({"error": "Only failed documents can be retried."}, status=409)
            Event.objects.create(document=document, kind="requeued", details={"attempt": document.attempt})
            transaction.on_commit(lambda: publish_processing(document.pk, document.attempt))
        return Response(DocumentSerializer(document).data, status=202)

    def queue_deletion(self, ids):
        with transaction.atomic():
            job = DeletionJob.objects.create(owner=self.request.user, targets=[str(key) for key in ids])
            transaction.on_commit(lambda: publish_deletion(job.pk))
        return Response(DeletionJobSerializer(job).data, status=202)

    def destroy(self, request, document_id):
        document = get_object_or_404(self.documents(), pk=document_id)
        if document.status in ACTIVE_STATUSES:
            return Response({"error": "Wait for processing to finish before deleting."}, status=409)
        return self.queue_deletion([document_id])

    def bulk_delete(self, request):
        payload = BulkDeleteSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        selection = payload.validated_data
        if selection.get("all"):
            records, _ = filtered_documents(self.documents(), selection.get("filters", {}))
            ids = list(records.exclude(status__in=ACTIVE_STATUSES).values_list("pk", flat=True))
            if selection["count"] != len(ids) or not ids:
                return Response({"error": "The matching document count changed. Refresh and select again."}, status=409)
        else:
            ids = selection["ids"]
            records = dict(self.documents().filter(pk__in=ids).values_list("pk", "status"))
            if len(records) != len(ids):
                return Response({"error": "One or more documents no longer exist."}, status=404)
            if any(status in ACTIVE_STATUSES for status in records.values()):
                return Response({"error": "Wait for processing to finish before deleting."}, status=409)
        return self.queue_deletion(ids)

    def deletion_status(self, request, job_id):
        job = get_object_or_404(DeletionJob.objects.filter(owner=request.user), pk=job_id)
        return Response(DeletionJobSerializer(job).data)
