"""
TRAPRO Terminology Serializers
==============================

Validates bilingual legal terminology records and exposes source provenance.

Workflow status and review metadata are read-only here. Dedicated,
permission-controlled workflow actions manage those fields.
"""

from rest_framework import serializers

from apps.terminology.models import TerminologyEntry


class TerminologyEntrySerializer(serializers.ModelSerializer):
    """Serialize and validate the nine-field legal glossary record."""

    # Expose source metadata without allowing clients to modify it.
    source_document_title = serializers.CharField(
        source="source_document.title",
        read_only=True,
    )

    source_document_reference = serializers.CharField(
        source="source_document.citation",
        read_only=True,
    )

    class Meta:
        model = TerminologyEntry

        # Define the complete API representation of a terminology entry.
        fields = [
            "id",
            "french_term",
            "grammatical_category",
            "source_document",
            "source_document_title",
            "source_document_reference",
            "source_reference",
            "definition",
            "french_context",
            "english_context",
            "english_equivalent",
            "synonyms",
            "domain",
            "content_segment",
            "review_status",
            "submitted_by",
            "submitted_at",
            "reviewed_by",
            "reviewed_at",
            "approved_by",
            "approved_at",
            "review_comment",
            "created_by",
            "created_at",
            "updated_at",
        ]

        # Protect workflow metadata from ordinary CRUD operations.
        read_only_fields = [
            "id",
            "review_status",
            "submitted_by",
            "submitted_at",
            "reviewed_by",
            "reviewed_at",
            "approved_by",
            "approved_at",
            "review_comment",
            "created_by",
            "created_at",
            "updated_at",
        ]

    def validate_synonyms(self, value):
        """Require synonyms to be a list of non-empty strings."""

        if not isinstance(value, list):
            raise serializers.ValidationError(
                "Synonyms must be supplied as a list of strings."
            )

        if any(
            not isinstance(item, str) or not item.strip()
            for item in value
        ):
            raise serializers.ValidationError(
                "Every synonym must be a non-empty string."
            )

        return [item.strip() for item in value]

    def validate(self, attrs):
        """
        Validate source relationships and reject workflow-field tampering.

        Workflow metadata can only be changed through dedicated,
        permission-controlled workflow endpoints.
        """

        # List fields that ordinary API clients must never control.
        protected_fields = {
            "review_status",
            "submitted_by",
            "submitted_at",
            "reviewed_by",
            "reviewed_at",
            "approved_by",
            "approved_at",
            "review_comment",
            "created_by",
        }

        # Inspect the original request rather than validated_data.
        # DRF normally ignores client-supplied read-only fields.
        supplied_fields = set(self.initial_data.keys())

        # Reject requests containing any protected workflow field.
        attempted_changes = protected_fields.intersection(supplied_fields)

        if attempted_changes:
            raise serializers.ValidationError({
                field: (
                    "This field is controlled by the terminology "
                    "workflow and cannot be changed through ordinary CRUD."
                )
                for field in sorted(attempted_changes)
            })

        # Resolve the source document, preserving the existing value
        # when processing a partial update.
        source_document = attrs.get(
            "source_document",
            getattr(self.instance, "source_document", None),
        )

        # Resolve the extracted passage, preserving the existing value
        # when processing a partial update.
        content_segment = attrs.get(
            "content_segment",
            getattr(self.instance, "content_segment", None),
        )

        # Verify that the extracted passage belongs to the selected source.
        if content_segment and source_document:
            segment_source_id = (
                content_segment.extracted_content
                .extraction_run.source_document_id
            )

            if segment_source_id != source_document.id:
                raise serializers.ValidationError({
                    "content_segment": (
                        "The selected extracted passage does not belong "
                        "to the selected source document."
                    )
                })

        return attrs
