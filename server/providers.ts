export type ProviderStatus =
  | "Connected"
  | "Invalid Key"
  | "Not Configured"
  | "Model Not Installed"
  | "Connection Failed"
  | "Unavailable";

export interface ProviderTestResult {
  status: ProviderStatus;
  detail: string;
  availableModels?: string[];
}

export const DEFAULT_OLLAMA_BASE_URL =
  process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";

export const DEFAULT_OFFLINE_MODEL =
  process.env.OLLAMA_MODEL || "qwen3:8b";
export const DEFAULT_ONLINE_MODEL =
  process.env.SARVAM_CHAT_MODEL || "sarvam-105b";
export const DEFAULT_EMBEDDING_MODEL =
  process.env.OLLAMA_EMBEDDING_MODEL || "nomic-embed-text";
export const SARVAM_API_BASE_URL = (
  process.env.SARVAM_API_BASE_URL || "https://api.sarvam.ai"
).replace(/\/+$/, "");

export function getCentralSarvamApiKey(): string {
  return (process.env.SARVAM_API_KEY || "").trim();
}

export function getCentralOllamaApiKey(): string {
  return (process.env.OLLAMA_API_KEY || "").trim();
}

export async function testSarvamConnection(
  apiKey: string | null | undefined
): Promise<ProviderTestResult> {
  if (!apiKey || !apiKey.trim()) {
    return {
      status: "Not Configured",
      detail: "No Sarvam API subscription key has been saved for this project.",
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch("https://api.sarvam.ai/v2/models", {
      method: "GET",
      headers: {
        "api-subscription-key": apiKey.trim(),
        Accept: "application/json",
      },
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) {
      return {
        status: "Invalid Key",
        detail: "Sarvam AI rejected the subscription key (401/403).",
      };
    }

    if (!response.ok) {
      return {
        status: "Connection Failed",
        detail: `Sarvam AI returned HTTP ${response.status}.`,
      };
    }

    return {
      status: "Connected",
      detail: "Sarvam AI subscription key verified via /v2/models.",
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Network error reaching Sarvam AI";
    return {
      status: "Connection Failed",
      detail: `Could not reach Sarvam AI (${message}).`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

let cloudDeploymentOverrideForTest: boolean | null = null;

export function setCloudDeploymentOverrideForTest(
  enabled: boolean | null
): void {
  cloudDeploymentOverrideForTest = enabled;
}

export function isCloudDeployment(): boolean {
  if (cloudDeploymentOverrideForTest !== null) {
    return cloudDeploymentOverrideForTest;
  }
  return (
    Boolean(process.env.VERCEL) ||
    process.env.RENDER === "true" ||
    process.env.BRIEFREADY_CLOUD_DEPLOYMENT === "true"
  );
}

export function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]" ||
      host === "0.0.0.0" ||
      host.endsWith(".localhost")
    );
  } catch {
    return false;
  }
}

function isPrivateOrMetadataHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }

  // IPv4 checks
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true; // Cloud metadata 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }

  // IPv6 loopback / link-local / ULA
  if (
    host === "::1" ||
    host === "::" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") ||
    host.startsWith("fd")
  ) {
    return true;
  }

  // Require FQDN with dot for non-IP hosts in cloud mode
  if (!host.includes(".")) {
    return true;
  }

  return false;
}

export function validateOllamaEndpointUrl(
  rawUrl: string,
  cloudMode = isCloudDeployment()
): { valid: boolean; normalizedUrl?: string; reason?: string } {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    return { valid: false, reason: "Ollama endpoint URL is empty." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Ollama endpoint URL is not a valid URL." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      reason: `Unsupported Ollama URL protocol "${parsed.protocol}". Use https:// or http://.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: "Do not embed credentials in the Ollama URL; use the dedicated API key field.",
    };
  }

  if (cloudMode) {
    if (isLoopbackUrl(trimmed) || isPrivateOrMetadataHost(parsed.hostname)) {
      return {
        valid: false,
        reason: `Offline Mode endpoint "${parsed.hostname}" is a local/private network address and cannot be accessed from the cloud backend.`,
      };
    }
    if (
      parsed.protocol !== "https:" &&
      process.env.BRIEFREADY_ALLOW_INSECURE_OLLAMA_HTTP !== "true"
    ) {
      return {
        valid: false,
        reason:
          "External Ollama endpoints in cloud deployments must use HTTPS (or configure an HTTPS tunnel).",
      };
    }
  }

  return {
    valid: true,
    normalizedUrl: trimmed.replace(/\/+$/, ""),
  };
}

export async function testOllamaConnection(
  baseUrlInput: string | null | undefined,
  requiredModel = DEFAULT_OFFLINE_MODEL,
  apiKeyInput?: string | null
): Promise<ProviderTestResult> {
  const rawBaseUrl = (baseUrlInput || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, "");
  const validation = validateOllamaEndpointUrl(rawBaseUrl);

  if (!validation.valid || !validation.normalizedUrl) {
    return {
      status: "Unavailable",
      detail:
        validation.reason ||
        `Offline Mode is unavailable for endpoint (${rawBaseUrl}). Switch to Online Mode (Sarvam AI) or configure a secure HTTPS Ollama endpoint.`,
    };
  }

  const baseUrl = validation.normalizedUrl;
  const apiKey = (apiKeyInput || getCentralOllamaApiKey()).trim();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      method: "GET",
      headers,
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) {
      return {
        status: "Invalid Key",
        detail: `Ollama endpoint at ${baseUrl} rejected authentication credentials (HTTP ${response.status}).`,
      };
    }

    if (!response.ok) {
      return {
        status: "Connection Failed",
        detail: `Ollama service at ${baseUrl} returned HTTP ${response.status}.`,
      };
    }

    const payload = (await response.json()) as {
      models?: Array<{ name?: string; model?: string }>;
    };
    const installed = (payload.models ?? [])
      .map((m) => m.name || m.model || "")
      .filter(Boolean);

    const normalizedTarget = requiredModel.toLowerCase();
    const hasModel = installed.some(
      (name) =>
        name.toLowerCase() === normalizedTarget ||
        name.toLowerCase().startsWith(`${normalizedTarget}:`)
    );

    if (!hasModel) {
      return {
        status: "Model Not Installed",
        detail: `Ollama is running at ${baseUrl}, but "${requiredModel}" is not installed. Run "ollama pull ${requiredModel}" manually on your machine to install it.`,
        availableModels: installed,
      };
    }

    return {
      status: "Connected",
      detail: `Ollama is running at ${baseUrl} and ${requiredModel} is installed.`,
      availableModels: installed,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Ollama service unreachable";
    return {
      status: isCloudDeployment() ? "Unavailable" : "Connection Failed",
      detail: isCloudDeployment()
        ? `Offline Mode is unavailable because Ollama at ${baseUrl} is unreachable from the cloud server (${message}). Switch to Online Mode (Sarvam AI) or configure a reachable Ollama endpoint.`
        : `Local Ollama service is not reachable at ${baseUrl} (${message}). Start Ollama locally and retry.`,
    };
  } finally {
    clearTimeout(timeout);
  }
}
