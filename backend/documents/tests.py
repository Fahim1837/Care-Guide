import json
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from .extraction import FIELDS
from .models import DeletionJob, Document, Invoice, Source
from .tasks import delete_documents, process_document


class DocumentsAPITests(APITestCase):
    def setUp(self):
        self.client.defaults["HTTP_X_FORWARDED_PROTO"] = "https"
        self.user = get_user_model().objects.create_user(username="owner")
        self.other = get_user_model().objects.create_user(username="other")
        self.media = TemporaryDirectory()
        self.addCleanup(self.media.cleanup)
        settings = override_settings(MEDIA_ROOT=self.media.name, OPENAI_API_KEY="")
        settings.enable()
        self.addCleanup(settings.disable)

    def route(self, name="list", key=None):
        return reverse(f"documents-{name}", args=[key] if key else None)

    def upload(self, name="invoice.csv"):
        return self.client.post(self.route(), {
            "files": [SimpleUploadedFile(name, b"Invoice Number,Total\nABC,25\n")],
        }, format="multipart")

    def create_document(self):
        with patch("documents.tasks.process_document.delay") as publish:
            with self.captureOnCommitCallbacks(execute=True):
                response = self.upload()
                publish.assert_not_called()
            self.assertEqual(response.status_code, 202, response.data)
            document = response.data["results"][0]
            publish.assert_called_once_with(str(document["id"]), 1)
        return document["id"]

    def test_authentication(self):
        self.assertEqual(self.client.get(self.route()).status_code, 401)

    def test_upload_list_download_and_owner_scope(self):
        self.client.force_authenticate(self.user)
        self.assertEqual(self.upload("unsupported.exe").status_code, 400)
        self.assertEqual(self.client.get(self.route()).data["count"], 0)
        key = self.create_document()
        response = self.client.get(self.route(), {"q": "invoice", "status": "processing", "limit": 1})
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["deletable_count"], 0)
        self.assertEqual(response.data["status_counts"]["processing"], 1)
        download = self.client.get(self.route("file", key))
        self.assertEqual(download.status_code, 200)
        self.assertIn(b"ABC,25", b"".join(download.streaming_content))
        download.close()
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.route()).data["count"], 0)
        for name in ("detail", "file"):
            self.assertEqual(self.client.get(self.route(name, key)).status_code, 404)

    def test_processing_detail_search_and_retry(self):
        from documents.models import Document
        from documents.tasks import process_document

        self.client.force_authenticate(self.user)
        key = self.create_document()
        self.assertEqual(self.client.post(self.route("retry", key)).status_code, 409)
        process_document.run(str(key), 1)
        process_document.run(str(key), 1)
        detail = self.client.get(self.route("detail", key))
        self.assertEqual(detail.data["status"], "completed")
        self.assertEqual(detail.data["invoice_count"], 1)
        self.assertEqual(detail.data["invoices"][0]["data"]["invoice_number"], "ABC")
        self.assertEqual(self.client.get(self.route("detail", key), {"source": 1}).data["position"], 1)
        self.assertEqual(self.client.get(self.route("detail", key), {"source": 0}).status_code, 400)
        self.assertEqual(self.client.get(self.route(), {"q": "ABC"}).data["count"], 1)
        self.assertEqual(self.client.get(self.route(), {"q": "ABC", "mode": "semantic"}).data["count"], 1)
        self.assertEqual(self.client.get(self.route(), {"kind": "pdf"}).data["count"], 0)
        self.assertEqual(self.client.get(self.route(), {"offset": 1}).data["results"], [])
        Document.objects.filter(pk=key).update(status="failed")
        with patch("documents.tasks.process_document.delay") as publish:
            with self.captureOnCommitCallbacks(execute=True):
                retry = self.client.post(self.route("retry", key))
            self.assertEqual(retry.status_code, 202)
            self.assertEqual(retry.data["attempt"], 2)
            publish.assert_called_once_with(str(key), 2)

    def test_bulk_deletion_polling_and_worker(self):
        from documents.models import Document
        from documents.tasks import delete_documents

        self.client.force_authenticate(self.user)
        key = self.create_document()
        bulk = self.route("bulk-delete")
        self.assertEqual(self.client.delete(self.route("detail", key)).status_code, 409)
        self.assertEqual(self.client.post(bulk, {"ids": [key, key]}, format="json").status_code, 400)
        self.assertEqual(self.client.post(bulk, {"ids": [key]}, format="json").status_code, 409)
        document = Document.objects.get(pk=key)
        document.status = "completed"
        document.save()
        self.assertEqual(self.client.post(bulk, {"all": True, "count": 2}, format="json").status_code, 409)
        with patch("documents.tasks.delete_documents.delay") as publish:
            with self.captureOnCommitCallbacks(execute=True):
                response = self.client.post(bulk, {"all": True, "count": 1}, format="json")
                publish.assert_not_called()
            self.assertEqual(response.status_code, 202)
            job = response.data["id"]
            publish.assert_called_once_with(str(job))
        delete_documents.run(str(job))
        delete_documents.run(str(job))
        result = self.client.get(self.route("deletion", job))
        self.assertEqual(result.data["deleted"], 1)
        self.assertEqual(result.data["status"], "completed")
        self.assertFalse(document.file.storage.exists(document.file.name))
        self.assertFalse(Document.objects.filter(pk=key).exists())
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.route("deletion", job)).status_code, 404)


@override_settings(OPENAI_API_KEY="")
class DocumentTaskTests(TestCase):
    def setUp(self):
        media = TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=media.name))
        self.owner = get_user_model().objects.create_user(username="task-owner")

    def create_document(self, content):
        return Document.objects.create(
            owner=self.owner, name="task.csv", kind="csv",
            file=SimpleUploadedFile("task.csv", content),
        )

    def test_invalid_content_fails_without_persisting_results(self):
        document = self.create_document(b"\xff")
        with self.assertLogs("documents.tasks", level="ERROR"):
            process_document.run(str(document.pk), 1)
        document.refresh_from_db()
        self.assertEqual(document.status, "failed")
        self.assertTrue(document.error)
        self.assertEqual(document.events.latest("id").kind, "failed")
        self.assertFalse(document.invoices.exists())
        self.assertFalse(document.sources.exists())

    @override_settings(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model")
    def test_openai_extracts_a_structured_invoice(self):
        document = self.create_document(b"Invoice Number,Total\nABC,25\n")
        extracted = {**dict.fromkeys(FIELDS), "invoice_number": "ABC", "total": "25", "line_items": []}
        response = BytesIO(json.dumps({"choices": [{
            "finish_reason": "stop",
            "message": {"content": json.dumps(extracted)},
        }]}).encode())
        with patch("documents.extraction.urlopen", return_value=response) as send:
            process_document.run(str(document.pk), 1)
        request = send.call_args.args[0]
        body = json.loads(request.data)
        self.assertEqual(request.get_header("Authorization"), "Bearer test-key")
        self.assertEqual(body["model"], "test-model")
        self.assertFalse(body["store"])
        self.assertEqual(body["response_format"]["type"], "json_schema")
        self.assertIn("ABC", body["messages"][1]["content"])
        document.refresh_from_db()
        self.assertEqual(document.status, "completed")
        self.assertEqual(document.invoices.get().data, extracted)

    def test_deletion_worker_rechecks_owner_and_status(self):
        other = get_user_model().objects.create_user(username="another-owner")
        foreign = Document.objects.create(owner=other, name="other.csv", kind="csv", status="completed")
        active = self.create_document(b"Invoice Number,Total\nABC,25\n")
        owned = self.create_document(b"Invoice Number,Total\nDEF,50\n")
        process_document.run(str(owned.pk), 1)
        job = DeletionJob.objects.create(owner=self.owner, targets=[str(doc.pk) for doc in (foreign, active, owned)])
        delete_documents.run(str(job.pk))
        delete_documents.run(str(job.pk))
        job.refresh_from_db()
        self.assertEqual((job.status, job.deleted, job.skipped), ("completed", 1, 2))
        self.assertEqual(Document.objects.count(), 2)
        self.assertFalse(Source.objects.filter(document=owned).exists())
        self.assertFalse(Invoice.objects.filter(document=owned).exists())
        self.assertFalse(owned.file.storage.exists(owned.file.name))
