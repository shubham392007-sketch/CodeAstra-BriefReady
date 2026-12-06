import React, { useState } from "react";
import { Cpu, Globe, X } from "lucide-react";
import { createProject } from "@/lib/api";
import type { ProcessingMode, RealProject } from "@/data/appTypes";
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
    useState<ProcessingMode>("offline");
  const [sarvamKey, setSarvamKey] = useState("");
  const [ollamaUrl, setOllamaUrl] = useState("http://127.0.0.1:11434");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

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
        sarvam_api_key:
          processingMode === "online" && sarvamKey.trim()
            ? sarvamKey.trim()
            : undefined,
        ollama_base_url:
          processingMode === "offline" ? ollamaUrl.trim() : undefined,
      });

      // Clear sensitive inputs immediately after submission
      setName("");
      setClientName("");
      setCategory("");
      setDescription("");
      setSarvamKey("");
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
                CLIENT / ORGANIZATION (OPTIONAL)
              </label>
              <input
                id="proj-client"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Optional client name"
                className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="proj-category"
                className="block font-mono text-[10px] font-bold uppercase text-ink/75 mb-1"
              >
                PROJECT CATEGORY (OPTIONAL)
              </label>
              <input
                id="proj-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Website Development, Mobile App"
                className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
              />
            </div>

            <div>
              <label
                htmlFor="proj-desc"
                className="block font-mono text-[10px] font-bold uppercase text-ink/75 mb-1"
              >
                DESCRIPTION (OPTIONAL)
              </label>
              <input
                id="proj-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short scope context"
                className="w-full rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold text-ink"
              />
            </div>
          </div>

          {/* Required Processing Mode Selection */}
          <div>
            <p className="font-mono text-[10px] font-bold uppercase text-ink/75 mb-2">
              PROCESSING MODE * (INDEPENDENT PER PROJECT)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setProcessingMode("online")}
                aria-pressed={processingMode === "online"}
                className={cn(
                  "rounded-lg border-2 border-ink p-3.5 text-left transition-all",
                  processingMode === "online"
                    ? "bg-[#DDF0FA] shadow-btn"
                    : "bg-white hover:bg-cream-2"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-display text-xl uppercase text-ink">
                    <Globe size={16} />
                    ONLINE MODE
                  </span>
                  <span className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                    Sarvam AI
                  </span>
                </div>
                <p className="mt-1 font-ui text-xs text-ink/80">
                  Processing uses this project&rsquo;s encrypted Sarvam API subscription key.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setProcessingMode("offline")}
                aria-pressed={processingMode === "offline"}
                className={cn(
                  "rounded-lg border-2 border-ink p-3.5 text-left transition-all",
                  processingMode === "offline"
                    ? "bg-[#D7F7E3] shadow-btn"
                    : "bg-white hover:bg-cream-2"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-display text-xl uppercase text-ink">
                    <Cpu size={16} />
                    OFFLINE MODE
                  </span>
                  <span className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                    Ollama · qwen3:8b
                  </span>
                </div>
                <p className="mt-1 font-ui text-xs text-ink/80">
                  Processing is performed locally via your Ollama service (qwen3:8b).
                </p>
              </button>
            </div>
          </div>

          {processingMode === "online" ? (
            <div className="rounded-md border-[1.5px] border-ink bg-white p-3.5">
              <label
                htmlFor="sarvam-key-create"
                className="block font-mono text-[10px] font-bold uppercase text-ink/75 mb-1"
              >
                SARVAM API SUBSCRIPTION KEY (ENCRYPTED AT REST ON BACKEND)
              </label>
              <input
                id="sarvam-key-create"
                type="password"
                autoComplete="off"
                value={sarvamKey}
                onChange={(e) => setSarvamKey(e.target.value)}
                placeholder="Optional now — required before Online AI processing"
                className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-mono text-xs text-ink"
              />
              <p className="mt-1 font-ui text-[11px] text-ink/70">
                Sent to the backend and encrypted at rest. Never stored in browser storage or returned in responses.
              </p>
            </div>
          ) : (
            <div className="rounded-md border-[1.5px] border-ink bg-white p-3.5">
              <label
                htmlFor="ollama-url-create"
                className="block font-mono text-[10px] font-bold uppercase text-ink/75 mb-1"
              >
                LOCAL OLLAMA ENDPOINT
              </label>
              <input
                id="ollama-url-create"
                type="url"
                value={ollamaUrl}
                onChange={(e) => setOllamaUrl(e.target.value)}
                className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-mono text-xs text-ink"
              />
              <p className="mt-1 font-ui text-[11px] text-ink/70">
                Checks local Ollama availability and whether <code>qwen3:8b</code> is installed.
              </p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-md border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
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
              className="br-btn br-btn-haldi px-5 py-2.5 disabled:opacity-60"
            >
              {submitting ? "Creating..." : "Create Project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
