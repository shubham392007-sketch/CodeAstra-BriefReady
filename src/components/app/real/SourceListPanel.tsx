import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Eye,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteProjectSource,
  getSourceDetails,
  openSourceFileApi,
  retryProjectSource,
} from "@/lib/api";
import type { SourceDetailsResponse, SourceDocument } from "@/data/appTypes";
import { cn } from "@/lib/utils";

interface SourceListPanelProps {
  projectId: string;
  sources: SourceDocument[];
  onSourceUpdated: (updated: SourceDocument) => void;
  onSourceDeleted: (sourceId: string) => void;
  externalOpenSourceId?: string | null;
  onClearExternalOpen?: () => void;
}

const STATUS_BADGE: Record<string, string> = {
  Completed: "bg-neem text-ink border-ink",
  "Partially Completed": "bg-haldi text-ink border-ink",
  Failed: "bg-kesari text-cream border-ink",
  Queued: "bg-cream-2 text-ink border-ink",
  Extracting: "bg-[#DDF0FA] text-ink border-ink",
  Normalizing: "bg-[#DDF0FA] text-ink border-ink",
  Indexing: "bg-[#DDF0FA] text-ink border-ink",
};

export const SourceListPanel: React.FC<SourceListPanelProps> = ({
  projectId,
  sources,
  onSourceUpdated,
  onSourceDeleted,
  externalOpenSourceId,
  onClearExternalOpen,
}) => {
  const [selectedSource, setSelectedSource] = useState<SourceDocument | null>(
    null
  );
  const [details, setDetails] = useState<SourceDetailsResponse | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailTab, setDetailTab] = useState<"blocks" | "evidence" | "original">(
    "blocks"
  );
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SourceDocument | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openDetails = async (src: SourceDocument) => {
    setSelectedSource(src);
    setDetailTab("blocks");
    setActiveBlockId(null);
    setLoadingDetails(true);
    try {
      const res = await getSourceDetails(projectId, src.id);
      setDetails(res);
    } catch {
      setDetails(null);
    } finally {
      setLoadingDetails(false);
    }
  };

  useEffect(() => {
    if (!externalOpenSourceId) return;
    const match = sources.find((s) => s.id === externalOpenSourceId);
    if (match) {
      openDetails(match);
      onClearExternalOpen?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOpenSourceId]);

  const handleRetry = async (src: SourceDocument) => {
    setBusyId(src.id);
    setError(null);
    try {
      const updated = await retryProjectSource(projectId, src.id);
      onSourceUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retry failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (src: SourceDocument) => {
    setBusyId(src.id);
    setError(null);
    try {
      await deleteProjectSource(projectId, src.id);
      setConfirmDelete(null);
      if (selectedSource?.id === src.id) setSelectedSource(null);
      onSourceDeleted(src.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  };

  const renderIcon = (type: SourceDocument["source_type"]) => {
    if (type === "message") return <MessageSquare size={14} />;
    if (type === "image") return <ImageIcon size={14} />;
    return <FileText size={14} />;
  };

  return (
    <section
      aria-label="Uploaded project sources"
      className="rounded-lg border-2 border-ink bg-cream-2 p-4 sm:p-5 shadow-card"
    >
      <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
            STORED EVIDENCE ({sources.length})
          </span>
          <h2 className="font-display text-2xl uppercase text-ink">
            PROJECT SOURCES
          </h2>
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded border border-ink bg-[#FFD9C2] p-2.5 font-ui text-xs font-semibold text-ink">
          {error}
        </p>
      )}

      {sources.length === 0 ? (
        <div className="mt-4 rounded-lg border-2 border-dashed border-ink/40 bg-cream p-8 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            NO SOURCES YET
          </p>
          <p className="mt-1 font-ui text-xs text-ink/75">
            Add a client message or upload a document to begin extracting requirements.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {sources.map((src) => {
            const statusCls =
              STATUS_BADGE[src.processing_status] ??
              "bg-cream-2 text-ink border-ink";
            return (
              <article
                key={src.id}
                className="rounded-md border-2 border-ink bg-white p-3.5 shadow-sticker"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-ink bg-cream px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                      {renderIcon(src.source_type)}
                      <span>{src.source_type}</span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded border border-ink/30 bg-cream-2 px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink">
                      {src.processing_mode_used.toUpperCase()}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase",
                        statusCls
                      )}
                    >
                      {src.processing_status}
                    </span>
                    {(src.warnings?.length ?? 0) > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-ink bg-haldi px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                        <AlertTriangle size={10} />
                        {src.warnings!.length} warning
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openDetails(src)}
                      className="br-btn br-btn-ghost whitespace-nowrap px-2.5 py-1.5 text-[10px]"
                    >
                      <Eye size={12} />
                      <span>Source Viewer</span>
                    </button>
                    {(src.processing_status === "Failed" ||
                      src.processing_status === "Partially Completed") && (
                      <button
                        type="button"
                        onClick={() => handleRetry(src)}
                        disabled={busyId === src.id}
                        className="br-btn br-btn-mor whitespace-nowrap px-2.5 py-1.5 text-[10px]"
                      >
                        <RefreshCw size={12} />
                        <span>Retry</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(src)}
                      aria-label={`Remove ${src.source_label}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border-[1.5px] border-ink bg-cream text-ink hover:bg-[#FFD9C2]"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="mt-2.5 min-w-0">
                  <h3 className="font-ui text-sm font-bold text-ink break-words">
                    {src.source_label}
                  </h3>
                  <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] text-ink/65">
                    <span className="break-all">{src.id}</span>
                    <span>·</span>
                    <span className="break-all">{src.mime_type}</span>
                    <span>·</span>
                    <span className="whitespace-nowrap">
                      {Math.max(1, Math.round(src.file_size / 1024))} KB
                    </span>
                    {src.sender_name && (
                      <>
                        <span>·</span>
                        <span>From {src.sender_name}</span>
                      </>
                    )}
                  </p>
                  {src.error_status && (
                    <p className="mt-1.5 font-ui text-[11px] font-semibold text-kesari break-words">
                      {src.error_status}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Source Viewer Modal */}
      {selectedSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="source-detail-title"
        >
          <div className="w-full max-w-3xl max-h-[88vh] overflow-hidden rounded-lg border-2 border-ink bg-cream shadow-card">
            <div className="max-h-[88vh] overflow-y-auto p-6 pr-4">
            <div className="flex items-start justify-between gap-3 border-b-[1.5px] border-ink/15 pb-3">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
                  {selectedSource.id} · {selectedSource.source_type.toUpperCase()} ·{" "}
                  {selectedSource.processing_status}
                </span>
                <h3
                  id="source-detail-title"
                  className="mt-1 font-display text-2xl uppercase text-ink"
                >
                  {selectedSource.source_label}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSource(null)}
                aria-label="Close source viewer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>

            {/* Tabs */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-full border-[1.5px] border-ink bg-cream-2 p-0.5">
                {(
                  [
                    {
                      id: "blocks",
                      label: `Extracted Blocks (${details?.blocks.length ?? 0})`,
                    },
                    {
                      id: "evidence",
                      label: `Evidence Units (${details?.evidence.length ?? 0})`,
                    },
                    { id: "original", label: "Original & Warnings" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDetailTab(t.id)}
                    className={cn(
                      "rounded-full px-3 py-1 font-ui text-[11px] font-bold uppercase transition-colors",
                      detailTab === t.id ? "bg-haldi text-ink" : "text-ink/75"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {selectedSource.has_file && (
                <button
                  type="button"
                  onClick={() => {
                    void openSourceFileApi(
                      projectId,
                      selectedSource.id,
                      selectedSource.original_filename || undefined
                    ).catch((err) =>
                      setError(
                        err instanceof Error
                          ? err.message
                          : "Failed to open source file."
                      )
                    );
                  }}
                  className="br-btn br-btn-haldi px-3 py-1.5 text-[11px]"
                >
                  Open Original File
                </button>
              )}
            </div>

            {loadingDetails ? (
              <div className="mt-4 h-32 animate-pulse rounded-md bg-cream-2" />
            ) : (
              <div className="mt-4 space-y-3">
                {detailTab === "blocks" && (
                  <>
                    {(details?.blocks.length ?? 0) === 0 ? (
                      <p className="rounded-md border border-dashed border-ink/40 bg-white p-4 font-ui text-xs text-ink/75">
                        No extracted blocks available yet.
                      </p>
                    ) : (
                      details!.blocks.map((blk) => (
                        <div
                          key={blk.id}
                          className={cn(
                            "rounded-md border-[1.5px] border-ink bg-white p-3.5",
                            activeBlockId === blk.id &&
                              "ring-2 ring-jamun bg-haldi/15"
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-bold text-ink/65 mb-1.5">
                            <span>
                              #{blk.sequence_number} · {blk.content_type} ·{" "}
                              {blk.extraction_method}
                            </span>
                            <span>
                              {[
                                blk.page_number !== null
                                  ? `Page ${blk.page_number}`
                                  : null,
                                blk.paragraph_number !== null
                                  ? `Para ${blk.paragraph_number}`
                                  : null,
                                blk.line_start !== null
                                  ? `Lines ${blk.line_start}-${blk.line_end}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "Location metadata n/a"}
                            </span>
                          </div>
                          <pre className="whitespace-pre-wrap font-ui text-xs leading-relaxed text-ink">
                            {blk.content}
                          </pre>
                        </div>
                      ))
                    )}
                  </>
                )}

                {detailTab === "evidence" && (
                  <>
                    {(details?.evidence.length ?? 0) === 0 ? (
                      <p className="rounded-md border border-dashed border-ink/40 bg-white p-4 font-ui text-xs text-ink/75">
                        No evidence units segmented yet.
                      </p>
                    ) : (
                      details!.evidence.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => {
                            setActiveBlockId(ev.block_id);
                            setDetailTab("blocks");
                          }}
                          className="w-full rounded-md border-[1.5px] border-ink bg-white p-3 text-left hover:bg-haldi/25 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold text-ink/65">
                            <span>
                              {ev.id} · {ev.evidence_type}
                            </span>
                            <span>Jump to Block →</span>
                          </div>
                          <p className="mt-1 font-ui text-xs font-semibold text-ink">
                            &ldquo;{ev.exact_quote}&rdquo;
                          </p>
                        </button>
                      ))
                    )}
                  </>
                )}

                {detailTab === "original" && (
                  <div className="space-y-3">
                    {(selectedSource.warnings?.length ?? 0) > 0 && (
                      <div className="rounded-md border-[1.5px] border-ink bg-[#FBF3B5] p-3">
                        <p className="font-mono text-[10px] font-bold uppercase text-ink">
                          EXTRACTION WARNINGS
                        </p>
                        <ul className="mt-1 list-disc pl-4 font-ui text-xs text-ink">
                          {selectedSource.warnings!.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {selectedSource.raw_text ? (
                      <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border-[1.5px] border-ink bg-white p-3.5 font-mono text-xs text-ink">
                        {selectedSource.raw_text}
                      </pre>
                    ) : (
                      <p className="rounded-md border border-ink/25 bg-white p-3 font-ui text-xs text-ink/80">
                        Original binary file ({selectedSource.mime_type}) is
                        preserved intact on disk. Use &ldquo;Open Original
                        File&rdquo; above to inspect it.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedSource(null)}
                className="br-btn br-btn-ghost px-4 py-2"
              >
                Close
              </button>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <h3 className="font-display text-2xl uppercase text-ink">
              REMOVE SOURCE?
            </h3>
            <p className="mt-2 font-ui text-xs text-ink/80">
              Permanently remove <strong>{confirmDelete.source_label}</strong>,
              its extracted blocks, evidence units, and ChromaDB index entries?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="br-btn br-btn-ghost px-4 py-2"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmDelete.id}
                onClick={() => handleDelete(confirmDelete)}
                className="br-btn bg-kesari text-cream px-4 py-2"
              >
                {busyId === confirmDelete.id ? "Removing..." : "Remove Source"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
