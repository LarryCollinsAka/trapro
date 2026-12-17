"""
TRAPRO Terminology Application Configuration
=============================================
"""

from django.apps import AppConfig


class TerminologyConfig(AppConfig):
    """Configure the terminology application."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.terminology"
