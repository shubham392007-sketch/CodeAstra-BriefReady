import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { Pool, PoolClient, QueryResult } from "pg";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-stage6-"));
const dataDir = path.join(tmpDir, "local-data");
const dbPath = path.join(dataDir, "briefready.db");
const nonExistentPgDataDir = path.join(tmpDir, "must-not-be-created");

process.env.BRIEFREADY_DATA_DIR = dataDir;
process.env.BRIEFREADY_DB_PATH = dbPath;
process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-stage6-test-master-key-32bytes";
process.env.SUPABASE_URL = "https://stage6-test.supabase.co";
process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_stage6_test_key";
process.env.SUPABASE_SECRET_KEY = "sb_secret_stage6_test_key";

const {
  closeDbForTest,
  getDb,
  initializeDatabase,
  isPostgresAuthoritative,
  isProductionDeployment,
  translateQuestionMarksToPg,
  withTransaction,
} = await import("./db.js");
const { setPgPoolOverrideForTest } = await import("./pgPool.js");
const { isCloudSyncEnabled } = await import("./cloudSync.js");
const {
  testOllamaConnection,
  validateOllamaEndpointUrl,
} = await import("./providers.js");
const {
  EMBEDDING_DIMENSION,
  formatPgVector,
  searchPgVectorEvidence,
  upsertProjectChunkEmbeddings,
} = await import("./intelligence/embeddings.js");
const { searchProjectEvidence } = await import("./intelligence/rag.js");
const {
  enqueueSourcePipeline,
  recoverInterruptedSourceJobs,
} = await import("./intelligence/pipeline.js");
const { recoverInterruptedAnalysisJobs } = await import("./reasoning/engine.js");
const { createApp } = await import("./index.js");
const { runProductionPreflight } = await import("./scripts/preflight.js");
const {
  BUCKET_ORIGINALS,
  setStorageTransportOverrideForTest,
  setTokenVerifierOverrideForTest,
} = await import("./supabase.js");

interface RecordedQuery {
  sql: string;
  params: unknown[];
}

function createFakePgPool(
  handler: (sql: string, params: unknown[]) => QueryResult<Record<string, unknown>>
): {
  pool: Pool;
  queries: RecordedQuery[];
  clientQueries: RecordedQuery[];
} {
  const queries: RecordedQuery[] = [];
  const clientQueries: RecordedQuery[] = [];

  const runHandler = async (
    bucket: RecordedQuery[],
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<Record<string, unknown>>> => {
    bucket.push({ sql, params });
    return handler(sql, params);
  };

  const fakeClient = {
    query: (sql: string, params?: unknown[]) => runHandler(clientQueries, sql, params),
    release: () => undefined,
  } as unknown as PoolClient;

  const fakePool = {
    query: (sql: string, params?: unknown[]) => runHandler(queries, sql, params),
    connect: async () => fakeClient,
    end: async () => undefined,
    on: () => fakePool,
  } as unknown as Pool;

  return { pool: fakePool, queries, clientQueries };
}

test("Stage 6: translateQuestionMarksToPg ignores quoted strings, identifiers, comments, and dollar quotes", () => {
  const translated = translateQuestionMarksToPg(`
    SELECT 'literal ? kept', "col?name", ? AS first_param, -- line comment ?
      /* block comment ? */
      $tag$dollar ? quoted$tag$, ? AS second_param
    FROM demo WHERE a = ? AND status != 'why?'
  `);
  assert.match(translated, /'literal \? kept'/);
  assert.match(translated, /"col\?name"/);
  assert.match(translated, /-- line comment \?/);
  assert.match(translated, /\/\* block comment \? \*\//);
  assert.match(translated, /\$tag\$dollar \? quoted\$tag\$/);
  assert.match(translated, /\$1 AS first_param/);
  assert.match(translated, /\$2 AS second_param/);
  assert.match(translated, /WHERE a = \$3 AND status != 'why\?'/);
});

test("Stage 6: Production mode enforces PostgreSQL, blocks SQLite/disabled-sync overrides, and preflight succeeds without persistent disk vars", () => {
  assert.throws(
    () =>
      isPostgresAuthoritative({
        NODE_ENV: "production",
        RENDER: "true",
      } as NodeJS.ProcessEnv),
    /DATABASE_URL must be configured/
  );
  assert.throws(
    () =>
      isPostgresAuthoritative({
        RENDER: "true",
        DATABASE_URL: "postgresql://postgres:x@db.example.supabase.co:5432/postgres",
        BRIEFREADY_USE_SQLITE: "true",
      } as NodeJS.ProcessEnv),
    /BRIEFREADY_USE_SQLITE=true is (disallowed|forbidden)/
  );
  assert.throws(
    () =>
      isPostgresAuthoritative({
        BRIEFREADY_CLOUD_DEPLOYMENT: "true",
        DATABASE_URL: "postgresql://postgres:x@db.example.supabase.co:5432/postgres",
        BRIEFREADY_DISABLE_CLOUD_SYNC: "true",
      } as NodeJS.ProcessEnv),
    /BRIEFREADY_DISABLE_CLOUD_SYNC=true is (disallowed|forbidden)/
  );
  assert.equal(
    isProductionDeployment({ BRIEFREADY_CLOUD_DEPLOYMENT: "true" } as NodeJS.ProcessEnv),
    true
  );

  // Preflight passes without BRIEFREADY_DATA_DIR / BRIEFREADY_DB_PATH / BRIEFREADY_CHROMA_DIR
  const caPath = path.join(tmpDir, "supabase-ca.pem");
  fs.writeFileSync(caPath, "-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n");
  const report = runProductionPreflight({
    NODE_ENV: "production",
    RENDER: "true",
    BRIEFREADY_CLOUD_DEPLOYMENT: "true",
    BRIEFREADY_ENCRYPTION_KEY: "valid-stage6-production-key-32-chars!!",
    BRIEFREADY_ALLOWED_ORIGIN: "https://briefready.example",
    BRIEFREADY_TRUST_PROXY_HOPS: "1",
    SUPABASE_URL: "https://projstage6.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_stage6_ok",
    SUPABASE_SECRET_KEY: "sb_secret_stage6_ok",
    DATABASE_URL: "postgresql://postgres:pass@db.projstage6.supabase.co:5432/postgres",
    SUPABASE_DB_CA_CERT: caPath,
    SARVAM_API_KEY: "sarvam_test_stage6_key",
    SARVAM_API_BASE_URL: "https://api.sarvam.ai",
    RESEND_API_KEY: "re_test_stage6_key",
    RESEND_FROM_EMAIL: "BriefReady <noreply@briefready.example>",
    APP_BASE_URL: "https://briefready.example",
    VITE_SUPABASE_URL: "https://projstage6.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_stage6_ok",
    VITE_APP_ORIGIN: "https://briefready.example",
    VITE_API_BASE_URL: "https://api.briefready.example",
  });
  assert.equal(report.ok, true, JSON.stringify(report.issues));
  assert.equal(report.summary.errors, 0);
});

test("Stage 6: Supabase migration SQL is forward-only and preserves disabled baseline", () => {
  const disabledBaseline = path.resolve(
    "supabase",
    "migrations",
    "202612060001_briefready_schema_and_rls.sql.disabled"
  );
  assert.equal(fs.existsSync(disabledBaseline), true);

  const migrationPath = path.resolve(
    "supabase",
    "migrations",
    "202612090002_authoritative_pgvector_and_job_leases.sql"
  );
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /CREATE EXTENSION IF NOT EXISTS vector/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.evidence_chunk_embeddings/i);
  assert.match(sql, /vector\(768\)/i);
  assert.match(sql, /USING hnsw \(embedding vector_cosine_ops\)/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /ALTER TABLE public\.processing_jobs ADD COLUMN IF NOT EXISTS lease_expires_at/i);
  assert.match(sql, /ALTER TABLE public\.analysis_jobs ADD COLUMN IF NOT EXISTS checkpoint_json/i);
  assert.equal(/\bDROP TABLE\b|\bTRUNCATE\b|\bDELETE FROM\b/i.test(sql), false);
});

test("Stage 6: External Ollama URL SSRF validation and Bearer token authentication", async () => {
  const prevCloud = process.env.BRIEFREADY_CLOUD_DEPLOYMENT;
  process.env.BRIEFREADY_CLOUD_DEPLOYMENT = "true";
  try {
    assert.equal(validateOllamaEndpointUrl("http://ollama.example.com").valid, false);
    assert.equal(validateOllamaEndpointUrl("https://localhost:11434").valid, false);
    assert.equal(validateOllamaEndpointUrl("https://127.0.0.1:11434").valid, false);
    assert.equal(validateOllamaEndpointUrl("https://10.0.1.24:11434").valid, false);
    assert.equal(validateOllamaEndpointUrl("https://192.168.1.50:11434").valid, false);
    assert.equal(validateOllamaEndpointUrl("https://169.254.169.254").valid, false);
    const validExt = validateOllamaEndpointUrl("https://ollama.partner.example/v1/");
    assert.equal(validExt.valid, true);
    assert.equal(validExt.normalizedUrl, "https://ollama.partner.example/v1");
  } finally {
    if (prevCloud === undefined) delete process.env.BRIEFREADY_CLOUD_DEPLOYMENT;
    else process.env.BRIEFREADY_CLOUD_DEPLOYMENT = prevCloud;
  }

  let seenAuthHeader: string | undefined;
  const mockOllama = http.createServer((req, res) => {
    seenAuthHeader = req.headers.authorization;
    if (req.url === "/api/tags") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          models: [{ name: "qwen3:8b" }, { name: "nomic-embed-text:latest" }],
        })
      );
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => mockOllama.listen(0, "127.0.0.1", r));
  const port = (mockOllama.address() as { port: number }).port;
  try {
    const check = await testOllamaConnection(
      `http://127.0.0.1:${port}`,
      "qwen3:8b",
      "stage6-ollama-bearer-secret"
    );
    assert.equal(check.status, "Connected");
    assert.equal(seenAuthHeader, "Bearer stage6-ollama-bearer-secret");
  } finally {
    await new Promise<void>((r) => mockOllama.close(() => r()));
  }
});

test("Stage 6: Authoritative PostgreSQL AppDb, withTransaction SAVEPOINT/ROLLBACK, pgvector search & /api/health", async () => {
  // Verify Ollama mock embeddings server & partial failure + Bearer auth
  const authHeaders: Array<string | undefined> = [];
  const mockOllama = http.createServer((req, res) => {
    authHeaders.push(req.headers.authorization);
    let body = "";
    req.on("data", (c) => {
      body += c;
    });
    req.on("end", () => {
      if (req.url === "/api/embeddings") {
        const parsed = JSON.parse(body || "{}") as { prompt?: string };
        if (parsed.prompt?.includes("FAIL_CHUNK")) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Simulated embedding failure" }));
          return;
        }
        const vec = Array.from({ length: EMBEDDING_DIMENSION }, (_, idx) =>
          idx === 0 ? 0.9 : idx === 1 ? 0.1 : 0.001
        );
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ embedding: vec }));
        return;
      }
      res.writeHead(404).end();
    });
  });
  await new Promise<void>((r) => mockOllama.listen(0, "127.0.0.1", r));
  const ollamaUrl = `http://127.0.0.1:${(mockOllama.address() as { port: number }).port}`;

  let healthy = true;
  const fake = createFakePgPool((sql, params) => {
    if (/^\s*SELECT 1\b/i.test(sql)) {
      if (!healthy) throw new Error("Simulated PG connection drop");
      return { rows: [{ "?column?": 1 }], rowCount: 1 } as unknown as QueryResult<
        Record<string, unknown>
      >;
    }
    if (sql.includes("FROM evidence_chunk_embeddings")) {
      assert.equal(params[1], "proj-pg-1", "pgvector query must filter by project_id");
      return {
        rows: [
          {
            chunk_id: "chk-1",
            source_id: "src-1",
            chunk_text: "Stripe webhook verification and monthly invoices",
            chunk_index: 0,
            page_number: 2,
            source_label: "Requirements PDF",
            file_type: "pdf",
            similarity: 0.94,
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult<Record<string, unknown>>;
    }
    if (sql.includes("FROM project_processing_config")) {
      return {
        rows: [
          {
            processing_mode: "online",
            ollama_base_url: null,
            encrypted_api_key: null,
            key_iv: null,
            key_auth_tag: null,
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult<Record<string, unknown>>;
    }
    if (sql.includes("FROM evidence_chunks")) {
      return {
        rows: [
          {
            id: "chk-online-1",
            project_id: "proj-online-1",
            source_id: "src-online-1",
            chunk_text: "Stripe invoice export keyword match",
            evidence_ids: '["EV-1"]',
            location_metadata: "{}",
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult<Record<string, unknown>>;
    }
    if (sql.includes("FROM source_documents")) {
      return {
        rows: [{ id: "src-online-1", source_label: "Client Brief" }],
        rowCount: 1,
      } as unknown as QueryResult<Record<string, unknown>>;
    }
    return { rows: [], rowCount: 1 } as unknown as QueryResult<Record<string, unknown>>;
  });

  const prevEnv = {
    NODE_ENV: process.env.NODE_ENV,
    BRIEFREADY_DB_DIALECT: process.env.BRIEFREADY_DB_DIALECT,
    DATABASE_URL: process.env.DATABASE_URL,
    BRIEFREADY_DATA_DIR: process.env.BRIEFREADY_DATA_DIR,
    BRIEFREADY_DB_PATH: process.env.BRIEFREADY_DB_PATH,
    BRIEFREADY_DISABLE_CLOUD_SYNC: process.env.BRIEFREADY_DISABLE_CLOUD_SYNC,
    SARVAM_API_KEY: process.env.SARVAM_API_KEY,
  };

  try {
    closeDbForTest();
    process.env.NODE_ENV = "test";
    process.env.BRIEFREADY_DB_DIALECT = "postgres";
    process.env.DATABASE_URL = "postgresql://postgres:test@127.0.0.1:5432/postgres";
    process.env.BRIEFREADY_DATA_DIR = nonExistentPgDataDir;
    delete process.env.BRIEFREADY_DB_PATH;
    delete process.env.BRIEFREADY_DISABLE_CLOUD_SYNC;
    process.env.SARVAM_API_KEY = "sarvam-stage6-test";
    setPgPoolOverrideForTest(fake.pool);

    assert.equal(isPostgresAuthoritative(), true);
    assert.equal(isCloudSyncEnabled(), false, "Legacy SQLite sync must disable in PG mode");
    const dialect = await initializeDatabase();
    assert.equal(dialect, "postgres");
    assert.equal(
      fs.existsSync(nonExistentPgDataDir),
      false,
      "Authoritative PG startup must not create local server/data directory"
    );

    // Nested transaction SAVEPOINT + ROLLBACK verification
    await withTransaction(async (tx) => {
      await tx.prepare("INSERT INTO items (id) VALUES (?)").run("a");
      await withTransaction(async (nested) => {
        await nested.prepare("INSERT INTO items (id) VALUES (?)").run("b");
      });
    });
    assert.ok(fake.clientQueries.some((q) => q.sql === "BEGIN"));
    assert.ok(fake.clientQueries.some((q) => q.sql === "SAVEPOINT briefready_sp_2"));
    assert.ok(
      fake.clientQueries.some((q) => q.sql === "RELEASE SAVEPOINT briefready_sp_2")
    );
    assert.ok(fake.clientQueries.some((q) => q.sql === "COMMIT"));

    await assert.rejects(
      () =>
        withTransaction(async (tx) => {
          await tx.prepare("INSERT INTO items (id) VALUES (?)").run("rollback-me");
          throw new Error("Force rollback");
        }),
      /Force rollback/
    );
    assert.ok(fake.clientQueries.some((q) => q.sql === "ROLLBACK"));

    // pgvector upsert partial-failure resilience + vector dimension validation
    assert.throws(
      () => formatPgVector([1, 2, 3]),
      /Invalid embedding dimension: expected 768/
    );
    const sampleVec = Array.from({ length: EMBEDDING_DIMENSION }, () => 0.25);
    assert.match(formatPgVector(sampleVec), /^\[0\.25,/);
    const upsertRes = await upsertProjectChunkEmbeddings(
      "proj-pg-1",
      "src-1",
      [
        { chunkId: "chk-ok", chunkIndex: 0, chunkText: "Valid requirement chunk" },
        {
          chunkId: "chk-bad",
          chunkIndex: 1,
          chunkText: "FAIL_CHUNK simulated transient error",
        },
      ],
      {
        ollamaBaseUrl: ollamaUrl,
        ollamaApiKey: "pgvec-secret-token",
      }
    );
    assert.equal(upsertRes.indexed, 1);
    assert.equal(upsertRes.failed, 1);
    assert.ok(authHeaders.includes("Bearer pgvec-secret-token"));
    assert.ok(
      fake.queries.some((q) =>
        q.sql.includes("INSERT INTO evidence_chunk_embeddings")
      )
    );

    // pgvector search uses project isolation and cosine operator
    const pgMatches = await searchPgVectorEvidence("proj-pg-1", "Stripe invoices", {
      ollamaBaseUrl: ollamaUrl,
      ollamaApiKey: "pgvec-secret-token",
      topK: 4,
    });
    assert.equal(pgMatches.length, 1);
    assert.equal(pgMatches[0].chunkId, "chk-1");
    assert.ok(
      fake.queries.some(
        (q) =>
          q.sql.includes("embedding <=> $1::vector") &&
          q.sql.includes("JOIN source_documents s ON s.id = e.source_id")
      )
    );

    // Online Mode RAG in Postgres executes keyword_only cleanly without hitting Ollama
    const hitsBeforeOnlineRag = authHeaders.length;
    const onlineRag = await searchProjectEvidence({
      projectId: "proj-online-1",
      query: "Stripe invoice",
    });
    assert.equal(onlineRag.retrieval_mode, "keyword_only");
    assert.equal(onlineRag.semantic_available, false);
    assert.equal(onlineRag.capability_status, "cloud_embedding_not_configured");
    assert.equal(onlineRag.results.length, 1);
    assert.equal(authHeaders.length, hitsBeforeOnlineRag);

    // /api/health reports postgres healthy (200) and degrades cleanly (503) on DB drop
    const app = createApp({ skipBackgroundRecovery: true });
    const srv = app.listen(0, "127.0.0.1");
    await new Promise<void>((r) => srv.once("listening", r));
    const apiBase = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    try {
      const okRes = await fetch(`${apiBase}/api/health`);
      assert.equal(okRes.status, 200);
      const okBody = (await okRes.json()) as {
        ok: boolean;
        service: string;
        database: { ok: boolean; dialect: string };
      };
      assert.equal(okBody.ok, true);
      assert.equal(okBody.service, "briefready-api");
      assert.equal(okBody.database.ok, true);
      assert.equal(okBody.database.dialect, "postgres");

      healthy = false;
      const failRes = await fetch(`${apiBase}/api/health`);
      assert.equal(failRes.status, 503);
      const failBody = (await failRes.json()) as {
        ok: boolean;
        service: string;
        database: { ok: boolean; dialect: string };
      };
      assert.equal(failBody.ok, false);
      assert.equal(failBody.database.ok, false);
      assert.equal(failBody.database.dialect, "postgres");
    } finally {
      srv.closeAllConnections?.();
      await new Promise<void>((r) => srv.close(() => r()));
    }
  } finally {
    setPgPoolOverrideForTest(null);
    closeDbForTest();
    process.env.BRIEFREADY_DATA_DIR = prevEnv.BRIEFREADY_DATA_DIR;
    process.env.BRIEFREADY_DB_PATH = prevEnv.BRIEFREADY_DB_PATH;
    process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = prevEnv.BRIEFREADY_DISABLE_CLOUD_SYNC;
    if (prevEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv.NODE_ENV;
    if (prevEnv.BRIEFREADY_DB_DIALECT === undefined)
      delete process.env.BRIEFREADY_DB_DIALECT;
    else process.env.BRIEFREADY_DB_DIALECT = prevEnv.BRIEFREADY_DB_DIALECT;
    if (prevEnv.DATABASE_URL === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevEnv.DATABASE_URL;
    if (prevEnv.SARVAM_API_KEY === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevEnv.SARVAM_API_KEY;
    await new Promise<void>((r) => mockOllama.close(() => r()));
  }
});

test("Stage 6: Source & analysis lease recovery, checkpoint resume, duplicate prevention & max_attempts ceiling", async () => {
  // Mock Sarvam API to verify checkpointed analysis recovery does NOT re-call requirement extraction LLM
  const sarvamBodies: string[] = [];
  const mockSarvam = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => {
      body += c;
    });
    req.on("end", () => {
      sarvamBodies.push(body);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  sections: [
                    {
                      section_key: "overview",
                      title: "Executive Summary",
                      content: "Checkpoint-resumed project summary.",
                    },
                  ],
                  summary: "Recovered summary",
                  requirements: [],
                  clarifications: [],
                  vague_terms: [],
                  missing_information: [],
                  conflicts: [],
                  open_decisions: [],
                }),
              },
            },
          ],
        })
      );
    });
  });
  await new Promise<void>((r) => mockSarvam.listen(0, "127.0.0.1", r));
  const prevSarvamBase = process.env.SARVAM_API_BASE_URL;
  const prevSarvamKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_BASE_URL = `http://127.0.0.1:${(mockSarvam.address() as { port: number }).port}`;
  process.env.SARVAM_API_KEY = "sarvam-stage6-lease-test";

  setTokenVerifierOverrideForTest(async () => ({
    id: "66666666-6666-4666-8666-666666666666",
    email: "lease@briefready.test",
    displayName: "Lease Tester",
    avatarUrl: null,
    role: "freelancer",
  }));
  setStorageTransportOverrideForTest({
    uploadObject: async () => undefined,
    downloadObject: async () => Buffer.from("ok"),
    createSignedUrl: async () => "https://signed.example/ok",
    deleteObjects: async () => undefined,
  });

  const app = createApp({ skipBackgroundRecovery: true });
  const srv = app.listen(0, "127.0.0.1");
  await new Promise<void>((r) => srv.once("listening", r));
  const apiBase = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;

  try {
    const createProj = await fetch(`${apiBase}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer tok-stage6",
      },
      body: JSON.stringify({
        name: "Stage 6 Lease Durability",
        processing_mode: "online",
      }),
    });
    assert.equal(createProj.status, 201);
    const { project } = (await createProj.json()) as { project: { id: string } };

    const msgRes = await fetch(
      `${apiBase}/api/projects/${project.id}/sources/message`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer tok-stage6",
        },
        body: JSON.stringify({
          content: "Build invoice approval workflow with monthly PDF export.",
          source_label: "Scope Msg",
        }),
      }
    );
    assert.equal(msgRes.status, 201);
    const { source } = (await msgRes.json()) as { source: { id: string } };

    // Wait for initial source pipeline completion
    for (let i = 0; i < 40; i++) {
      const sRes = await fetch(`${apiBase}/api/projects/${project.id}/sources`, {
        headers: { Authorization: "Bearer tok-stage6" },
      });
      const body = (await sRes.json()) as {
        sources: Array<{ id: string; processing_status: string }>;
      };
      const found = body.sources.find((s) => s.id === source.id);
      if (found && ["Completed", "Failed"].includes(found.processing_status)) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    const db = getDb();
    const now = new Date().toISOString();
    const expiredLease = "2020-01-01T00:00:00.000Z";
    const freshLease = new Date(Date.now() + 120_000).toISOString();

    // Active healthy lease must NOT be recovered by sweep
    await db
      .prepare(
        `INSERT INTO processing_jobs (
           id, project_id, source_id, processing_mode, provider, model_identifier,
           status, lease_expires_at, attempt_count, max_attempts, created_at, updated_at
         ) VALUES (?, ?, ?, 'online', 'sarvam', 'sarvam-105b', 'Extracting', ?, 0, 3, ?, ?)`
      )
      .run("job_src_active_lease", project.id, source.id, freshLease, now, now);
    assert.equal(await recoverInterruptedSourceJobs(), 0);
    await db
      .prepare("UPDATE processing_jobs SET status = 'Completed' WHERE id = ?")
      .run("job_src_active_lease");

    // Expired lease with checkpoint skips extraction stage and completes
    const srcCheckpoint = JSON.stringify({
      stage: "extracted",
      extraction: {
        status: "Completed",
        warnings: [],
        error: null,
        blocks: [
          {
            content: "Build invoice approval workflow with monthly PDF export.",
            content_type: "message",
            page_number: null,
            paragraph_number: 1,
            line_start: 1,
            line_end: 1,
            bounding_box: null,
            extraction_method: "message_text",
            extraction_confidence: 1,
            sequence_number: 0,
          },
        ],
      },
    });
    await db
      .prepare(
        `INSERT INTO processing_jobs (
           id, project_id, source_id, processing_mode, provider, model_identifier,
           status, lease_expires_at, attempt_count, max_attempts, checkpoint_json,
           created_at, updated_at
         ) VALUES (?, ?, ?, 'online', 'sarvam', 'sarvam-105b', 'Normalizing', ?, 0, 3, ?, ?, ?)`
      )
      .run(
        "job_src_checkpointed",
        project.id,
        source.id,
        expiredLease,
        srcCheckpoint,
        now,
        now
      );

    assert.equal(await recoverInterruptedSourceJobs(), 1);
    assert.equal(
      enqueueSourcePipeline(source.id, "job_src_checkpointed"),
      false,
      "Duplicate source pipeline enqueue must be blocked"
    );

    for (let i = 0; i < 40; i++) {
      const row = (await db
        .prepare("SELECT status, attempt_count FROM processing_jobs WHERE id = ?")
        .get("job_src_checkpointed")) as { status: string; attempt_count: number };
      if (row.status === "Completed" || row.status === "Failed") {
        assert.equal(row.status, "Completed");
        assert.ok(row.attempt_count >= 1);
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    // Max-attempts guard prevents infinite crash loop
    await db
      .prepare(
        `INSERT INTO analysis_jobs (
           id, project_id, analysis_id, provider, model_identifier, status,
           confirm_replace_approved, lease_expires_at, attempt_count, max_attempts,
           created_at, updated_at
         ) VALUES (?, ?, NULL, 'sarvam', 'sarvam-105b', 'analyzing', 0, ?, 3, 3, ?, ?)`
      )
      .run("job_anl_exhausted", project.id, expiredLease, now, now);

    assert.equal(await recoverInterruptedAnalysisJobs(), 0);
    const exhaustedRow = (await db
      .prepare("SELECT status, error_message FROM analysis_jobs WHERE id = ?")
      .get("job_anl_exhausted")) as { status: string; error_message: string };
    assert.equal(exhaustedRow.status, "failed");
    assert.match(exhaustedRow.error_message, /maximum retry attempts/i);

    // Checkpointed analysis recovery completes WITHOUT invoking Sarvam requirement extraction again
    const bodyCountBeforeAnlRecovery = sarvamBodies.length;
    const analysisCheckpoint = JSON.stringify({
      stage: "validated",
      includedSourceIds: [source.id],
      sourceCoverage: [
        {
          source_id: source.id,
          source_label: "Scope Msg",
          source_type: "message",
          evidence_units: 1,
          cited_requirements: 1,
          covered: true,
        },
      ],
      recoveryAttempts: 0,
      genDiagnostics: null,
      validated: {
        summary: "Checkpoint-resumed project summary.",
        vague_terms: [],
        missing_information: [],
        conflicts: [],
        open_decisions: [],
        analysis_warnings: [],
        requirements: [
          {
            req_code: "REQ-01",
            title: "Invoice Approval Workflow",
            description: "Provide monthly PDF invoice export.",
            category: "Billing",
            status: "confirmed",
            priority: "high",
            rationale: "Grounded directly in scope message.",
            evidence: [
              {
                evidence_id: "EV-CHK-1",
                source_id: source.id,
                exact_quote: "Build invoice approval workflow with monthly PDF export.",
                source_label: "Scope Msg",
                location: "msg:1",
              },
            ],
            ambiguity: null,
            conflicts: [],
            clarification_needed: false,
            clarification_question: null,
            clarification_rationale: null,
            validation_warnings: [],
          },
        ],
        clarifications: [],
      },
    });
    await db
      .prepare(
        `INSERT INTO analysis_jobs (
           id, project_id, analysis_id, provider, model_identifier, status,
           confirm_replace_approved, lease_expires_at, attempt_count, max_attempts,
           checkpoint_json, created_at, updated_at
         ) VALUES (?, ?, NULL, 'sarvam', 'sarvam-105b', 'analyzing', 0, ?, 0, 3, ?, ?, ?)`
      )
      .run(
        "job_anl_checkpointed",
        project.id,
        expiredLease,
        analysisCheckpoint,
        now,
        now
      );

    assert.equal(await recoverInterruptedAnalysisJobs(), 1);
    for (let i = 0; i < 40; i++) {
      const row = (await db
        .prepare("SELECT status, analysis_id, error_message FROM analysis_jobs WHERE id = ?")
        .get("job_anl_checkpointed")) as {
        status: string;
        analysis_id: string | null;
        error_message: string | null;
      };
      if (row.status === "completed" || row.status === "failed") {
        assert.equal(row.status, "completed", row.error_message || "analysis failed");
        assert.ok(row.analysis_id);
        break;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    const postRecoverySarvamBodies = sarvamBodies.slice(bodyCountBeforeAnlRecovery);
    assert.equal(
      postRecoverySarvamBodies.some((b) =>
        b.includes("Build invoice approval workflow with monthly PDF export.")
      ),
      false,
      "Validated checkpoint recovery must skip duplicate extraction LLM generation"
    );

    const reqRow = (await db
      .prepare("SELECT title FROM requirements WHERE project_id = ? LIMIT 1")
      .get(project.id)) as { title: string } | undefined;
    assert.equal(reqRow?.title, "Invoice Approval Workflow");
  } finally {
    setStorageTransportOverrideForTest(null);
    setTokenVerifierOverrideForTest(null);
    srv.closeAllConnections?.();
    await new Promise<void>((r) => srv.close(() => r()));
    await new Promise<void>((r) => mockSarvam.close(() => r()));
    if (prevSarvamBase === undefined) delete process.env.SARVAM_API_BASE_URL;
    else process.env.SARVAM_API_BASE_URL = prevSarvamBase;
    if (prevSarvamKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevSarvamKey;
  }
});

test.after(() => {
  setPgPoolOverrideForTest(null);
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
