"use client";

/**
 * TRAPRO Legal Sources Workspace
 * ==============================
 *
 * Provides an authenticated workspace for:
 * - Browsing and searching uploaded legal sources.
 * - Filtering sources by type and language.
 * - Uploading new legal and academic documents.
 * - Viewing source metadata.
 * - Starting document extraction.
 * - Retrieving detailed extraction results.
 */

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/app-shell";

// Read Django's CSRF token from the browser cookie.
function getCsrfToken(): string {
  if (typeof document === "undefined") return "";

  const csrfCookie = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith("csrftoken="));

  return csrfCookie
    ? decodeURIComponent(csrfCookie.substring("csrftoken=".length))
    : "";
}

/** Legal source classifications supported by the Django API. */
type SourceType =
  | "legislation"
  | "judgment"
  | "ohada"
  | "academic"
  | "other";

/** Source languages supported by the Django API. */
type SourceLanguage = "en" | "fr" | "bi" | "other";

/** Metadata returned by the Legal Sources API. */
interface SourceDocument {
  id: string;
  title: string;
  original_filename: string;
  file_extension: string;
  mime_type: string;
  file_size: number;
  sha256_checksum: string;
  source_type: SourceType;
  language: SourceLanguage;
  jurisdiction: string;
  citation: string;
  description: string;
  uploaded_by_display: string;
  uploaded_at: string;
  updated_at: string;
  file_url: string | null;
}

/** Standard source-list response returned by Django. */
interface SourceListResponse {
  count: number;
  results: SourceDocument[];
}

/** Extraction initiation response returned by Django. */
interface ExtractionStartResponse {
  message: string;
  extraction: {
    id: string;
    source_id: string;
    source_title: string;
    method: string;
    status: string;
    software_name: string;
    software_version: string;
    created_at: string;
    started_at: string | null;
    completed_at: string | null;
  };
}

/** Extraction detail response returned by Django. */
interface ExtractionResult {
  id: string;
  source_id: string;
  source_title: string;
  source_original_filename: string;
  source_language: string;
  source_jurisdiction: string;
  method: string;
  status: string;
  software_name: string;
  software_version: string;
  configuration: Record<string, unknown>;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  extracted_content: {
    id: string;
    raw_text: string;
    normalized_text: string;
    detected_language: string;
    character_count: number;
    word_count: number;
    created_at: string;
    segments: Array<{
      id: number | string;
      segment_type: string;
      ordinal: number;
      locator: string;
      text: string;
      confidence: number | null;
    }>;
  } | null;
}

/** Upload form state. */
interface UploadForm {
  title: string;
  source_type: SourceType;
  language: SourceLanguage;
  jurisdiction: string;
  citation: string;
  description: string;
  allow_duplicate: boolean;
}

/** Initial upload form values. */
const INITIAL_UPLOAD_FORM: UploadForm = {
  title: "",
  source_type: "legislation",
  language: "fr",
  jurisdiction: "Cameroon",
  citation: "",
  description: "",
  allow_duplicate: false,
};

/** Format a date for the interface. */
function formatDate(value: string): string {
  if (!value) return "—";

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

/** Format bytes into a readable file size. */
function formatFileSize(bytes: number): string {
  if (!bytes) return "—";

  const units = ["Bytes", "KB", "MB", "GB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );

  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
}

/** Convert API classification values into readable labels. */
function readableLabel(value: string): string {
  const labels: Record<string, string> = {
    legislation: "Legislation",
    judgment: "Judicial decision",
    ohada: "OHADA instrument",
    academic: "Academic document",
    other: "Other",
    en: "English",
    fr: "French",
    bi: "Bilingual",
    pending: "Pending",
    running: "Running",
    completed: "Completed",
    failed: "Failed",
    partially_completed: "Partially completed",
  };

  return labels[value] ?? value.replaceAll("_", " ");
}

/** Extract a useful error message from different API response shapes. */
async function getErrorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();

    if (typeof data.detail === "string") return data.detail;
    if (typeof data.message === "string") return data.message;
    if (typeof data.error?.detail === "string") {
      return data.error.detail;
    }

    if (data.errors) {
      return Object.entries(data.errors)
        .map(([field, errors]) => {
          const messages = Array.isArray(errors)
            ? errors.join(", ")
            : String(errors);

          return `${field}: ${messages}`;
        })
        .join("\n");
    }

    return "The request could not be completed.";
  } catch {
    return "The server returned an unexpected response.";
  }
}

/** Main Legal Sources workspace. */
export default function LegalSourcesPage() {
  const router = useRouter();

  // Source library state.
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [selectedSource, setSelectedSource] =
    useState<SourceDocument | null>(null);
  const [sourceCount, setSourceCount] = useState(0);

  // Search and classification filters.
  const [search, setSearch] = useState("");
  const [sourceTypeFilter, setSourceTypeFilter] = useState("");
  const [languageFilter, setLanguageFilter] = useState("");

  // Page and operation states.
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [showUploadForm, setShowUploadForm] = useState(false);

  // Feedback messages.
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Upload form and selected file.
  const [uploadForm, setUploadForm] =
    useState<UploadForm>(INITIAL_UPLOAD_FORM);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Extraction state.
  const [extraction, setExtraction] =
    useState<ExtractionStartResponse["extraction"] | null>(null);
  const [extractionResult, setExtractionResult] =
    useState<ExtractionResult | null>(null);
  const [loadingExtractionResult, setLoadingExtractionResult] =
    useState(false);

  /**
   * Load source documents from the authenticated Django API.
   *
   * The Next.js API proxy forwards the request to Django.
   */
  const loadSources = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams();

      if (search.trim()) params.set("search", search.trim());
      if (sourceTypeFilter) {
        params.set("source_type", sourceTypeFilter);
      }
      if (languageFilter) {
        params.set("language", languageFilter);
      }

      const query = params.toString();
      const endpoint = `/api/v1/sources/${query ? `?${query}` : ""}`;

      const response = await fetch(endpoint, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });

      if (response.status === 401 || response.status === 403) {
        router.replace("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      const data: SourceListResponse = await response.json();

      setSources(data.results ?? []);
      setSourceCount(data.count ?? 0);

      // Keep the selected source synchronized with refreshed results.
      setSelectedSource((current) => {
        if (!current) return null;

        return (
          data.results.find((source) => source.id === current.id) ?? null
        );
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load legal sources."
      );
    } finally {
      setLoading(false);
    }
  }, [search, sourceTypeFilter, languageFilter, router]);

  // Load the source library whenever search or filters change.
  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadSources();
    }, 250);

    return () => window.clearTimeout(timeout);
  }, [loadSources]);

  /** Update an individual upload form field. */
  function updateUploadField<K extends keyof UploadForm>(
    field: K,
    value: UploadForm[K]
  ) {
    setUploadForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  /**
   * Upload a source document using multipart form data.
   *
   * Do not manually set Content-Type: the browser must generate
   * the multipart boundary for the uploaded file.
   */
  async function handleUpload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!selectedFile) {
      setError("Please select a document to upload.");
      return;
    }

    if (!uploadForm.title.trim()) {
      setError("Please enter a title for this source.");
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();

      formData.append("title", uploadForm.title.trim());
      formData.append("original_file", selectedFile);
      formData.append("source_type", uploadForm.source_type);
      formData.append("language", uploadForm.language);
      formData.append("jurisdiction", uploadForm.jurisdiction);
      formData.append("citation", uploadForm.citation);
      formData.append("description", uploadForm.description);
      formData.append(
        "allow_duplicate",
        String(uploadForm.allow_duplicate)
      );

      const response = await fetch("/api/v1/sources/upload/", {
        method: "POST",
        credentials: "include",
        headers: {
          // Django requires the CSRF token for authenticated POST requests.
          "X-CSRFToken": getCsrfToken(),
        },
        body: formData,
      });

      if (response.status === 401 || response.status === 403) {
        router.replace("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      const data = await response.json();

      setSuccess(
        data.message ?? "Legal source uploaded successfully."
      );

      setUploadForm(INITIAL_UPLOAD_FORM);
      setSelectedFile(null);
      setShowUploadForm(false);

      // Refresh the library and select the newly uploaded source.
      await loadSources();

      if (data.source) {
        setSelectedSource(data.source);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The document upload failed."
      );
    } finally {
      setUploading(false);
    }
  }

  /**
   * Start extraction for the selected source document.
   *
   * The backend executes the extraction pipeline synchronously
   * and returns the extraction run identifier and status.
   */
  async function handleExtraction() {
    if (!selectedSource) return;

    setError("");
    setSuccess("");
    setExtraction(null);
    setExtractionResult(null);
    setExtracting(true);

    try {
      const response = await fetch(
        `/api/v1/extraction/sources/${selectedSource.id}/run/`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            // Django requires the CSRF token for authenticated POST requests.
            "X-CSRFToken": getCsrfToken(),
          },
        }
      );

      if (response.status === 401 || response.status === 403) {
        router.replace("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      const data: ExtractionStartResponse = await response.json();

      setExtraction(data.extraction);
      setSuccess(
        data.message ?? "Document extraction completed."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Document extraction failed."
      );
    } finally {
      setExtracting(false);
    }
  }

  /** Retrieve the full result of an extraction run. */
  async function loadExtractionResult(runId: string) {
    setError("");
    setLoadingExtractionResult(true);

    try {
      const response = await fetch(
        `/api/v1/extraction/runs/${runId}/`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      if (response.status === 401 || response.status === 403) {
        router.replace("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      const data: ExtractionResult = await response.json();
      setExtractionResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to retrieve extraction results."
      );
    } finally {
      setLoadingExtractionResult(false);
    }
  }

  /** Select a source and clear previously displayed extraction data. */
  function selectSource(source: SourceDocument) {
    setSelectedSource(source);
    setExtraction(null);
    setExtractionResult(null);
    setError("");
    setSuccess("");
  }

  return (
    <AppShell
      title="Legal Sources"
      description="Manage, inspect and process legal and academic source documents."
    >
      <div className="space-y-6">

        {/* Workspace heading and primary actions. */}
        <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="text-sm font-medium text-[#778196]">
              Knowledge Management / Sources
            </div>
            <h1 className="mt-1 text-2xl font-semibold text-[#172033]">
              Source Library
            </h1>
            <p className="mt-1 text-sm text-[#778196]">
              Central repository for legislation, judgments, OHADA
              instruments and academic materials.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowUploadForm((current) => !current);
              setError("");
              setSuccess("");
            }}
            className="rounded-lg bg-[#356df3] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#285bd2]"
          >
            {showUploadForm ? "Close upload" : "+ Upload source"}
          </button>
        </section>

        {/* Feedback messages. */}
        {error && (
          <div
            role="alert"
            className="whitespace-pre-line rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {success && (
          <div
            role="status"
            className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
          >
            {success}
          </div>
        )}

        {/* Upload form. */}
        {showUploadForm && (
          <section className="rounded-xl border border-[#e7eaf0] bg-white p-5 shadow-sm">
            <div className="mb-5">
              <h2 className="text-lg font-semibold text-[#172033]">
                Upload a legal source
              </h2>
              <p className="mt-1 text-sm text-[#778196]">
                Add the original document and its identification metadata.
              </p>
            </div>

            <form onSubmit={handleUpload} className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">

                <div className="md:col-span-2">
                  <label className="mb-2 block text-sm font-medium text-[#344054]">
                    Document title *
                  </label>
                  <input
                    required
                    value={uploadForm.title}
                    onChange={(event) =>
                      updateUploadField("title", event.target.value)
                    }
                    placeholder="e.g. Cameroon Labour Code"
                    className="w-full rounded-lg border border-[#e7eaf0] px-3 py-3 text-sm outline-none transition focus:border-[#356df3] focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-[#344054]">
                    Source type *
                  </label>
                  <select
                    value={uploadForm.source_type}
                    onChange={(event) =>
                      updateUploadField(
                        "source_type",
                        event.target.value as SourceType
                      )
                    }
                    className="w-full rounded-lg border border-[#e7eaf0] bg-white px-3 py-3 text-sm outline-none focus:border-[#356df3]"
                  >
                    <option value="legislation">Legislation</option>
                    <option value="judgment">Judicial decision</option>
                    <option value="ohada">OHADA instrument</option>
                    <option value="academic">Academic document</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-[#344054]">
                    Language *
                  </label>
                  <select
                    value={uploadForm.language}
                    onChange={(event) =>
                      updateUploadField(
                        "language",
                        event.target.value as SourceLanguage
                      )
                    }
                    className="w-full rounded-lg border border-[#e7eaf0] bg-white px-3 py-3 text-sm outline-none focus:border-[#356df3]"
                  >
                    <option value="fr">French</option>
                    <option value="en">English</option>
                    <option value="bi">Bilingual</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-[#344054]">
                    Jurisdiction
                  </label>
                  <input
                    value={uploadForm.jurisdiction}
                    onChange={(event) =>
                      updateUploadField("jurisdiction", event.target.value)
                    }
                    placeholder="e.g. Cameroon, OHADA"
                    className="w-full rounded-lg border border-[#e7eaf0] px-3 py-3 text-sm outline-none focus:border-[#356df3]"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-[#344054]">
                    Official citation
                  </label>
                  <input
                    value={uploadForm.citation}
                    onChange={(event) =>
                      updateUploadField("citation", event.target.value)
                    }
                    placeholder="Document reference or citation"
                    className="w-full rounded-lg border border-[#e7eaf0] px-3 py-3 text-sm outline-none focus:border-[#356df3]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-2 block text-sm font-medium text-[#344054]">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={uploadForm.description}
                    onChange={(event) =>
                      updateUploadField("description", event.target.value)
                    }
                    placeholder="Briefly describe the source and its relevance."
                    className="w-full resize-y rounded-lg border border-[#e7eaf0] px-3 py-3 text-sm outline-none focus:border-[#356df3]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-2 block text-sm font-medium text-[#344054]">
                    Original document *
                  </label>
                  <input
                    required
                    type="file"
                    onChange={(event) =>
                      setSelectedFile(event.target.files?.[0] ?? null)
                    }
                    className="block w-full rounded-lg border border-[#e7eaf0] bg-[#f9fafb] p-3 text-sm text-[#344054] file:mr-4 file:rounded-md file:border-0 file:bg-[#eaf0ff] file:px-3 file:py-2 file:text-sm file:font-medium file:text-[#356df3]"
                  />
                  {selectedFile && (
                    <p className="mt-2 text-xs text-[#778196]">
                      {selectedFile.name} · {formatFileSize(selectedFile.size)}
                    </p>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="flex cursor-pointer items-start gap-3 text-sm text-[#344054]">
                    <input
                      type="checkbox"
                      checked={uploadForm.allow_duplicate}
                      onChange={(event) =>
                        updateUploadField(
                          "allow_duplicate",
                          event.target.checked
                        )
                      }
                      className="mt-1 h-4 w-4 rounded border-[#d0d5dd] text-[#356df3]"
                    />
                    <span>
                      <span className="font-medium">
                        Allow duplicate document
                      </span>
                      <span className="mt-1 block text-xs text-[#778196]">
                        Enable only when you intentionally need to store
                        identical file contents as a separate source.
                      </span>
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-[#e7eaf0] pt-4">
                <button
                  type="button"
                  onClick={() => setShowUploadForm(false)}
                  className="rounded-lg border border-[#e7eaf0] px-5 py-2.5 text-sm font-medium text-[#344054] hover:bg-[#f9fafb]"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={uploading}
                  className="rounded-lg bg-[#356df3] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#285bd2] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {uploading ? "Uploading document..." : "Upload document"}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Source library statistics. */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[#e7eaf0] bg-white p-5">
            <p className="text-sm text-[#778196]">Total accessible sources</p>
            <p className="mt-2 text-3xl font-semibold text-[#172033]">
              {sourceCount}
            </p>
          </div>

          <div className="rounded-xl border border-[#e7eaf0] bg-white p-5">
            <p className="text-sm text-[#778196]">Currently displayed</p>
            <p className="mt-2 text-3xl font-semibold text-[#172033]">
              {sources.length}
            </p>
          </div>

          <div className="rounded-xl border border-[#e7eaf0] bg-white p-5">
            <p className="text-sm text-[#778196]">Selected source</p>
            <p className="mt-2 truncate text-lg font-semibold text-[#172033]">
              {selectedSource ? selectedSource.title : "None selected"}
            </p>
          </div>
        </section>

        {/* Search and filtering controls. */}
        <section className="rounded-xl border border-[#e7eaf0] bg-white p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="md:col-span-1">
              <label className="mb-1.5 block text-xs font-medium text-[#778196]">
                SEARCH SOURCES
              </label>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search title, citation, jurisdiction..."
                className="w-full rounded-lg border border-[#e7eaf0] px-3 py-2.5 text-sm outline-none focus:border-[#356df3]"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#778196]">
                SOURCE TYPE
              </label>
              <select
                value={sourceTypeFilter}
                onChange={(event) => setSourceTypeFilter(event.target.value)}
                className="w-full rounded-lg border border-[#e7eaf0] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#356df3]"
              >
                <option value="">All source types</option>
                <option value="legislation">Legislation</option>
                <option value="judgment">Judicial decisions</option>
                <option value="ohada">OHADA instruments</option>
                <option value="academic">Academic documents</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#778196]">
                LANGUAGE
              </label>
              <select
                value={languageFilter}
                onChange={(event) => setLanguageFilter(event.target.value)}
                className="w-full rounded-lg border border-[#e7eaf0] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#356df3]"
              >
                <option value="">All languages</option>
                <option value="fr">French</option>
                <option value="en">English</option>
                <option value="bi">Bilingual</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
        </section>

        {/* Main source library and source detail layout. */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-3">

          {/* Source library table. */}
          <div className="overflow-hidden rounded-xl border border-[#e7eaf0] bg-white xl:col-span-2">
            <div className="flex items-center justify-between border-b border-[#e7eaf0] px-5 py-4">
              <div>
                <h2 className="font-semibold text-[#172033]">
                  Document repository
                </h2>
                <p className="mt-1 text-xs text-[#778196]">
                  Select a document to inspect its metadata and process it.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void loadSources()}
                className="rounded-md border border-[#e7eaf0] px-3 py-2 text-xs font-medium text-[#344054] hover:bg-[#f9fafb]"
              >
                Refresh
              </button>
            </div>

            {loading ? (
              <div className="p-10 text-center text-sm text-[#778196]">
                Loading source library...
              </div>
            ) : sources.length === 0 ? (
              <div className="p-10 text-center">
                <div className="text-3xl text-[#98a2b3]">▤</div>
                <p className="mt-3 font-medium text-[#344054]">
                  No source documents found
                </p>
                <p className="mt-1 text-sm text-[#778196]">
                  Upload a document or adjust your search filters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead className="bg-[#f9fafb] text-xs uppercase tracking-wide text-[#778196]">
                    <tr>
                      <th className="px-5 py-3 font-medium">Document</th>
                      <th className="px-4 py-3 font-medium">Classification</th>
                      <th className="px-4 py-3 font-medium">Language</th>
                      <th className="px-4 py-3 font-medium">Uploaded</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-[#e7eaf0]">
                    {sources.map((source) => (
                      <tr
                        key={source.id}
                        onClick={() => selectSource(source)}
                        className={`cursor-pointer transition hover:bg-[#f5f8ff] ${
                          selectedSource?.id === source.id
                            ? "bg-[#eef3ff]"
                            : ""
                        }`}
                      >
                        <td className="px-5 py-4">
                          <div className="max-w-[270px] truncate font-medium text-[#172033]">
                            {source.title}
                          </div>
                          <div className="mt-1 truncate text-xs text-[#778196]">
                            {source.original_filename}
                          </div>
                        </td>

                        <td className="px-4 py-4 text-[#475467]">
                          {readableLabel(source.source_type)}
                        </td>

                        <td className="px-4 py-4 text-[#475467]">
                          {readableLabel(source.language)}
                        </td>

                        <td className="px-4 py-4 text-xs text-[#778196]">
                          {formatDate(source.uploaded_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Selected source details. */}
          <aside className="rounded-xl border border-[#e7eaf0] bg-white">
            <div className="border-b border-[#e7eaf0] px-5 py-4">
              <h2 className="font-semibold text-[#172033]">
                Source details
              </h2>
              <p className="mt-1 text-xs text-[#778196]">
                Document metadata and processing actions.
              </p>
            </div>

            {selectedSource ? (
              <div className="space-y-4 p-5">
                <div>
                  <span className="text-xs font-medium uppercase tracking-wide text-[#778196]">
                    Document title
                  </span>
                  <h3 className="mt-1 break-words font-semibold text-[#172033]">
                    {selectedSource.title}
                  </h3>
                </div>

                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-xs text-[#778196]">Original filename</p>
                    <p className="mt-1 break-all text-[#344054]">
                      {selectedSource.original_filename}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs text-[#778196]">Source type</p>
                      <p className="mt-1 text-[#344054]">
                        {readableLabel(selectedSource.source_type)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[#778196]">Language</p>
                      <p className="mt-1 text-[#344054]">
                        {readableLabel(selectedSource.language)}
                      </p>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-[#778196]">Jurisdiction</p>
                    <p className="mt-1 text-[#344054]">
                      {selectedSource.jurisdiction || "Not specified"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-[#778196]">Citation</p>
                    <p className="mt-1 break-words text-[#344054]">
                      {selectedSource.citation || "Not provided"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-[#778196]">File size</p>
                    <p className="mt-1 text-[#344054]">
                      {formatFileSize(selectedSource.file_size)}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-[#778196]">MIME type</p>
                    <p className="mt-1 break-all text-[#344054]">
                      {selectedSource.mime_type || "Not available"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-[#778196]">Uploaded by</p>
                    <p className="mt-1 text-[#344054]">
                      {selectedSource.uploaded_by_display}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-[#778196]">Upload date</p>
                    <p className="mt-1 text-[#344054]">
                      {formatDate(selectedSource.uploaded_at)}
                    </p>
                  </div>

                  {selectedSource.description && (
                    <div>
                      <p className="text-xs text-[#778196]">Description</p>
                      <p className="mt-1 whitespace-pre-wrap text-[#344054]">
                        {selectedSource.description}
                      </p>
                    </div>
                  )}

                  <div>
                    <p className="text-xs text-[#778196]">SHA-256 checksum</p>
                    <p className="mt-1 break-all font-mono text-[10px] text-[#667085]">
                      {selectedSource.sha256_checksum || "Not available"}
                    </p>
                  </div>
                </div>

                {selectedSource.file_url && (
                  <a
                    href={selectedSource.file_url}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg border border-[#e7eaf0] px-4 py-3 text-center text-sm font-medium text-[#356df3] hover:bg-[#f5f8ff]"
                  >
                    Open original document ↗
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleExtraction}
                  disabled={extracting}
                  className="w-full rounded-lg bg-[#172d52] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#243f70] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {extracting ? "Processing document..." : "Run extraction"}
                </button>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-[#778196]">
                Select a source document from the repository to view its
                details.
              </div>
            )}
          </aside>
        </section>

        {/* Extraction run information. */}
        {extraction && (
          <section className="rounded-xl border border-[#e7eaf0] bg-white p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div>
                <h2 className="font-semibold text-[#172033]">
                  Extraction run
                </h2>
                <p className="mt-1 text-sm text-[#778196]">
                  {extraction.source_title}
                </p>
              </div>

              <span className="w-fit rounded-full bg-[#eaf0ff] px-3 py-1 text-xs font-semibold text-[#356df3]">
                {readableLabel(extraction.status)}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-[#778196]">Extraction method</p>
                <p className="mt-1 text-sm font-medium text-[#344054]">
                  {readableLabel(extraction.method)}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#778196]">Software</p>
                <p className="mt-1 text-sm font-medium text-[#344054]">
                  {extraction.software_name || "Not specified"}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#778196]">Created</p>
                <p className="mt-1 text-sm font-medium text-[#344054]">
                  {formatDate(extraction.created_at)}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#e7eaf0] pt-4">
              <button
                type="button"
                onClick={() => void loadExtractionResult(extraction.id)}
                disabled={loadingExtractionResult}
                className="rounded-lg bg-[#356df3] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#285bd2] disabled:opacity-60"
              >
                {loadingExtractionResult
                  ? "Loading results..."
                  : "View extraction results"}
              </button>

              <span className="break-all text-xs text-[#778196]">
                Run ID: {extraction.id}
              </span>
            </div>
          </section>
        )}

        {/* Full extraction results. */}
        {extractionResult && (
          <section className="space-y-4 rounded-xl border border-[#e7eaf0] bg-white p-5">
            <div>
              <h2 className="text-lg font-semibold text-[#172033]">
                Extraction results
              </h2>
              <p className="mt-1 text-sm text-[#778196]">
                {extractionResult.source_title}
              </p>
            </div>

            {extractionResult.extracted_content ? (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-lg bg-[#f5f7fb] p-4">
                    <p className="text-xs text-[#778196]">Words extracted</p>
                    <p className="mt-1 text-2xl font-semibold text-[#172033]">
                      {extractionResult.extracted_content.word_count}
                    </p>
                  </div>

                  <div className="rounded-lg bg-[#f5f7fb] p-4">
                    <p className="text-xs text-[#778196]">Characters</p>
                    <p className="mt-1 text-2xl font-semibold text-[#172033]">
                      {extractionResult.extracted_content.character_count}
                    </p>
                  </div>

                  <div className="rounded-lg bg-[#f5f7fb] p-4">
                    <p className="text-xs text-[#778196]">Segments</p>
                    <p className="mt-1 text-2xl font-semibold text-[#172033]">
                      {extractionResult.extracted_content.segments.length}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-sm font-semibold text-[#344054]">
                    Normalized extracted text
                  </h3>
                  <pre className="max-h-[500px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[#e7eaf0] bg-[#f9fafb] p-4 text-xs leading-6 text-[#344054]">
                    {extractionResult.extracted_content.normalized_text ||
                      extractionResult.extracted_content.raw_text ||
                      "No text content was returned."}
                  </pre>
                </div>

                <div>
                  <h3 className="mb-3 text-sm font-semibold text-[#344054]">
                    Content segments
                  </h3>

                  {extractionResult.extracted_content.segments.length === 0 ? (
                    <p className="text-sm text-[#778196]">
                      No individual segments were returned.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {extractionResult.extracted_content.segments.map(
                        (segment) => (
                          <article
                            key={segment.id}
                            className="rounded-lg border border-[#e7eaf0] p-4"
                          >
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#356df3]">
                                Segment {segment.ordinal}
                              </span>
                              <span className="text-xs text-[#778196]">
                                {segment.segment_type}
                                {segment.locator
                                  ? ` · ${segment.locator}`
                                  : ""}
                              </span>
                            </div>

                            <p className="whitespace-pre-wrap text-sm leading-6 text-[#344054]">
                              {segment.text}
                            </p>
                          </article>
                        )
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-lg bg-[#fff8e8] p-4 text-sm text-[#8a5b00]">
                This extraction run has no extracted content. Check its
                status and processing details.
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
