"""
TRAPRO Terminology API URLs
===========================

Routes for glossary records, independent workflow actions and audit history.
"""

from django.urls import path

from apps.terminology.views import (
    TerminologyApproveView,
    TerminologyAuditHistoryView,
    TerminologyEntryDetailView,
    TerminologyEntryListCreateView,
    TerminologyReviewView,
    TerminologySubmitView,
)


urlpatterns = [
    # Search, list and create terminology entries.
    path(
        "terms/",
        TerminologyEntryListCreateView.as_view(),
        name="terminology-list-create",
    ),

    # Retrieve and update an individual terminology entry.
    path(
        "terms/<uuid:pk>/",
        TerminologyEntryDetailView.as_view(),
        name="terminology-detail",
    ),

    # Submit a Draft or corrected entry for review.
    path(
        "terms/<uuid:pk>/submit/",
        TerminologySubmitView.as_view(),
        name="terminology-submit",
    ),

    # Complete a review or request changes.
    path(
        "terms/<uuid:pk>/review/",
        TerminologyReviewView.as_view(),
        name="terminology-review",
    ),

    # Approve an independently reviewed entry.
    path(
        "terms/<uuid:pk>/approve/",
        TerminologyApproveView.as_view(),
        name="terminology-approve",
    ),

    # Retrieve the audit history of an entry.
    path(
        "terms/<uuid:pk>/history/",
        TerminologyAuditHistoryView.as_view(),
        name="terminology-history",
    ),
]
