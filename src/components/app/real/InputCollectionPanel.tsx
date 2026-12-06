import React, { useRef, useState } from "react";
import { FileUp, MessageSquarePlus, Trash2, UploadCloud } from "lucide-react";
import { addPastedMessageSource, uploadProjectFiles } from "@/lib/api";
import type { SourceDocument } from "@/data/appTypes";
import { cn } from "@/lib/utils";

const ACCEPTED_EXT = [".pdf", ".docx", ".txt", ".png", ".jpg", ".jpeg"];
const MAX_FILE_BYTES = 25 * 1024 * 1024;

interface InputCollectionPanelProps {
  projectId: string;
  onSourcesAdded: (added: SourceDocument[]) => void;
}

export const InputCollectionPanel: React.FC<InputCollectionPanelProps> = ({
  projectId,
  onSourcesAdded,
}) => {
  const [tab, setTab] = useState<"message" | "files">("message");
  const [content, setContent] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [senderName, setSenderName] = useState("");
  const [submittingMsg, setSubmittingMsg] = useState(false);

  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateAndQueueFiles = (incoming: FileList | File[]) => {
    setError(null);
    setSuccessNote(null);
    const nextValid: File[] = [];
    const errs: string[] = [];

    Array.from(incoming).forEach((file) => {
      const lower = file.name.toLowerCase();
      const validExt = ACCEPTED_EXT.some((ext) => lower.endsWith(ext));
      if (!validExt) {
        errs.push(
          `${file.name}: unsupported type (allowed: PDF, DOCX, TXT, PNG, JPG, JPEG).`
        );
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        errs.push(`${file.name}: exceeds 25 MB limit.`);
        return;
      }
      nextValid.push(file);
    });

    if (errs.length > 0) {
      setError(errs.join(" "));
    }
    if (nextValid.length > 0) {
      setQueuedFiles((prev) => [...prev, ...nextValid]);
    }
  };

  const handleAddMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) {
      setError("Paste a client message before adding.");
      return;
    }
    setSubmittingMsg(true);
    setError(null);
    setSuccessNote(null);
    try {
      const created = await addPastedMessageSource(projectId, {
        content: content.trim(),
        source_label: sourceLabel.trim() || undefined,
        sender_name: senderName.trim() || undefined,
      });
      setContent("");
      setSourceLabel("");
      setSenderName("");
      onSourcesAdded([created]);
      setSuccessNote(`Saved source "${created.source_label}" (${created.id}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save message.");
    } finally {
      setSubmittingMsg(false);
    }
  };

  const handleUploadFiles = async () => {
    if (queuedFiles.length === 0) {
      setError("Select or drop at least one supported file.");
      return;
    }
    setError(null);
    setSuccessNote(null);
    setUploadProgress(0);
    try {
      const created = await uploadProjectFiles(
        projectId,
        queuedFiles,
        (pct) => setUploadProgress(pct)
      );
      setQueuedFiles([]);
      setUploadProgress(null);
      onSourcesAdded(created);
      setSuccessNote(`Uploaded ${created.length} source file(s) securely.`);
    } catch (err) {
      setUploadProgress(null);
      setError(err instanceof Error ? err.message : "Upload failed.");
    }
  };

  return (
    <section
      aria-label="Add project inputs"
      className="rounded-lg border-2 border-ink bg-white p-4 sm:p-5 shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
            INPUT COLLECTION
          </span>
          <h2 className="font-display text-2xl uppercase text-ink">
            ADD CLIENT EVIDENCE
          </h2>
        </div>

        <div className="inline-flex rounded-full border-[1.5px] border-ink bg-cream-2 p-0.5">
          <button
            type="button"
            onClick={() => {
              setTab("message");
              setError(null);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-ui text-[11px] font-bold uppercase transition-colors",
              tab === "message" ? "bg-haldi text-ink" : "text-ink/75"
            )}
          >
            <MessageSquarePlus size={12} />
            <span>Paste Message</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("files");
              setError(null);
            }}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-ui text-[11px] font-bold uppercase transition-colors",
              tab === "files" ? "bg-haldi text-ink" : "text-ink/75"
            )}
          >
            <FileUp size={12} />
            <span>Upload Documents</span>
          </button>
        </div>
      </div>

      {tab === "message" ? (
        <form onSubmit={handleAddMessage} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="src-label"
                className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
              >
                SOURCE LABEL (OPTIONAL)
              </label>
              <input
                id="src-label"
                type="text"
                value={sourceLabel}
                onChange={(e) => setSourceLabel(e.target.value)}
                placeholder="e.g. WhatsApp Thread, Kickoff Email"
                className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs text-ink"
              />
            </div>

            <div>
              <label
                htmlFor="src-sender"
                className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
              >
                SENDER / CLIENT NAME (OPTIONAL)
              </label>
              <input
                id="src-sender"
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Optional sender name"
                className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-ui text-xs text-ink"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="src-message-body"
              className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1"
            >
              CLIENT MESSAGE / INSTRUCTIONS *
            </label>
            <textarea
              id="src-message-body"
              rows={5}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Paste copied WhatsApp messages, emails, chat conversations, or client instructions..."
              className="w-full rounded-md border-[1.5px] border-ink bg-cream p-3 font-ui text-xs leading-relaxed text-ink"
            />
          </div>

          <button
            type="submit"
            disabled={submittingMsg}
            className="br-btn br-btn-haldi px-4 py-2.5 disabled:opacity-60"
          >
            <MessageSquarePlus size={14} />
            <span>{submittingMsg ? "Saving..." : "Add Message"}</span>
          </button>
        </form>
      ) : (
        <div className="mt-4 space-y-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) {
                validateAndQueueFiles(e.dataTransfer.files);
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                fileInputRef.current?.click();
              }
            }}
            className={cn(
              "cursor-pointer rounded-lg border-2 border-dashed p-6 text-center transition-colors",
              dragActive
                ? "border-ink bg-haldi/30"
                : "border-ink/45 bg-cream hover:bg-cream-2"
            )}
          >
            <UploadCloud size={28} className="mx-auto text-ink/75" />
            <p className="mt-2 font-ui text-xs font-bold text-ink">
              Drag &amp; drop files here, or click to browse
            </p>
            <p className="mt-1 font-mono text-[10px] text-ink/70">
              Supported: PDF, DOCX, TXT, PNG, JPG, JPEG (up to 25 MB each)
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.txt,.png,.jpg,.jpeg"
              onChange={(e) => {
                if (e.target.files?.length) {
                  validateAndQueueFiles(e.target.files);
                }
                e.target.value = "";
              }}
              className="hidden"
            />
          </div>

          {queuedFiles.length > 0 && (
            <div className="space-y-2 rounded-md border-[1.5px] border-ink bg-cream p-3">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                READY TO UPLOAD ({queuedFiles.length})
              </p>
              {queuedFiles.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded border border-ink/25 bg-white px-2.5 py-1.5 font-ui text-xs"
                >
                  <span className="truncate font-semibold text-ink">
                    {f.name}{" "}
                    <span className="font-mono text-[10px] text-ink/60">
                      ({Math.max(1, Math.round(f.size / 1024))} KB)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label={`Remove ${f.name}`}
                    className="text-ink/70 hover:text-kesari"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}

              {uploadProgress !== null && (
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[10px] font-bold">
                    <span>Uploading...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full border border-ink bg-white">
                    <div
                      className="h-full bg-neem transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleUploadFiles}
                disabled={uploadProgress !== null}
                className="br-btn br-btn-haldi px-4 py-2 disabled:opacity-60"
              >
                <FileUp size={14} />
                <span>
                  {uploadProgress !== null
                    ? "Uploading..."
                    : `Upload ${queuedFiles.length} File(s)`}
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded border border-ink bg-[#FFD9C2] p-2.5 font-ui text-xs font-semibold text-ink"
        >
          {error}
        </p>
      )}
      {successNote && (
        <p className="mt-3 rounded border border-ink bg-[#D7F7E3] p-2.5 font-ui text-xs font-semibold text-ink">
          {successNote}
        </p>
      )}

      <p className="mt-4 border-t border-ink/15 pt-3 font-mono text-[10px] text-ink/60">
        Future planned inputs: email exports (.eml/.mbox), ZIP image collections, and captured website pages.
      </p>
    </section>
  );
};
