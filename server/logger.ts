const REDACTED_KEYS = new Set([
  "authorization",
  "password",
  "apikey",
  "api_key",
  "sarvam_api_key",
  "ollama_api_key",
  "encrypted_api_key",
  "secret",
  "token",
  "access_token",
  "refresh_token",
  "database_url",
  "briefready_encryption_key",
  "raw_text",
  "content",
  "body",
  "proposal",
]);

function sanitizeLogValue(key: string, value: unknown): unknown {
  if (REDACTED_KEYS.has(key.toLowerCase())) {
    return "[REDACTED]";
  }
  if (value instanceof Error) {
    return value.message;
  }
  if (Array.isArray(value)) {
    return value.length > 20 ? `[Array(${value.length})]` : value;
  }
  return value;
}

export function logStructured(
  level: "info" | "warn" | "error",
  operation: string,
  details: Record<string, unknown> = {}
): void {
  const safe: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    op: operation,
  };
  for (const [k, v] of Object.entries(details)) {
    if (v !== undefined) {
      safe[k] = sanitizeLogValue(k, v);
    }
  }
  const line = `[BriefReady:${operation}] ${JSON.stringify(safe)}`;
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.log(line);
  }
}
