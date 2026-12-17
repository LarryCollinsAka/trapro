"""
TRAPRO Legal Source API Views
=============================

This module exposes authenticated endpoints for uploading, listing,
and retrieving original legal and academic source documents.

File ingestion remains delegated to the dedicated ingestion service.
"""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Q

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.legal_sources.models import SourceDocument
from apps.legal_sources.serializers import (
    SourceDocumentSerializer,
    SourceDocumentUploadSerializer,
)
from apps.legal_sources.services.ingestion import create_source_document


class SourceDocumentQuerysetMixin:
    """
    Provide a user-scoped source queryset.

    Ordinary authenticated users can access only their own uploads.
    Staff users and superusers can access the complete source library.
    """

    def get_queryset(self):
        """Return source documents visible to the current user."""
        queryset = SourceDocument.objects.select_related("uploaded_by")

        if self.request.user.is_staff or self.request.user.is_superuser:
            return queryset

        return queryset.filter(uploaded_by=self.request.user)


class SourceDocumentUploadView(APIView):
    """Accept and ingest a legal or academic source document."""

    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, *args, **kwargs):
        """Validate and ingest an uploaded source document."""
        serializer = SourceDocumentUploadSerializer(data=request.data)

        if not serializer.is_valid():
            return Response(
                {"errors": serializer.errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        validated_data = serializer.validated_data

        try:
            # Delegate file validation, hashing, duplicate detection,
            # metadata creation, and storage to the ingestion service.
            source_document = create_source_document(
                uploaded_file=validated_data["original_file"],
                title=validated_data["title"],
                source_type=validated_data["source_type"],
                language=validated_data["language"],
                jurisdiction=validated_data["jurisdiction"],
                citation=validated_data["citation"],
                description=validated_data["description"],
                uploaded_by=request.user,
                allow_duplicate=validated_data["allow_duplicate"],
            )

        except DjangoValidationError as exc:
            # Convert Django validation errors into REST API responses.
            if hasattr(exc, "message_dict"):
                errors = exc.message_dict
            else:
                errors = {"detail": exc.messages}

            return Response(
                {"errors": errors},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Return the newly created source using the shared serializer.
        source_data = SourceDocumentSerializer(
            source_document,
            context={"request": request},
        ).data

        return Response(
            {
                "message": "Legal source document uploaded successfully.",
                "source": source_data,
            },
            status=status.HTTP_201_CREATED,
        )


class SourceDocumentListView(
    SourceDocumentQuerysetMixin,
    APIView,
):
    """List and filter legal sources visible to the authenticated user."""

    permission_classes = [IsAuthenticated]

    def get(self, request, *args, **kwargs):
        """Return source records with optional search and classification filters."""
        queryset = self.get_queryset()

        # Search across the source's title and identifying metadata.
        search = request.query_params.get("search", "").strip()

        if search:
            queryset = queryset.filter(
                Q(title__icontains=search)
                | Q(original_filename__icontains=search)
                | Q(citation__icontains=search)
                | Q(jurisdiction__icontains=search)
                | Q(description__icontains=search)
                | Q(sha256_checksum__icontains=search)
            )

        # Apply exact source classification filters when provided.
        source_type = request.query_params.get("source_type", "").strip()
        language = request.query_params.get("language", "").strip()
        jurisdiction = request.query_params.get("jurisdiction", "").strip()

        if source_type:
            queryset = queryset.filter(source_type=source_type)

        if language:
            queryset = queryset.filter(language=language)

        if jurisdiction:
            queryset = queryset.filter(
                jurisdiction__icontains=jurisdiction
            )

        # Preserve the model's newest-first default ordering.
        queryset = queryset.order_by("-uploaded_at")

        # Return a consistent collection response.
        serializer = SourceDocumentSerializer(
            queryset,
            many=True,
            context={"request": request},
        )

        return Response(
            {
                "count": queryset.count(),
                "results": serializer.data,
            },
            status=status.HTTP_200_OK,
        )


class SourceDocumentDetailView(
    SourceDocumentQuerysetMixin,
    APIView,
):
    """Retrieve one source document visible to the authenticated user."""

    permission_classes = [IsAuthenticated]

    def get(self, request, source_id, *args, **kwargs):
        """Return complete metadata for a single source document."""
        source_document = self.get_queryset().filter(
            id=source_id
        ).first()

        if source_document is None:
            return Response(
                {"detail": "Source document not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = SourceDocumentSerializer(
            source_document,
            context={"request": request},
        )

        return Response(
            serializer.data,
            status=status.HTTP_200_OK,
        )
