"use client";

import { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/app-shell";

// Matches the existing Django TerminologyEntry serializer.
interface TermRecord {
    id: string;
    french_term: string;
    grammatical_category: string;
    source_document: string;
    source_document_title?: string;
    source_document_reference?: string;
    source_reference: string;
    definition: string;
    french_context: string;
    english_context: string;
    english_equivalent: string;
    synonyms: string[];
    domain: string;
    content_segment?: string | null;
    review_status: string;
    created_at: string;
    updated_at: string;
    submitted_by?: string | null;
    submitted_at?: string | null;
    reviewed_by?: string | null;
    reviewed_at?: string | null;
    approved_by?: string | null;
    approved_at?: string | null;
    review_comment?: string;
}

interface TermForm {
    french_term: string;
    grammatical_category: string;
    source_document: string;
    source_reference: string;
    definition: string;
    french_context: string;
    english_context: string;
    english_equivalent: string;
    synonyms: string;
    domain: string;
    content_segment: string;
}

const emptyForm: TermForm = {
    french_term: "",
    grammatical_category: "",
    source_document: "",
    source_reference: "",
    definition: "",
    french_context: "",
    english_context: "",
    english_equivalent: "",
    synonyms: "",
    domain: "",
    content_segment: "",
};

const statuses = [
    { value: "", label: "All statuses" },
    { value: "draft", label: "Draft" },
    { value: "under_review", label: "Under Review" },
    { value: "changes_requested", label: "Changes Requested" },
    { value: "reviewed", label: "Reviewed" },
    { value: "approved", label: "Approved" },
];

function extractRecords(payload: unknown): TermRecord[] {
    if (Array.isArray(payload)) return payload as TermRecord[];

    if (payload && typeof payload === "object") {
        const data = payload as Record<string, unknown>;
        if (Array.isArray(data.results)) return data.results as TermRecord[];
        if (Array.isArray(data.terms)) return data.terms as TermRecord[];
        if (Array.isArray(data.data)) return data.data as TermRecord[];
    }

    return [];
}

function statusLabel(status: string) {
    return statuses.find((item) => item.value === status)?.label
        ?? status.replaceAll("_", " ");
}

function statusStyle(status: string) {
    switch (status) {
        case "approved":
            return "bg-emerald-50 text-emerald-700";
        case "reviewed":
            return "bg-blue-50 text-blue-700";
        case "under_review":
            return "bg-amber-50 text-amber-700";
        case "changes_requested":
            return "bg-red-50 text-red-700";
        default:
            return "bg-slate-100 text-slate-600";
    }
}

function formatDate(value?: string | null) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleDateString();
}

export default function TerminologyPage() {
    const [records, setRecords] = useState<TermRecord[]>([]);
    const [selected, setSelected] = useState<TermRecord | null>(null);
    const [search, setSearch] = useState("");
    const [domain, setDomain] = useState("");
    const [status, setStatus] = useState("");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [editorOpen, setEditorOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState<TermForm>(emptyForm);

    // Fetches terminology records using the existing Django filters.
    const loadRecords = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const url = new URL(
                "/api/v1/terminology/terms/",
                window.location.origin
            );

            if (search.trim()) url.searchParams.set("search", search.trim());
            if (domain.trim()) url.searchParams.set("domain", domain.trim());
            if (status) url.searchParams.set("status", status);

            const response = await fetch(url.toString(), {
                credentials: "include",
                cache: "no-store",
                headers: { Accept: "application/json" },
            });

            if (response.status === 401 || response.status === 403) {
                window.location.assign("/login");
                return;
            }

            const payload: unknown = await response.json();

            if (!response.ok) {
                throw new Error(
                    payload && typeof payload === "object" && "detail" in payload
                        ? String(payload.detail)
                        : "Unable to load terminology records."
                );
            }

            const nextRecords = extractRecords(payload);
            setRecords(nextRecords);

            // Keep the selected record synchronized with refreshed data.
            if (selected) {
                const updated = nextRecords.find(
                    (record) => record.id === selected.id
                );
                if (updated) setSelected(updated);
            }
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to load records."
            );
        } finally {
            setLoading(false);
        }
    }, [search, domain, status, selected]);

    useEffect(() => {
        void loadRecords();
    }, [loadRecords]);

    function updateField<K extends keyof TermForm>(
        field: K,
        value: TermForm[K]
    ) {
        setForm((current) => ({ ...current, [field]: value }));
    }

    function openCreate() {
        setEditingId(null);
        setForm(emptyForm);
        setError("");
        setSuccess("");
        setEditorOpen(true);
    }

    function openEdit(record: TermRecord) {
        setEditingId(record.id);
        setForm({
            french_term: record.french_term ?? "",
            grammatical_category: record.grammatical_category ?? "",
            source_document: record.source_document ?? "",
            source_reference: record.source_reference ?? "",
            definition: record.definition ?? "",
            french_context: record.french_context ?? "",
            english_context: record.english_context ?? "",
            english_equivalent: record.english_equivalent ?? "",
            synonyms: (record.synonyms ?? []).join(", "),
            domain: record.domain ?? "",
            content_segment: record.content_segment ?? "",
        });
        setError("");
        setSuccess("");
        setEditorOpen(true);
    }

    // Creates or updates a record using the existing serializer fields.
    async function saveRecord(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSuccess("");

        const payload = {
            french_term: form.french_term.trim(),
            grammatical_category: form.grammatical_category.trim(),
            source_document: form.source_document.trim(),
            source_reference: form.source_reference.trim(),
            definition: form.definition.trim(),
            french_context: form.french_context.trim(),
            english_context: form.english_context.trim(),
            english_equivalent: form.english_equivalent.trim(),
            synonyms: form.synonyms
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean),
            domain: form.domain.trim(),
            content_segment: form.content_segment.trim() || null,
        };

        try {
            const endpoint = editingId
                ? `/api/v1/terminology/terms/${editingId}/`
                : "/api/v1/terminology/terms/";

            const response = await fetch(endpoint, {
                method: editingId ? "PATCH" : "POST",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json",
                    Accept: "application/json",
                },
                body: JSON.stringify(payload),
            });

            const result: unknown = await response.json();

            if (response.status === 401 || response.status === 403) {
                window.location.assign("/login");
                return;
            }

            if (!response.ok) {
                const details =
                    result && typeof result === "object"
                        ? Object.entries(result as Record<string, unknown>)
                            .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(", ") : String(value)}`)
                            .join(" | ")
                        : "The terminology record could not be saved.";

                throw new Error(details);
            }

            const saved = result as TermRecord;
            setSuccess(editingId ? "Terminology record updated." : "Terminology record created.");
            setEditorOpen(false);
            setSelected(saved);
            await loadRecords();
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to save record."
            );
        } finally {
            setSaving(false);
        }
    }

    const domains = Array.from(
        new Set(records.map((record) => record.domain).filter(Boolean))
    ).sort();

    const counts = {
        total: records.length,
        draft: records.filter((record) => record.review_status === "draft").length,
        review: records.filter((record) => record.review_status === "under_review").length,
        approved: records.filter((record) => record.review_status === "approved").length,
    };

    return (
        <AppShell
            title="Terminology Management"
            description="Manage bilingual legal concepts, definitions, and terminology records."
        >
            <div className="space-y-6">
                {success && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                        {success}
                    </div>
                )}

                {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                        {error}
                    </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                        { label: "Records displayed", value: counts.total },
                        { label: "Draft records", value: counts.draft },
                        { label: "Under review", value: counts.review },
                        { label: "Approved", value: counts.approved },
                    ].map((item) => (
                        <div key={item.label} className="rounded-xl border border-[#e7eaf0] bg-white p-5">
                            <p className="text-xs font-medium text-[#778196]">{item.label}</p>
                            <p className="mt-2 text-2xl font-bold text-[#172033]">{item.value}</p>
                        </div>
                    ))}
                </div>

                <section className="rounded-xl border border-[#e7eaf0] bg-white">
                    <div className="flex flex-col justify-between gap-4 border-b border-[#e7eaf0] p-5 md:flex-row md:items-center">
                        <div>
                            <h2 className="font-bold text-[#172033]">Terminology register</h2>
                            <p className="mt-1 text-xs text-[#778196]">
                                Browse and maintain the legal glossary.
                            </p>
                        </div>
                        <button
                            onClick={openCreate}
                            className="rounded-lg bg-[#356df3] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-600"
                        >
                            + Add terminology
                        </button>
                    </div>

                    <div className="grid gap-3 border-b border-[#e7eaf0] p-5 md:grid-cols-[1fr_190px_190px_auto]">
                        <input
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search terms, definitions..."
                            className="h-10 rounded-lg border border-[#e1e5ed] px-3 text-sm outline-none focus:border-[#356df3]"
                        />
                        <select
                            value={domain}
                            onChange={(event) => setDomain(event.target.value)}
                            className="h-10 rounded-lg border border-[#e1e5ed] bg-white px-3 text-sm outline-none focus:border-[#356df3]"
                        >
                            <option value="">All domains</option>
                            {domains.map((item) => (
                                <option key={item} value={item}>{item}</option>
                            ))}
                        </select>
                        <select
                            value={status}
                            onChange={(event) => setStatus(event.target.value)}
                            className="h-10 rounded-lg border border-[#e1e5ed] bg-white px-3 text-sm outline-none focus:border-[#356df3]"
                        >
                            {statuses.map((item) => (
                                <option key={item.value} value={item.value}>{item.label}</option>
                            ))}
                        </select>
                        <button
                            onClick={() => void loadRecords()}
                            className="h-10 rounded-lg border border-[#e1e5ed] px-4 text-sm font-semibold text-[#536078] hover:bg-slate-50"
                        >
                            Refresh
                        </button>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] text-left text-sm">
                            <thead className="bg-[#f8f9fc] text-[11px] uppercase tracking-wide text-[#778196]">
                                <tr>
                                    <th className="px-5 py-3 font-semibold">French term</th>
                                    <th className="px-5 py-3 font-semibold">English equivalent</th>
                                    <th className="px-5 py-3 font-semibold">Domain</th>
                                    <th className="px-5 py-3 font-semibold">Status</th>
                                    <th className="px-5 py-3 font-semibold">Updated</th>
                                    <th className="px-5 py-3 font-semibold">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#eef0f4]">
                                {loading ? (
                                    <tr><td colSpan={6} className="px-5 py-12 text-center text-[#778196]">Loading terminology records...</td></tr>
                                ) : records.length === 0 ? (
                                    <tr><td colSpan={6} className="px-5 py-12 text-center text-[#778196]">No terminology records found.</td></tr>
                                ) : records.map((record) => (
                                    <tr key={record.id} className={`hover:bg-[#f8faff] ${selected?.id === record.id ? "bg-blue-50/50" : ""}`}>
                                        <td className="px-5 py-4 font-semibold text-[#172033]">{record.french_term}</td>
                                        <td className="px-5 py-4 text-[#536078]">{record.english_equivalent || "—"}</td>
                                        <td className="px-5 py-4 text-[#536078]">{record.domain || "—"}</td>
                                        <td className="px-5 py-4">
                                            <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusStyle(record.review_status)}`}>
                                                {statusLabel(record.review_status)}
                                            </span>
                                        </td>
                                        <td className="px-5 py-4 text-xs text-[#778196]">{formatDate(record.updated_at)}</td>
                                        <td className="px-5 py-4">
                                            <button
                                                onClick={() => setSelected(record)}
                                                className="font-semibold text-[#356df3] hover:underline"
                                            >
                                                View
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="border-t border-[#e7eaf0] px-5 py-3 text-xs text-[#778196]">
                        Showing {records.length} records returned by the terminology API.
                    </div>
                </section>

                {selected && (
                    <section className="rounded-xl border border-[#dce5f5] bg-white">
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#e7eaf0] p-5">
                            <div>
                                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#778196]">Terminology record</p>
                                <h2 className="mt-1 text-lg font-bold text-[#172033]">{selected.french_term}</h2>
                                <p className="mt-1 text-sm text-[#536078]">{selected.english_equivalent || "No English equivalent supplied"}</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(selected.review_status)}`}>
                                    {statusLabel(selected.review_status)}
                                </span>
                                <button
                                    onClick={() => openEdit(selected)}
                                    className="rounded-lg border border-[#e1e5ed] px-3 py-2 text-xs font-semibold text-[#536078] hover:bg-slate-50"
                                >
                                    Edit record
                                </button>
                            </div>
                        </div>

                        <div className="grid gap-6 p-5 md:grid-cols-2">
                            <div className="space-y-4">
                                <div>
                                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#778196]">Definition</h3>
                                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#344054]">{selected.definition || "—"}</p>
                                </div>
                                <div>
                                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#778196]">French context</h3>
                                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#344054]">{selected.french_context || "—"}</p>
                                </div>
                                <div>
                                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#778196]">English context</h3>
                                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#344054]">{selected.english_context || "—"}</p>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <div>
                                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#778196]">Classification</h3>
                                    <dl className="mt-2 space-y-2 text-sm">
                                        <div className="flex justify-between gap-4"><dt className="text-[#778196]">Domain</dt><dd className="text-right font-medium">{selected.domain || "—"}</dd></div>
                                        <div className="flex justify-between gap-4"><dt className="text-[#778196]">Grammatical category</dt><dd className="text-right font-medium">{selected.grammatical_category || "—"}</dd></div>
                                        <div className="flex justify-between gap-4"><dt className="text-[#778196]">Synonyms</dt><dd className="text-right font-medium">{selected.synonyms?.join(", ") || "—"}</dd></div>
                                    </dl>
                                </div>
                                <div>
                                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#778196]">Source provenance</h3>
                                    <dl className="mt-2 space-y-2 text-sm">
                                        <div><dt className="text-[#778196]">Source document</dt><dd className="mt-1 font-medium">{selected.source_document_title || selected.source_document || "—"}</dd></div>
                                        <div><dt className="text-[#778196]">Source reference</dt><dd className="mt-1 font-medium">{selected.source_reference || selected.source_document_reference || "—"}</dd></div>
                                        <div><dt className="text-[#778196]">Content segment</dt><dd className="mt-1 break-all font-medium">{selected.content_segment || "—"}</dd></div>
                                    </dl>
                                </div>
                                <div>
                                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#778196]">Workflow history</h3>
                                    <dl className="mt-2 space-y-2 text-sm">
                                        <div className="flex justify-between gap-4"><dt className="text-[#778196]">Submitted</dt><dd className="text-right">{formatDate(selected.submitted_at)}</dd></div>
                                        <div className="flex justify-between gap-4"><dt className="text-[#778196]">Reviewed</dt><dd className="text-right">{formatDate(selected.reviewed_at)}</dd></div>
                                        <div className="flex justify-between gap-4"><dt className="text-[#778196]">Approved</dt><dd className="text-right">{formatDate(selected.approved_at)}</dd></div>
                                    </dl>
                                    {selected.review_comment && (
                                        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">{selected.review_comment}</p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </section>
                )}

                {editorOpen && (
                    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#101c35]/50 p-4 md:p-8">
                        <div className="my-auto w-full max-w-4xl rounded-2xl bg-white shadow-2xl">
                            <div className="flex items-center justify-between border-b border-[#e7eaf0] p-5">
                                <div>
                                    <h2 className="font-bold text-[#172033]">{editingId ? "Edit terminology" : "Add terminology"}</h2>
                                    <p className="mt-1 text-xs text-[#778196]">Complete the terminology record fields.</p>
                                </div>
                                <button onClick={() => setEditorOpen(false)} className="rounded-lg px-3 py-2 text-sm text-[#778196] hover:bg-slate-100">Close</button>
                            </div>

                            <form onSubmit={saveRecord} className="max-h-[75vh] space-y-5 overflow-y-auto p-5">
                                <div className="grid gap-4 md:grid-cols-2">
                                    <label className="block text-xs font-semibold text-[#536078]">
                                        French term *
                                        <input required value={form.french_term} onChange={(e) => updateField("french_term", e.target.value)} className="mt-2 h-10 w-full rounded-lg border border-[#e1e5ed] px-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                    </label>
                                    <label className="block text-xs font-semibold text-[#536078]">
                                        English equivalent
                                        <input value={form.english_equivalent} onChange={(e) => updateField("english_equivalent", e.target.value)} className="mt-2 h-10 w-full rounded-lg border border-[#e1e5ed] px-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                    </label>
                                    <label className="block text-xs font-semibold text-[#536078]">
                                        Grammatical category
                                        <input value={form.grammatical_category} onChange={(e) => updateField("grammatical_category", e.target.value)} className="mt-2 h-10 w-full rounded-lg border border-[#e1e5ed] px-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                    </label>
                                    <label className="block text-xs font-semibold text-[#536078]">
                                        Legal domain
                                        <input value={form.domain} onChange={(e) => updateField("domain", e.target.value)} placeholder="e.g. Contract, Civil Liability" className="mt-2 h-10 w-full rounded-lg border border-[#e1e5ed] px-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                    </label>
                                    <label className="block text-xs font-semibold text-[#536078] md:col-span-2">
                                        Source document UUID *
                                        <input required value={form.source_document} onChange={(e) => updateField("source_document", e.target.value)} placeholder="Paste the UUID of the source document" className="mt-2 h-10 w-full rounded-lg border border-[#e1e5ed] px-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                    </label>
                                    <label className="block text-xs font-semibold text-[#536078]">
                                        Source reference
                                        <input value={form.source_reference} onChange={(e) => updateField("source_reference", e.target.value)} className="mt-2 h-10 w-full rounded-lg border border-[#e1e5ed] px-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                    </label>
                                    <label className="block text-xs font-semibold text-[#536078]">
                                        Content segment UUID
                                        <input value={form.content_segment} onChange={(e) => updateField("content_segment", e.target.value)} placeholder="Optional" className="mt-2 h-10 w-full rounded-lg border border-[#e1e5ed] px-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                    </label>
                                </div>

                                <label className="block text-xs font-semibold text-[#536078]">
                                    Definition *
                                    <textarea required rows={4} value={form.definition} onChange={(e) => updateField("definition", e.target.value)} className="mt-2 w-full rounded-lg border border-[#e1e5ed] p-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                </label>

                                <div className="grid gap-4 md:grid-cols-2">
                                    <label className="block text-xs font-semibold text-[#536078]">
                                        French context
                                        <textarea rows={4} value={form.french_context} onChange={(e) => updateField("french_context", e.target.value)} className="mt-2 w-full rounded-lg border border-[#e1e5ed] p-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                    </label>
                                    <label className="block text-xs font-semibold text-[#536078]">
                                        English context
                                        <textarea rows={4} value={form.english_context} onChange={(e) => updateField("english_context", e.target.value)} className="mt-2 w-full rounded-lg border border-[#e1e5ed] p-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                    </label>
                                </div>

                                <label className="block text-xs font-semibold text-[#536078]">
                                    Synonyms
                                    <input value={form.synonyms} onChange={(e) => updateField("synonyms", e.target.value)} placeholder="Separate synonyms with commas" className="mt-2 h-10 w-full rounded-lg border border-[#e1e5ed] px-3 text-sm font-normal text-[#172033] outline-none focus:border-[#356df3]" />
                                </label>

                                <div className="flex flex-wrap justify-end gap-3 border-t border-[#e7eaf0] pt-5">
                                    <button type="button" onClick={() => setEditorOpen(false)} className="rounded-lg border border-[#e1e5ed] px-5 py-2.5 text-sm font-semibold text-[#536078]">Cancel</button>
                                    <button type="submit" disabled={saving} className="rounded-lg bg-[#356df3] px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                                        {saving ? "Saving..." : editingId ? "Save changes" : "Create record"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}
            </div>
        </AppShell>
    );
}
