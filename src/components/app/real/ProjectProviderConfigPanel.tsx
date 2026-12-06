import React, { useEffect, useState } from "react";
import { CheckCircle2, Cpu, Globe, RefreshCw, ShieldAlert } from "lucide-react";
import { testProjectConfig, updateProjectConfig } from "@/lib/api";
import type {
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
  "Invalid Key": "bg-kesari text-cream border-ink",
  "Connection Failed": "bg-kesari text-cream border-ink",
  "Model Not Installed": "bg-haldi text-ink border-ink",
  "Saved (Untested)": "bg-[#DDF0FA] text-ink border-ink",
  "Not Configured": "bg-taupe text-ink border-ink",
  "Not Tested": "bg-taupe text-ink border-ink",
};

export const ProjectProviderConfigPanel: React.FC<
  ProjectProviderConfigPanelProps
> = ({ projectId, config, onConfigUpdated }) => {
  const [mode, setMode] = useState<ProcessingMode>(
    config?.processing_mode ?? "offline"
  );
  const [sarvamKeyInput, setSarvamKeyInput] = useState("");
  const [ollamaUrl, setOllamaUrl] = useState(
    config?.ollama_base_url || "http://127.0.0.1:11434"
  );
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (config) {
      setMode(config.processing_mode);
      setOllamaUrl(config.ollama_base_url || "http://127.0.0.1:11434");
    }
  }, [config]);

  const handleSaveConfig = async (clearKey = false) => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await updateProjectConfig(projectId, {
        processing_mode: mode,
        sarvam_api_key:
          mode === "online" && sarvamKeyInput.trim()
            ? sarvamKeyInput.trim()
            : undefined,
        clear_api_key: clearKey,
        ollama_base_url: mode === "offline" ? ollamaUrl.trim() : undefined,
      });
      setSarvamKeyInput("");
      onConfigUpdated(updated);
      setFeedback(
        `Saved ${
          updated.processing_mode === "online"
            ? "Online Mode (Sarvam AI)"
            : "Offline Mode (Local Ollama · qwen3:8b)"
        } for this project.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save configuration."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await testProjectConfig(projectId);
      onConfigUpdated(res.config);
      if (res.test_result.status === "Connected") {
        setFeedback(res.test_result.detail);
      } else {
        setError(res.test_result.detail);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Connection test failed."
      );
    } finally {
      setTesting(false);
    }
  };

  const statusText = config?.configuration_status ?? "Not Configured";
  const statusCls =
    STATUS_BADGE_MAP[statusText] ?? "bg-cream-2 text-ink border-ink";

  return (
    <section
      aria-label="Project Processing Configuration"
      className="rounded-lg border-2 border-ink bg-white p-4 sm:p-5 shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-ink/15 pb-3">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
            PROJECT-LEVEL PROVIDER CONFIG
          </span>
          <h2 className="font-display text-2xl uppercase text-ink">
            PROCESSING MODE
          </h2>
        </div>

        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-[6px] border-[1.5px] px-2.5 py-1 font-mono text-[10px] font-bold uppercase",
            statusCls
          )}
        >
          {statusText === "Connected" ? (
            <CheckCircle2 size={12} />
          ) : (
            <ShieldAlert size={12} />
          )}
          <span>{statusText}</span>
        </span>
      </div>

      {/* Explicit Mode Selector (Never switches silently) */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setMode("online")}
          className={cn(
            "rounded-md border-2 border-ink p-2.5 text-left transition-all",
            mode === "online" ? "bg-[#DDF0FA] shadow-sticker" : "bg-cream"
          )}
        >
          <span className="inline-flex items-center gap-1.5 font-ui text-xs font-bold uppercase text-ink">
            <Globe size={13} /> Online (Sarvam)
          </span>
          <p className="mt-0.5 font-mono text-[10px] text-ink/70">
            sarvam-105b
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMode("offline")}
          className={cn(
            "rounded-md border-2 border-ink p-2.5 text-left transition-all",
            mode === "offline" ? "bg-[#D7F7E3] shadow-sticker" : "bg-cream"
          )}
        >
          <span className="inline-flex items-center gap-1.5 font-ui text-xs font-bold uppercase text-ink">
            <Cpu size={13} /> Offline (Ollama)
          </span>
          <p className="mt-0.5 font-mono text-[10px] text-ink/70">qwen3:8b</p>
        </button>
      </div>

      {mode === "online" ? (
        <div className="mt-4 space-y-2.5">
          <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-ink/70">
            <span>SARVAM API SUBSCRIPTION KEY</span>
            <span>
              {config?.has_api_key ? "Key Encrypted & Stored" : "Not Set"}
            </span>
          </div>
          <input
            type="password"
            autoComplete="off"
            value={sarvamKeyInput}
            onChange={(e) => setSarvamKeyInput(e.target.value)}
            placeholder={
              config?.has_api_key
                ? "Enter new key to replace stored key"
                : "Paste Sarvam API subscription key"
            }
            aria-label="Sarvam API subscription key"
            className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-mono text-xs text-ink"
          />
          <p className="font-ui text-[11px] text-ink/70">
            Encrypted at rest on the backend. Never returned to browser JavaScript.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          <label
            htmlFor="cfg-ollama-url"
            className="block font-mono text-[10px] font-bold uppercase text-ink/70"
          >
            OLLAMA SERVICE URL (MODEL: qwen3:8b)
          </label>
          <input
            id="cfg-ollama-url"
            type="url"
            value={ollamaUrl}
            onChange={(e) => setOllamaUrl(e.target.value)}
            className="w-full rounded-md border-[1.5px] border-ink bg-cream px-3 py-2 font-mono text-xs text-ink"
          />
          <p className="font-ui text-[11px] text-ink/70">
            Runs locally via Ollama. If <code>qwen3:8b</code> is missing, install it manually with{" "}
            <code>ollama pull qwen3:8b</code>.
          </p>
        </div>
      )}

      {feedback && (
        <p className="mt-3 rounded border border-ink bg-[#D7F7E3] p-2.5 font-ui text-xs font-semibold text-ink">
          {feedback}
        </p>
      )}
      {(error || config?.last_error) && !feedback && (
        <p className="mt-3 rounded border border-ink bg-[#FFD9C2] p-2.5 font-ui text-xs font-semibold text-ink">
          {error || config?.last_error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleSaveConfig(false)}
          disabled={saving}
          className="br-btn br-btn-haldi px-3.5 py-2 text-[11px] disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save Configuration"}
        </button>

        <button
          type="button"
          onClick={handleTestConnection}
          disabled={testing || mode !== config?.processing_mode}
          title={
            mode !== config?.processing_mode
              ? "Save configuration before testing the newly selected mode"
              : "Test provider availability"
          }
          className="br-btn br-btn-mor px-3.5 py-2 text-[11px] disabled:opacity-50"
        >
          <RefreshCw size={12} className={testing ? "animate-spin" : ""} />
          <span>{testing ? "Testing..." : "Test Connection"}</span>
        </button>

        {mode === "online" && config?.has_api_key && (
          <button
            type="button"
            onClick={() => handleSaveConfig(true)}
            disabled={saving}
            className="br-btn br-btn-ghost px-3 py-2 text-[11px]"
          >
            Clear Key
          </button>
        )}
      </div>
    </section>
  );
};
