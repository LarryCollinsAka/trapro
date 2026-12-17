"""
TRAPRO Legal Source API Serializers
===================================

This module validates source uploads and serializes stored source
documents for the Legal Sources API.
"""

from rest_framework import serializers

from apps.legal_sources.models import SourceDocument


class SourceDocumentUploadSerializer(serializers.Serializer):
    """Validate metadata and file data submitted during source upload."""

    # Human-readable source title.
    title = serializers.CharField(max_length=500)

    # Original document supplied by the uploader.
    original_file = serializers.FileField()

    # Legal or academic source classification.
    source_type = serializers.ChoiceField(
        choices=SourceDocument.SourceType.choices,
        default=SourceDocument.SourceType.OTHER,
    )

    # Primary language of the source document.
    language = serializers.ChoiceField(
        choices=SourceDocument.Language.choices,
        default=SourceDocument.Language.OTHER,
    )

    # Jurisdiction or legal system associated with the document.
    jurisdiction = serializers.CharField(
        max_length=150,
        required=False,
        allow_blank=True,
        default="",
    )

    # Official citation or legal reference.
    citation = serializers.CharField(
        max_length=500,
        required=False,
        allow_blank=True,
        default="",
    )

    # Additional source information.
    description = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
    )

    # Explicitly permit duplicate file contents when requested.
    allow_duplicate = serializers.BooleanField(default=False)


class SourceDocumentSerializer(serializers.ModelSerializer):
    """
    Serialize source metadata for library and detail API responses.

    The physical storage path is never exposed. The file URL is returned
    only when the configured storage backend provides an accessible URL.
    """

    # Display the uploader's username without exposing user credentials.
    uploaded_by_display = serializers.SerializerMethodField()

    # Build an absolute file URL when the storage backend supports it.
    file_url = serializers.SerializerMethodField()

    class Meta:
        model = SourceDocument
        fields = [
            "id",
            "title",
            "original_filename",
            "file_extension",
            "mime_type",
            "file_size",
            "sha256_checksum",
            "source_type",
            "language",
            "jurisdiction",
            "citation",
            "description",
            "uploaded_by_display",
            "uploaded_at",
            "updated_at",
            "file_url",
        ]
        read_only_fields = fields

    def get_uploaded_by_display(self, obj):
        """Return a safe human-readable uploader identifier."""
        if not obj.uploaded_by:
            return "Unknown"

        return (
            getattr(obj.uploaded_by, "get_full_name", lambda: "")()
            or getattr(obj.uploaded_by, "username", "")
            or "Unknown"
        )

    def get_file_url(self, obj):
        """Return an absolute URL when the original file is available."""
        if not obj.original_file:
            return None

        try:
            request = self.context.get("request")
            file_url = obj.original_file.url

            return request.build_absolute_uri(file_url) if request else file_url
        except (ValueError, AttributeError):
            return None
