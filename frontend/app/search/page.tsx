"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/app-shell";

// Keeps the result renderer tolerant of API response variations.
type TermRecord = Record<string, unknown>;

function getText(record: TermRecord, keys: string[]): string {
    for (const key of keys) {
        const value = record[key];

        if (typeof value === "string" && value.trim()) {
            return value;
        }

        if (typeof value === "number") {
            return String(value);
        }
    }

    return "";
}

function getResults(payload: unknown): TermRecord[] {
    if (Array.isArray(payload)) {
        return payload as TermRecord[];
    }

    if (payload && typeof payload === "object") {
        const data = payload as Record<string, unknown>;

        for (const key of ["results", "terms", "data"]) {
            if (Array.isArray(data[key])) {
                return data[key] as TermRecord[];
            }
        }
    }

    return [];
}

export default function SearchPage() {
    const [query, setQuery] = useState("");
    const [submittedQuery, setSubmittedQuery] = useState("");
    const [results, setResults] = useState<TermRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // Retrieves terminology records from the existing Django search endpoint.
    const loadTerms = useCallback(async (searchTerm: string) => {
        setLoading(true);
        setError("");

        try {
            const url = new URL(
                "/api/v1/terminology/terms/",
                window.location.origin
            );

            if (searchTerm.trim()) {
                url.searchParams.set("search", searchTerm.trim());
            }

            const response = await fetch(url.toString(), {
                method: "GET",
                credentials: "include",
                headers: { Accept: "application/json" },
                cache: "no-store",
            });

            if (response.status === 401 || response.status === 403) {
                window.location.assign("/login");
                return;
            }

            const payload: unknown = await response.json();

            if (!response.ok) {
                const message =
                    payload &&
                    typeof payload === "object" &&
                    "detail" in payload &&
                    typeof payload.detail === "string"
                        ? payload.detail
                        : "The terminology search request failed.";

                throw new Error(message);
            }

            setResults(getResults(payload));
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to retrieve terminology records."
            );
            setResults([]);
        } finally {
            setLoading(false);
        }
    }, []);

    // Loads the initial terminology collection when the page opens.
    useEffect(() => {
        void loadTerms("");
    }, [loadTerms]);

    function handleSearch(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSubmittedQuery(query.trim());
        void loadTerms(query);
    }

    return (
        <AppShell
            title="Legal Search"
            description="Discover legal concepts, definitions, and terminology across the TRAPRO knowledge base."
        >
            <div className="mx-auto max-w-6xl space-y-6">
                <section className="rounded-2xl bg-[#101c35] p-6 text-white shadow-sm md:p-9">
                    <div className="max-w-2xl">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-300">
                            Knowledge discovery
                        </p>
                        <h2 className="mt-3 text-2xl font-bold md:text-3xl">
                            Find legal knowledge.
                        </h2>
                        <p className="mt-2 text-sm leading-6 text-slate-300">
                            Search the terminology repository to explore
                            legal concepts and their definitions.
                        </p>
                    </div>

                    <form
                        onSubmit={handleSearch}
                        className="mt-7 flex flex-col gap-3 sm:flex-row"
                    >
                        <div className="flex flex-1 items-center gap-3 rounded-lg bg-white px-4">
                            <span className="text-xl text-[#778196]">⌕</span>
                            <input
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder="Search a legal term or concept..."
                                aria-label="Search legal terminology"
                                className="h-12 w-full bg-transparent text-sm text-[#172033] outline-none placeholder:text-[#9aa3b3]"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={loading}
                            className="rounded-lg bg-[#356df3] px-7 py-3 text-sm font-semibold text-white transition hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {loading ? "Searching..." : "Search"}
                        </button>
                    </form>
                </section>

                <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 className="text-lg font-bold text-[#172033]">
                                Search results
                            </h2>
                            <p className="mt-1 text-sm text-[#778196]">
                                {submittedQuery
                                    ? `Results for "${submittedQuery}"`
                                    : "Browse the terminology repository"}
                            </p>
                        </div>

                        <span className="rounded-full border border-[#e7eaf0] bg-white px-3 py-1.5 text-xs font-medium text-[#536078]">
                            {results.length} {results.length === 1 ? "record" : "records"}
                        </span>
                    </div>

                    {error && (
                        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                            {error}
                        </div>
                    )}

                    {loading ? (
                        <div className="rounded-xl border border-[#e7eaf0] bg-white p-10 text-center text-sm text-[#778196]">
                            Loading terminology records...
                        </div>
                    ) : results.length === 0 && !error ? (
                        <div className="rounded-xl border border-dashed border-[#d8deea] bg-white p-12 text-center">
                            <div className="text-3xl text-[#9aa3b3]">⌕</div>
                            <h3 className="mt-3 font-semibold text-[#172033]">
                                No terminology records found
                            </h3>
                            <p className="mt-1 text-sm text-[#778196]">
                                Try another keyword or browse the full repository.
                            </p>
                            {submittedQuery && (
                                <button
                                    onClick={() => {
                                        setQuery("");
                                        setSubmittedQuery("");
                                        void loadTerms("");
                                    }}
                                    className="mt-4 text-sm font-semibold text-[#356df3] hover:underline"
                                >
                                    Clear search
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="grid gap-4">
                            {results.map((record, index) => {
                                const id = getText(record, ["id", "uuid"]);
                                const term = getText(record, [
                                    "term",
                                    "preferred_term",
                                    "name",
                                    "title",
                                    "english_term",
                                    "french_term",
                                ]);
                                const definition = getText(record, [
                                    "definition",
                                    "description",
                                    "meaning",
                                    "short_definition",
                                ]);
                                const domain = getText(record, [
                                    "domain",
                                    "legal_domain",
                                    "category",
                                ]);
                                const status = getText(record, ["status"]);

                                return (
                                    <article
                                        key={id || index}
                                        className="rounded-xl border border-[#e7eaf0] bg-white p-5 transition hover:border-[#b9cafa] hover:shadow-sm md:p-6"
                                    >
                                        <div className="flex flex-wrap items-start justify-between gap-3">
                                            <div className="min-w-0 flex-1">
                                                <h3 className="text-base font-bold text-[#172033]">
                                                    {term || "Untitled terminology record"}
                                                </h3>
                                                {domain && (
                                                    <p className="mt-1 text-xs font-medium uppercase tracking-wide text-[#356df3]">
                                                        {domain}
                                                    </p>
                                                )}
                                            </div>
                                            {status && (
                                                <span className="rounded-full bg-[#f1f4f9] px-3 py-1 text-xs font-medium text-[#536078]">
                                                    {status.replaceAll("_", " ")}
                                                </span>
                                            )}
                                        </div>

                                        <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#536078]">
                                            {definition || "No definition is available for this record."}
                                        </p>

                                        {id && (
                                            <p className="mt-4 border-t border-[#f0f2f6] pt-3 text-[11px] text-[#9aa3b3]">
                                                Record ID: {id}
                                            </p>
                                        )}
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </section>
            </div>
        </AppShell>
    );
}
