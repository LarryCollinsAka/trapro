"""
TRAPRO Terminology Workflow Tests
=================================

Tests terminology creation, editing, submission, independent review,
change requests, approval, ownership restrictions and audit history.

Django creates an isolated test database for these tests. The actual
development database and its existing glossary records are not modified.
"""

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.urls import reverse

from rest_framework import status
from rest_framework.test import APITestCase

from apps.legal_sources.models import SourceDocument
from apps.terminology.models import (
    TerminologyAuditEvent,
    TerminologyEntry,
)


User = get_user_model()


class TerminologyWorkflowTests(APITestCase):
    """Test the complete terminology review and approval lifecycle."""

    @classmethod
    def setUpTestData(cls):
        """Create test users, permissions and a temporary legal source."""

        # Create three distinct users for the workflow.
        cls.creator = User.objects.create_user(
            username="workflow_creator",
            password="TestPassword123!",
        )

        cls.reviewer = User.objects.create_user(
            username="workflow_reviewer",
            password="TestPassword123!",
        )

        cls.approver = User.objects.create_user(
            username="workflow_approver",
            password="TestPassword123!",
        )

        # Retrieve the custom permissions created by the terminology app.
        review_permission = Permission.objects.get(
            content_type__app_label="terminology",
            codename="review_terminologyentry",
        )

        approve_permission = Permission.objects.get(
            content_type__app_label="terminology",
            codename="approve_terminologyentry",
        )

        # Give the creator both permissions in order to test that
        # workflow independence is enforced even when permissions exist.
        cls.creator.user_permissions.add(
            review_permission,
            approve_permission,
        )

        # Give the reviewer both permissions so that we can test that
        # a reviewer cannot approve the same entry they reviewed.
        cls.reviewer.user_permissions.add(
            review_permission,
            approve_permission,
        )

        # The final approver receives the approval permission.
        cls.approver.user_permissions.add(approve_permission)

        # Create a temporary legal source owned by the creator.
        cls.source = SourceDocument.objects.create(
            title="TRAPRO Automated Workflow Test Source",
            original_filename="workflow_test_source.pdf",
            file_extension=".pdf",
            mime_type="application/pdf",
            file_size=1024,
            source_type=SourceDocument.SourceType.LEGISLATION,
            language=SourceDocument.Language.FRENCH,
            jurisdiction="Cameroon",
            citation="Automated workflow test source",
            uploaded_by=cls.creator,
        )

    def authenticate_as(self, user):
        """Authenticate the API test client as a specified user."""
        self.client.force_authenticate(user=user)

    def create_entry(self):
        """Create a terminology entry through the actual API endpoint."""

        self.authenticate_as(self.creator)

        response = self.client.post(
            reverse("terminology-list-create"),
            {
                "french_term": "Obligation de test",
                "grammatical_category": "Nom féminin",
                "source_document": str(self.source.id),
                "source_reference": "Article de test",
                "definition": "Définition initiale pour les tests.",
                "french_context": "Contexte français de test.",
                "english_context": "English context for testing.",
                "english_equivalent": "Test obligation",
                "synonyms": ["Obligation expérimentale"],
                "domain": "Private Law - Contract",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_201_CREATED,
            response.data,
        )

        return response.data["id"]

    def submit_entry(self, entry_id):
        """Submit an entry as its creator."""
        self.authenticate_as(self.creator)

        response = self.client.post(
            reverse("terminology-submit", kwargs={"pk": entry_id}),
            {},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
            response.data,
        )

        return response

    def test_creation_records_audit_event(self):
        """Creating an entry must generate a Created audit event."""

        entry_id = self.create_entry()

        entry = TerminologyEntry.objects.get(pk=entry_id)

        self.assertEqual(
            entry.review_status,
            TerminologyEntry.ReviewStatus.DRAFT,
        )

        self.assertEqual(entry.created_by, self.creator)

        event = TerminologyAuditEvent.objects.get(
            terminology_entry=entry,
            event_type=TerminologyAuditEvent.EventType.CREATED,
        )

        self.assertEqual(event.actor, self.creator)
        self.assertEqual(event.actor_username, self.creator.username)

    def test_creator_cannot_review_own_submission(self):
        """Even an authorized creator cannot review their own entry."""

        entry_id = self.create_entry()
        self.submit_entry(entry_id)

        self.authenticate_as(self.creator)

        response = self.client.post(
            reverse("terminology-review", kwargs={"pk": entry_id}),
            {
                "decision": "reviewed",
                "comment": "Attempted self-review.",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        entry = TerminologyEntry.objects.get(pk=entry_id)

        self.assertEqual(
            entry.review_status,
            TerminologyEntry.ReviewStatus.UNDER_REVIEW,
        )

    def test_reviewer_can_complete_independent_review(self):
        """An authorized independent reviewer can review an entry."""

        entry_id = self.create_entry()
        self.submit_entry(entry_id)

        self.authenticate_as(self.reviewer)

        response = self.client.post(
            reverse("terminology-review", kwargs={"pk": entry_id}),
            {
                "decision": "reviewed",
                "comment": "Terminology reviewed successfully.",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_200_OK,
            response.data,
        )

        entry = TerminologyEntry.objects.get(pk=entry_id)

        self.assertEqual(
            entry.review_status,
            TerminologyEntry.ReviewStatus.REVIEWED,
        )

        self.assertEqual(entry.reviewed_by, self.reviewer)
        self.assertIsNotNone(entry.reviewed_at)

    def test_reviewer_cannot_approve_same_entry(self):
        """A reviewer cannot approve the entry they have reviewed."""

        entry_id = self.create_entry()
        self.submit_entry(entry_id)

        self.authenticate_as(self.reviewer)

        review_response = self.client.post(
            reverse("terminology-review", kwargs={"pk": entry_id}),
            {
                "decision": "reviewed",
                "comment": "Review completed.",
            },
            format="json",
        )

        self.assertEqual(review_response.status_code, status.HTTP_200_OK)

        approval_response = self.client.post(
            reverse("terminology-approve", kwargs={"pk": entry_id}),
            {"comment": "Attempted self-approval."},
            format="json",
        )

        self.assertEqual(
            approval_response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        entry = TerminologyEntry.objects.get(pk=entry_id)

        self.assertEqual(
            entry.review_status,
            TerminologyEntry.ReviewStatus.REVIEWED,
        )

    def test_different_approver_can_approve_reviewed_entry(self):
        """A separate authorized approver can approve the entry."""

        entry_id = self.create_entry()
        self.submit_entry(entry_id)

        self.authenticate_as(self.reviewer)

        review_response = self.client.post(
            reverse("terminology-review", kwargs={"pk": entry_id}),
            {
                "decision": "reviewed",
                "comment": "Independent review completed.",
            },
            format="json",
        )

        self.assertEqual(review_response.status_code, status.HTTP_200_OK)

        self.authenticate_as(self.approver)

        approval_response = self.client.post(
            reverse("terminology-approve", kwargs={"pk": entry_id}),
            {"comment": "Final approval granted."},
            format="json",
        )

        self.assertEqual(
            approval_response.status_code,
            status.HTTP_200_OK,
            approval_response.data,
        )

        entry = TerminologyEntry.objects.get(pk=entry_id)

        self.assertEqual(
            entry.review_status,
            TerminologyEntry.ReviewStatus.APPROVED,
        )

        self.assertEqual(entry.approved_by, self.approver)
        self.assertIsNotNone(entry.approved_at)

    def test_creator_cannot_approve_own_submission(self):
        """The creator cannot approve their own submitted entry."""

        entry_id = self.create_entry()
        self.submit_entry(entry_id)

        self.authenticate_as(self.reviewer)

        review_response = self.client.post(
            reverse("terminology-review", kwargs={"pk": entry_id}),
            {
                "decision": "reviewed",
                "comment": "Review completed.",
            },
            format="json",
        )

        self.assertEqual(review_response.status_code, status.HTTP_200_OK)

        self.authenticate_as(self.creator)

        response = self.client.post(
            reverse("terminology-approve", kwargs={"pk": entry_id}),
            {},
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_changes_requested_requires_comment(self):
        """A reviewer must explain why corrections are required."""

        entry_id = self.create_entry()
        self.submit_entry(entry_id)

        self.authenticate_as(self.reviewer)

        response = self.client.post(
            reverse("terminology-review", kwargs={"pk": entry_id}),
            {
                "decision": "changes_requested",
                "comment": "",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        entry = TerminologyEntry.objects.get(pk=entry_id)

        self.assertEqual(
            entry.review_status,
            TerminologyEntry.ReviewStatus.UNDER_REVIEW,
        )

    def test_creator_can_edit_and_resubmit_after_changes_requested(self):
        """Corrections and resubmission must start a new review cycle."""

        entry_id = self.create_entry()
        self.submit_entry(entry_id)

        self.authenticate_as(self.reviewer)

        review_response = self.client.post(
            reverse("terminology-review", kwargs={"pk": entry_id}),
            {
                "decision": "changes_requested",
                "comment": "Please clarify the legal definition.",
            },
            format="json",
        )

        self.assertEqual(
            review_response.status_code,
            status.HTTP_200_OK,
            review_response.data,
        )

        entry = TerminologyEntry.objects.get(pk=entry_id)

        self.assertEqual(
            entry.review_status,
            TerminologyEntry.ReviewStatus.CHANGES_REQUESTED,
        )

        # The creator makes the requested correction.
        self.authenticate_as(self.creator)

        edit_response = self.client.patch(
            reverse("terminology-detail", kwargs={"pk": entry_id}),
            {
                "definition": "Corrected legal definition for testing."
            },
            format="json",
        )

        self.assertEqual(
            edit_response.status_code,
            status.HTTP_200_OK,
            edit_response.data,
        )

        # The creator resubmits the corrected entry.
        submit_response = self.client.post(
            reverse("terminology-submit", kwargs={"pk": entry_id}),
            {},
            format="json",
        )

        self.assertEqual(
            submit_response.status_code,
            status.HTTP_200_OK,
            submit_response.data,
        )

        entry.refresh_from_db()

        self.assertEqual(
            entry.review_status,
            TerminologyEntry.ReviewStatus.UNDER_REVIEW,
        )

        self.assertEqual(entry.definition, "Corrected legal definition for testing.")

        # The new review cycle must clear the previous reviewer metadata.
        self.assertIsNone(entry.reviewed_by)
        self.assertIsNone(entry.reviewed_at)

    def test_approved_entry_cannot_be_edited(self):
        """Ordinary CRUD cannot modify an approved entry."""

        entry_id = self.create_entry()
        self.submit_entry(entry_id)

        self.authenticate_as(self.reviewer)

        review_response = self.client.post(
            reverse("terminology-review", kwargs={"pk": entry_id}),
            {
                "decision": "reviewed",
                "comment": "Review completed.",
            },
            format="json",
        )

        self.assertEqual(review_response.status_code, status.HTTP_200_OK)

        self.authenticate_as(self.approver)

        approval_response = self.client.post(
            reverse("terminology-approve", kwargs={"pk": entry_id}),
            {},
            format="json",
        )

        self.assertEqual(
            approval_response.status_code,
            status.HTTP_200_OK,
        )

        self.authenticate_as(self.creator)

        edit_response = self.client.patch(
            reverse("terminology-detail", kwargs={"pk": entry_id}),
            {
                "definition": "This modification must be rejected."
            },
            format="json",
        )

        self.assertEqual(
            edit_response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        entry = TerminologyEntry.objects.get(pk=entry_id)

        self.assertEqual(
            entry.definition,
            "Définition initiale pour les tests.",
        )

    def test_audit_history_records_workflow(self):
        """The audit endpoint must expose all completed workflow events."""

        entry_id = self.create_entry()
        self.submit_entry(entry_id)

        self.authenticate_as(self.reviewer)

        review_response = self.client.post(
            reverse("terminology-review", kwargs={"pk": entry_id}),
            {
                "decision": "reviewed",
                "comment": "Independent review completed.",
            },
            format="json",
        )

        self.assertEqual(review_response.status_code, status.HTTP_200_OK)

        self.authenticate_as(self.approver)

        approval_response = self.client.post(
            reverse("terminology-approve", kwargs={"pk": entry_id}),
            {"comment": "Approved for publication."},
            format="json",
        )

        self.assertEqual(
            approval_response.status_code,
            status.HTTP_200_OK,
        )

        history_response = self.client.get(
            reverse("terminology-history", kwargs={"pk": entry_id})
        )

        self.assertEqual(
            history_response.status_code,
            status.HTTP_200_OK,
        )

        event_types = {
            event["event_type"]
            for event in history_response.data
        }

        self.assertEqual(
            event_types,
            {
                "created",
                "submitted",
                "reviewed",
                "approved",
            },
        )

        self.assertEqual(len(history_response.data), 4)

    def test_unrelated_user_cannot_access_an_entry(self):
        """Users cannot access terminology from another user's source."""

        entry_id = self.create_entry()

        outsider = User.objects.create_user(
            username="workflow_outsider",
            password="TestPassword123!",
        )

        self.authenticate_as(outsider)

        response = self.client.get(
            reverse("terminology-detail", kwargs={"pk": entry_id})
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_create_rejects_workflow_field_tampering(self):
        """Creation must reject client-supplied workflow metadata."""

        self.authenticate_as(self.creator)

        response = self.client.post(
            reverse("terminology-list-create"),
            {
                "french_term": "Terme de sécurité",
                "grammatical_category": "Nom masculin",
                "source_document": str(self.source.id),
                "source_reference": "Article de sécurité",
                "definition": "Définition utilisée pour le test.",
                "french_context": "Contexte français.",
                "english_context": "English context.",
                "english_equivalent": "Security term",
                "synonyms": [],
                "domain": "Private Law - Contract",
                "review_status": "approved",
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
            response.data,
        )

        # No terminology entry should have been created.
        self.assertFalse(
            TerminologyEntry.objects.filter(
                french_term="Terme de sécurité"
            ).exists()
        )

    def test_update_rejects_workflow_field_tampering(self):
        """Ordinary updates must reject attempts to change workflow data."""

        entry_id = self.create_entry()

        self.authenticate_as(self.creator)

        response = self.client.patch(
            reverse("terminology-detail", kwargs={"pk": entry_id}),
            {
                "review_status": "approved",
                "approved_by": self.approver.pk,
            },
            format="json",
        )

        self.assertEqual(
            response.status_code,
            status.HTTP_400_BAD_REQUEST,
            response.data,
        )

        # The entry must remain a draft without approval metadata.
        entry = TerminologyEntry.objects.get(pk=entry_id)

        self.assertEqual(
            entry.review_status,
            TerminologyEntry.ReviewStatus.DRAFT,
        )

        self.assertIsNone(entry.approved_by)
        self.assertIsNone(entry.approved_at)

        # The rejected request must not create an update audit event.
        self.assertFalse(
            TerminologyAuditEvent.objects.filter(
                terminology_entry=entry,
                event_type=TerminologyAuditEvent.EventType.UPDATED,
            ).exists()
        )
