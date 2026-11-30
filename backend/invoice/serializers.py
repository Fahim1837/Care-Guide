import re

from rest_framework import serializers

from documents.models import Invoice
from documents.validation import SPREADSHEETS


class InvoiceListQuerySerializer(serializers.Serializer):
    review = serializers.BooleanField(default=False)
    excluded = serializers.BooleanField(default=False)
    q = serializers.CharField(max_length=200, allow_blank=True, default="")
    offset = serializers.IntegerField(min_value=0, max_value=100_000, default=0)
    limit = serializers.IntegerField(min_value=1, max_value=100, default=25)


class InvoiceBulkDeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=100)

    def validate_ids(self, ids):
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError("Provide unique invoice IDs.")
        return ids


class InvoiceTextField(serializers.CharField):
    def to_internal_value(self, data):
        if not isinstance(data, str):
            self.fail("invalid")
        return super().to_internal_value(data)


class LineItemSerializer(serializers.Serializer):
    description = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    quantity = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    unit_price = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    amount = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)


class InvoiceDataSerializer(serializers.Serializer):
    invoice_number = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    invoice_date = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    supplier = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    customer = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    subtotal = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    tax = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    total = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    currency = InvoiceTextField(required=False, allow_blank=True, allow_null=True, max_length=500)
    line_items = LineItemSerializer(many=True, required=False, max_length=10_000)


class InvoiceWriteSerializer(serializers.Serializer):
    name = InvoiceTextField(required=False, allow_blank=True, max_length=255)
    purchase_order = InvoiceTextField(required=False, allow_blank=True, max_length=100)
    end_date = serializers.DateField(required=False, allow_null=True)
    document_id = serializers.UUIDField(required=False, allow_null=True)
    data = InvoiceDataSerializer()


class InvoiceUpdateSerializer(InvoiceWriteSerializer):
    data = InvoiceDataSerializer(required=False)
    revision = serializers.IntegerField(min_value=1, max_value=2_147_483_647)
    classification = serializers.ChoiceField(
        choices=(Invoice.Classification.INVOICE, Invoice.Classification.EXCLUDED), required=False,
    )


class InvoiceSerializer(serializers.ModelSerializer):
    document_name = serializers.CharField(source="document.name", default=None)
    document_kind = serializers.CharField(source="document.kind", default=None)
    source_location = serializers.SerializerMethodField()

    def get_source_location(self, invoice):
        if not invoice.document_id:
            return None
        source = invoice.source
        document_kind = invoice.document.kind
        if document_kind == "pdf":
            match = re.fullmatch(r"Page (?P<start>[1-9]\d*)(?: – Page (?P<end>[1-9]\d*))?", source)
            kind, prefix = "page", "Page"
        elif document_kind in SPREADSHEETS:
            match = re.fullmatch(r"(?P<sheet>.+?) · row (?P<start>[1-9]\d*)(?: – (?P=sheet) · row (?P<end>[1-9]\d*))?", source)
            kind, prefix = "row", "Row"
        else:
            match = re.fullmatch(r"Image (?P<start>[1-9]\d*)(?: – Image (?P<end>[1-9]\d*))?", source)
            kind, prefix = "image", "Image"
        if not match:
            return None
        start, end = int(match["start"]), int(match["end"] or match["start"])
        if end < start:
            return None
        label = f"{prefix} {start}" if start == end else f"{prefix}s {start}–{end}"
        if kind == "row":
            label = f"{match['sheet']} · {label}"
        return {
            "kind": kind, "start": start, "end": end, "label": label,
            "first_label": source[:match.end("start")],
        }

    class Meta:
        model = Invoice
        fields = (
            "id", "name", "purchase_order", "end_date", "document_id", "document_name",
            "source", "source_location", "document_kind", "data", "issues", "review", "revision", "classification",
        )


class InvoiceListSerializer(InvoiceSerializer):
    data = serializers.SerializerMethodField()

    def get_data(self, invoice):
        return {key: invoice.data.get(key) for key in (
            "invoice_number", "invoice_date", "customer", "supplier", "total", "currency",
        )}
