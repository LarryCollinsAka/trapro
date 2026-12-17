"""
TRAPRO Terminology Models
=========================

Stores bilingual legal glossary entries, preserves source provenance,
and records the independent review and approval history of each entry.
"""

import uuid

from django.conf import settings
from django.db import models

from apps.extraction.models import ContentSegment
from apps.legal_sources.models import SourceDocument


class TerminologyEntry(models.Model):
    """
    A bilingual legal terminology record following the thesis glossary.

    English equivalents remain proposed until an authorized human
    reviewer and a separate authorized approver complete the workflow.
    """

    class ReviewStatus(models.TextChoices):
        DRAFT = "draft", "Draft"
        UNDER_REVIEW = "under_review", "Under review"
        CHANGES_REQUESTED = "changes_requested", "Changes requested"
        REVIEWED = "reviewed", "Reviewed"
        APPROVED = "approved", "Approved"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    # Thesis field 1: French legal term.
    french_term = models.CharField(max_length=255, db_index=True)

    # Thesis field 2: grammatical category.
    grammatical_category = models.CharField(max_length=100, blank=True)

    # Thesis field 3: source document and precise legal reference.
    source_document = models.ForeignKey(
        SourceDocument,
        on_delete=models.PROTECT,
        related_name="terminology_entries",
    )
    source_reference = models.CharField(
        max_length=255,
        blank=True,
        help_text="For example, an article number or case citation.",
    )

    # Thesis field 4: definition.
    definition = models.TextField()

    # Thesis fields 5 and 6: bilingual contextual passages.
    french_context = models.TextField(blank=True)
    english_context = models.TextField(blank=True)

    # Thesis field 7: proposed English legal equivalent.
    english_equivalent = models.TextField(
        db_index=True,
        help_text="Proposed English equivalent(s), including explanatory notes.",
    )

    # Thesis field 8: synonyms, stored as a JSON list of strings.
    synonyms = models.JSONField(default=list, blank=True)

    # Thesis field 9: legal domain.
    domain = models.CharField(max_length=150, blank=True, db_index=True)

    # Technical provenance: the extracted passage supporting this entry.
    content_segment = models.ForeignKey(
        ContentSegment,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="terminology_entries",
    )

    # Workflow status. Changes are made only through authorized API actions.
    review_status = models.CharField(
        max_length=20,
        choices=ReviewStatus.choices,
        default=ReviewStatus.DRAFT,
        db_index=True,
    )

    # Record the user and time associated with each workflow milestone.
    submitted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="submitted_terminology_entries",
    )
    submitted_at = models.DateTimeField(null=True, blank=True)

    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_terminology_entries",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)

    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="approved_terminology_entries",
    )
    approved_at = models.DateTimeField(null=True, blank=True)

    # The latest review comment; the audit log preserves earlier comments.
    review_comment = models.TextField(blank=True)

    # Record the user who originally created the entry.
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_terminology_entries",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["french_term", "created_at"]
        verbose_name = "Terminology entry"
        verbose_name_plural = "Terminology entries"
        indexes = [
            models.Index(fields=["french_term", "english_equivalent"]),
            models.Index(fields=["domain", "review_status"]),
        ]
        permissions = [
            (
                "review_terminologyentry",
                "Can review terminology entries",
            ),
            (
                "approve_terminologyentry",
                "Can approve reviewed terminology entries",
            ),
        ]

    def __str__(self):
        return f"{self.french_term} — {self.english_equivalent}"


class TerminologyAuditEvent(models.Model):
    """
    Immutable record of a terminology entry's creation, edits and
    workflow decisions.

    The username snapshot preserves attribution if an account is later
    deactivated or deleted.
    """

    class EventType(models.TextChoices):
        CREATED = "created", "Created"
        UPDATED = "updated", "Updated"
        SUBMITTED = "submitted", "Submitted for review"
        REVIEWED = "reviewed", "Review completed"
        CHANGES_REQUESTED = "changes_requested", "Changes requested"
        APPROVED = "approved", "Approved"

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    # Protect the entry from deletion while its audit history exists.
    terminology_entry = models.ForeignKey(
        TerminologyEntry,
        on_delete=models.PROTECT,
        related_name="audit_events",
    )

    event_type = models.CharField(
        max_length=30,
        choices=EventType.choices,
        db_index=True,
    )

    # SET_NULL retains the event if the account is removed.
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="terminology_audit_events",
    )
    actor_username = models.CharField(max_length=150, blank=True)

    # Store field-level before/after values for edits and decisions.
    changes = models.JSONField(default=dict, blank=True)

    # Store the comment associated with a review or approval decision.
    comment = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Terminology audit event"
        verbose_name_plural = "Terminology audit events"
        indexes = [
            models.Index(fields=["terminology_entry", "created_at"]),
            models.Index(fields=["event_type", "created_at"]),
        ]

    def __str__(self):
        return (
            f"{self.get_event_type_display()} — "
            f"{self.terminology_entry.french_term}"
        )
