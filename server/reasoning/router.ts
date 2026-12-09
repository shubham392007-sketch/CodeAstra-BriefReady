import { decryptSecret } from "../crypto.js";
import { getDb } from "../db.js";
import {
  DEFAULT_OFFLINE_MODEL,
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_ONLINE_MODEL,
  getCentralSarvamApiKey,
  isCloudDeployment,
  isLoopbackUrl,
} from "../providers.js";
import { OllamaReasoningAdapter } from "./ollamaAdapter.js";
import { SarvamReasoningAdapter } from "./sarvamAdapter.js";
import type { AIReasoningProvider } from "./types.js";

export interface ResolvedProjectProvider {
  projectId: string;
  processingMode: "online" | "offline";
  provider: "sarvam" | "ollama";
  modelIdentifier: string;
  sarvamApiKey?: string;
  ollamaBaseUrl?: string;
}

/**
 * Central AI Provider Router:
 * Resolves Sarvam (Online) or Ollama (Offline) strictly from project.processing_mode
 * using centralized backend environment configuration. Never silently falls back.
 */
export function resolveProjectProvider(
  projectId: string
): ResolvedProjectProvider {
  const db = getDb();
  const cfg = db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get(projectId) as
    | {
        processing_mode: "online" | "offline";
        provider: string;
        model_identifier: string | null;
        ollama_base_url: string | null;
        has_api_key: number;
        encrypted_api_key: string | null;
        key_iv: string | null;
        key_auth_tag: string | null;
      }
    | undefined;

  const mode = cfg?.processing_mode ?? "offline";

  if (mode === "online") {
    let apiKey = getCentralSarvamApiKey();
    if (
      !apiKey &&
      cfg?.has_api_key &&
      cfg.encrypted_api_key &&
      cfg.key_iv &&
      cfg.key_auth_tag
    ) {
      apiKey = decryptSecret(
        cfg.encrypted_api_key,
        cfg.key_iv,
        cfg.key_auth_tag
      );
    }

    if (!apiKey) {
      throw new Error(
        "Sarvam AI Online Mode is unavailable because SARVAM_API_KEY is not configured on the backend."
      );
    }

    return {
      projectId,
      processingMode: "online",
      provider: "sarvam",
      modelIdentifier: DEFAULT_ONLINE_MODEL,
      sarvamApiKey: apiKey,
    };
  }

  const resolvedOllamaUrl = cfg?.ollama_base_url || DEFAULT_OLLAMA_BASE_URL;
  if (isCloudDeployment() && isLoopbackUrl(resolvedOllamaUrl)) {
    throw new Error(
      `Offline Mode is unavailable in this cloud deployment because local Ollama (${resolvedOllamaUrl}) is not reachable from the server. Switch this project to Online Mode (Sarvam AI) or configure a reachable Ollama endpoint.`
    );
  }

  return {
    projectId,
    processingMode: "offline",
    provider: "ollama",
    modelIdentifier: DEFAULT_OFFLINE_MODEL,
    ollamaBaseUrl: resolvedOllamaUrl,
  };
}

export function resolveReasoningAdapter(
  projectId: string
): AIReasoningProvider {
  const resolved = resolveProjectProvider(projectId);
  if (resolved.processingMode === "online") {
    return new SarvamReasoningAdapter(
      resolved.sarvamApiKey!,
      resolved.modelIdentifier
    );
  }
  return new OllamaReasoningAdapter(
    resolved.ollamaBaseUrl!,
    resolved.modelIdentifier
  );
}
