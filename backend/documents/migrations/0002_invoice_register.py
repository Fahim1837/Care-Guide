from django.conf import settings
from django.db import migrations, models
from django.db.models import OuterRef, Subquery


def set_invoice_owners(apps, schema_editor):
    database = schema_editor.connection.alias
    invoice = apps.get_model("documents", "Invoice")
    document = apps.get_model("documents", "Document")
    owner = document.objects.using(database).filter(pk=OuterRef("document_id")).values("owner_id")
    invoice.objects.using(database).update(owner_id=Subquery(owner))


class Migration(migrations.Migration):
    dependencies = [
        ("documents", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="invoice",
            name="owner",
            field=models.ForeignKey(null=True, on_delete=models.CASCADE, to=settings.AUTH_USER_MODEL),
        ),
        migrations.RunPython(set_invoice_owners, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="invoice",
            name="owner",
            field=models.ForeignKey(on_delete=models.CASCADE, to=settings.AUTH_USER_MODEL),
        ),
        migrations.AlterField(
            model_name="invoice",
            name="document",
            field=models.ForeignKey(blank=True, null=True, on_delete=models.CASCADE, related_name="invoices", to="documents.document"),
        ),
        migrations.AddField(
            model_name="invoice",
            name="name",
            field=models.CharField(blank=True, default="", max_length=255),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="invoice",
            name="purchase_order",
            field=models.CharField(blank=True, default="", max_length=100),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name="invoice",
            name="end_date",
            field=models.DateField(blank=True, null=True),
        ),
    ]
