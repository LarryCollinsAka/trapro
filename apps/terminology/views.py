"""
TRAPRO Terminology API Views
============================

Provides authenticated glossary management, independent review and
approval actions, and a traceable audit history.

Ordinary CRUD operations cannot change workflow status or metadata.
Dedicated API actions enforce the review and approval rules.
"""

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import generics, permissions, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.terminology.models import (
    TerminologyAuditEvent,
    TerminologyEntry,
)
from apps.terminology.permissions import (
    CanApproveTerminology,
    CanReviewTerminology,
)
from apps.terminology.serializers import (
    TerminologyEntrySerializer,
)


def accessible_entries_for(user):
    """
    Return terminology entries the authenticated user may access.

    Staff and superusers can access every entry.
    Creators can access entries linked to their uploaded sources.
    Authorized reviewers can access entries awaiting review and
    entries they have already reviewed.
    Authorized approvers can access entries awaiting approval and
    entries they have already approved.
    """

    # Prepare the base queryset and related objects.
    queryset = TerminologyEntry.objects.select_related(
        "source_document",
        "content_segment",
        "created_by",
        "submitted_by",
        "reviewed_by",
        "approved_by",
    )

    # Give staff and superusers unrestricted access.
    if user.is_staff or user.is_superuser:
        return queryset

    # Start with entries belonging to the user's uploaded sources.
    access_filter = Q(source_document__uploaded_by=user)

    # Allow authorized reviewers to access pending and previously
    # reviewed entries without exposing unrelated draft entries.
    if user.has_perm("terminology.review_terminologyentry"):
        access_filter |= Q(
            review_status=TerminologyEntry.ReviewStatus.UNDER_REVIEW
        )
        access_filter |= Q(reviewed_by=user)

    # Allow authorized approvers to access reviewed and previously
    # approved entries without exposing unrelated draft entries.
    if user.has_perm("terminology.approve_terminologyentry"):
        access_filter |= Q(
            review_status=TerminologyEntry.ReviewStatus.REVIEWED
        )
        access_filter |= Q(approved_by=user)

    # Apply the combined access rules.
    return queryset.filter(access_filter).distinct()

def record_audit_event(
    entry,
    event_type,
    actor,
    changes=None,
    comment="",
):
    """
    Create an audit event with a username snapshot.

    Audit events are created by the application and are not exposed
    through any update or delete API endpoint.
    """
    return TerminologyAuditEvent.objects.create(
        terminology_entry=entry,
        event_type=event_type,
        actor=actor,
        actor_username=actor.get_username(),
        changes=changes or {},
        comment=comment,
    )


def json_safe_value(value):
    """Convert model values into values that can be stored in JSONField."""
    if hasattr(value, "pk"):
        return str(value.pk)

    if value is None:
        return None

    if isinstance(value, (str, int, float, bool, list, dict)):
        return value

    return str(value)


class TerminologyEntryListCreateView(generics.ListCreateAPIView):
    """
    GET: Search and list accessible terminology entries.
    POST: Create an entry linked to an accessible source document.
    """

    serializer_class = TerminologyEntrySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        """Apply ownership restrictions and optional search filters."""
        queryset = accessible_entries_for(self.request.user)

        search = self.request.query_params.get("search", "").strip()
        domain = self.request.query_params.get("domain", "").strip()
        workflow_status = self.request.query_params.get("status", "").strip()

        if search:
            queryset = queryset.filter(
                Q(french_term__icontains=search)
                | Q(english_equivalent__icontains=search)
                | Q(definition__icontains=search)
                | Q(french_context__icontains=search)
                | Q(english_context__icontains=search)
                | Q(source_reference__icontains=search)
                | Q(domain__icontains=search)
            )

        if domain:
            queryset = queryset.filter(domain__iexact=domain)

        if workflow_status:
            queryset = queryset.filter(review_status=workflow_status)

        return queryset

    @transaction.atomic
    def perform_create(self, serializer):
        """Create an entry and record its creation in the audit history."""
        source_document = serializer.validated_data["source_document"]
        user = self.request.user

        if not (user.is_staff or user.is_superuser):
            if source_document.uploaded_by_id != user.id:
                raise PermissionDenied(
                    "You can only create terminology from your own "
                    "uploaded sources."
                )

        entry = serializer.save(created_by=user)

        record_audit_event(
            entry=entry,
            event_type=TerminologyAuditEvent.EventType.CREATED,
            actor=user,
            changes={
                "review_status": {
                    "old": None,
                    "new": TerminologyEntry.ReviewStatus.DRAFT,
                }
            },
        )


class TerminologyEntryDetailView(generics.RetrieveUpdateAPIView):
    """
    GET: Retrieve an accessible entry.
    PUT/PATCH: Edit an entry while it is Draft or Changes requested.
    """

    serializer_class = TerminologyEntrySerializer
    permission_classes = [permissions.IsAuthenticated]
    lookup_field = "pk"

    def get_queryset(self):
        """Apply the same source ownership restrictions as the list API."""
        return accessible_entries_for(self.request.user)

    def update(self, request, *args, **kwargs):
        """Prevent edits to entries that have entered review or approval."""
        partial = kwargs.pop("partial", False)
        instance = self.get_object()

        if instance.review_status not in (
            TerminologyEntry.ReviewStatus.DRAFT,
            TerminologyEntry.ReviewStatus.CHANGES_REQUESTED,
        ):
            raise ValidationError(
                "This entry cannot be edited in its current workflow "
                "status. Only Draft or Changes requested entries can "
                "be edited."
            )

        serializer = self.get_serializer(
            instance,
            data=request.data,
            partial=partial,
        )
        serializer.is_valid(raise_exception=True)

        self.perform_update(serializer)

        return Response(serializer.data)

    @transaction.atomic
    def perform_update(self, serializer):
        """Save field changes and record a before/after audit snapshot."""
        entry = serializer.instance
        changes = {}

        for field_name, new_value in serializer.validated_data.items():
            old_value = getattr(entry, field_name)

            old_value = json_safe_value(old_value)
            new_value = json_safe_value(new_value)

            if old_value != new_value:
                changes[field_name] = {
                    "old": old_value,
                    "new": new_value,
                }

        if not changes:
            return

        updated_entry = serializer.save()

        record_audit_event(
            entry=updated_entry,
            event_type=TerminologyAuditEvent.EventType.UPDATED,
            actor=self.request.user,
            changes=changes,
        )


class TerminologyWorkflowActionView(APIView):
    """Base class for ownership-scoped terminology workflow actions."""

    permission_classes = [permissions.IsAuthenticated]

    def get_entry(self, pk, lock=False):
        """Retrieve an entry while enforcing the user's source access."""
        queryset = accessible_entries_for(self.request.user)

        if lock:
            queryset = queryset.select_for_update()

        return get_object_or_404(queryset, pk=pk)


class TerminologySubmitView(TerminologyWorkflowActionView):
    """Submit a Draft or corrected entry for independent review."""

    @transaction.atomic
    def post(self, request, pk):
        entry = self.get_entry(pk, lock=True)

        allowed_statuses = (
            TerminologyEntry.ReviewStatus.DRAFT,
            TerminologyEntry.ReviewStatus.CHANGES_REQUESTED,
        )

        if entry.review_status not in allowed_statuses:
            raise ValidationError(
                "Only Draft or Changes requested entries can be submitted."
            )

        previous_status = entry.review_status
        now = timezone.now()

        entry.review_status = TerminologyEntry.ReviewStatus.UNDER_REVIEW
        entry.submitted_by = request.user
        entry.submitted_at = now

        # A resubmission starts a new review cycle.
        entry.reviewed_by = None
        entry.reviewed_at = None
        entry.approved_by = None
        entry.approved_at = None
        entry.review_comment = ""

        entry.save(update_fields=[
            "review_status",
            "submitted_by",
            "submitted_at",
            "reviewed_by",
            "reviewed_at",
            "approved_by",
            "approved_at",
            "review_comment",
            "updated_at",
        ])

        record_audit_event(
            entry=entry,
            event_type=TerminologyAuditEvent.EventType.SUBMITTED,
            actor=request.user,
            changes={
                "review_status": {
                    "old": previous_status,
                    "new": entry.review_status,
                }
            },
        )

        return Response(
            TerminologyEntrySerializer(entry).data,
            status=status.HTTP_200_OK,
        )


class TerminologyReviewView(TerminologyWorkflowActionView):
    """
    Review an entry or request changes.

    Expected request body:
    {
        "decision": "reviewed" or "changes_requested",
        "comment": "Optional review comment"
    }
    """

    permission_classes = [
        permissions.IsAuthenticated,
        CanReviewTerminology,
    ]

    @transaction.atomic
    def post(self, request, pk):
        entry = self.get_entry(pk, lock=True)

        if entry.review_status != TerminologyEntry.ReviewStatus.UNDER_REVIEW:
            raise ValidationError(
                "Only entries currently Under review can be reviewed."
            )

        if entry.submitted_by_id == request.user.id:
            raise PermissionDenied(
                "The person who submitted an entry cannot review it."
            )

        decision = request.data.get("decision", "").strip()
        comment = request.data.get("comment", "").strip()

        valid_decisions = {
            "reviewed": TerminologyEntry.ReviewStatus.REVIEWED,
            "changes_requested": (
                TerminologyEntry.ReviewStatus.CHANGES_REQUESTED
            ),
        }

        if decision not in valid_decisions:
            raise ValidationError({
                "decision": (
                    "Choose either 'reviewed' or 'changes_requested'."
                )
            })

        if decision == "changes_requested" and not comment:
            raise ValidationError({
                "comment": "A comment is required when requesting changes."
            })

        previous_status = entry.review_status
        entry.review_status = valid_decisions[decision]
        entry.reviewed_by = request.user
        entry.reviewed_at = timezone.now()
        entry.review_comment = comment

        entry.save(update_fields=[
            "review_status",
            "reviewed_by",
            "reviewed_at",
            "review_comment",
            "updated_at",
        ])

        event_type = (
            TerminologyAuditEvent.EventType.REVIEWED
            if decision == "reviewed"
            else TerminologyAuditEvent.EventType.CHANGES_REQUESTED
        )

        record_audit_event(
            entry=entry,
            event_type=event_type,
            actor=request.user,
            changes={
                "review_status": {
                    "old": previous_status,
                    "new": entry.review_status,
                }
            },
            comment=comment,
        )

        return Response(
            TerminologyEntrySerializer(entry).data,
            status=status.HTTP_200_OK,
        )


class TerminologyApproveView(TerminologyWorkflowActionView):
    """Approve an entry after an independent review."""

    permission_classes = [
        permissions.IsAuthenticated,
        CanApproveTerminology,
    ]

    @transaction.atomic
    def post(self, request, pk):
        entry = self.get_entry(pk, lock=True)

        if entry.review_status != TerminologyEntry.ReviewStatus.REVIEWED:
            raise ValidationError(
                "Only Reviewed entries can be approved."
            )

        # Require approval independence from both submission and review.
        if entry.submitted_by_id == request.user.id:
            raise PermissionDenied(
                "The person who submitted an entry cannot approve it."
            )

        if entry.reviewed_by_id == request.user.id:
            raise PermissionDenied(
                "The reviewer cannot approve the same entry."
            )

        comment = request.data.get("comment", "").strip()
        previous_status = entry.review_status

        entry.review_status = TerminologyEntry.ReviewStatus.APPROVED
        entry.approved_by = request.user
        entry.approved_at = timezone.now()

        entry.save(update_fields=[
            "review_status",
            "approved_by",
            "approved_at",
            "updated_at",
        ])

        record_audit_event(
            entry=entry,
            event_type=TerminologyAuditEvent.EventType.APPROVED,
            actor=request.user,
            changes={
                "review_status": {
                    "old": previous_status,
                    "new": entry.review_status,
                }
            },
            comment=comment,
        )

        return Response(
            TerminologyEntrySerializer(entry).data,
            status=status.HTTP_200_OK,
        )


class TerminologyAuditHistoryView(TerminologyWorkflowActionView):
    """Return the chronological audit history of an accessible entry."""

    def get(self, request, pk):
        entry = self.get_entry(pk)

        events = entry.audit_events.select_related("actor").order_by(
            "-created_at"
        )

        data = [
            {
                "id": str(event.id),
                "event_type": event.event_type,
                "event_label": event.get_event_type_display(),
                "actor": event.actor_username,
                "changes": event.changes,
                "comment": event.comment,
                "created_at": event.created_at,
            }
            for event in events
        ]

        return Response(data, status=status.HTTP_200_OK)

