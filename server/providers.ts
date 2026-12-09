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

export function isCloudDeployment(): boolean {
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
      host === "0.0.0.0"
    );
  } catch {
    return false;
  }
}

export async function testOllamaConnection(
  baseUrlInput: string | null | undefined,
  requiredModel = DEFAULT_OFFLINE_MODEL
): Promise<ProviderTestResult> {
  const baseUrl = (baseUrlInput || DEFAULT_OLLAMA_BASE_URL).replace(/\/+$/, "");

  if (isCloudDeployment() && isLoopbackUrl(baseUrl)) {
    return {
      status: "Unavailable",
      detail: `Offline Mode is unavailable in cloud deployments: local Ollama (${baseUrl}) cannot be reached from the server. Switch to Online Mode (Sarvam AI) or run BriefReady locally.`,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${baseUrl}/api/tags`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });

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
