import React, { useState } from "react";
import {
  Eye,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { deleteProjectSource, retryProjectSource } from "@/lib/api";
import type { SourceDocument } from "@/data/appTypes";

interface SourceListPanelProps {
  projectId: string;
  sources: SourceDocument[];
  onSourceUpdated: (updated: SourceDocument) => void;
  onSourceDeleted: (sourceId: string) => void;
}

export const SourceListPanel: React.FC<SourceListPanelProps> = ({
  projectId,
  sources,
  onSourceUpdated,
  onSourceDeleted,
}) => {
  const [selectedSource, setSelectedSource] = useState<SourceDocument | null>(
    null
  );
  const [confirmDelete, setConfirmDelete] = useState<SourceDocument | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
          {sources.map((src) => (
            <article
              key={src.id}
              className="rounded-md border-2 border-ink bg-white p-3.5 shadow-sticker"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded border border-ink bg-cream px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                      {renderIcon(src.source_type)}
                      <span>{src.source_type}</span>
                    </span>
                    <span className="rounded border border-ink/30 bg-cream-2 px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink">
                      {src.processing_mode_used.toUpperCase()}
                    </span>
                    <span className="rounded border border-ink bg-[#D7F7E3] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                      {src.processing_status}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-ui text-sm font-bold text-ink truncate">
                    {src.source_label}
                  </h3>
                  <p className="mt-0.5 font-mono text-[10px] text-ink/65">
                    {src.id} · {src.mime_type} ·{" "}
                    {Math.max(1, Math.round(src.file_size / 1024))} KB
                    {src.sender_name ? ` · From ${src.sender_name}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedSource(src)}
                    className="br-btn br-btn-ghost px-2.5 py-1.5 text-[10px]"
                  >
                    <Eye size={12} />
                    <span>Details</span>
                  </button>
                  {src.error_status && (
                    <button
                      type="button"
                      onClick={() => handleRetry(src)}
                      disabled={busyId === src.id}
                      className="br-btn br-btn-mor px-2.5 py-1.5 text-[10px]"
                    >
                      <RefreshCw size={12} />
                      <span>Retry</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(src)}
                    aria-label={`Remove ${src.source_label}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded border-[1.5px] border-ink bg-cream text-ink hover:bg-[#FFD9C2]"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* View Source Details Modal */}
      {selectedSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="source-detail-title"
        >
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3 border-b-[1.5px] border-ink/15 pb-3">
              <div>
                <span className="font-mono text-[10px] font-bold uppercase text-ink/65">
                  {selectedSource.id} · {selectedSource.mime_type}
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
                aria-label="Close source details"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 rounded-md border-[1.5px] border-ink bg-white p-3 font-ui text-xs">
              <div>
                <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
                  EXTRACTION STATUS
                </dt>
                <dd className="mt-0.5 font-bold text-ink">
                  {selectedSource.extraction_status}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
                  UPLOADED AT
                </dt>
                <dd className="mt-0.5 font-mono text-[11px] text-ink">
                  {new Date(selectedSource.uploaded_at).toLocaleString()}
                </dd>
              </div>
            </dl>

            {selectedSource.raw_text && (
              <div className="mt-4">
                <p className="font-mono text-[10px] font-bold uppercase text-ink/65 mb-1.5">
                  ORIGINAL TEXT CONTENT
                </p>
                <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-md border-[1.5px] border-ink bg-white p-3.5 font-mono text-xs text-ink">
                  {selectedSource.raw_text}
                </pre>
              </div>
            )}

            {selectedSource.has_file && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border-[1.5px] border-ink bg-white p-3">
                <span className="font-ui text-xs font-semibold text-ink">
                  Original uploaded file preserved on backend storage.
                </span>
                <a
                  href={`/api/projects/${encodeURIComponent(
                    projectId
                  )}/sources/${encodeURIComponent(selectedSource.id)}/file`}
                  target="_blank"
                  rel="noreferrer"
                  className="br-btn br-btn-haldi px-3.5 py-2 text-[11px]"
                >
                  View Original File
                </a>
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
              Permanently remove{" "}
              <strong>{confirmDelete.source_label}</strong> from this project?
              Original file evidence will be deleted.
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
