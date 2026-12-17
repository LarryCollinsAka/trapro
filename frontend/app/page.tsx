"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/app-shell";

interface TerminologyEntry {
    id: string;
    french_term: string;
    grammatical_category: string;
    source_document_title: string;
    source_document_reference: string;
    source_reference: string;
    definition: string;
    french_context: string;
    english_context: string;
    english_equivalent: string;
    synonyms: string[];
    domain: string;
    review_status: string;
    created_at: string;
    updated_at?: string;
}

interface AuthenticatedUser {
    id: number;
    username: string;
    is_staff: boolean;
    is_superuser: boolean;
}

interface CurrentUserResponse {
    authenticated: boolean;
    user: AuthenticatedUser;
}

function getCsrfToken(): string {
    const cookie = document.cookie
        .split("; ")
        .find((item) => item.startsWith("csrftoken="));

    return cookie ? decodeURIComponent(cookie.split("=")[1]) : "";
}

function normalizeDomain(domain: string): string {
    return domain.replace(/[\u2013\u2014]/g, "-").toLowerCase();
}

function formatDate(value: string): string {
    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "Not available";

    return new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
    }).format(date);
}

function statusLabel(status: string): string {
    const labels: Record<string, string> = {
        draft: "Draft",
        under_review: "Under Review",
        changes_requested: "Changes Requested",
        reviewed: "Reviewed",
        approved: "Approved",
    };

    return labels[status] || status.replaceAll("_", " ");
}

function statusStyle(status: string): string {
    const styles: Record<string, string> = {
        draft: "bg-slate-100 text-slate-600",
        under_review: "bg-amber-50 text-amber-700",
        changes_requested: "bg-red-50 text-red-700",
        reviewed: "bg-blue-50 text-blue-700",
        approved: "bg-emerald-50 text-emerald-700",
    };

    return styles[status] || "bg-slate-100 text-slate-600";
}

export default function DashboardPage() {
    const router = useRouter();

    const [user, setUser] = useState<AuthenticatedUser | null>(null);
    const [entries, setEntries] = useState<TerminologyEntry[]>([]);
    const [selectedEntry, setSelectedEntry] =
        useState<TerminologyEntry | null>(null);

    const [search, setSearch] = useState("");
    const [domainFilter, setDomainFilter] = useState("all");
    const [statusFilter, setStatusFilter] = useState("all");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [loggingOut, setLoggingOut] = useState(false);

    // Retrieves the authenticated user and terminology records from Django.
    const loadDashboard = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const userResponse = await fetch("/api/v1/auth/me", {
                credentials: "same-origin",
                cache: "no-store",
            });

            if (userResponse.status === 401) {
                router.replace("/login");
                return;
            }

            if (!userResponse.ok) {
                throw new Error("Unable to verify your TRAPRO account.");
            }

            const userData: CurrentUserResponse = await userResponse.json();

            if (!userData.authenticated) {
                router.replace("/login");
                return;
            }

            setUser(userData.user);

            const termsResponse = await fetch(
                "/api/v1/terminology/terms/",
                {
                    credentials: "same-origin",
                    cache: "no-store",
                }
            );

            if (termsResponse.status === 401) {
                router.replace("/login");
                return;
            }

            if (!termsResponse.ok) {
                throw new Error("Unable to retrieve legal terminology.");
            }

            const termsData: TerminologyEntry[] | {
                results: TerminologyEntry[];
            } = await termsResponse.json();

            // Supports both normal DRF arrays and paginated responses.
            const records = Array.isArray(termsData)
                ? termsData
                : termsData.results;

            setEntries(records);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "An unexpected dashboard error occurred."
            );
        } finally {
            setLoading(false);
        }
    }, [router]);

    useEffect(() => {
        void loadDashboard();
    }, [loadDashboard]);

    // Calculates live dashboard statistics from the returned records.
    const statistics = useMemo(() => ({
        total: entries.length,
        contract: entries.filter((entry) =>
            normalizeDomain(entry.domain).includes("contract")
        ).length,
        liability: entries.filter((entry) =>
            normalizeDomain(entry.domain).includes("civil liability")
        ).length,
        draft: entries.filter(
            (entry) => entry.review_status === "draft"
        ).length,
        underReview: entries.filter(
            (entry) => entry.review_status === "under_review"
        ).length,
        changesRequested: entries.filter(
            (entry) => entry.review_status === "changes_requested"
        ).length,
        reviewed: entries.filter(
            (entry) => entry.review_status === "reviewed"
        ).length,
        approved: entries.filter(
            (entry) => entry.review_status === "approved"
        ).length,
    }), [entries]);

    // Applies search, legal-domain and workflow-status filters.
    const filteredEntries = useMemo(() => {
        const query = search.trim().toLowerCase();

        return entries.filter((entry) => {
            const searchableContent = [
                entry.french_term,
                entry.english_equivalent,
                entry.definition,
                entry.french_context,
                entry.english_context,
                entry.source_reference,
                ...(entry.synonyms || []),
            ].join(" ").toLowerCase();

            const matchesSearch =
                !query || searchableContent.includes(query);

            const matchesDomain =
                domainFilter === "all" ||
                normalizeDomain(entry.domain).includes(
                    domainFilter.toLowerCase()
                );

            const matchesStatus =
                statusFilter === "all" ||
                entry.review_status === statusFilter;

            return matchesSearch && matchesDomain && matchesStatus;
        });
    }, [entries, search, domainFilter, statusFilter]);

    // Ends the Django session using the existing CSRF-protected logout endpoint.
    async function handleLogout() {
        setLoggingOut(true);
        setError("");

        try {
            const csrfResponse = await fetch("/api/v1/auth/csrf", {
                credentials: "same-origin",
                cache: "no-store",
            });

            if (!csrfResponse.ok) {
                throw new Error("Could not initialize secure logout.");
            }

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

            router.replace("/login");
            router.refresh();
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Logout failed."
            );
            setLoggingOut(false);
        }
    }

    const roleLabel = user?.is_superuser
        ? "Administrator"
        : user?.is_staff
            ? "Staff"
            : "User";

    if (loading) {
        return (
            <main className="flex min-h-screen items-center justify-center bg-[#f5f7fb]">
                <div className="text-center">
                    <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#dbe5ff] border-t-[#356df3]" />
                    <p className="mt-4 text-sm text-slate-500">
                        Loading your TRAPRO workspace...
                    </p>
                </div>
            </main>
        );
    }

    return (
        <AppShell
            title="Dashboard"
            description="Your legal knowledge platform overview."
            userLabel={user?.username || "User"}
            roleLabel={roleLabel}
            onLogout={handleLogout}
            loggingOut={loggingOut}
        >
            <div className="space-y-7">
                <section className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#356df3]">
                            Overview
                        </p>
                        <h2 className="mt-2 text-2xl font-semibold text-[#172033]">
                            Welcome back, {user?.username}.
                        </h2>
                        <p className="mt-2 text-sm text-[#778196]">
                            Here is the current state of your legal terminology knowledge base.
                        </p>
                    </div>

                    <button
                        onClick={() => void loadDashboard()}
                        className="rounded-lg border border-[#e1e5ed] bg-white px-4 py-2.5 text-sm font-semibold text-[#536078] hover:bg-slate-50"
                    >
                        Refresh dashboard
                    </button>
                </section>

                {error && (
                    <div
                        role="alert"
                        className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
                    >
                        {error}
                        <button
                            onClick={() => void loadDashboard()}
                            className="ml-3 font-semibold underline"
                        >
                            Retry
                        </button>
                    </div>
                )}

                {/* Primary live statistics. */}
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                        {
                            label: "Total terminology",
                            value: statistics.total,
                            note: "Records in the knowledge base",
                            accent: "text-[#172033]",
                        },
                        {
                            label: "Contract",
                            value: statistics.contract,
                            note: "Contract terminology",
                            accent: "text-[#356df3]",
                        },
                        {
                            label: "Civil Liability",
                            value: statistics.liability,
                            note: "Civil liability terminology",
                            accent: "text-violet-600",
                        },
                        {
                            label: "Draft records",
                            value: statistics.draft,
                            note: "Awaiting submission",
                            accent: "text-amber-600",
                        },
                    ].map((item) => (
                        <article
                            key={item.label}
                            className="rounded-xl border border-[#e7eaf0] bg-white p-5 shadow-sm"
                        >
                            <p className="text-sm text-[#778196]">{item.label}</p>
                            <p className={`mt-3 text-3xl font-bold tabular-nums ${item.accent}`}>
                                {item.value}
                            </p>
                            <p className="mt-2 text-xs text-[#9aa3b3]">{item.note}</p>
                        </article>
                    ))}
                </section>

                {/* Complete five-state workflow summary. */}
                <section className="rounded-xl border border-[#e7eaf0] bg-white p-5 shadow-sm md:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h3 className="font-semibold text-[#172033]">
                                Terminology review progress
                            </h3>
                            <p className="mt-1 text-xs text-[#778196]">
                                Distribution across the editorial workflow.
                            </p>
                        </div>
                        <span className="text-xs text-[#778196]">
                            {statistics.total} total records
                        </span>
                    </div>

                    <div className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-3 xl:grid-cols-5">
                        {[
                            { label: "Draft", value: statistics.draft, color: "bg-slate-400" },
                            { label: "Under Review", value: statistics.underReview, color: "bg-amber-400" },
                            { label: "Changes Requested", value: statistics.changesRequested, color: "bg-red-400" },
                            { label: "Reviewed", value: statistics.reviewed, color: "bg-blue-500" },
                            { label: "Approved", value: statistics.approved, color: "bg-emerald-500" },
                        ].map((item) => (
                            <div key={item.label}>
                                <div className="flex items-center gap-2">
                                    <span className={`h-2 w-2 rounded-full ${item.color}`} />
                                    <p className="text-xs text-[#778196]">{item.label}</p>
                                </div>
                                <p className="mt-2 text-2xl font-semibold tabular-nums text-[#172033]">
                                    {item.value}
                                </p>
                                <p className="mt-1 text-[11px] text-[#9aa3b3]">
                                    {statistics.total
                                        ? `${((item.value / statistics.total) * 100).toFixed(1)}% of records`
                                        : "0% of records"}
                                </p>
                            </div>
                        ))}
                    </div>

                    <div className="mt-6 flex h-2 overflow-hidden rounded-full bg-slate-100">
                        {[
                            { value: statistics.draft, color: "bg-slate-400" },
                            { value: statistics.underReview, color: "bg-amber-400" },
                            { value: statistics.changesRequested, color: "bg-red-400" },
                            { value: statistics.reviewed, color: "bg-blue-500" },
                            { value: statistics.approved, color: "bg-emerald-500" },
                        ].map((item, index) => (
                            <div
                                key={index}
                                className={item.color}
                                style={{
                                    width: `${statistics.total
                                        ? (item.value / statistics.total) * 100
                                        : 0}%`,
                                }}
                            />
                        ))}
                    </div>
                </section>

                {/* Main terminology register. */}
                <section className="overflow-hidden rounded-xl border border-[#e7eaf0] bg-white shadow-sm">
                    <div className="border-b border-[#e7eaf0] p-5">
                        <div>
                            <h3 className="font-semibold text-[#172033]">
                                Legal terminology register
                            </h3>
                            <p className="mt-1 text-xs text-[#778196]">
                                Browse the terminology imported from Chapter Four.
                            </p>
                        </div>

                        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
                            <input
                                type="search"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search terms, definitions, synonyms..."
                                className="h-10 rounded-lg border border-[#e1e5ed] px-3 text-sm outline-none focus:border-[#356df3]"
                            />

                            <select
                                value={domainFilter}
                                onChange={(event) => setDomainFilter(event.target.value)}
                                className="h-10 rounded-lg border border-[#e1e5ed] bg-white px-3 text-sm outline-none focus:border-[#356df3]"
                            >
                                <option value="all">All domains</option>
                                <option value="contract">Contract</option>
                                <option value="civil liability">Civil Liability</option>
                            </select>

                            <select
                                value={statusFilter}
                                onChange={(event) => setStatusFilter(event.target.value)}
                                className="h-10 rounded-lg border border-[#e1e5ed] bg-white px-3 text-sm outline-none focus:border-[#356df3]"
                            >
                                <option value="all">All workflow statuses</option>
                                <option value="draft">Draft</option>
                                <option value="under_review">Under Review</option>
                                <option value="changes_requested">Changes Requested</option>
                                <option value="reviewed">Reviewed</option>
                                <option value="approved">Approved</option>
                            </select>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[850px] text-left text-sm">
                            <thead className="bg-[#f8f9fc] text-xs text-[#778196]">
                                <tr>
                                    <th className="px-5 py-4 font-medium">French term</th>
                                    <th className="px-5 py-4 font-medium">English equivalent</th>
                                    <th className="px-5 py-4 font-medium">Domain</th>
                                    <th className="px-5 py-4 font-medium">Status</th>
                                    <th className="px-5 py-4 font-medium">Created</th>
                                    <th className="px-5 py-4 font-medium">Details</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-[#eef0f4]">
                                {filteredEntries.map((entry) => (
                                    <tr key={entry.id} className="transition hover:bg-[#f8faff]">
                                        <td className="max-w-[240px] px-5 py-4 font-semibold text-[#172033]">
                                            {entry.french_term}
                                            <p className="mt-1 text-xs font-normal text-[#9aa3b3]">
                                                {entry.grammatical_category}
                                            </p>
                                        </td>
                                        <td className="max-w-[250px] px-5 py-4 text-[#536078]">
                                            {entry.english_equivalent || "Not supplied"}
                                        </td>
                                        <td className="px-5 py-4 text-xs text-[#536078]">
                                            {entry.domain}
                                        </td>
                                        <td className="px-5 py-4">
                                            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusStyle(entry.review_status)}`}>
                                                {statusLabel(entry.review_status)}
                                            </span>
                                        </td>
                                        <td className="whitespace-nowrap px-5 py-4 text-xs text-[#778196]">
                                            {formatDate(entry.created_at)}
                                        </td>
                                        <td className="px-5 py-4">
                                            <button
                                                onClick={() => setSelectedEntry(entry)}
                                                className="font-semibold text-[#356df3] hover:underline"
                                            >
                                                View
                                            </button>
                                        </td>
                                    </tr>
                                ))}

                                {filteredEntries.length === 0 && (
                                    <tr>
                                        <td colSpan={6} className="px-5 py-12 text-center text-sm text-[#778196]">
                                            No terminology records match your filters.
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>

                    <div className="border-t border-[#e7eaf0] px-5 py-4 text-xs text-[#778196]">
                        Showing {filteredEntries.length} of {entries.length} records
                    </div>
                </section>

                {/* Displays the full details of the selected glossary entry. */}
                {selectedEntry && (
                    <section className="rounded-xl border border-[#dce5f5] bg-white p-5 shadow-sm md:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-[#356df3]">
                                    Terminology record
                                </p>
                                <h3 className="mt-2 text-xl font-semibold text-[#172033]">
                                    {selectedEntry.french_term}
                                </h3>
                                <p className="mt-1 text-sm text-[#778196]">
                                    {selectedEntry.english_equivalent || "No English equivalent supplied"}
                                </p>
                            </div>

                            <div className="flex items-center gap-3">
                                <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(selectedEntry.review_status)}`}>
                                    {statusLabel(selectedEntry.review_status)}
                                </span>
                                <button
                                    onClick={() => setSelectedEntry(null)}
                                    className="rounded-lg border border-[#e1e5ed] px-3 py-2 text-xs text-[#536078] hover:bg-slate-50"
                                >
                                    Close details
                                </button>
                            </div>
                        </div>

                        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                            {[
                                { title: "Definition", content: selectedEntry.definition },
                                { title: "English equivalent", content: selectedEntry.english_equivalent },
                                { title: "French context", content: selectedEntry.french_context },
                                { title: "English context", content: selectedEntry.english_context },
                                { title: "Synonyms", content: selectedEntry.synonyms?.join("; ") },
                                { title: "Source reference", content: selectedEntry.source_reference },
                                { title: "Source document", content: selectedEntry.source_document_title },
                                { title: "Source document reference", content: selectedEntry.source_document_reference },
                            ].map((item) => (
                                <div key={item.title}>
                                    <h4 className="text-xs font-semibold uppercase tracking-wider text-[#778196]">
                                        {item.title}
                                    </h4>
                                    <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[#536078]">
                                        {item.content || "Not supplied"}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                <footer className="pb-4 text-center text-xs text-[#9aa3b3]">
                    TRAPRO · Legal Knowledge Platform · Cameroon
                </footer>
            </div>
        </AppShell>
    );
}
