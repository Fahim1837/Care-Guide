import logging
from dataclasses import dataclass
from math import sumprod
from uuid import UUID, uuid4

from django.conf import settings
from django.db import transaction
from django.db.models import Case, Count, F, Q, Subquery, When
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from openai import OpenAIError
from rest_framework.response import Response
from rest_framework.viewsets import ViewSet

from .embeddings import INDEX_VERSION, embed_query
from .models import DeletionJob, Document, Event, Invoice, Source
from .review import ReviewContext, classification_filter, comparison_review_ids, source_location
from .serializers import (
    BulkDeleteSerializer,
    DeletionJobSerializer,
    DocumentIDsSerializer,
    DocumentSerializer,
    EventSerializer,
    InvoiceSerializer,
    ResultSelectionSerializer,
    SourceLabelSerializer,
    SourcePositionSerializer,
    SourceSerializer,
    UploadSerializer,
)
from .tasks import ACTIVE_STATUSES, publish_deletion, publish_processing
from .validation import vector


logger = logging.getLogger(__name__)
MIN_EMBEDDING_SCORE = 0.4


@dataclass(frozen=True)
class ConceptMatch:
    score: float
    invoice_id: UUID | None = None
    source_id: UUID | None = None
    start: int = 0
    end: int = 0


def paging(request, default=25):
    try:
        return max(0, min(int(request.query_params.get("offset", 0)), 100_000)), max(
            1, min(100, int(request.query_params.get("limit", default))),
        )
    except ValueError:
        return 0, default


def semantic_results(documents, query):
    invoices = Invoice.objects.filter(document__in=documents)
    search = vector(query)
    scores = {}
    for document_id, invoice_id, features in invoices.order_by("id").values_list("document_id", "id", "search_vector").iterator():
        score = sum(weight * features.get(word, 0) for word, weight in search.items())
        if score and (document_id not in scores or score > scores[document_id].score):
            scores[document_id] = ConceptMatch(score, invoice_id=invoice_id)
    sources = Source.objects.filter(document__in=documents, embedding_model=INDEX_VERSION).order_by("position", "id")
    if not settings.OPENAI_API_KEY or not sources.exists():
        return scores
    try:
        query_vector = embed_query(query)
    except (OpenAIError, ValueError):
        logger.warning("Concept query embedding failed. Using invoice term search.")
        return scores
    for document_id, source_id, chunks in sources.values_list("document_id", "id", "embeddings").iterator():
        for chunk in chunks:
            score = sumprod(query_vector, chunk["vector"])
            if score >= MIN_EMBEDDING_SCORE and (document_id not in scores or score > scores[document_id].score):
                scores[document_id] = ConceptMatch(
                    min(score, 1.0), source_id=source_id, start=chunk["start"], end=chunk["end"],
                )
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
        scores = semantic_results(records, query)
        return records.filter(pk__in=scores), scores
    if query:
        sources = Source.objects.filter(document__in=records, text__icontains=query).values("document_id")
        invoices = Invoice.objects.filter(document__in=records, data__icontains=query).values("document_id")
        records = records.filter(Q(name__icontains=query) | Q(id__in=Subquery(sources)) | Q(id__in=Subquery(invoices)))
    return records, None


def result_counts(documents, owner_id, comparison_ids):
    active = Invoice.objects.filter(owner_id=owner_id, document_id__in=[item.pk for item in documents]).exclude(
        classification=Invoice.Classification.EXCLUDED,
    )
    review = Q(review=True) | classification_filter | Q(pk__in=comparison_ids)
    counts = {row["document_id"]: row for row in active.order_by().values("document_id").annotate(
        numbered_count=Count("id", filter=~(Q(data__invoice_number=None) | Q(data__invoice_number="") | Q(data__invoice_number__isnull=True))),
        classification_count=Count("id", filter=classification_filter),
        review_count=Count("id", filter=review),
    )}
    for document in documents:
        for field in ("numbered_count", "classification_count", "review_count"):
            setattr(document, field, counts.get(document.pk, {}).get(field, 0))


def snippet(value, query):
    text = " ".join(value.split())
    start = max(0, text.casefold().find(query.casefold()) - 48)
    return ("…" if start else "") + text[start:start + 160] + ("…" if len(text) > start + 160 else "")


def attach_search_matches(page, query, scores):
    if not query or not page:
        return
    documents = [item.pk for item in page]
    invoices = Invoice.objects.filter(document_id__in=documents).select_related("document")
    if scores is not None:
        page_matches = [scores[key] for key in documents]
        matches = invoices.in_bulk([match.invoice_id for match in page_matches if match.invoice_id])
        embedded_sources = Source.objects.filter(document_id__in=documents).in_bulk(
            [match.source_id for match in page_matches if match.source_id]
        )
        terms = vector(query)
    else:
        matches = {}
        for invoice in invoices.filter(data__icontains=query).order_by("id"):
            matches.setdefault(invoice.document_id, invoice)
        sources = {}
        for source in Source.objects.filter(document_id__in=documents, text__icontains=query).order_by("position"):
            sources.setdefault(source.document_id, source)
    for document in page:
        if scores is None and query.casefold() in document.name.casefold():
            document.match = {"kind": "filename", "text": document.name}
            continue
        if scores is not None:
            match = scores[document.pk]
            source = embedded_sources.get(match.source_id)
            if source:
                document.match = {
                    "kind": "concept", "text": snippet(source.text[match.start:match.end], query),
                    "position": source.position, "source_label": source.label,
                }
                continue
        invoice = matches.get(scores[document.pk].invoice_id if scores is not None else document.pk)
        if invoice:
            fields = [value for value in invoice.data.values() if isinstance(value, str) and value]
            fields += [item["description"] for item in invoice.data.get("line_items", []) if item.get("description")]
            if scores is not None:
                excerpt = max(fields, key=lambda value: sum(vector(value).get(term, 0) for term in terms), default=invoice.source)
            else:
                excerpt = next((value for value in fields if query.casefold() in value.casefold()), invoice.source)
            location = source_location(invoice)
            document.match = {
                "kind": "concept" if scores is not None else "invoice", "text": snippet(excerpt, query),
                "invoice_id": str(invoice.pk), "source_label": location["first_label"] if location else invoice.source,
            }
        elif scores is None and document.pk in sources:
            source = sources[document.pk]
            document.match = {"kind": "source", "text": snippet(source.text, query), "position": source.position, "source_label": source.label}


class DocumentsViewSet(ViewSet):
    def documents(self):
        return Document.objects.filter(owner=self.request.user)

    def list(self, request):
        offset, limit = paging(request)
        owned = self.documents()
        filters = request.query_params
        if "ids" in filters:
            payload = DocumentIDsSerializer(data={"ids": filters["ids"].split(",")})
            payload.is_valid(raise_exception=True)
            owned = owned.filter(pk__in=payload.validated_data["ids"])
            filters, offset, limit = {}, 0, 20
        records, scores = filtered_documents(owned, filters)
        if scores is None:
            page = list(records[offset:offset + limit])
        else:
            keys = sorted(scores, key=lambda key: (-scores[key].score, str(key)))[offset:offset + limit]
            lookup = records.in_bulk(keys)
            page = []
            for key in keys:
                if key in lookup:
                    document = lookup[key]
                    document.score = round(scores[key].score, 4)
                    page.append(document)
        if page:
            result_counts(page, request.user.pk, comparison_review_ids(request.user.pk))
        attach_search_matches(page, filters.get("q", "").strip()[:200], scores)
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
            for file, kind in payload.validated_data["files"]:
                document = Document(owner=request.user, name=file.name[:255], kind=kind)
                document.file.save(f"{uuid4().hex}.{kind}", file, save=False)
                documents.append(document)
            with transaction.atomic():
                Document.objects.bulk_create(documents)
                Event.objects.bulk_create([Event(document=document, kind="queued") for document in documents])
        except Exception:
            for document in documents:
                document.file.delete(save=False)
            raise
        for document in documents:
            transaction.on_commit(lambda key=document.pk: publish_processing(key, 1), robust=True)
        current = self.documents().in_bulk([document.pk for document in documents])
        results = [current.get(document.pk, document) for document in documents]
        return Response({"results": DocumentSerializer(results, many=True).data}, status=202)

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
        invoices = document.invoices.filter(owner=request.user)
        active = invoices.exclude(excluded)
        comparison_ids = comparison_review_ids(request.user.pk)
        ordered = active.order_by(Case(
            When(classification_filter, then=0),
            When(Q(review=True) | Q(pk__in=comparison_ids), then=1),
            default=2,
        ), "id")
        document.invoice_count = active.count()
        if "result" in request.query_params:
            payload = ResultSelectionSerializer(data=request.query_params)
            payload.is_valid(raise_exception=True)
            requested = payload.validated_data["result"]
            for index, key in enumerate(ordered.values_list("pk", flat=True).iterator()):
                if key == requested:
                    offset = (index // limit) * limit
                    break
        offset = min(offset, max(0, (document.invoice_count - 1) // limit * limit))
        records = list(ordered.select_related("document")[offset:offset + limit])
        result_counts([document], request.user.pk, comparison_ids)
        return Response({
            **DocumentSerializer(document).data,
            "source_count": document.sources.count(),
            "excluded_count": invoices.filter(excluded).count(),
            "result_offset": offset,
            "invoices": InvoiceSerializer(records, many=True, context={"review": ReviewContext(request.user.pk, records)}).data,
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
