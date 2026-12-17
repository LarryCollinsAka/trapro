/**
 * TRAPRO Django API Proxy
 * =======================
 *
 * Forwards browser-facing API requests to the Django backend.
 *
 * Public API:
 *   /api/v1/*
 *
 * Internal backend:
 *   DJANGO_API_BASE_URL/api/v1/*
 *
 * Security:
 * - Django remains the authentication authority.
 * - Session cookies are forwarded to Django.
 * - CSRF tokens are forwarded for protected requests.
 * - Django Set-Cookie headers are returned to the browser.
 * - Backend credentials and URLs are not exposed to client code.
 */

import type { NextRequest } from "next/server";

// Supported HTTP methods.
type RouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

async function proxyRequest(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  // Read the requested API path.
  const { path } = await context.params;

  // Read the backend URL from the server environment.
  const backendBaseUrl = process.env.DJANGO_API_BASE_URL;

  if (!backendBaseUrl) {
    return Response.json(
      { detail: "Backend API configuration is missing." },
      { status: 500 },
    );
  }

  // Encode individual path segments to prevent malformed URLs.
  const encodedPath = path
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  // Preserve query parameters and always use Django's trailing-slash convention.
  const incomingUrl = new URL(request.url);
  const queryString = incomingUrl.search;

  // Django API endpoints are configured with trailing slashes.
  const backendUrl = `${backendBaseUrl}/api/v1/${encodedPath}/${queryString}`;

  // Forward only the headers needed by the Django API.
  const forwardedHeaders = new Headers();

  const accept = request.headers.get("accept");
  const contentType = request.headers.get("content-type");
  const cookie = request.headers.get("cookie");
  const csrfToken = request.headers.get("x-csrftoken");

  if (accept) forwardedHeaders.set("Accept", accept);
  if (contentType) forwardedHeaders.set("Content-Type", contentType);
  if (cookie) forwardedHeaders.set("Cookie", cookie);
  if (csrfToken) forwardedHeaders.set("X-CSRFToken", csrfToken);

  // Read request bodies only for methods that can carry one.
  const method = request.method.toUpperCase();
  const hasBody = !["GET", "HEAD"].includes(method);

  const requestBody = hasBody ? await request.arrayBuffer() : undefined;

  try {
    // Forward the request to Django.
    // Browser Origin and Referer headers are deliberately not forwarded.
    const backendResponse = await fetch(backendUrl, {
      method,
      headers: forwardedHeaders,
      body: requestBody,
      cache: "no-store",
      redirect: "manual",
    });

    // Construct a safe response header collection.
    const responseHeaders = new Headers();

    for (const headerName of [
      "content-type",
      "content-disposition",
      "cache-control",
      "retry-after",
    ]) {
      const value = backendResponse.headers.get(headerName);

      if (value) {
        responseHeaders.set(headerName, value);
      }
    }

    // Preserve every Set-Cookie header separately.
    const responseCookies = backendResponse.headers.getSetCookie();

    for (const cookieHeader of responseCookies) {
      responseHeaders.append("Set-Cookie", cookieHeader);
    }

    // Do not attach a response body to bodyless status codes.
    const responseHasNoBody = [204, 205, 304].includes(backendResponse.status);

    return new Response(responseHasNoBody ? null : backendResponse.body, {
      status: backendResponse.status,
      headers: responseHeaders,
    });
  } catch {
    // Avoid exposing internal server or network details.
    return Response.json(
      { detail: "The Django backend is currently unavailable." },
      { status: 502 },
    );
  }
}

// Forward supported HTTP methods to Django.
export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
