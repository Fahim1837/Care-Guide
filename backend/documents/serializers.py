from pathlib import Path

from rest_framework import serializers

from .models import DeletionJob, Document, Event, Invoice, Source
from .parsing import KINDS

MAX_UPLOAD_BYTES = 100 * 1024 * 1024


class UploadSerializer(serializers.Serializer):
    files = serializers.ListField(child=serializers.FileField(), min_length=1, max_length=20)

    def validate_files(self, files):
        entries = [(file, Path(file.name).suffix.lower().lstrip(".")) for file in files]
        if any(kind not in KINDS or file.size > MAX_UPLOAD_BYTES for file, kind in entries):
            raise serializers.ValidationError("Batch contains an unsupported or oversized file.")
        if sum(file.size for file, _ in entries) > 2 * MAX_UPLOAD_BYTES:
            raise serializers.ValidationError("Batch exceeds the total upload size limit.")
        return entries


class BulkDeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=100, required=False)
    all = serializers.BooleanField(required=False)
    count = serializers.IntegerField(min_value=0, required=False)
    filters = serializers.DictField(child=serializers.CharField(allow_blank=True), required=False)

    def validate(self, attrs):
        if attrs.get("all"):
            if "count" not in attrs or "ids" in attrs:
                raise serializers.ValidationError("Provide a count and optional filters for bulk selection.")
        elif "ids" not in attrs or len(set(attrs["ids"])) != len(attrs["ids"]):
            raise serializers.ValidationError("Provide unique, valid document IDs.")
        return attrs


class SourcePositionSerializer(serializers.Serializer):
    source = serializers.IntegerField(min_value=1, max_value=2_147_483_647)


class SourceLabelSerializer(serializers.Serializer):
    source_label = serializers.CharField(max_length=200)


class DocumentSerializer(serializers.ModelSerializer):
    created = serializers.DateTimeField(source="created_at")
    invoice_count = serializers.IntegerField(default=None)
    score = serializers.FloatField(required=False)

    class Meta:
        model = Document
        fields = ("id", "name", "kind", "status", "progress", "attempt", "error", "created", "invoice_count", "score")


class SourceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Source
        fields = ("position", "label", "text")


class EventSerializer(serializers.ModelSerializer):
    created = serializers.DateTimeField(source="created_at")

    class Meta:
        model = Event
        fields = ("created", "kind", "message", "details")


class InvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Invoice
        fields = ("id", "source", "data", "revision", "issues", "review")


class DeletionJobSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeletionJob
        fields = ("id", "status", "deleted", "skipped", "cleanup_failures", "error")
