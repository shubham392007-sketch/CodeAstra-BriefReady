import React, { useEffect, useState } from "react";
import { Cpu, Globe, X } from "lucide-react";
import { createProject, getProcessingCapabilitiesApi } from "@/lib/api";
import type {
  ProcessingCapabilities,
  ProcessingMode,
  RealProject,
} from "@/data/appTypes";
import { cn } from "@/lib/utils";

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (project: RealProject) => void;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState("");
  const [clientName, setClientName] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [processingMode, setProcessingMode] =
    useState<ProcessingMode>("online");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capabilities, setCapabilities] =
    useState<ProcessingCapabilities | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void getProcessingCapabilitiesApi()
      .then((caps) => {
        if (!active) return;
        setCapabilities(caps);
        if (caps.cloud_deployment && !caps.offline.available) {
          setProcessingMode("online");
        }
      })
      .catch(() => {
        // Capability probe failure leaves defaults selectable
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const cloudOfflineUnavailable = Boolean(
    capabilities?.cloud_deployment && !capabilities.offline.available
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Project name is required.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const created = await createProject({
        name: name.trim(),
        client_name: clientName.trim() || undefined,
        category: category.trim() || undefined,
        description: description.trim() || undefined,
        processing_mode: processingMode,
      });

      setName("");
      setClientName("");
      setCategory("");
      setDescription("");
      onCreated(created);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create project."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
        <div className="flex items-start justify-between gap-3 border-b-[1.5px] border-ink/15 pb-3">
          <div>
            <span className="inline-block rounded-[6px] border-[1.5px] border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
              NEW PROJECT
            </span>
            <h2
              id="create-project-title"
              className="mt-2 font-display text-3xl uppercase text-ink"
            >
              CREATE BRIEFREADY PROJECT
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="proj-name"
                className="block font-mono text-[10px] font-bold uppercase text-ink/75 mb-1"
              >
                PROJECT NAME *
              </label>
              <input
                id="proj-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Client E-Commerce Redesign"
                className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
              />
            </div>

            <div>
              <label
                htmlFor="proj-client"
                className="block font-mono text-[10px] font-bold uppercase text-ink/75 mb-1"
              >
                CLIENT / ORGANIZATION
              </label>
              <input
                id="proj-client"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g. Studio North"
                className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="proj-category"
              className="block font-mono text-[10px] font-bold uppercase text-ink/75 mb-1"
            >
              PROJECT CATEGORY
            </label>
            <input
              id="proj-category"
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Web App, Brand Identity, Mobile MVP"
              className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="proj-desc"
              className="block font-mono text-[10px] font-bold uppercase text-ink/75 mb-1"
            >
              SHORT DESCRIPTION
            </label>
            <textarea
              id="proj-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional summary of the engagement..."
              className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs text-ink"
            />
          </div>

          {/* Processing Mode Selection — Zero API Keys Required */}
          <div className="rounded-lg border-2 border-ink bg-cream-2 p-4 space-y-3">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/75">
              PROCESSING MODE (PER PROJECT)
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setProcessingMode("online")}
                className={cn(
                  "rounded-lg border-2 border-ink p-3.5 text-left transition-all",
                  processingMode === "online"
                    ? "bg-[#DDF0FA] shadow-sticker"
                    : "bg-white hover:bg-cream"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display text-xl uppercase text-ink">
                    <Globe size={16} />
                    <span>Online Processing</span>
                  </div>
                  <span className="rounded border border-ink bg-white px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">
                    Cloud
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] font-bold uppercase text-ink/70">
                  Powered by Sarvam AI
                </p>
                <p className="mt-1 font-ui text-[11px] text-ink/80">
                  Use BriefReady&apos;s cloud AI processing powered by Sarvam AI. Suitable for understanding client messages, documents and screenshots.
                </p>
                <p className="mt-1.5 font-mono text-[10px] font-semibold text-ink/70">
                  Retrieval: Keyword-only evidence matching (no cloud vector embeddings).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setProcessingMode("offline")}
                className={cn(
                  "rounded-lg border-2 border-ink p-3.5 text-left transition-all",
                  processingMode === "offline"
                    ? "bg-[#D7F7E3] shadow-sticker"
                    : "bg-white hover:bg-cream"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-display text-xl uppercase text-ink">
                    <Cpu size={16} />
                    <span>Offline Processing</span>
                  </div>
                  <span className="rounded border border-ink bg-white px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase">
                    {capabilities?.worker?.state === "online"
                      ? "Central Server Online"
                      : capabilities?.worker?.state === "busy"
                        ? `Central Server Busy (${capabilities.worker.running_jobs} active)`
                        : capabilities?.worker?.state === "offline"
                          ? "Central Server Offline (Queues)"
                          : cloudOfflineUnavailable
                            ? "Central Server Unavailable"
                            : "Local"}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] font-bold uppercase text-ink/70">
                  Powered by Central Local AI Server — Ollama (qwen3:8b · OCR · ChromaDB)
                </p>
                <p className="mt-1 font-ui text-[11px] text-ink/80">
                  {capabilities?.worker?.detail ||
                    (cloudOfflineUnavailable
                      ? capabilities?.offline.detail ||
                        "No default cloud Ollama server is configured. Create in Online Mode, then configure an external HTTPS Ollama endpoint in Project Settings."
                      : capabilities?.offline.detail ||
                        "Runs on BriefReady's central local AI processing server, not on your own device. Jobs queue automatically if the central server is temporarily offline.")}
                </p>
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border-[1.5px] border-ink bg-[#FFD9C2] px-3 py-2 font-ui text-xs font-bold text-ink"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="br-btn br-btn-ghost px-4 py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="br-btn br-btn-haldi px-5 py-2.5 disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Create Project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
