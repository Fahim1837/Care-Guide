from django.urls import path

from .views import InvoiceViewSet

urlpatterns = [
    path("", InvoiceViewSet.as_view({"get": "list", "post": "create"}), name="invoices-list"),
    path("bulk-delete/", InvoiceViewSet.as_view({"post": "bulk_delete"}), name="invoices-bulk-delete"),
    path("<uuid:invoice_id>/", InvoiceViewSet.as_view({"get": "retrieve", "patch": "partial_update", "delete": "destroy"}), name="invoices-detail"),
    path("<uuid:invoice_id>/preview/", InvoiceViewSet.as_view({"get": "preview"}), name="invoices-preview"),
    path("<uuid:invoice_id>/download/", InvoiceViewSet.as_view({"get": "download"}), name="invoices-download"),
]
