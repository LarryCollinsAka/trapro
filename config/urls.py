"""
TRAPRO Project URL Configuration
================================

Central URL routing for the TRAPRO backend API.
"""

from django.contrib import admin
from django.urls import include, path

from config.auth_views import (
    csrf_token_view,
    current_user_view,
    login_view,
    logout_view,
)


urlpatterns = [
    # Django administration.
    path("admin/", admin.site.urls),

    # Authentication and session management.
    path("api/v1/auth/csrf/", csrf_token_view, name="api-csrf"),
    path("api/v1/auth/login/", login_view, name="api-login"),
    path("api/v1/auth/logout/", logout_view, name="api-logout"),
    path("api/v1/auth/me/", current_user_view, name="api-current-user"),

    # Legal source management API.
    path(
        "api/v1/sources/",
        include("apps.legal_sources.urls"),
    ),

    # Document extraction API.
    path(
        "api/v1/extraction/",
        include("apps.extraction.urls"),
    ),

    # Bilingual legal terminology API.
    path(
        "api/v1/terminology/",
        include("apps.terminology.urls"),
    ),
]
