"use client";

/**
 * TRAPRO Extraction Workspace
 * ===========================
 *
 * This workspace allows authenticated users to:
 * - Select an uploaded legal source.
 * - Initiate document extraction.
 * - Retrieve an existing extraction run by UUID.
 * - Inspect extraction metadata and extracted content.
 * - Review individual content segments and their locators.
 *
 * Extraction processing and persistence are handled by Django.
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

/** Source document metadata returned by the Legal Sources API. */
interface SourceDocument {
  id: string;
  title: string;
  original_filename: string;
  file_extension: string;
  file_size: number;
  source_type: string;
  language: string;
  jurisdiction: string;
  citation: string;
  uploaded_at: string;
}

/** Response returned when extraction is initiated. */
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

/** An individual segment produced during extraction. */
interface ContentSegment {
  id: string | number;
  segment_type: string;
  ordinal: number;
  locator: string;
  text: string;
  confidence: number | null;
}

/** Extracted content and its associated segments. */
interface ExtractedContent {
  id: string;
  raw_text: string;
  normalized_text: string;
  detected_language: string;
  character_count: number;
  word_count: number;
  created_at: string;
  segments: ContentSegment[];
}

/** Complete extraction detail response from Django. */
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
  extracted_content: ExtractedContent | null;
}

/** Source library response. */
interface SourceListResponse {
  count: number;
  results: SourceDocument[];
}

/** Format timestamps for display. */
function formatDate(value: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** Convert byte counts into readable file sizes. */
function formatFileSize(bytes: number): string {
  if (!bytes) return "—";

  const units = ["Bytes", "KB", "MB", "GB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );

  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
}

/** Convert technical values into readable labels. */
function readableLabel(value: string): string {
  const labels: Record<string, string> = {
    pending: "Pending",
    running: "Running",
    completed: "Completed",
    failed: "Failed",
    partially_completed: "Partially completed",
    pdf_text: "PDF text extraction",
    ocr: "Optical character recognition",
    spreadsheet: "Spreadsheet extraction",
    csv: "CSV extraction",
    docx: "Word document extraction",
    plain_text: "Plain text extraction",
    other: "Other extraction method",
    en: "English",
    fr: "French",
    bi: "Bilingual",
  };

  return labels[value] ?? value.replaceAll("_", " ");
}

/** Obtain a useful error message from a Django response. */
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

/** Main extraction workspace. */
export default function ExtractionPage() {
  const router = useRouter();

  // Source library state.
  const [sources, setSources] = useState<SourceDocument[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState("");
  const [sourceSearch, setSourceSearch] = useState("");
  const [loadingSources, setLoadingSources] = useState(true);

  // Extraction operation state.
  const [startingExtraction, setStartingExtraction] = useState(false);
  const [loadingResult, setLoadingResult] = useState(false);
  const [currentRun, setCurrentRun] =
    useState<ExtractionStartResponse["extraction"] | null>(null);
  const [result, setResult] = useState<ExtractionResult | null>(null);

  // Run lookup state.
  const [runIdInput, setRunIdInput] = useState("");

  // User feedback.
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  /** Load source documents accessible to the authenticated user. */
  const loadSources = useCallback(async () => {
    setLoadingSources(true);
    setError("");

    try {
      const response = await fetch("/api/v1/sources/", {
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

      // Keep the current selection if it remains accessible.
      setSelectedSourceId((current) => {
        if (current && data.results.some((source) => source.id === current)) {
          return current;
        }

        return data.results[0]?.id ?? "";
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load source documents."
      );
    } finally {
      setLoadingSources(false);
    }
  }, [router]);

  // Load the source library when the page is opened.
  useEffect(() => {
    void loadSources();
  }, [loadSources]);

  /** Find the currently selected source. */
  const selectedSource =
    sources.find((source) => source.id === selectedSourceId) ?? null;

  /** Filter source options locally without making repeated API calls. */
  const filteredSources = sources.filter((source) => {
    const query = sourceSearch.trim().toLowerCase();

    if (!query) return true;

    return (
      source.title.toLowerCase().includes(query) ||
      source.original_filename.toLowerCase().includes(query) ||
      source.jurisdiction.toLowerCase().includes(query)
    );
  });

  /**
   * Start an extraction run for the selected source.
   *
   * The API currently performs extraction synchronously and returns
   * the run identifier after the pipeline finishes.
   */
  async function startExtraction() {
    if (!selectedSource) {
      setError("Select a source document before starting extraction.");
      return;
    }

    setError("");
    setSuccess("");
    setCurrentRun(null);
    setResult(null);
    setStartingExtraction(true);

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

      setCurrentRun(data.extraction);
      setRunIdInput(data.extraction.id);
      setSuccess(data.message ?? "Extraction completed successfully.");

      // Automatically retrieve the full extraction result.
      await retrieveRun(data.extraction.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "The extraction operation failed."
      );
    } finally {
      setStartingExtraction(false);
    }
  }

  /**
   * Retrieve a persisted extraction run by its UUID.
   *
   * This also allows users to inspect runs created in earlier sessions.
   */
  async function retrieveRun(runId: string) {
    const normalizedId = runId.trim();

    if (!normalizedId) {
      setError("Enter an extraction run UUID.");
      return;
    }

    setError("");
    setSuccess("");
    setLoadingResult(true);
    setResult(null);

    try {
      const response = await fetch(
        `/api/v1/extraction/runs/${encodeURIComponent(normalizedId)}/`,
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

      setResult(data);
      setRunIdInput(data.id);

      setCurrentRun({
        id: data.id,
        source_id: data.source_id,
        source_title: data.source_title,
        method: data.method,
        status: data.status,
        software_name: data.software_name,
        software_version: data.software_version,
        created_at: data.created_at,
        started_at: data.started_at,
        completed_at: data.completed_at,
      });

      setSuccess("Extraction run retrieved successfully.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to retrieve this extraction run."
      );
    } finally {
      setLoadingResult(false);
    }
  }

  /** Clear the current result before starting another operation. */
  function clearWorkspace() {
    setCurrentRun(null);
    setResult(null);
    setRunIdInput("");
    setError("");
    setSuccess("");
  }

  return (
    <AppShell
      title="Extraction"
      description="Process legal documents and inspect structured extraction results."
    >
      <div className="space-y-6">

        {/* Workspace heading. */}
        <section>
          <div className="text-sm font-medium text-[#778196]">
            Knowledge Management / Processing
          </div>

          <div className="mt-1 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-2xl font-semibold text-[#172033]">
                Document Extraction
              </h1>
              <p className="mt-1 text-sm text-[#778196]">
                Transform original legal documents into searchable,
                structured text and content segments.
              </p>
            </div>

            <button
              type="button"
              onClick={clearWorkspace}
              className="w-fit rounded-lg border border-[#e7eaf0] px-4 py-2.5 text-sm font-medium text-[#344054] transition hover:bg-white"
            >
              Clear workspace
            </button>
          </div>
        </section>

        {/* Error and success feedback. */}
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

        {/* Extraction overview. */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-[#e7eaf0] bg-white p-5">
            <p className="text-sm text-[#778196]">
              Accessible source documents
            </p>
            <p className="mt-2 text-3xl font-semibold text-[#172033]">
              {sources.length}
            </p>
          </div>

          <div className="rounded-xl border border-[#e7eaf0] bg-white p-5">
            <p className="text-sm text-[#778196]">Current run status</p>
            <p className="mt-2 text-xl font-semibold text-[#172033]">
              {currentRun
                ? readableLabel(currentRun.status)
                : "No active run"}
            </p>
          </div>

          <div className="rounded-xl border border-[#e7eaf0] bg-white p-5">
            <p className="text-sm text-[#778196]">Extracted word count</p>
            <p className="mt-2 text-3xl font-semibold text-[#172033]">
              {result?.extracted_content?.word_count.toLocaleString() ?? "—"}
            </p>
          </div>
        </section>

        {/* Source selection and extraction controls. */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-5">

          <div className="rounded-xl border border-[#e7eaf0] bg-white p-5 xl:col-span-3">
            <div className="mb-5">
              <h2 className="font-semibold text-[#172033]">
                Start a new extraction
              </h2>
              <p className="mt-1 text-sm text-[#778196]">
                Select an uploaded document to initiate the extraction pipeline.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-medium text-[#344054]">
                  Search source documents
                </label>

                <input
                  type="search"
                  value={sourceSearch}
                  onChange={(event) => setSourceSearch(event.target.value)}
                  placeholder="Search by title, filename or jurisdiction..."
                  className="w-full rounded-lg border border-[#e7eaf0] px-3 py-3 text-sm outline-none focus:border-[#356df3]"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-[#344054]">
                  Select source document
                </label>

                <select
                  value={selectedSourceId}
                  onChange={(event) => setSelectedSourceId(event.target.value)}
                  disabled={loadingSources || filteredSources.length === 0}
                  className="w-full rounded-lg border border-[#e7eaf0] bg-white px-3 py-3 text-sm outline-none focus:border-[#356df3] disabled:bg-[#f9fafb]"
                >
                  {loadingSources ? (
                    <option value="">Loading source documents...</option>
                  ) : filteredSources.length === 0 ? (
                    <option value="">No matching source documents</option>
                  ) : (
                    filteredSources.map((source) => (
                      <option key={source.id} value={source.id}>
                        {source.title} — {source.original_filename}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {selectedSource && (
                <div className="rounded-lg border border-[#e7eaf0] bg-[#f9fafb] p-4">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#778196]">
                    Selected document
                  </div>

                  <h3 className="mt-2 font-semibold text-[#172033]">
                    {selectedSource.title}
                  </h3>

                  <div className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-[#778196]">Filename</p>
                      <p className="mt-1 break-all text-[#344054]">
                        {selectedSource.original_filename}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[#778196]">File size</p>
                      <p className="mt-1 text-[#344054]">
                        {formatFileSize(selectedSource.file_size)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[#778196]">Language</p>
                      <p className="mt-1 text-[#344054]">
                        {readableLabel(selectedSource.language)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[#778196]">Jurisdiction</p>
                      <p className="mt-1 text-[#344054]">
                        {selectedSource.jurisdiction || "Not specified"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e7eaf0] pt-4">
                <button
                  type="button"
                  onClick={() => void loadSources()}
                  disabled={loadingSources}
                  className="rounded-lg border border-[#e7eaf0] px-4 py-2.5 text-sm font-medium text-[#344054] hover:bg-[#f9fafb] disabled:opacity-60"
                >
                  Refresh sources
                </button>

                <button
                  type="button"
                  onClick={startExtraction}
                  disabled={!selectedSource || startingExtraction}
                  className="rounded-lg bg-[#172d52] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#243f70] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {startingExtraction
                    ? "Processing document..."
                    : "Start extraction"}
                </button>
              </div>
            </div>
          </div>

          {/* Retrieve an existing run. */}
          <div className="rounded-xl border border-[#e7eaf0] bg-white p-5 xl:col-span-2">
            <h2 className="font-semibold text-[#172033]">
              Retrieve an existing run
            </h2>

            <p className="mt-1 text-sm leading-6 text-[#778196]">
              Enter an extraction run UUID to retrieve its persisted
              metadata and extracted content.
            </p>

            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void retrieveRun(runIdInput);
              }}
            >
              <div>
                <label className="mb-2 block text-sm font-medium text-[#344054]">
                  Extraction run UUID
                </label>

                <input
                  value={runIdInput}
                  onChange={(event) => setRunIdInput(event.target.value)}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  className="w-full rounded-lg border border-[#e7eaf0] px-3 py-3 font-mono text-xs outline-none focus:border-[#356df3]"
                />
              </div>

              <button
                type="submit"
                disabled={loadingResult || !runIdInput.trim()}
                className="w-full rounded-lg border border-[#356df3] px-4 py-3 text-sm font-semibold text-[#356df3] transition hover:bg-[#f5f8ff] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loadingResult ? "Retrieving run..." : "Retrieve results"}
              </button>
            </form>

            <div className="mt-5 rounded-lg bg-[#f5f7fb] p-4">
              <p className="text-xs font-semibold text-[#344054]">
                Run history availability
              </p>
              <p className="mt-1 text-xs leading-5 text-[#778196]">
                The current API supports retrieval by run UUID. A
                searchable historical run list requires a separate
                backend endpoint.
              </p>
            </div>
          </div>
        </section>

        {/* Extraction run metadata. */}
        {currentRun && (
          <section className="rounded-xl border border-[#e7eaf0] bg-white p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div>
                <h2 className="text-lg font-semibold text-[#172033]">
                  Extraction run details
                </h2>
                <p className="mt-1 text-sm text-[#778196]">
                  {currentRun.source_title}
                </p>
              </div>

              <span
                className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${
                  currentRun.status === "completed"
                    ? "bg-green-50 text-green-700"
                    : currentRun.status === "failed"
                      ? "bg-red-50 text-red-700"
                      : "bg-[#eaf0ff] text-[#356df3]"
                }`}
              >
                {readableLabel(currentRun.status)}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-xs text-[#778196]">Extraction method</p>
                <p className="mt-1 text-sm font-medium text-[#344054]">
                  {readableLabel(currentRun.method)}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#778196]">Software</p>
                <p className="mt-1 text-sm font-medium text-[#344054]">
                  {currentRun.software_name || "Not specified"}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#778196]">Started</p>
                <p className="mt-1 text-sm font-medium text-[#344054]">
                  {formatDate(currentRun.started_at)}
                </p>
              </div>

              <div>
                <p className="text-xs text-[#778196]">Completed</p>
                <p className="mt-1 text-sm font-medium text-[#344054]">
                  {formatDate(currentRun.completed_at)}
                </p>
              </div>
            </div>

            <div className="mt-5 border-t border-[#e7eaf0] pt-4">
              <p className="text-xs text-[#778196]">Run identifier</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <code className="break-all rounded-md bg-[#f5f7fb] px-3 py-2 text-xs text-[#344054]">
                  {currentRun.id}
                </code>

                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(currentRun.id);
                    setSuccess("Extraction run UUID copied.");
                  }}
                  className="text-xs font-semibold text-[#356df3] hover:underline"
                >
                  Copy UUID
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Extracted content and processing statistics. */}
        {result && (
          <section className="space-y-5">

            <div className="rounded-xl border border-[#e7eaf0] bg-white p-5">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-lg font-semibold text-[#172033]">
                    Extracted content
                  </h2>
                  <p className="mt-1 text-sm text-[#778196]">
                    {result.source_title}
                  </p>
                </div>

                <span className="text-xs text-[#778196]">
                  {result.extracted_content?.detected_language
                    ? `Detected language: ${readableLabel(
                        result.extracted_content.detected_language
                      )}`
                    : "Language not detected"}
                </span>
              </div>

              {result.extracted_content ? (
                <>
                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="rounded-lg bg-[#f5f7fb] p-4">
                      <p className="text-xs text-[#778196]">
                        Extracted words
                      </p>
                      <p className="mt-2 text-2xl font-semibold text-[#172033]">
                        {result.extracted_content.word_count.toLocaleString()}
                      </p>
                    </div>

                    <div className="rounded-lg bg-[#f5f7fb] p-4">
                      <p className="text-xs text-[#778196]">
                        Extracted characters
                      </p>
                      <p className="mt-2 text-2xl font-semibold text-[#172033]">
                        {result.extracted_content.character_count.toLocaleString()}
                      </p>
                    </div>

                    <div className="rounded-lg bg-[#f5f7fb] p-4">
                      <p className="text-xs text-[#778196]">
                        Content segments
                      </p>
                      <p className="mt-2 text-2xl font-semibold text-[#172033]">
                        {result.extracted_content.segments.length}
                      </p>
                    </div>
                  </div>

                  <div className="mt-6">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#344054]">
                        Normalized text
                      </h3>

                      <button
                        type="button"
                        onClick={() => {
                          const text =
                            result.extracted_content?.normalized_text ??
                            result.extracted_content?.raw_text ??
                            "";

                          void navigator.clipboard?.writeText(text);
                          setSuccess("Extracted text copied.");
                        }}
                        className="text-xs font-semibold text-[#356df3] hover:underline"
                      >
                        Copy extracted text
                      </button>
                    </div>

                    <pre className="max-h-[600px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[#e7eaf0] bg-[#f9fafb] p-4 text-xs leading-6 text-[#344054]">
                      {result.extracted_content.normalized_text ||
                        result.extracted_content.raw_text ||
                        "No extracted text was returned."}
                    </pre>
                  </div>
                </>
              ) : (
                <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                  This extraction run has no associated extracted content.
                  Its run metadata is available above.
                </div>
              )}
            </div>

            {/* Individual extracted segments. */}
            {result.extracted_content &&
              result.extracted_content.segments.length > 0 && (
                <div className="rounded-xl border border-[#e7eaf0] bg-white p-5">
                  <div className="mb-4">
                    <h2 className="font-semibold text-[#172033]">
                      Content segments
                    </h2>
                    <p className="mt-1 text-sm text-[#778196]">
                      Ordered text segments with their original document
                      locators.
                    </p>
                  </div>

                  <div className="space-y-3">
                    {result.extracted_content.segments.map((segment) => (
                      <article
                        key={segment.id}
                        className="rounded-lg border border-[#e7eaf0] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#356df3]">
                            Segment {segment.ordinal}
                          </span>

                          <span className="text-xs text-[#778196]">
                            {readableLabel(segment.segment_type)}
                            {segment.locator
                              ? ` · ${segment.locator}`
                              : ""}
                          </span>
                        </div>

                        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#344054]">
                          {segment.text}
                        </p>

                        {segment.confidence !== null && (
                          <p className="mt-3 text-xs text-[#778196]">
                            Extraction confidence: {segment.confidence}
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
