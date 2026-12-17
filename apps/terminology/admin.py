"""
TRAPRO Terminology Administration
=================================

Provides controlled administration of terminology entries and
read-only access to their audit history.
"""

from django.contrib import admin

from apps.terminology.models import (
    TerminologyAuditEvent,
    TerminologyEntry,
)


@admin.register(TerminologyEntry)
class TerminologyEntryAdmin(admin.ModelAdmin):
    """Admin interface with protected workflow metadata."""

    list_display = (
        "french_term",
        "english_equivalent",
        "domain",
        "review_status",
        "source_document",
        "updated_at",
    )

    list_filter = ("domain", "review_status")

    search_fields = (
        "french_term",
        "english_equivalent",
        "definition",
        "source_reference",
    )

    # Workflow decisions must use the dedicated API actions.
    workflow_readonly_fields = (
        "review_status",
        "submitted_by",
        "submitted_at",
        "reviewed_by",
        "reviewed_at",
        "approved_by",
        "approved_at",
        "review_comment",
    )

    def get_readonly_fields(self, request, obj=None):
        """Lock all terminology content after submission."""
        readonly = [
            "id",
            "created_by",
            "created_at",
            "updated_at",
            *self.workflow_readonly_fields,
        ]

        if obj and obj.review_status not in (
            TerminologyEntry.ReviewStatus.DRAFT,
            TerminologyEntry.ReviewStatus.CHANGES_REQUESTED,
        ):
            return tuple({
                *readonly,
                "french_term",
                "grammatical_category",
                "source_document",
                "source_reference",
                "definition",
                "french_context",
                "english_context",
                "english_equivalent",
                "synonyms",
                "domain",
                "content_segment",
            })

        return tuple(readonly)


@admin.register(TerminologyAuditEvent)
class TerminologyAuditEventAdmin(admin.ModelAdmin):
    """Expose audit records for inspection without allowing alteration."""

    list_display = (
        "terminology_entry",
        "event_type",
        "actor_username",
        "created_at",
    )

    list_filter = ("event_type", "created_at")

    search_fields = (
        "terminology_entry__french_term",
        "actor_username",
        "comment",
    )

    readonly_fields = (
        "id",
        "terminology_entry",
        "event_type",
        "actor",
        "actor_username",
        "changes",
        "comment",
        "created_at",
    )

    def has_add_permission(self, request):
        """Prevent manual creation of audit records in the admin."""
        return False

    def has_change_permission(self, request, obj=None):
        """Prevent modification of existing audit records."""
        return False

    def has_delete_permission(self, request, obj=None):
        """Prevent deletion of audit records through the admin."""
        return False
