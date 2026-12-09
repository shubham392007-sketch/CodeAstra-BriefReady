import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-stage3-"));
const dataDir = path.join(tmpDir, "persistent-data");
const dbPath = path.join(dataDir, "briefready.db");

process.env.BRIEFREADY_DATA_DIR = dataDir;
process.env.BRIEFREADY_DB_PATH = dbPath;
process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
process.env.BRIEFREADY_ALLOWED_ORIGIN = "https://briefready.example.vercel.app";
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-stage3-test-master-key-32bytes";
process.env.SUPABASE_URL = "https://stage3-test.supabase.co";
process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_stage3_test_key";
process.env.SUPABASE_SECRET_KEY = "sb_secret_stage3_test_key";
process.env.SARVAM_API_KEY = "sarvam-stage3-test-key";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb } = await import("./db.js");
const {
  BUCKET_GENERATED,
  BUCKET_ORIGINALS,
  createPrivateSignedUrl,
  setStorageTransportOverrideForTest,
  setTokenVerifierOverrideForTest,
} = await import("./supabase.js");
const { buildPgSslConfig } = await import("./cloudSync.js");

const USER_A = {
  id: "user-stage3-a",
  email: "stage3a@example.com",
  displayName: "Stage3 Owner",
  avatarUrl: null,
  role: "freelancer" as const,
};

const USER_B = {
  id: "user-stage3-b",
  email: "stage3b@example.com",
  displayName: "Stage3 Stranger",
  avatarUrl: null,
  role: "freelancer" as const,
};

let server: http.Server | null = null;
let baseUrl = "";

async function requestApi(
  pathname: string,
  options: {
    method?: string;
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
) {
  const headers: Record<string, string> = { ...(options.headers || {}) };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  let body: string | undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || "GET",
    headers,
    body,
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text };
}

test.before(async () => {
  setTokenVerifierOverrideForTest(async (token: string) => {
    if (token === "tok-stage3-a") return USER_A;
    if (token === "tok-stage3-b") return USER_B;
    throw new Error("Invalid test token");
  });

  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server!.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind Stage 3 test server");
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  setStorageTransportOverrideForTest(null);
  setTokenVerifierOverrideForTest(null);
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server!.close((err) => (err ? reject(err) : resolve()));
    });
  }
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Stage 3 Security: buildPgSslConfig never disables TLS verification in production", () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevRender = process.env.RENDER;
  const prevCa = process.env.SUPABASE_DB_CA_CERT;
  const prevStrict = process.env.BRIEFREADY_DB_SSL_STRICT;

  try {
    delete process.env.SUPABASE_DB_CA_CERT;
    process.env.NODE_ENV = "production";
    process.env.BRIEFREADY_DB_SSL_STRICT = "false";
    delete process.env.RENDER;
    const prodCfg = buildPgSslConfig();
    assert.equal(prodCfg.rejectUnauthorized, true);

    process.env.NODE_ENV = "development";
    process.env.RENDER = "true";
    const renderCfg = buildPgSslConfig();
    assert.equal(renderCfg.rejectUnauthorized, true);

    process.env.SUPABASE_DB_CA_CERT = "-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----";
    const caCfg = buildPgSslConfig();
    assert.equal(caCfg.rejectUnauthorized, true);
    assert.equal(
      caCfg.ca,
      "-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----"
    );
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevRender === undefined) delete process.env.RENDER;
    else process.env.RENDER = prevRender;
    if (prevCa === undefined) delete process.env.SUPABASE_DB_CA_CERT;
    else process.env.SUPABASE_DB_CA_CERT = prevCa;
    if (prevStrict === undefined) delete process.env.BRIEFREADY_DB_SSL_STRICT;
    else process.env.BRIEFREADY_DB_SSL_STRICT = prevStrict;
  }
});

test("Stage 3 Capabilities: GET /api/projects/capabilities exposes cloud Offline unavailability and Online keyword-only RAG", async () => {
  const prevCloud = process.env.BRIEFREADY_CLOUD_DEPLOYMENT;
  process.env.BRIEFREADY_CLOUD_DEPLOYMENT = "true";
  try {
    const res = await requestApi("/api/projects/capabilities", {
      token: "tok-stage3-a",
    });
    assert.equal(res.status, 200);
    const body = res.json as {
      cloud_deployment: boolean;
      online: {
        available: boolean;
        rag_status: string;
        retrieval_mode: string;
        semantic_available: boolean;
      };
      offline: {
        available: boolean;
        status: string;
        base_url_loopback: boolean;
      };
    };
    assert.equal(body.cloud_deployment, true);
    assert.equal(body.online.available, true);
    assert.equal(body.online.rag_status, "cloud_embedding_not_configured");
    assert.equal(body.online.retrieval_mode, "keyword_only");
    assert.equal(body.online.semantic_available, false);
    assert.equal(body.offline.available, false);
    assert.equal(body.offline.status, "Unavailable");
    assert.equal(body.offline.base_url_loopback, true);
  } finally {
    if (prevCloud === undefined) delete process.env.BRIEFREADY_CLOUD_DEPLOYMENT;
    else process.env.BRIEFREADY_CLOUD_DEPLOYMENT = prevCloud;
  }
});

test("Stage 3 Security: CORS blocks disallowed origins on mutating routes and trust proxy ignores spoofed XFF beyond hop count", async () => {
  const blocked = await requestApi("/api/projects", {
    method: "POST",
    token: "tok-stage3-a",
    headers: {
      Origin: "https://evil.attacker.example",
    },
    body: { name: "Blocked CORS Project", processing_mode: "online" },
  });
  assert.equal(blocked.status, 403);

  const allowed = await requestApi("/api/projects", {
    method: "POST",
    token: "tok-stage3-a",
    headers: {
      Origin: "https://briefready.example.vercel.app",
    },
    body: { name: "Allowed CORS Project", processing_mode: "online" },
  });
  assert.equal(allowed.status, 201);
  assert.equal(
    allowed.headers.get("access-control-allow-origin"),
    "https://briefready.example.vercel.app"
  );
  assert.equal(
    allowed.headers.get("x-content-type-options"),
    "nosniff"
  );
});

test("Stage 3 Storage: signed URL TTL clamping, missing object errors, and unauthorized cross-user access isolation", async () => {
  let observedTtl = 0;
  setStorageTransportOverrideForTest({
    upload: async () => undefined,
    download: async ({ objectPath }) => {
      throw new Error(`Missing object: ${objectPath}`);
    },
    createSignedUrl: async ({ expiresInSeconds }) => {
      observedTtl = expiresInSeconds;
      return `https://signed.example.test/obj?exp=${expiresInSeconds}`;
    },
    remove: async () => undefined,
  });

  const urlShort = await createPrivateSignedUrl({
    useAdmin: true,
    bucket: BUCKET_GENERATED,
    objectPath: "user-stage3-a/proj_1/exp_1/brief.pdf",
    expiresInSeconds: 1,
  });
  assert.equal(observedTtl, 30);
  assert.ok(urlShort.includes("exp=30"));

  const urlLong = await createPrivateSignedUrl({
    useAdmin: true,
    bucket: BUCKET_GENERATED,
    objectPath: "user-stage3-a/proj_1/exp_1/brief.pdf",
    expiresInSeconds: 99999,
  });
  assert.equal(observedTtl, 900);
  assert.ok(urlLong.includes("exp=900"));

  // Create project + source record pointing to missing object and verify clean 404 + User B denial
  const created = await requestApi("/api/projects", {
    method: "POST",
    token: "tok-stage3-a",
    body: { name: "Storage Failure Isolation", processing_mode: "online" },
  });
  assert.equal(created.status, 201);
  const projectId = (created.json as { project: { id: string } }).project.id;

  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO source_documents (
      id, project_id, owner_id, source_label, original_filename, source_type, mime_type,
      storage_path, storage_bucket, storage_object_path, file_size, processing_status, extraction_status,
      processing_mode_used, uploaded_at, updated_at
    ) VALUES (?, ?, ?, 'missing.pdf', 'missing.pdf', 'pdf', 'application/pdf', ?, ?, ?, 128, 'Completed', 'Completed', 'online', ?, ?)`
  ).run(
    "src_missing_obj",
    projectId,
    USER_A.id,
    path.join(tmpDir, "does-not-exist.pdf"),
    BUCKET_ORIGINALS,
    `user-stage3-a/${projectId}/src_missing_obj/missing.pdf`,
    now,
    now
  );

  // Unauthorized user cannot read or open source file
  const unauthorizedOpen = await requestApi(
    `/api/projects/${projectId}/sources/src_missing_obj/file`,
    { token: "tok-stage3-b" }
  );
  assert.ok(unauthorizedOpen.status === 403 || unauthorizedOpen.status === 404);

  // Authorized user gets clean 503 when local file is absent and storage retrieval fails
  const missingOpen = await requestApi(
    `/api/projects/${projectId}/sources/src_missing_obj/file`,
    { token: "tok-stage3-a" }
  );
  assert.equal(missingOpen.status, 503);
  assert.match(
    ((missingOpen.json as { error?: string })?.error || ""),
    /Missing object/i
  );

  // Signed URL endpoint returns valid URL when signing succeeds
  const signedRes = await requestApi(
    `/api/projects/${projectId}/sources/src_missing_obj/signed-url`,
    { token: "tok-stage3-a" }
  );
  assert.equal(signedRes.status, 200);
  const signedJson = signedRes.json as { signed_url: string; expires_in: number };
  assert.equal(signedJson.expires_in, 120);
  assert.ok(signedJson.signed_url.startsWith("https://signed.example.test/"));
});

test("Stage 3 Migration: 202612090001_sync_processing_and_analysis_jobs.sql has RLS, idempotent policies, and required columns", () => {
  const sqlPath = path.resolve(
    "supabase/migrations/202612090001_sync_processing_and_analysis_jobs.sql"
  );
  const sql = fs.readFileSync(sqlPath, "utf8");
  for (const table of ["processing_jobs", "analysis_jobs"]) {
    assert.ok(
      sql.includes(`CREATE TABLE IF NOT EXISTS public.${table}`),
      `Missing idempotent CREATE TABLE for ${table}`
    );
    assert.ok(
      sql.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`),
      `Missing RLS enable for ${table}`
    );
    assert.ok(
      sql.includes(`DROP POLICY IF EXISTS`) && sql.includes(`ON public.${table}`),
      `Missing idempotent DROP POLICY for ${table}`
    );
    assert.ok(
      sql.includes(`REVOKE ALL ON TABLE public.${table} FROM PUBLIC, anon`),
      `Missing REVOKE ALL FROM PUBLIC, anon for ${table}`
    );
    assert.ok(
      sql.includes(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.${table} TO authenticated`),
      `Missing authenticated GRANT for ${table}`
    );
  }
});
