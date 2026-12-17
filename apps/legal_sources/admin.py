"""
TRAPRO Legal Sources Django Administration
==========================================
"""

from django.contrib import admin

from apps.legal_sources.models import SourceDocument


@admin.register(SourceDocument)
class SourceDocumentAdmin(admin.ModelAdmin):
    """Provide an administrative interface for legal source records."""

    # Display important source-identification fields in the list.
    list_display = (
        "title",
        "source_type",
        "language",
        "jurisdiction",
        "original_filename",
        "uploaded_by",
        "uploaded_at",
    )

    # Allow administrators to narrow the source register.
    list_filter = (
        "source_type",
        "language",
        "jurisdiction",
        "uploaded_at",
    )

    # Search source metadata and checksum values.
    search_fields = (
        "title",
        "original_filename",
        "citation",
        "jurisdiction",
        "sha256_checksum",
    )

    # Keep source records newest-first.
    ordering = ("-uploaded_at",)

    # Prevent accidental modification of system-generated metadata.
    readonly_fields = (
        "id",
        "original_filename",
        "file_extension",
        "mime_type",
        "file_size",
        "sha256_checksum",
        "uploaded_at",
        "updated_at",
    )
