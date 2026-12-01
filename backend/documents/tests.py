from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import call, patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import TestCase, override_settings
from django.urls import reverse
from openai import AuthenticationError
from PIL import Image
from rest_framework.test import APITestCase

from .extraction import FIELDS, normalize
from .models import DeletionJob, Document, Invoice, Source
from .tasks import delete_documents, process_document
from .validation import identity, invoice_vector


FIXTURES = Path(__file__).resolve().parents[2] / "sample-data" / "documents"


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

    def test_batch_keeps_originals_when_one_publication_fails(self):
        self.client.force_authenticate(self.user)
        files = [SimpleUploadedFile(f"invoice-{index}.csv", b"Invoice Number,Total\nABC,25\n") for index in range(3)]
        storage = Document._meta.get_field("file").storage
        database_savepoints = []
        initial_savepoints = len(connection.savepoint_ids)

        def save_original(*args, **kwargs):
            database_savepoints.append(len(connection.savepoint_ids))
            return save(*args, **kwargs)

        save = storage.save
        with (
            patch.object(storage, "save", side_effect=save_original),
            patch("documents.tasks.process_document.delay", side_effect=[None, OSError("broker unavailable"), None]) as publish,
        ):
            with self.assertLogs("documents.tasks", level="ERROR"), self.captureOnCommitCallbacks(execute=True):
                response = self.client.post(self.route(), {"files": files}, format="multipart")
                publish.assert_not_called()
        self.assertEqual(response.status_code, 202)
        results = response.data["results"]
        self.assertEqual(publish.call_args_list, [call(row["id"], 1) for row in results])
        self.assertEqual(
            list(Document.objects.order_by("name").values_list("status", flat=True)),
            ["queued", "failed", "queued"],
        )
        for row in results:
            download = self.client.get(self.route("file", row["id"]))
            self.assertEqual(download.status_code, 200)
            self.assertEqual(b"".join(download.streaming_content), b"Invoice Number,Total\nABC,25\n")
        with patch("documents.tasks.process_document.delay") as publish:
            with self.captureOnCommitCallbacks(execute=True):
                retry = self.client.post(self.route("retry", results[1]["id"]))
            self.assertEqual(retry.status_code, 202)
            publish.assert_called_once_with(results[1]["id"], 2)
        self.assertEqual(database_savepoints, [initial_savepoints] * 3)

    def test_review_counts_comparison_decisions_and_owner_scope(self):
        self.client.force_authenticate(self.user)
        report = Document.objects.create(owner=self.user, name="Report.pdf", kind="pdf", status="completed")
        sheet = Document.objects.create(owner=self.user, name="Sheet.xlsx", kind="xlsx", status="completed")
        copy = Document.objects.create(owner=self.user, name="Copy.pdf", kind="pdf", status="completed")
        foreign = Document.objects.create(owner=self.other, name="Private.pdf", kind="pdf")
        data = normalize({"supplier": "Harbor Works", "invoice_number": "A1", "total": "34.56", "currency": "USD"})

        def extracted(document, source, values):
            return Invoice.objects.create(owner=document.owner, document=document, source=source,
                                          data=values, identity=identity(values))

        original = extracted(report, "Page 25", data)
        section = extracted(report, "Page 1 – Page 24", normalize({}))
        conflict = extracted(sheet, "Register · row 2", {**data, "total": "999.99"})
        duplicate = extracted(copy, "Page 1", data)
        extracted(foreign, "Page 1", data)
        detail = self.route("detail", report.pk)
        invoice = reverse("invoices-detail", args=[original.pk])
        queue = reverse("invoices-list")
        reviewed = self.client.get(queue, {"review": True}).data
        self.assertEqual({item["id"] for item in reviewed["results"]},
                         {str(original.pk), str(section.pk), str(conflict.pk), str(duplicate.pk)})
        self.assertEqual(reviewed["review_count"], 4)
        response = self.client.get(detail, {"limit": 1, "result": original.pk}).data
        self.assertEqual((response["numbered_count"], response["classification_count"], response["review_count"]), (1, 1, 2))
        row = response["invoices"][0]
        self.assertEqual(row["id"], str(original.pk))
        comparison = next(item for item in row["comparisons"] if str(item["invoice_id"]) == str(conflict.pk))
        self.assertEqual(comparison["values"]["total"], {"current": "34.56", "other": "999.99", "difference": "965.43"})
        self.assertEqual(comparison["source_label"], "Register · row 2")
        self.assertEqual(len(row["comparisons"]), 2)
        self.assertEqual(self.client.get(invoice).data["review_reasons"], row["review_reasons"])

        decision = {"revision": 1, "comparison_id": str(conflict.pk), "comparison_version": comparison["version"]}
        self.assertEqual(self.client.patch(invoice, decision, format="json").status_code, 200)
        peer = reverse("invoices-detail", args=[conflict.pk])
        peer_review = self.client.get(peer).data
        self.assertTrue(next(item for item in peer_review["comparisons"] if str(item["invoice_id"]) == str(original.pk))["resolved"])
        self.assertEqual(self.client.patch(invoice, decision, format="json").status_code, 409)
        self.assertEqual(self.client.patch(invoice, {**decision, "revision": 2, "comparison_id": str(foreign.invoices.get().pk)},
                                           format="json").status_code, 404)
        self.assertEqual(self.client.patch(peer, {"revision": 1, "data": {"total": "35.56"}}, format="json").status_code, 200)
        self.assertFalse(next(item for item in self.client.get(invoice).data["comparisons"]
                              if str(item["invoice_id"]) == str(conflict.pk))["resolved"])
        self.assertEqual(self.client.patch(invoice, {**decision, "revision": 2}, format="json").status_code, 409)

        section_url = reverse("invoices-detail", args=[section.pk])
        self.assertEqual(self.client.patch(section_url, {"revision": 1, "classification": "excluded"}, format="json").status_code, 200)
        self.assertEqual(self.client.get(detail).data["classification_count"], 0)
        self.assertTrue(Document.objects.filter(pk=report.pk).exists())

    def test_batch_lookup_and_search_context(self):
        self.client.force_authenticate(self.user)
        document = Document.objects.create(owner=self.user, name="Receipt.pdf", kind="pdf", status="completed")
        foreign = Document.objects.create(owner=self.other, name="Foreign.pdf", kind="pdf")
        data = normalize({"line_items": [{"description": "Laptop stand"}]})
        invoice = Invoice.objects.create(owner=self.user, document=document, source="Page 2", data=data,
                                         search_vector=invoice_vector(data))
        Source.objects.create(document=document, position=2, label="Page 2", text="Serial marker Z123")
        batch = self.client.get(self.route(), {"ids": f"{foreign.pk},{document.pk}", "status": "failed"})
        self.assertEqual([item["id"] for item in batch.data["results"]], [str(document.pk)])
        self.assertEqual(self.client.get(self.route(), {"ids": "invalid"}).status_code, 400)
        matched = self.client.get(self.route(), {"q": "computer", "mode": "semantic"}).data["results"][0]
        self.assertEqual(matched["match"]["invoice_id"], str(invoice.pk))
        self.assertIn("Laptop stand", matched["match"]["text"])
        keyword = self.client.get(self.route(), {"q": "z123"}).data["results"][0]
        self.assertEqual(keyword["match"]["position"], 2)

    @override_settings(OPENAI_API_KEY="test-key")
    def test_concept_search_returns_owned_chunk_and_falls_back_to_invoice_terms(self):
        self.client.force_authenticate(self.user)
        direction = [1.0, *[0.0] * 255]
        owner_document = Document.objects.create(owner=self.user, name="Receipt.pdf", kind="pdf", status="completed")
        foreign_document = Document.objects.create(owner=self.other, name="Private.pdf", kind="pdf", status="completed")
        source_text = "Opening note. Bicycle drivetrain service"
        for document in (owner_document, foreign_document):
            Source.objects.create(
                document=document, position=2, label="Page 2", text=source_text,
                embedding_model="text-embedding-3-small:256",
                embeddings=[{"start": 14, "end": len(source_text), "vector": direction}],
            )
        data = normalize({"line_items": [{"description": "Laptop stand"}]})
        invoice = Invoice.objects.create(
            owner=self.user, document=owner_document, source="Page 2", data=data, search_vector=invoice_vector(data),
        )
        with patch("documents.embeddings.OpenAIEmbeddings") as embeddings:
            embed_query = embeddings.return_value.embed_query
            embed_query.return_value = direction
            response = self.client.get(self.route(), {"q": "cycling maintenance", "mode": "semantic"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual([row["id"] for row in response.data["results"]], [str(owner_document.pk)])
            self.assertEqual(response.data["results"][0]["match"], {
                "kind": "concept", "position": 2, "source_label": "Page 2", "text": "Bicycle drivetrain service",
            })
            embed_query.side_effect = ValueError("embedding service unavailable")
            with self.assertLogs(level="WARNING"):
                fallback = self.client.get(self.route(), {"q": "computer", "mode": "semantic"})
        self.assertEqual(fallback.status_code, 200)
        self.assertEqual(fallback.data["results"][0]["match"]["invoice_id"], str(invoice.pk))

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
        process_document.run(str(document.pk), 1)
        document.refresh_from_db()
        self.assertEqual(document.status, "failed")
        self.assertTrue(document.error)
        self.assertEqual(document.events.latest("id").kind, "failed")
        self.assertFalse(document.invoices.exists())
        self.assertFalse(document.sources.exists())

    def process_fixture(self, name, content=None):
        path = FIXTURES / name
        document = Document.objects.create(
            owner=self.owner, name=name, kind=path.suffix.lstrip("."),
            file=SimpleUploadedFile(name, path.read_bytes() if content is None else content),
        )
        process_document.run(str(document.pk), 1)
        document.refresh_from_db()
        return document

    def test_real_pdf_and_spreadsheets_preserve_results_and_source_labels(self):
        pdf = self.process_fixture("01-sample-invoice.pdf")
        self.assertEqual(pdf.status, "completed")
        self.assertEqual(pdf.invoices.get().data["total"], "34.56")
        self.assertEqual(pdf.sources.get().label, "Page 1")
        legacy = self.process_fixture("07-legacy-register.xls")
        self.assertEqual(legacy.status, "completed")
        self.assertEqual(legacy.invoices.get().data["total"], "149.04")
        self.assertIn(" · row ", legacy.invoices.get().source)
        workbook = self.process_fixture("06-conflicting-register.xlsx")
        self.assertEqual(workbook.status, "completed")
        self.assertEqual({
            (invoice.source, invoice.data["invoice_number"], invoice.data["total"]) for invoice in workbook.invoices.all()
        }, {("Sheet · row 2", "DEMO-00001", "999.99"), ("February · row 2", "DEMO-10006", "97.20")})
        conflicting = workbook.invoices.get(data__invoice_number="DEMO-00001")
        self.assertIn("Subtotal plus tax differs from total.", conflicting.issues)

    @override_settings(TESSERACT_CMD="missing-tesseract")
    @patch.dict("os.environ", {"PATH": "", "TESSDATA_PREFIX": "missing-tessdata"})
    def test_scanned_pdf_and_image_frames_use_ocr(self):
        for name, reference, label in [
            ("08-invoice.jpg", "DEMO-10008", "Image 1"),
            ("09-low-contrast.png", "DEMO-10009", "Image 1"),
            ("11-image-only.pdf", "DEMO-10012", "Page 1"),
        ]:
            with self.subTest(name=name):
                document = self.process_fixture(name)
                self.assertEqual(document.status, "completed", document.error)
                self.assertEqual(document.invoices.get().data["invoice_number"], reference)
                self.assertEqual(document.sources.get().label, label)
        with Image.open(FIXTURES / "08-invoice.jpg") as first, Image.open(FIXTURES / "09-low-contrast.png") as second:
            frames = BytesIO()
            first.save(frames, format="TIFF", save_all=True, append_images=[second.convert("RGB")])
        tiff = self.process_fixture("frames.tiff", frames.getvalue())
        self.assertEqual(tiff.status, "completed", tiff.error)
        self.assertEqual(set(tiff.invoices.values_list("data__invoice_number", flat=True)), {"DEMO-10008", "DEMO-10009"})
        self.assertEqual(list(tiff.sources.order_by("position").values_list("label", flat=True)), ["Image 1", "Image 2"])

    def test_corrupt_pdf_suggests_a_fresh_copy(self):
        damaged = self.process_fixture("12-corrupt.pdf")
        self.assertEqual(damaged.status, "failed")
        self.assertIn("damaged", damaged.error)
        self.assertFalse(damaged.invoices.exists())

    @override_settings(OPENAI_API_KEY="test-key")
    def test_long_invoice_sends_all_chunks_to_langchain(self):
        from .parsing import Unit

        lines = [
            "Invoice Number: LONG-1",
            *["a" * 1000] * 55,
            "Item: Middle marker | 1 | 5 | 5",
            "Item: Middle marker | 1 | 5 | 5",
            *["b" * 1000] * 55,
            "Total: 10",
        ]
        text = "\n".join(lines)
        document = self.create_document(b"unused")
        with (
            patch("documents.tasks.progress_units", return_value=[Unit("Page 1", text)]),
            patch("documents.extraction.ChatOpenAI") as chat,
            patch("documents.tasks.index_sources"),
        ):
            invoke = chat.return_value.with_structured_output.return_value.invoke
            invoke.side_effect = lambda messages: normalize({
                "invoice_number": "LONG-1" if "LONG-1" in messages[1].content else None,
                "total": "10" if "Total: 10" in messages[1].content else None,
                "line_items": [{"description": "Middle marker", "amount": "5"}] * messages[1].content.count("Middle marker"),
            })
            process_document.run(str(document.pk), 1)
        chunks = [invocation.args[0][1].content for invocation in invoke.call_args_list]
        self.assertGreater(len(chunks), 1)
        self.assertEqual("".join(chunks), text)
        self.assertLessEqual(max(map(len, chunks)), 12_000)
        self.assertEqual(document.sources.get().text, text)
        data = document.invoices.get().data
        self.assertEqual((data["invoice_number"], data["total"]), ("LONG-1", "10"))
        self.assertEqual([item["description"] for item in data["line_items"]], ["Middle marker"] * 2)

    @override_settings(OPENAI_API_KEY="test-key")
    def test_worker_saves_embeddings_with_source_offsets(self):
        from .parsing import Unit

        text = "Invoice Number: INDEX-1\n" + "item description\n" * 200
        document = self.create_document(b"unused")
        with (
            patch("documents.tasks.progress_units", return_value=[Unit("Page 1", text)]),
            patch("documents.extraction.ChatOpenAI") as chat,
            patch("documents.embeddings.OpenAIEmbeddings") as embeddings,
        ):
            chat.return_value.with_structured_output.return_value.invoke.return_value = normalize({
                "invoice_number": "INDEX-1",
            })
            embed_documents = embeddings.return_value.embed_documents
            embed_documents.side_effect = lambda chunks: [[2.0, *[0.0] * 255] for _ in chunks]
            process_document.run(str(document.pk), 1)
        document.refresh_from_db()
        self.assertEqual(document.status, "completed", document.error)
        source = document.sources.get()
        self.assertEqual(source.embedding_model, "text-embedding-3-small:256")
        self.assertGreater(len(source.embeddings), 1)
        chunks = [text[item["start"]:item["end"]] for item in source.embeddings]
        self.assertEqual("".join(chunks), text)
        self.assertLessEqual(max(map(len, chunks)), 1600)
        self.assertEqual(chunks, embed_documents.call_args.args[0])
        self.assertTrue(all(item["vector"] == [1.0, *[0.0] * 255] for item in source.embeddings))

    @override_settings(OPENAI_API_KEY="test-key")
    def test_invalid_embeddings_leave_the_invoice_available(self):
        document = self.create_document(b"Invoice Number,Total\nABC,25\n")
        with (
            patch("documents.extraction.ChatOpenAI") as chat,
            patch("documents.embeddings.OpenAIEmbeddings") as embeddings,
            self.assertLogs("documents.tasks", level="WARNING"),
        ):
            chat.return_value.with_structured_output.return_value.invoke.return_value = normalize({
                "invoice_number": "ABC", "total": "25",
            })
            embeddings.return_value.embed_documents.return_value = [None]
            process_document.run(str(document.pk), 1)
        document.refresh_from_db()
        self.assertEqual(document.status, "completed", document.error)
        self.assertEqual(document.invoices.get().data["invoice_number"], "ABC")
        self.assertEqual(document.sources.get().embeddings, [])
        self.assertTrue(document.events.filter(kind="indexing").exists())

    @override_settings(OPENAI_API_KEY="rejected-key")
    def test_openai_authentication_failure_uses_local_extraction(self):
        from httpx import Request, Response

        response = Response(401, request=Request("POST", "https://api.openai.com/v1/chat/completions"))
        error = AuthenticationError("Unauthorized", response=response, body=None)
        with patch("documents.extraction.ChatOpenAI", side_effect=error) as chat:
            document = self.process_fixture("06-conflicting-register.xlsx")
        self.assertEqual(document.status, "completed", document.error)
        chat.assert_called_once()
        self.assertEqual(set(document.invoices.values_list("data__invoice_number", flat=True)), {
            "DEMO-00001", "DEMO-10006",
        })
        fallback = document.events.get(kind="extraction", details__mode="local")
        self.assertEqual(fallback.details["reason"], "provider_authentication")

    def test_missing_ocr_data_reports_configuration_error(self):
        with patch("documents.parsing.TESSDATA_DIR", Path(settings.MEDIA_ROOT)):
            document = self.process_fixture("11-image-only.pdf")
        self.assertEqual(document.status, "failed")
        self.assertIn("English OCR language data", document.error)
        self.assertEqual(document.events.get(kind="failed").message, document.error)
        self.assertTrue(document.file.storage.exists(document.file.name))
        self.assertFalse(document.invoices.exists())

    def test_ocr_timeout_preserves_original(self):
        with patch("documents.parsing.PyTessBaseAPI") as engine:
            recognizer = engine.return_value
            recognizer.Recognize.return_value = False
            document = self.process_fixture("08-invoice.jpg")
        self.assertEqual(document.status, "failed")
        self.assertIn("OCR timed out", document.error)
        self.assertTrue(document.file.storage.exists(document.file.name))
        self.assertFalse(document.invoices.exists())
        recognizer.Recognize.assert_called_once_with(timeout=45_000)
        recognizer.GetUTF8Text.assert_not_called()

    @override_settings(OPENAI_API_KEY="test-key", OPENAI_MODEL="test-model")
    def test_openai_extracts_a_structured_invoice(self):
        document = self.create_document(b"Invoice Number,Total\nABC,25\n")
        extracted = {**dict.fromkeys(FIELDS), "invoice_number": "ABC", "total": "25", "line_items": []}
        with patch("documents.extraction.ChatOpenAI") as chat, patch("documents.tasks.index_sources"):
            structured = chat.return_value.with_structured_output
            structured.return_value.invoke.return_value = extracted
            process_document.run(str(document.pk), 1)
        self.assertEqual(chat.call_args.kwargs["api_key"], "test-key")
        self.assertEqual(chat.call_args.kwargs["model"], "test-model")
        self.assertFalse(chat.call_args.kwargs["store"])
        self.assertEqual(structured.call_args.kwargs, {"method": "json_schema", "strict": True})
        self.assertIn("ABC", structured.return_value.invoke.call_args.args[0][1].content)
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
