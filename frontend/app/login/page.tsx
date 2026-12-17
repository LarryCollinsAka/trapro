"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

// Read Django's CSRF cookie from the browser.
function getCsrfToken(): string {
  const cookie = document.cookie
    .split("; ")
    .find((item) => item.startsWith("csrftoken="));

  return cookie ? decodeURIComponent(cookie.split("=")[1]) : "";
}

export default function LoginPage() {
  const router = useRouter();

  // Form state.
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [error, setError] = useState("");

  // Check whether the user already has an authenticated Django session.
  useEffect(() => {
    async function checkSession() {
      try {
        const response = await fetch("/api/v1/auth/me", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (response.ok) {
          router.replace("/");
          router.refresh();
          return;
        }
      } catch {
        setError("Unable to contact the authentication service.");
      } finally {
        setCheckingSession(false);
      }
    }

    checkSession();
  }, [router]);

  // Authenticate using Django's session-based login endpoint.
  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      // Initialize the CSRF cookie before submitting credentials.
      const csrfResponse = await fetch("/api/v1/auth/csrf", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!csrfResponse.ok) {
        throw new Error("Could not initialize secure login.");
      }

      const csrfToken = getCsrfToken();

      if (!csrfToken) {
        throw new Error("Security token unavailable. Please refresh the page.");
      }

      // Send credentials to Django. Passwords are never stored in the browser.
      const loginResponse = await fetch("/api/v1/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-CSRFToken": csrfToken,
        },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      const result = await loginResponse.json();

      if (!loginResponse.ok) {
        throw new Error(
          result.detail || "Login failed. Check your username and password.",
        );
      }

      // Clear the password from the form and enter the application.
      setPassword("");
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected authentication error occurred.",
      );
    } finally {
      setLoading(false);
    }
  }

  if (checkingSession) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f5f7fb]">
        <p className="text-sm text-slate-500">
          Checking your TRAPRO session...
        </p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen bg-[#f5f7fb]">
      {/* Brand panel */}
      <section className="relative hidden w-1/2 flex-col justify-between overflow-hidden bg-[#101c35] p-12 text-white lg:flex">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full border border-white/10" />
        <div className="absolute -bottom-40 -left-32 h-[30rem] w-[30rem] rounded-full border border-white/10" />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#356df3] text-xl font-bold">
              T
            </div>
            <span className="text-xl font-semibold tracking-wide">TRAPRO</span>
          </div>
          <p className="mt-2 text-xs tracking-[0.2em] text-blue-200">
            LEGAL KNOWLEDGE PLATFORM
          </p>
        </div>

        <div className="relative z-10 max-w-xl">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.18em] text-blue-300">
            Legal knowledge. Connected.
          </p>
          <h1 className="text-4xl font-semibold leading-tight xl:text-5xl">
            Making legal terminology accessible, structured and meaningful.
          </h1>
          <p className="mt-6 max-w-lg text-base leading-8 text-slate-300">
            A multilingual legal knowledge environment built to organize,
            interpret and connect legal terminology, sources and concepts,
            beginning with Cameroon.
          </p>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-400">
          <span>TRAPRO Legal Knowledge Platform</span>
          <span>Cameroon · Africa</span>
        </div>
      </section>

      {/* Login panel */}
      <section className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#101c35] text-xl font-bold text-white">
                T
              </div>
              <span className="text-xl font-semibold text-[#101c35]">
                TRAPRO
              </span>
            </div>
            <p className="mt-2 text-xs tracking-widest text-slate-500">
              LEGAL KNOWLEDGE PLATFORM
            </p>
          </div>

          <div className="mb-8">
            <p className="mb-3 text-sm font-semibold text-[#356df3]">
              WELCOME BACK
            </p>
            <h2 className="text-3xl font-semibold tracking-tight text-[#172033]">
              Sign in to TRAPRO
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-500">
              Enter your account credentials to access your legal knowledge
              workspace.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label
                htmlFor="username"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="Enter your username"
                className="h-12 w-full rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-[#356df3] focus:ring-4 focus:ring-blue-100"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                className="h-12 w-full rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-[#356df3] focus:ring-4 focus:ring-blue-100"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !username.trim() || !password}
              className="flex h-12 w-full items-center justify-center rounded-lg bg-[#356df3] px-4 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Authenticating..." : "Sign in"}
            </button>
          </form>

          <div className="mt-8 border-t border-slate-200 pt-6">
            <p className="text-center text-xs leading-6 text-slate-500">
              Secure access managed by the TRAPRO authentication service. Your
              session is protected by Django.
            </p>
          </div>

          <p className="mt-8 text-center text-xs text-slate-400">
            © 2026 TRAPRO. Legal Knowledge Platform.
          </p>
        </div>
      </section>
    </main>
  );
}
