"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

// Describe the authenticated user returned by Django.
interface AuthenticatedUser {
  id: number;
  username: string;
  is_staff: boolean;
  is_superuser: boolean;
}

// Describe the current-user API response.
interface CurrentUserResponse {
  authenticated: boolean;
  user: AuthenticatedUser;
}

// Define the main workspace navigation destinations.
const navigationItems = [
  {
    label: "Dashboard",
    href: "/",
    symbol: "▦",
  },
  {
    label: "Terminology",
    href: "/terminology",
    symbol: "⚖",
  },
  {
    label: "Legal Sources",
    href: "/sources",
    symbol: "▤",
  },
  {
    label: "Extraction",
    href: "/extraction",
    symbol: "⇧",
  },
];

// Read Django's CSRF token from the browser cookie.
function getCsrfToken(): string {
  const cookie = document.cookie
    .split("; ")
    .find((item) => item.startsWith("csrftoken="));

  return cookie ? decodeURIComponent(cookie.split("=")[1]) : "";
}

// Render the shared workspace layout around authenticated pages.
export default function WorkspaceShell({
  children,
  title,
  description,
}: {
  children: React.ReactNode;
  title: string;
  description?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();

  // Store the authenticated user and page loading state.
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  // Verify the Django session before showing the workspace.
  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const response = await fetch("/api/v1/auth/me", {
          credentials: "same-origin",
          cache: "no-store",
        });

        if (response.status === 401) {
          router.replace("/login");
          return;
        }

        if (!response.ok) {
          throw new Error("Unable to verify your TRAPRO account.");
        }

        const result: CurrentUserResponse = await response.json();

        if (!result.authenticated) {
          router.replace("/login");
          return;
        }

        if (active) {
          setUser(result.user);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to verify your account.",
          );
        }
      } finally {
        if (active) {
          setCheckingSession(false);
        }
      }
    }

    verifySession();

    // Prevent state updates if the component unmounts.
    return () => {
      active = false;
    };
  }, [router]);

  // Sign out using Django's session authentication.
  async function handleLogout() {
    setLoggingOut(true);
    setError("");

    try {
      // Initialize the CSRF cookie before the logout request.
      const csrfResponse = await fetch("/api/v1/auth/csrf", {
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!csrfResponse.ok) {
        throw new Error("Could not initialize secure logout.");
      }

      // Submit the logout request with Django's CSRF token.
      const response = await fetch("/api/v1/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "X-CSRFToken": getCsrfToken(),
        },
      });

      if (!response.ok) {
        throw new Error("Logout failed. Please try again.");
      }

      // Return to the login page after successful logout.
      router.replace("/login");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Logout failed.",
      );
      setLoggingOut(false);
    }
  }

  // Display a loading screen while Django verifies the session.
  if (checkingSession) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f5f7fb]">
        <p className="text-sm text-slate-500">
          Verifying your TRAPRO workspace...
        </p>
      </main>
    );
  }

  // Do not display protected workspace content without a verified user.
  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f5f7fb] p-6">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center">
          <h1 className="text-lg font-semibold text-[#172033]">
            Workspace unavailable
          </h1>
          <p className="mt-3 text-sm text-slate-500">
            {error || "Your session could not be verified."}
          </p>
          <button
            onClick={() => router.replace("/login")}
            className="mt-5 rounded-lg bg-[#356df3] px-4 py-2 text-sm font-medium text-white"
          >
            Return to sign in
          </button>
        </div>
      </main>
    );
  }

  // Render the shared sidebar, header, and page content.
  return (
    <main className="min-h-screen bg-[#f5f7fb] text-[#172033]">
      <div className="flex min-h-screen">
        {/* Primary application navigation. */}
        <aside className="hidden w-64 shrink-0 flex-col bg-[#101c35] text-white lg:flex">
          <div className="border-b border-white/10 px-6 py-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#356df3] text-xl font-bold">
                T
              </div>

              <div>
                <p className="text-lg font-semibold">TRAPRO</p>
                <p className="text-[10px] tracking-widest text-blue-200">
                  LEGAL KNOWLEDGE
                </p>
              </div>
            </div>
          </div>

          <div className="px-4 py-6">
            <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Workspace
            </p>

            <nav className="space-y-1">
              {navigationItems.map((item) => {
                // Highlight the exact active route.
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname === item.href ||
                      pathname.startsWith(`${item.href}/`);

                return (
                  <a
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm transition ${
                      active
                        ? "bg-[#263e65] font-medium text-white"
                        : "text-slate-300 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <span className="w-5 text-center">{item.symbol}</span>
                    {item.label}
                  </a>
                );
              })}
            </nav>
          </div>

          {/* Display the active jurisdiction and platform identity. */}
          <div className="mt-auto border-t border-white/10 p-5">
            <p className="text-xs text-slate-400">Jurisdiction</p>
            <p className="mt-1 text-sm font-medium">Cameroon</p>
            <p className="mt-4 text-[10px] text-slate-500">
              TRAPRO Legal Knowledge Platform
            </p>
          </div>
        </aside>

        {/* Main application workspace. */}
        <section className="min-w-0 flex-1">
          {/* Shared page header. */}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 md:px-8">
            <div>
              <p className="text-xs text-slate-500">
                Legal Knowledge Platform / Workspace
              </p>

              <h1 className="mt-1 text-xl font-semibold">{title}</h1>

              {description && (
                <p className="mt-1 text-xs text-slate-500">
                  {description}
                </p>
              )}
            </div>

            <div className="flex items-center gap-4">
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold">{user.username}</p>
                <p className="text-xs text-slate-500">
                  {user.is_superuser
                    ? "Administrator"
                    : user.is_staff
                      ? "Staff"
                      : "User"}
                </p>
              </div>

              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#edf3ff] font-semibold text-[#356df3]">
                {user.username.charAt(0).toUpperCase()}
              </div>

              <button
                onClick={handleLogout}
                disabled={loggingOut}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                {loggingOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          </header>

          {/* Display any shared authentication or logout error. */}
          {error && (
            <div
              role="alert"
              className="mx-5 mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 md:mx-8"
            >
              {error}
            </div>
          )}

          {/* Render the selected page. */}
          <div className="mx-auto max-w-[1600px] p-5 md:p-8">
            {children}

            <footer className="mt-10 pb-4 text-center text-xs text-slate-400">
              TRAPRO · Legal Knowledge Platform · Cameroon
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}
