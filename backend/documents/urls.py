from django.urls import path

from .views import DocumentsViewSet

urlpatterns = [
    path("", DocumentsViewSet.as_view({"get": "list", "post": "create"}), name="documents-list"),
    path("bulk-delete/", DocumentsViewSet.as_view({"post": "bulk_delete"}), name="documents-bulk-delete"),
    path("<uuid:document_id>/", DocumentsViewSet.as_view({"get": "retrieve", "delete": "destroy"}), name="documents-detail"),
    path("<uuid:document_id>/retry/", DocumentsViewSet.as_view({"post": "retry"}), name="documents-retry"),
    path("<uuid:document_id>/file/", DocumentsViewSet.as_view({"get": "download"}), name="documents-file"),
]
deletion_status = DocumentsViewSet.as_view({"get": "deletion_status"})
