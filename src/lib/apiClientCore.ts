export function normalizeApiBaseUrl(rawBaseUrl?: string): string {
  const candidate =
    rawBaseUrl !== undefined
      ? rawBaseUrl
      : (() => {
          const metaEnv = (import.meta as { env?: Record<string, unknown> }).env;
          return typeof metaEnv?.VITE_API_BASE_URL === "string"
            ? metaEnv.VITE_API_BASE_URL
            : "";
        })();

  const trimmed = candidate.trim().replace(/\/+$/, "");
  if (!trimmed) return "";

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      "Invalid VITE_API_BASE_URL configuration: must be a valid http:// or https:// URL."
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      "Invalid VITE_API_BASE_URL configuration: protocol must be http:// or https://."
    );
  }

  const cleanPath = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${cleanPath}`;
}

/**
 * Resolves a backend API path against VITE_API_BASE_URL when configured,
 * or falls back to same-origin relative paths for local Vite dev proxy.
 */
export function resolveApiUrl(path: string, configuredBaseUrl?: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const baseUrl = normalizeApiBaseUrl(configuredBaseUrl);
  return baseUrl ? `${baseUrl}${normalizedPath}` : normalizedPath;
}

export class ApiError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(status: number, message: string, retryable = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryable = retryable;
  }
}

export function mapHttpError(
  status: number,
  body?: { error?: unknown } | null
): ApiError {
  const serverMessage =
    typeof body?.error === "string" && body.error.trim().length > 0
      ? body.error.trim()
      : null;

  if (status === 401) {
    return new ApiError(
      401,
      serverMessage || "Your session has expired. Please sign in again.",
      false
    );
  }
  if (status === 403) {
    return new ApiError(
      403,
      serverMessage || "Access denied for this BriefReady resource.",
      false
    );
  }
  if (status === 404) {
    return new ApiError(
      404,
      serverMessage || "Requested resource was not found.",
      false
    );
  }
  if (status === 413) {
    return new ApiError(
      413,
      serverMessage || "File is too large for upload.",
      false
    );
  }
  if (status === 429) {
    return new ApiError(
      429,
      serverMessage || "Too many requests. Please wait a moment and try again.",
      true
    );
  }
  if ((status === 502 || status === 503) && serverMessage) {
    return new ApiError(status, serverMessage, true);
  }
  if (status >= 500) {
    return new ApiError(
      status,
      "A server error occurred. Please try again shortly.",
      true
    );
  }
  return new ApiError(
    status,
    serverMessage || `Request failed (${status})`,
    false
  );
}

export interface AuthSessionAdapter {
  getAccessToken: () => Promise<string | undefined>;
  refreshAccessToken: () => Promise<string | undefined>;
  onAuthFailure: () => Promise<void>;
}

export function createAuthenticatedExecutor(adapter: AuthSessionAdapter) {
  let inflightRefresh: Promise<string | undefined> | null = null;

  const deduplicatedRefresh = async (): Promise<string | undefined> => {
    if (!inflightRefresh) {
      inflightRefresh = adapter.refreshAccessToken().finally(() => {
        inflightRefresh = null;
      });
    }
    return inflightRefresh;
  };

  return async function executeWithAuthRetry<T extends { status: number }>(
    perform: (accessToken: string | undefined) => Promise<T>
  ): Promise<T> {
    const token = await adapter.getAccessToken();
    const first = await perform(token);

    if (first.status !== 401) {
      return first;
    }

    const refreshedToken = await deduplicatedRefresh().catch(() => undefined);
    if (!refreshedToken) {
      await adapter.onAuthFailure();
      return first;
    }

    const retried = await perform(refreshedToken);
    if (retried.status === 401) {
      await adapter.onAuthFailure();
    }
    return retried;
  };
}

interface GetCacheEntry {
  expiresAt: number;
  value: unknown;
}

const getResponseCache = new Map<string, GetCacheEntry>();
const inflightGets = new Map<string, Promise<unknown>>();

export function getTtlForApiPath(url: string): number {
  if (
    /\/(?:jobs|worker|messages|notifications|unread-count|conversations|health)(?:[/?]|$)/.test(
      url
    )
  ) {
    return 0;
  }
  if (
    /\/api\/(?:themes|visual-designs|fonts\/catalog|design-elements|design-graphics)(?:[/?]|$)/.test(
      url
    )
  ) {
    return 60_000;
  }
  if (/\/api\/projects\/capabilities(?:[/?]|$)/.test(url)) {
    return 30_000;
  }
  if (/\/api\/auth\/me(?:[/?]|$)/.test(url)) {
    return 15_000;
  }
  if (/\/api\/(?:projects|history|workspaces|marketplace|documents|custom-templates)(?:[/?]|$)/.test(url)) {
    return 6_000;
  }
  return 2_500;
}

export function invalidateGetCache(prefix?: string): void {
  if (!prefix) {
    getResponseCache.clear();
    return;
  }
  for (const key of getResponseCache.keys()) {
    if (key.includes(prefix)) {
      getResponseCache.delete(key);
    }
  }
}

export async function cachedGet<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const cached = getResponseCache.get(key);
  if (cached && now < cached.expiresAt) {
    return cached.value as T;
  }

  const inflight = inflightGets.get(key);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const promise = fetcher()
    .then((value) => {
      if (ttlMs > 0) {
        if (getResponseCache.size > 250) {
          const oldest = getResponseCache.keys().next().value;
          if (oldest !== undefined) getResponseCache.delete(oldest);
        }
        getResponseCache.set(key, {
          expiresAt: Date.now() + ttlMs,
          value,
        });
      }
      return value;
    })
    .finally(() => {
      inflightGets.delete(key);
    });

  inflightGets.set(key, promise);
  return promise;
}
