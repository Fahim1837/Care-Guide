import pymupdf
from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from documents.models import Document, Invoice, Source


class InvoiceAPITests(APITestCase):
    def setUp(self):
        self.client.defaults["HTTP_X_FORWARDED_PROTO"] = "https"
        self.owner = get_user_model().objects.create_user(username="invoice-owner")
        self.other = get_user_model().objects.create_user(username="other-invoice-owner")
        self.source = Document.objects.create(owner=self.owner, name="proof.xlsx", kind="xlsx", status="completed")
        self.foreign_source = Document.objects.create(owner=self.other, name="foreign.xlsx", kind="xlsx")

    def route(self, name="list", key=None):
        return reverse(f"invoices-{name}", args=[key] if key else None)

    def create(self, **fields):
        return self.client.post(self.route(), {
            "data": {"invoice_number": "INV-123", "supplier": "Example Ltd", "total": "25.00"},
            **fields,
        }, format="json")

    def test_register_search_and_ownership(self):
        self.assertEqual(self.client.get(self.route()).status_code, 401)
        self.client.force_authenticate(self.owner)
        linked = self.create(name="Linked", purchase_order="PO-17", document_id=str(self.source.pk),
                             data={"customer": "Northline Care"})
        self.assertEqual(linked.status_code, 201)
        self.assertEqual(self.create(name="Manual").status_code, 201)
        self.assertEqual(self.client.get(self.route(), {"q": "proof"}).data["count"], 1)
        page = self.client.get(self.route(), {"limit": 1, "offset": 1}).data
        self.assertEqual(page["count"], 2)
        self.assertEqual(page["results"][0]["id"], linked.data["id"])
        self.assertEqual(page["results"][0]["data"]["customer"], "Northline Care")
        self.assertEqual(page["results"][0]["purchase_order"], "PO-17")
        self.assertIn("supplier", page["results"][0]["data"])
        self.assertEqual((page["total_count"], page["review_count"]), (2, 2))
        Invoice.objects.filter(pk=linked.data["id"]).update(review=False)
        review_page = self.client.get(self.route(), {"q": "proof", "review": "true"}).data
        self.assertEqual((review_page["count"], review_page["total_count"], review_page["review_count"]), (0, 2, 1))
        self.assertEqual(self.client.get(self.route(), {"review": "invalid"}).status_code, 400)
        self.assertEqual(self.client.get(self.route(), {"limit": 0}).status_code, 400)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.route()).data["count"], 0)
        for name in ("detail", "preview", "download"):
            self.assertEqual(self.client.get(self.route(name, linked.data["id"])).status_code, 404)
        self.assertEqual(self.client.delete(self.route("detail", linked.data["id"])).status_code, 404)

    def test_create_validates_fields_and_source_ownership(self):
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.create(document_id=str(self.foreign_source.pk)).status_code, 404)
        self.assertEqual(self.create(data={"total": 5}).status_code, 400)
        self.assertEqual(self.create(end_date="2026-02-31").status_code, 400)
        self.assertEqual(Invoice.objects.count(), 0)
        response = self.create(name="Manual")
        self.assertEqual(response.status_code, 201)
        self.assertIsNone(response.data["document_id"])
        self.assertEqual(response.data["revision"], 1)
        self.assertEqual(Invoice.objects.get().owner, self.owner)

    def test_edit_requires_current_revision_and_delete_preserves_source(self):
        self.client.force_authenticate(self.owner)
        created = self.create(document_id=str(self.source.pk))
        self.assertEqual(created.status_code, 201)
        key = created.data["id"]
        path = self.route("detail", key)
        self.assertEqual(self.client.patch(path, {"name": "Missing revision"}, format="json").status_code, 400)
        payload = {"revision": 1, "data": {"supplier": "Updated Ltd"}}
        response = self.client.patch(path, payload, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["revision"], 2)
        self.assertEqual(response.data["data"]["invoice_number"], "INV-123")
        self.assertEqual(response.data["data"]["supplier"], "Updated Ltd")
        self.assertTrue(response.data["review"])
        self.assertEqual(Invoice.objects.get(pk=key).identity, "updated ltd|inv-123")
        self.assertEqual(self.source.events.get().kind, "corrected")
        self.assertEqual(self.client.patch(path, payload, format="json").status_code, 409)
        self.assertEqual(self.client.patch(path, {
            "revision": 2, "document_id": str(self.foreign_source.pk),
        }, format="json").status_code, 404)
        self.assertEqual(Invoice.objects.get(pk=key).revision, 2)
        self.assertEqual(self.client.delete(path).status_code, 204)
        self.assertFalse(Invoice.objects.filter(pk=key).exists())
        self.assertTrue(Document.objects.filter(pk=self.source.pk).exists())

    def test_preview_and_download_render_saved_data_across_pages(self):
        self.client.force_authenticate(self.owner)
        created = self.create(data={
            "invoice_number": "INV-123",
            "supplier": "Example <Company>",
            "total": "125.00",
            "line_items": [{"description": f"Service row {index}"} for index in range(125)],
        })
        self.assertEqual(created.status_code, 201)
        rendered_text = []
        for name, disposition in (("preview", "inline"), ("download", "attachment")):
            response = self.client.get(self.route(name, created.data["id"]), HTTP_ACCEPT="application/pdf")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Content-Type"], "application/pdf")
            self.assertEqual(response["Content-Disposition"], f'{disposition}; filename="invoice-INV-123.pdf"')
            self.assertIn("no-store", response["Cache-Control"])
            with pymupdf.open(stream=response.content, filetype="pdf") as pdf:
                self.assertGreater(pdf.page_count, 1)
                text = "\n".join(page.get_text() for page in pdf)
            self.assertIn("INV-123", text)
            self.assertIn("Example <Company>", text)
            self.assertIn("125.00", text)
            self.assertIn("Service row 124", text)
            self.assertIn("BILL TO", text)
            self.assertIn("UNIT PRICE", text)
            self.assertIn("AMOUNT", text)
            rendered_text.append(text)
        self.assertEqual(*rendered_text)

    def test_classifies_extracted_sections_and_preserves_the_original(self):
        self.client.force_authenticate(self.owner)
        report = Document.objects.create(owner=self.owner, name="Report.pdf", kind="pdf", status="completed")
        section = self.create(document_id=str(report.pk), data={}).data
        active = self.create().data
        Invoice.objects.filter(pk=section["id"]).update(source="Page 1 – Page 24")
        Source.objects.create(document=report, position=1, label="Page 1", text="Report index")
        detail = self.route("detail", section["id"])
        document = reverse("documents-detail", args=[report.pk])
        page = self.client.get(self.route(), {"review": "true"}).data
        row = next(row for row in page["results"] if row["id"] == section["id"])
        self.assertEqual(row["source_location"], {
            "kind": "page", "start": 1, "end": 24, "label": "Pages 1–24", "first_label": "Page 1",
        })
        self.assertEqual(self.client.get(document, {"source_label": "Page 1"}).data["text"], "Report index")
        payload = {"classification": "excluded", "revision": section["revision"]}
        self.assertEqual(self.client.patch(self.route("detail", active["id"]), payload, format="json").status_code, 400)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.patch(detail, payload, format="json").status_code, 404)
        self.client.force_authenticate(self.owner)
        excluded = self.client.patch(detail, payload, format="json")
        self.assertEqual(excluded.status_code, 200)
        self.assertEqual(excluded.data["classification"], "excluded")
        self.assertEqual(self.client.patch(detail, payload, format="json").status_code, 409)
        page = self.client.get(self.route()).data
        self.assertEqual((page["total_count"], page["review_count"], page["excluded_count"]), (1, 1, 1))
        self.assertEqual(self.client.get(self.route(), {"excluded": "true"}).data["results"][0]["id"], section["id"])
        original = self.client.get(document).data
        self.assertEqual((original["invoice_count"], original["excluded_count"], original["invoices"]), (0, 1, []))
        self.assertEqual(self.client.get(self.route("preview", section["id"])).status_code, 404)
        restored = self.client.patch(detail, {"classification": "invoice", "revision": excluded.data["revision"]}, format="json")
        self.assertEqual(restored.data["classification"], "invoice")
        self.assertEqual(self.client.get(self.route(), {"review": True}).data["count"], 2)

    def test_spreadsheet_location_is_cleared_when_source_changes(self):
        self.client.force_authenticate(self.owner)
        linked = self.create(document_id=str(self.source.pk)).data
        Invoice.objects.filter(pk=linked["id"]).update(source="Sheet · row 9 – Sheet · row 12")
        detail = self.route("detail", linked["id"])
        location = self.client.get(detail).data["source_location"]
        self.assertEqual((location["kind"], location["start"], location["end"], location["first_label"]),
                         ("row", 9, 12, "Sheet · row 9"))
        unlinked = self.client.patch(detail, {"document_id": None, "revision": linked["revision"]}, format="json")
        self.assertIsNone(unlinked.data["source_location"])
        self.assertEqual(unlinked.data["source"], "Manual entry")

    def test_printed_pages_identify_the_invoice_and_omit_internal_name(self):
        self.client.force_authenticate(self.owner)
        created = self.create(name="Private workspace label", data={
            "invoice_number": "BOOK-2026-012", "currency": "USD", "subtotal": "7280", "tax": "582.4",
            "total": "7862.4", "line_items": [{"description": f"Training materials lot {i}"} for i in range(28)],
        })
        response = self.client.get(self.route("download", created.data["id"]))
        with pymupdf.open(stream=response.content, filetype="pdf") as pdf:
            self.assertGreater(pdf.page_count, 1)
            self.assertEqual(pdf.metadata["title"], "BOOK-2026-012")
            self.assertIn("7,862.40 USD", pdf[0].get_text())
            for index, page in enumerate(pdf, 1):
                page_text = page.get_text()
                self.assertNotIn("Private workspace label", page_text)
                for value in ("BOOK-2026-012", "DESCRIPTION", "QTY", "UNIT PRICE", "AMOUNT",
                              f"Page {index} of {pdf.page_count}"):
                    self.assertIn(value, page_text)
            self.assertIn("7,862.40 USD", pdf[-1].get_text())

    def test_pdf_preserves_long_values_in_narrow_columns(self):
        self.client.force_authenticate(self.owner)
        long_value = "W" * 496 + "ENDW"
        created = self.create(data={
            "supplier": long_value,
            "total": long_value,
            "line_items": [dict.fromkeys(("description", "quantity", "unit_price", "amount"), long_value)],
        })
        response = self.client.get(self.route("preview", created.data["id"]))
        self.assertEqual(response.status_code, 200)
        with pymupdf.open(stream=response.content, filetype="pdf") as pdf:
            text = "".join(page.get_text() for page in pdf).replace("\n", "")
            self.assertEqual(text.count("ENDW"), 6)
            self.assertEqual(text.count("W"), 497 * 6)

    def test_bulk_delete_is_atomic_and_preserves_source_documents(self):
        bulk = self.route("bulk-delete")
        self.assertEqual(self.client.post(bulk, {"ids": []}, format="json").status_code, 401)
        self.client.force_authenticate(self.other)
        foreign = self.create().data["id"]
        self.client.force_authenticate(self.owner)
        first = self.create(document_id=str(self.source.pk)).data["id"]
        second = self.create().data["id"]
        for ids in ([], [first, first], ["invalid"], [first] * 101):
            with self.subTest(ids=ids[:2]):
                response = self.client.post(bulk, {"ids": ids}, format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn("ids", response.data)
        for inaccessible in (foreign, str(self.source.pk)):
            response = self.client.post(bulk, {"ids": [first, inaccessible]}, format="json")
            self.assertEqual(response.status_code, 404)
            self.assertEqual(Invoice.objects.count(), 3)
        response = self.client.post(bulk, {"ids": [first, second]}, format="json")
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.content, b"")
        self.assertEqual([str(key) for key in Invoice.objects.values_list("pk", flat=True)], [foreign])
        self.assertTrue(Document.objects.filter(pk=self.source.pk).exists())
