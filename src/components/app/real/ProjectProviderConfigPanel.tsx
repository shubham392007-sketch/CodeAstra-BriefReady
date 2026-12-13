import React, { useEffect, useState } from "react";
import { CheckCircle2, Cpu, Globe, RefreshCw } from "lucide-react";
import {
  getProcessingCapabilitiesApi,
  testProjectConfig,
  updateProjectConfig,
} from "@/lib/api";
import type {
  ProcessingCapabilities,
  ProcessingMode,
  ProjectProcessingConfig,
} from "@/data/appTypes";
import { cn } from "@/lib/utils";

interface ProjectProviderConfigPanelProps {
  projectId: string;
  config: ProjectProcessingConfig | null;
  onConfigUpdated: (next: ProjectProcessingConfig) => void;
}

const STATUS_BADGE_MAP: Record<string, string> = {
  Connected: "bg-neem text-ink border-ink",
  Ready: "bg-neem text-ink border-ink",
  "Invalid Key": "bg-kesari text-cream border-ink",
  "Connection Failed": "bg-kesari text-cream border-ink",
  Unavailable: "bg-kesari text-cream border-ink",
  "Model Not Installed": "bg-haldi text-ink border-ink",
  "Not Configured": "bg-taupe text-ink border-ink",
};

export const ProjectProviderConfigPanel: React.FC<
  ProjectProviderConfigPanelProps
> = ({ projectId, config, onConfigUpdated }) => {
  const [mode, setMode] = useState<ProcessingMode>(
    config?.processing_mode ?? "online"
  );
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState<string>(
    config?.ollama_base_url ?? ""
  );
  const [ollamaApiKey, setOllamaApiKey] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [capabilities, setCapabilities] =
    useState<ProcessingCapabilities | null>(null);

  useEffect(() => {
    if (config) {
      setMode(config.processing_mode);
      setOllamaBaseUrl(config.ollama_base_url ?? "");
    }
  }, [config]);

  useEffect(() => {
    let active = true;
    void getProcessingCapabilitiesApi()
      .then((caps) => {
        if (active) setCapabilities(caps);
      })
      .catch(() => {
        // Capability check is advisory
      });
    return () => {
      active = false;
    };
  }, []);

  const cloudOfflineUnavailable = Boolean(
    capabilities?.cloud_deployment && !capabilities.offline.available
  );

  const handleSaveMode = async (nextMode: ProcessingMode) => {
    setMode(nextMode);
    setError(null);
    setFeedback(null);
    if (
      nextMode === "offline" &&
      cloudOfflineUnavailable &&
      !ollamaBaseUrl.trim()
    ) {
      setFeedback(
        "Enter your external authenticated HTTPS Ollama endpoint below and save to enable Offline Mode."
      );
      return;
    }
    setSaving(true);
    try {
      const updated = await updateProjectConfig(projectId, {
        processing_mode: nextMode,
        ...(nextMode === "offline" && ollamaBaseUrl.trim()
          ? { ollama_base_url: ollamaBaseUrl.trim() }
          : {}),
        ...(nextMode === "offline" && ollamaApiKey.trim()
          ? { ollama_api_key: ollamaApiKey.trim() }
          : {}),
      });
      onConfigUpdated(updated);
      setOllamaApiKey("");
      setFeedback(
        nextMode === "online"
          ? "Switched to Online Processing (Powered by Sarvam AI)."
          : "Switched to Offline Processing (Powered by Ollama)."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update processing mode."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOfflineEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await updateProjectConfig(projectId, {
        processing_mode: "offline",
        ollama_base_url: ollamaBaseUrl.trim() || undefined,
        ollama_api_key: ollamaApiKey.trim() || undefined,
      });
      onConfigUpdated(updated);
      setOllamaApiKey("");
      setFeedback(
        "Saved Offline Mode endpoint settings. Click Check Availability to verify connection."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save Ollama endpoint."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCheckAvailability = async () => {
    setTesting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await testProjectConfig(projectId);
      onConfigUpdated(res.config);
      if (res.test_result.status === "Connected") {
        setFeedback("Processing engine is ready.");
      } else {
        setError(res.test_result.detail || "Service temporarily unavailable.");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Availability check failed."
      );
    } finally {
      setTesting(false);
    }
  };

  const statusText = config?.configuration_status ?? "Ready";
  const statusCls =
    STATUS_BADGE_MAP[statusText] ?? "bg-cream-2 text-ink border-ink";

  return (
    <section
      aria-label="Project Processing Mode"
      className="rounded-lg border-2 border-ink bg-white p-4 sm:p-5 shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
            PROJECT-LEVEL AI ROUTING
          </span>
          <h2 className="font-display text-2xl uppercase text-ink">
            PROCESSING MODE
          </h2>
        </div>

        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-[6px] border-[1.5px] px-2.5 py-1 font-mono text-[11px] font-bold uppercase",
            statusCls
          )}
        >
          {statusText === "Connected" || statusText === "Ready" ? (
            <CheckCircle2 size={13} />
          ) : null}
          <span>{statusText}</span>
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleSaveMode("online")}
          className={cn(
            "rounded-lg border-2 border-ink p-3.5 text-left transition-all",
            mode === "online"
              ? "bg-[#DDF0FA] shadow-sticker"
              : "bg-cream-2 hover:bg-cream"
          )}
        >
          <div className="flex items-center gap-2 font-display text-xl uppercase text-ink">
            <Globe size={16} />
            <span>Online Mode</span>
          </div>
          <p className="mt-1 font-mono text-[10px] font-bold uppercase text-ink/70">
            Powered by Sarvam AI
          </p>
          <p className="mt-1 font-ui text-[11px] text-ink/80">
            Cloud processing for client messages, documents, and screenshots.
          </p>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={() => handleSaveMode("offline")}
          className={cn(
            "rounded-lg border-2 border-ink p-3.5 text-left transition-all",
            mode === "offline"
              ? "bg-[#D7F7E3] shadow-sticker"
              : "bg-cream-2 hover:bg-cream"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-xl uppercase text-ink">
              <Cpu size={16} />
              <span>Offline Mode</span>
            </div>
            <span className="rounded border border-ink bg-white px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
              {capabilities?.worker?.state === "online"
                ? "Central Server Online"
                : capabilities?.worker?.state === "busy"
                  ? `Busy (${capabilities.worker.running_jobs} active)`
                  : capabilities?.worker?.state === "offline"
                    ? "Offline (Queues)"
                    : cloudOfflineUnavailable
                      ? "External URL"
                      : "Local"}
            </span>
          </div>
          <p className="mt-1 font-mono text-[10px] font-bold uppercase text-ink/70">
            Powered by Central Local AI Server — Ollama
          </p>
          <p className="mt-1 font-ui text-[11px] text-ink/80">
            {capabilities?.worker?.detail ||
              (cloudOfflineUnavailable
                ? "Connect an external authenticated HTTPS Ollama instance (qwen3:8b, glm-ocr:latest, nomic-embed-text) with pgvector retrieval."
                : capabilities?.offline.detail ||
                  "Runs on BriefReady's central local AI server (qwen3:8b, glm-ocr, nomic-embed-text), not on your own device.")}
          </p>
          {capabilities?.worker && (capabilities.worker.queued_source_jobs + capabilities.worker.queued_analysis_jobs > 0) && (
            <p className="mt-1 font-mono text-[10px] text-ink/70">
              Queue: {capabilities.worker.queued_source_jobs} source(s),{" "}
              {capabilities.worker.queued_analysis_jobs} analysis job(s) waiting
            </p>
          )}
        </button>
      </div>

      {mode === "offline" && (
        <form
          onSubmit={handleSaveOfflineEndpoint}
          className="mt-3 space-y-2.5 rounded-md border-[1.5px] border-ink bg-cream-2/70 p-3"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span className="block font-mono text-[10px] font-bold uppercase text-ink/75">
                Ollama Endpoint URL
              </span>
              <input
                type="url"
                value={ollamaBaseUrl}
                onChange={(e) => setOllamaBaseUrl(e.target.value)}
                placeholder={
                  capabilities?.cloud_deployment
                    ? "https://ollama.your-domain.example"
                    : "http://127.0.0.1:11434"
                }
                className="mt-1 w-full rounded border-[1.5px] border-ink bg-white px-2.5 py-1.5 font-mono text-xs text-ink"
              />
            </label>
            <label className="block">
              <span className="block font-mono text-[10px] font-bold uppercase text-ink/75">
                Bearer API Key {config?.has_api_key ? "(Saved)" : "(Optional)"}
              </span>
              <input
                type="password"
                value={ollamaApiKey}
                onChange={(e) => setOllamaApiKey(e.target.value)}
                placeholder={
                  config?.has_api_key
                    ? "Leave blank to keep existing key"
                    : "Optional Ollama proxy Bearer token"
                }
                className="mt-1 w-full rounded border-[1.5px] border-ink bg-white px-2.5 py-1.5 font-mono text-xs text-ink"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-ui text-[11px] text-ink/70">
              Cloud deployments block localhost/private IPs and require HTTPS.
            </span>
            <button
              type="submit"
              disabled={saving}
              className="br-btn br-btn-haldi px-3 py-1.5 text-xs disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Endpoint"}
            </button>
          </div>
        </form>
      )}

      {mode === "online" && (
        <div
          role="note"
          className="mt-3 rounded-md border-[1.5px] border-ink bg-[#DDF0FA]/60 px-3 py-2 font-ui text-xs text-ink"
        >
          <span className="font-mono text-[10px] font-bold uppercase">
            Retrieval Mode: Keyword-Only ({capabilities?.online.rag_status ?? "cloud_embedding_not_configured"})
          </span>
          <p className="mt-0.5 text-[11px] text-ink/80">
            {capabilities?.online.rag_detail ||
              "Online Mode uses Sarvam AI generation with keyword-only PostgreSQL/SQLite evidence matching; cloud vector embeddings are not configured."}
          </p>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="mt-3 rounded-md border-[1.5px] border-ink bg-[#D7F7E3] px-3 py-2 font-ui text-xs font-semibold text-ink"
        >
          {feedback}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-md border-[1.5px] border-ink bg-[#FFD9C2] px-3 py-2 font-ui text-xs font-semibold text-ink"
        >
          {error}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase text-ink/60">
          {mode === "online"
            ? "Active: Online · Sarvam AI"
            : "Active: Offline · Local Ollama"}
        </span>
        <button
          type="button"
          disabled={testing}
          onClick={handleCheckAvailability}
          className="br-btn br-btn-ghost px-3.5 py-2 text-xs disabled:opacity-50"
        >
          <RefreshCw size={13} className={testing ? "animate-spin" : ""} />
          <span>{testing ? "Checking..." : "Check Availability"}</span>
        </button>
      </div>
    </section>
  );
};
