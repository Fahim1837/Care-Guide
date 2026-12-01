from django.conf import settings
from django.db import models

from config.models import BaseModel


class Document(BaseModel):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    name = models.CharField(max_length=255)
    file = models.FileField(upload_to="uploads/%Y/%m")
    kind = models.CharField(max_length=8)
    status = models.CharField(max_length=16, default="queued", db_index=True)
    progress = models.PositiveSmallIntegerField(default=0)
    attempt = models.PositiveIntegerField(default=1)
    error = models.TextField(blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class Source(BaseModel):
    document = models.ForeignKey(Document, related_name="sources", on_delete=models.CASCADE)
    position = models.PositiveIntegerField()
    label = models.CharField(max_length=200)
    text = models.TextField()
    embedding_model = models.CharField(max_length=64, blank=True)
    embeddings = models.JSONField(default=list)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["document", "position"], name="unique_document_position")]


class Invoice(BaseModel):
    class Classification(models.TextChoices):
        UNCLASSIFIED = "unclassified", "Unclassified"
        INVOICE = "invoice", "Invoice"
        EXCLUDED = "excluded", "Excluded"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    document = models.ForeignKey(Document, related_name="invoices", on_delete=models.CASCADE, null=True, blank=True)
    name = models.CharField(max_length=255, blank=True)
    purchase_order = models.CharField(max_length=100, blank=True)
    end_date = models.DateField(null=True, blank=True)
    identity = models.CharField(max_length=512, blank=True, db_index=True)
    source = models.CharField(max_length=250)
    data = models.JSONField()
    issues = models.JSONField(default=list)
    review = models.BooleanField(default=False, db_index=True)
    classification = models.CharField(max_length=12, choices=Classification, default=Classification.UNCLASSIFIED, db_index=True)
    revision = models.PositiveIntegerField(default=1)
    search_vector = models.JSONField(default=dict)


class Event(BaseModel):
    document = models.ForeignKey(Document, related_name="events", on_delete=models.CASCADE)
    kind = models.CharField(max_length=24)
    message = models.TextField(blank=True)
    details = models.JSONField(default=dict)


class ComparisonDecision(BaseModel):
    left = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name="+")
    right = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name="+")
    version = models.CharField(max_length=64)
    evidence = models.JSONField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["left", "right", "version"], name="unique_comparison_decision"),
            models.CheckConstraint(condition=models.Q(left__lt=models.F("right")), name="ordered_comparison_pair"),
        ]


class DeletionJob(BaseModel):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    status = models.CharField(max_length=16, default="queued")
    targets = models.JSONField()
    files = models.JSONField(default=list)
    deleted = models.PositiveIntegerField(default=0)
    skipped = models.PositiveIntegerField(default=0)
    cleanup_failures = models.PositiveIntegerField(default=0)
    error = models.TextField(blank=True)
