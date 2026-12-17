"""
TRAPRO Terminology API Permissions
===================================

Defines separate authorization rules for terminology review and approval.
"""

from rest_framework.permissions import BasePermission


class CanReviewTerminology(BasePermission):
    """Allow authorized reviewers and superusers to review entries."""

    message = "You do not have permission to review terminology entries."

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.has_perm(
                "terminology.review_terminologyentry"
            )
        )


class CanApproveTerminology(BasePermission):
    """Allow authorized approvers and superusers to approve entries."""

    message = "You do not have permission to approve terminology entries."

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.has_perm(
                "terminology.approve_terminologyentry"
            )
        )
