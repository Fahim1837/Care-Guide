import logging

from celery import shared_task
from django.conf import settings
from django.core.files.storage import default_storage
from django.db import transaction
from openai import AuthenticationError, OpenAIError

from .embeddings import index_sources
from .extraction import extract, header_value
from .models import DeletionJob, Document, Event, Invoice, Source
from .parsing import OCRFailure, UnreadableDocument, progress_units
from .validation import SPREADSHEETS, checks, identity, invoice_vector

logger = logging.getLogger(__name__)

ACTIVE_STATUSES = ("queued", "processing")


def fail(document_id, attempt, message):
    with transaction.atomic():
        changed = Document.objects.filter(
            id=document_id, attempt=attempt, status__in=ACTIVE_STATUSES,
        ).update(status="failed", error=message)
        if changed:
            Event.objects.create(document_id=document_id, kind="failed", message=message)


def publish_processing(document_id, attempt):
    try:
        process_document.delay(str(document_id), attempt)
    except Exception:
        logger.exception("Unable to enqueue document %s", document_id)
        fail(document_id, attempt, "The processing queue is unavailable. Try again.")


def publish_deletion(job_id):
    try:
        delete_documents.delay(str(job_id))
    except Exception:
        logger.exception("Unable to enqueue deletion %s", job_id)
        DeletionJob.objects.filter(pk=job_id, status="queued").update(
            status="failed", error="The deletion queue is unavailable. Try again.",
        )


def groups(units, table):
    if table:
        grouped = {}
        for unit in units:
            key = unit.group or unit.label
            grouped.setdefault(key, []).append(unit)
        yield from grouped.values()
        return

    current = []
    previous_number = None
    previous_supplier = None
    for unit in units:
        ref = header_value(unit.text, "invoice_number")
        supplier = header_value(unit.text, "supplier")
        if current and ref and (
            not previous_number or ref.casefold() != previous_number.casefold()
            or (supplier and previous_supplier and supplier.casefold() != previous_supplier.casefold())
        ):
            yield current
            current = []
        if ref:
            previous_number, previous_supplier = ref, supplier
        current.append(unit)
    if current:
        yield current


@shared_task(soft_time_limit=7140, time_limit=7200)
def process_document(document_id, attempt):
    scope = Document.objects.filter(id=document_id, attempt=attempt)
    if not scope.filter(status="queued").update(status="processing", progress=1):
        return
    try:
        document = scope.get()
        Event.objects.create(document=document, kind="started", details={"attempt": attempt})

        def update(index, count):
            if index % max(1, count // 40) == 0 or index == count:
                scope.update(progress=min(55, 1 + 54 * index // count))

        units = list(progress_units(document, update))
        if not any(unit.text.strip() for unit in units):
            raise UnreadableDocument("No readable text was found in the file.")
        table = document.kind in SPREADSHEETS
        batches = list(groups(units, table))
        ai = bool(settings.OPENAI_API_KEY)
        embedding_enabled = ai
        Event.objects.create(document=document, kind="extraction", details={"mode": "openai" if ai else "local"})
        invoices = []
        for index, batch in enumerate(batches, 1):
            text = "\n".join(unit.text for unit in batch)
            if not text.strip():
                continue
            data = extract(text)
            if ai:
                try:
                    data = extract(text, ai=True)
                except (OpenAIError, ValueError) as error:
                    ai = False
                    authentication_failed = isinstance(error, AuthenticationError)
                    if authentication_failed:
                        embedding_enabled = False
                    reason = "provider_authentication" if authentication_failed else "provider_unavailable"
                    message = (
                        "OpenAI authentication failed." if authentication_failed else "OpenAI extraction failed."
                    )
                    logger.warning("%s Using local extraction for document %s.", message, document_id)
                    Event.objects.create(
                        document=document, kind="extraction",
                        message=f"{message} Used local extraction.",
                        details={"mode": "local", "reason": reason},
                    )
            label = batch[0].label if len(batch) == 1 else f"{batch[0].label} – {batch[-1].label}"
            issues = checks(data)
            invoices.append(Invoice(
                owner_id=document.owner_id, document=document, source=label[:250], identity=identity(data), data=data,
                issues=issues, review=bool(issues), search_vector=invoice_vector(data),
            ))
            if index % max(1, len(batches) // 35) == 0:
                scope.update(progress=55 + 40 * index // len(batches))
        sources = [
            Source(document=document, position=index, label=unit.label, text=unit.text)
            for index, unit in enumerate(units, 1)
        ]
        if embedding_enabled:
            try:
                index_sources(sources)
            except (OpenAIError, ValueError):
                logger.warning("Embeddings failed for document %s. Invoice term search is available.", document_id)
                for source in sources:
                    source.embeddings = []
                    source.embedding_model = ""
                Event.objects.create(
                    document=document, kind="indexing", message="Embeddings were unavailable. Invoice term search is available.",
                )
        with transaction.atomic():
            if not scope.filter(status="processing").update(status="completed", progress=100):
                return
            Source.objects.bulk_create(sources, batch_size=500)
            Invoice.objects.bulk_create(invoices, batch_size=500)
            Event.objects.create(document=document, kind="completed", details={
                "sources": len(units), "invoices": len(invoices),
            })
    except (UnreadableDocument, OCRFailure) as error:
        fail(document_id, attempt, str(error))
    except Exception:
        logger.exception("Processing failed for document %s", document_id)
        message = "Processing was interrupted. Retry the file or upload a fresh copy."
        fail(document_id, attempt, message)


@shared_task(acks_late=True, reject_on_worker_lost=True)
def delete_documents(job_id):
    jobs = DeletionJob.objects.filter(pk=job_id)
    try:
        with transaction.atomic():
            if jobs.filter(status="queued").update(status="cleaning"):
                job = jobs.get()
                eligible = Document.objects.filter(owner_id=job.owner_id, pk__in=job.targets).exclude(
                    status__in=ACTIVE_STATUSES,
                )
                files = list(eligible.select_for_update().values_list("pk", "file"))
                eligible.filter(pk__in=[key for key, _ in files]).delete()
                job.deleted = len(files)
                job.skipped = len(job.targets) - job.deleted
                job.files = [name for _, name in files if name]
                job.save(update_fields=["deleted", "skipped", "files", "updated_at"])

        with transaction.atomic():
            if not jobs.filter(status="cleaning").update(status="cleaning"):
                return
            job = jobs.get()
            failures = []
            for name in job.files:
                try:
                    default_storage.delete(name)
                except Exception:
                    logger.exception("Could not remove upload for deletion job %s", job_id)
                    failures.append(name)
            job.files = failures
            job.cleanup_failures = len(failures)
            job.status = "completed"
            job.save(update_fields=["files", "cleanup_failures", "status", "updated_at"])
    except Exception:
        logger.exception("Deletion failed for job %s", job_id)
        jobs.exclude(status="completed").update(
            status="failed", error="The deletion job failed. Refresh the document list before retrying.",
        )
