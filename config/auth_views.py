"""
TRAPRO Authentication API
=========================

Provides session-based authentication endpoints for the Next.js frontend.

Security:
- Django validates user credentials.
- CSRF protection is required for login and logout.
- Authentication uses Django's existing session framework.
- Passwords are never stored or returned by these endpoints.
"""

import json

from django.contrib.auth import authenticate, login, logout
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST


@ensure_csrf_cookie
@never_cache
@require_GET
def csrf_token_view(request):
    """
    Ensure that the browser receives a CSRF cookie before login.

    The token itself is maintained in the CSRF cookie. The frontend
    reads that cookie and sends its value in the X-CSRFToken header.
    """
    return JsonResponse({
        "detail": "CSRF cookie initialized."
    })


@csrf_protect
@never_cache
@require_POST
def login_view(request):
    """
    Authenticate a user and establish a Django session.

    Expected JSON:
        {
            "username": "username",
            "password": "password"
        }
    """

    # Reject requests that do not contain valid JSON.
    try:
        payload = json.loads(request.body or "{}")
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse(
            {"detail": "Invalid JSON request."},
            status=400,
        )

    # Extract credentials without logging or exposing passwords.
    username = payload.get("username")
    password = payload.get("password")

    if not isinstance(username, str) or not isinstance(password, str):
        return JsonResponse(
            {"detail": "Username and password are required."},
            status=400,
        )

    # Authenticate using Django's configured authentication backend.
    user = authenticate(
        request,
        username=username.strip(),
        password=password,
    )

    if user is None:
        return JsonResponse(
            {"detail": "Invalid username or password."},
            status=401,
        )

    # Establish the authenticated Django session.
    login(request, user)

    return JsonResponse({
        "authenticated": True,
        "user": {
            "id": user.pk,
            "username": user.get_username(),
            "is_staff": user.is_staff,
            "is_superuser": user.is_superuser,
        },
    })


@csrf_protect
@never_cache
@require_POST
def logout_view(request):
    """
    Terminate the current Django session.
    """

    logout(request)

    return JsonResponse({
        "authenticated": False,
        "detail": "Successfully logged out.",
    })


@never_cache
@require_GET
def current_user_view(request):
    """
    Return the identity and role of the currently authenticated user.
    """

    if not request.user.is_authenticated:
        return JsonResponse(
            {
                "authenticated": False,
                "detail": "Authentication required.",
            },
            status=401,
        )

    return JsonResponse({
        "authenticated": True,
        "user": {
            "id": request.user.pk,
            "username": request.user.get_username(),
            "is_staff": request.user.is_staff,
            "is_superuser": request.user.is_superuser,
        },
    })
