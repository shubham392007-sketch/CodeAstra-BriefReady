import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  normalizeApiBaseUrl,
  resolveApiUrl,
} from "../src/lib/apiClientCore.ts";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-stage1-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "stage1.db");
process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-stage1-test-master-key-32bytes";

const {
  decryptSecret,
  encryptSecret,
  resetMasterKeyCacheForTest,
  validateEncryptionKeyConfig,
} = await import("./crypto.js");
const { createApp } = await import("./index.js");
const { closeDbForTest } = await import("./db.js");

test("Stage 1: API URL resolver handles local proxy fallback and production VITE_API_BASE_URL", () => {
  // Unset or whitespace -> same-origin relative path for Vite dev proxy
  assert.equal(resolveApiUrl("/api/projects", undefined), "/api/projects");
  assert.equal(resolveApiUrl("/api/projects", ""), "/api/projects");
  assert.equal(resolveApiUrl("api/auth/me", "   "), "/api/auth/me");

  // Production base URL (with/without trailing slash or path prefix)
  assert.equal(
    normalizeApiBaseUrl("https://api.briefready.app/"),
    "https://api.briefready.app"
  );
  assert.equal(
    resolveApiUrl("/api/invitations/inspect", "https://api.briefready.app/"),
    "https://api.briefready.app/api/invitations/inspect"
  );
  assert.equal(
    resolveApiUrl("api/projects/123", "https://api.briefready.app/edge"),
    "https://api.briefready.app/edge/api/projects/123"
  );

  // Idempotent if already resolved
  assert.equal(
    resolveApiUrl(
      "https://api.briefready.app/api/projects/1/brief/exports/2/download",
      "https://api.briefready.app"
    ),
    "https://api.briefready.app/api/projects/1/brief/exports/2/download"
  );

  // Rejects invalid or non-HTTP(S) base URLs
  assert.throws(() => normalizeApiBaseUrl("not-a-url"), /Invalid VITE_API_BASE_URL/);
  assert.throws(() => normalizeApiBaseUrl("ftp://files.example.com"), /Invalid VITE_API_BASE_URL/);

  // Verify src/lib/api.ts uses resolveApiUrl everywhere including /api/invitations/inspect
  const apiSrc = fs.readFileSync(path.resolve("src/lib/api.ts"), "utf8");
  assert.ok(apiSrc.includes('resolveApiUrl("/api/invitations/inspect")'));
  assert.ok(apiSrc.includes("const resolvedUrl = resolveApiUrl(url);"));
  assert.ok(!apiSrc.includes('fetch("/api/'));
});

test("Stage 1: AuthPage removes hardcoded demo credentials and demo login handler", () => {
  const authPageSrc = fs.readFileSync(
    path.resolve("src/pages/auth/AuthPage.tsx"),
    "utf8"
  );
  assert.ok(!authPageSrc.includes("DEMO_ACCOUNT_EMAIL"));
  assert.ok(!authPageSrc.includes("DEMO_ACCOUNT_PASSWORD"));
  assert.ok(!authPageSrc.includes("handleDemoLogin"));
  assert.ok(!authPageSrc.includes("shubham392007"));
});

test("Stage 1: Production encryption key validation fails fast and rejects placeholders", () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevRender = process.env.RENDER;
  const prevKey = process.env.BRIEFREADY_ENCRYPTION_KEY;

  try {
    process.env.NODE_ENV = "production";
    delete process.env.RENDER;
    resetMasterKeyCacheForTest();

    delete process.env.BRIEFREADY_ENCRYPTION_KEY;
    assert.throws(() => validateEncryptionKeyConfig(), /Missing BRIEFREADY_ENCRYPTION_KEY/);
    assert.throws(() => createApp(), /Missing BRIEFREADY_ENCRYPTION_KEY/);

    process.env.BRIEFREADY_ENCRYPTION_KEY = "too-short-key";
    assert.throws(() => validateEncryptionKeyConfig(), /at least 32 characters/);

    process.env.BRIEFREADY_ENCRYPTION_KEY = "replace-with-32-byte-random-secret-key";
    assert.throws(() => validateEncryptionKeyConfig(), /placeholder/);

    process.env.BRIEFREADY_ENCRYPTION_KEY =
      "valid-production-encryption-key-with-more-than-32-chars";
    validateEncryptionKeyConfig();
    const cipher = encryptSecret("sk-test-secret");
    assert.equal(
      decryptSecret(cipher.encrypted, cipher.iv, cipher.authTag),
      "sk-test-secret"
    );
  } finally {
    resetMasterKeyCacheForTest();
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevRender === undefined) delete process.env.RENDER;
    else process.env.RENDER = prevRender;
    if (prevKey === undefined) delete process.env.BRIEFREADY_ENCRYPTION_KEY;
    else process.env.BRIEFREADY_ENCRYPTION_KEY = prevKey;
  }
});

test("Stage 1: Express trust proxy prevents header spoofing and /api/health stays clean", async () => {
  const app = createApp();
  // Default trust proxy is 1 hop (not wildcard `true`)
  assert.equal(app.get("trust proxy"), 1);

  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      ok: boolean;
      service: string;
      database?: { ok: boolean; dialect: string; latencyMs: number };
    };
    assert.equal(body.ok, true);
    assert.equal(body.service, "briefready-api");
    assert.equal(body.database?.ok, true);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test.after(() => {
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
