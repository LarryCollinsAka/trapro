"""
TRAPRO Legal Sources URL Configuration
======================================
"""

from django.urls import path

from apps.legal_sources.views import (
    SourceDocumentDetailView,
    SourceDocumentListView,
    SourceDocumentUploadView,
)


urlpatterns = [
    # List and search source documents.
    path(
        "",
        SourceDocumentListView.as_view(),
        name="source-document-list",
    ),

    # Upload a new legal or academic source document.
    path(
        "upload/",
        SourceDocumentUploadView.as_view(),
        name="source-document-upload",
    ),

    # Retrieve one source document by UUID.
    path(
        "<uuid:source_id>/",
        SourceDocumentDetailView.as_view(),
        name="source-document-detail",
    ),
]
