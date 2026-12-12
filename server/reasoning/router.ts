import { decryptSecret } from "../crypto.js";
import { getDb } from "../db.js";
import {
  DEFAULT_OFFLINE_MODEL,
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_ONLINE_MODEL,
  getCentralOllamaApiKey,
  getCentralSarvamApiKey,
  validateOllamaEndpointUrl,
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
  ollamaApiKey?: string;
}

/**
 * Central AI Provider Router:
 * Resolves Sarvam (Online) or Ollama (Offline) strictly from project.processing_mode
 * using centralized backend environment configuration or project-scoped encrypted credentials.
 * Never silently falls back between Online and Offline modes.
 */
export async function resolveProjectProvider(
  projectId: string
): Promise<ResolvedProjectProvider> {
  const db = getDb();
  const cfg = await db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get<{
      processing_mode: "online" | "offline";
      provider: string;
      model_identifier: string | null;
      ollama_base_url: string | null;
      has_api_key: number;
      encrypted_api_key: string | null;
      key_iv: string | null;
      key_auth_tag: string | null;
    }>(projectId);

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

  const rawOllamaUrl = cfg?.ollama_base_url || DEFAULT_OLLAMA_BASE_URL;
  const validation = validateOllamaEndpointUrl(rawOllamaUrl);
  if (!validation.valid || !validation.normalizedUrl) {
    throw new Error(
      validation.reason ||
        `Offline Mode is unavailable because "${rawOllamaUrl}" is not a valid reachable Ollama endpoint. Switch to Online Mode (Sarvam AI) or configure a valid HTTPS Ollama endpoint.`
    );
  }

  let ollamaApiKey = "";
  if (
    cfg?.has_api_key &&
    cfg.encrypted_api_key &&
    cfg.key_iv &&
    cfg.key_auth_tag
  ) {
    ollamaApiKey = decryptSecret(
      cfg.encrypted_api_key,
      cfg.key_iv,
      cfg.key_auth_tag
    );
  } else {
    ollamaApiKey = getCentralOllamaApiKey();
  }

  return {
    projectId,
    processingMode: "offline",
    provider: "ollama",
    modelIdentifier: DEFAULT_OFFLINE_MODEL,
    ollamaBaseUrl: validation.normalizedUrl,
    ollamaApiKey: ollamaApiKey || undefined,
  };
}

export async function resolveReasoningAdapter(
  projectId: string
): Promise<AIReasoningProvider> {
  const resolved = await resolveProjectProvider(projectId);
  if (resolved.processingMode === "online") {
    return new SarvamReasoningAdapter(
      resolved.sarvamApiKey!,
      resolved.modelIdentifier
    );
  }
  return new OllamaReasoningAdapter(
    resolved.ollamaBaseUrl!,
    resolved.modelIdentifier,
    resolved.ollamaApiKey
  );
}
