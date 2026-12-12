import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-stage2-"));
const dataDir = path.join(tmpDir, "persistent-data");
const dbPath = path.join(dataDir, "briefready.db");

process.env.BRIEFREADY_DATA_DIR = dataDir;
process.env.BRIEFREADY_DB_PATH = dbPath;
process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-stage2-test-master-key-32bytes";
process.env.SUPABASE_URL = "https://stage2-test.supabase.co";
process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_stage2_test_key";
process.env.SUPABASE_SECRET_KEY = "sb_secret_stage2_test_key";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb } = await import("./db.js");
const {
  assertSafeStoragePath,
  BUCKET_GENERATED,
  BUCKET_ORIGINALS,
  setStorageTransportOverrideForTest,
  setTokenVerifierOverrideForTest,
} = await import("./supabase.js");
const {
  isCloudSyncEnabled,
  PROJECT_CLOUD_SYNC_TABLES,
  upsertSqliteRows,
} = await import("./cloudSync.js");
const {
  decryptSecret,
  encryptSecret,
  resetMasterKeyCacheForTest,
  validateEncryptionKeyConfig,
} = await import("./crypto.js");
const {
  enqueueSourcePipeline,
  recoverInterruptedSourceJobs,
  resolveChromaDir,
} = await import("./intelligence/pipeline.js");
const { searchProjectEvidence } = await import("./intelligence/rag.js");
const {
  cancelAnalysisJob,
  getAnalysisJob,
  recoverInterruptedAnalysisJobs,
} = await import("./reasoning/engine.js");
const { resolveProjectProvider } = await import("./reasoning/router.js");
const { setCloudDeploymentOverrideForTest, testOllamaConnection } = await import("./providers.js");

const USER_A = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "alpha@briefready.test",
  displayName: "Alpha Freelancer",
  avatarUrl: null,
  role: "freelancer" as const,
  accountType: "freelancer" as const,
  authProvider: "email" as const,
  onboardingCompleted: true,
  accountStatus: "active" as const,
};

const USER_B = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "beta@briefready.test",
  displayName: "Beta Freelancer",
  avatarUrl: null,
  role: "freelancer" as const,
  accountType: "freelancer" as const,
  authProvider: "email" as const,
  onboardingCompleted: true,
  accountStatus: "active" as const,
};

setTokenVerifierOverrideForTest(async (token) => {
  if (token === "tok-user-a") return USER_A;
  if (token === "tok-user-b") return USER_B;
  return null;
});

const memoryBuckets = new Map<string, Map<string, Buffer>>();
const deletedStorageLog: Array<{ bucket: string; paths: string[] }> = [];

function bucketStore(bucket: string): Map<string, Buffer> {
  let m = memoryBuckets.get(bucket);
  if (!m) {
    m = new Map();
    memoryBuckets.set(bucket, m);
  }
  return m;
}

setStorageTransportOverrideForTest({
  upload: async ({ bucket, objectPath, buffer }) => {
    bucketStore(bucket).set(objectPath, Buffer.from(buffer));
  },
  download: async ({ bucket, objectPath }) => {
    const buf = bucketStore(bucket).get(objectPath);
    if (!buf) {
      throw new Error(`Object not found in mock bucket ${bucket}: ${objectPath}`);
    }
    return Buffer.from(buf);
  },
  createSignedUrl: async ({ bucket, objectPath, expiresInSeconds }) => {
    if (!bucketStore(bucket).has(objectPath)) {
      throw new Error(`Cannot sign missing object ${bucket}/${objectPath}`);
    }
    return `https://signed.briefready.test/${bucket}/${objectPath}?ttl=${expiresInSeconds}`;
  },
  remove: async ({ bucket, paths }) => {
    deletedStorageLog.push({ bucket, paths });
    const store = bucketStore(bucket);
    for (const p of paths) store.delete(p);
  },
});

// Mock Sarvam AI + Mock Ollama local HTTP servers
let sarvamHitCount = 0;
let ollamaHitCount = 0;

const mockSarvamServer = http.createServer((req, res) => {
  sarvamHitCount += 1;
  const chunks: Buffer[] = [];
  req.on("data", (c: Buffer) => chunks.push(c));
  req.on("end", () => {
    const url = req.url || "/";
    res.setHeader("Content-Type", "application/json");
    if (url === "/v2/models") {
      res.end(JSON.stringify({ models: [{ id: "sarvam-105b" }] }));
      return;
    }
    if (url === "/doc-ai/v1/job/parse") {
      res.end(JSON.stringify({ job_id: "sarvam_doc_job_1", status: "completed" }));
      return;
    }
    if (url.startsWith("/doc-ai/v1/job/") && url.endsWith("/status")) {
      res.end(JSON.stringify({ status: "completed" }));
      return;
    }
    if (url.startsWith("/doc-ai/v1/job/") && url.endsWith("/results")) {
      res.end(
        JSON.stringify({
          pages: [
            {
              page_number: 1,
              blocks: [
                {
                  type: "paragraph",
                  text: "Client requires Stripe checkout and weekly progress reports.",
                },
              ],
            },
          ],
        })
      );
      return;
    }
    if (url === "/v1/chat/completions") {
      const bodyStr = Buffer.concat(chunks).toString("utf8");
      const srcMatch = /src_[a-zA-Z0-9-]+/.exec(bodyStr);
      const evMatch = /ev_[a-zA-Z0-9-]+/.exec(bodyStr);
      const matchedSrcId = srcMatch?.[0] || "src_mock";
      const matchedEvId = evMatch?.[0] || "ev_mock";
      if (bodyStr.includes("FOCUSED CLARIFICATION") || bodyStr.includes("req_code")) {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    clarifications: [
                      {
                        req_code: "REQ-02",
                        question: "What is the target Stripe currency?",
                        reason: "Currency not stated in brief.",
                        priority: "high",
                      },
                    ],
                  }),
                },
              },
            ],
          })
        );
        return;
      }
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: "Build Stripe checkout portal.",
                  requirements: [
                    {
                      requirement_id: "REQ-01",
                      title: "Stripe checkout integration",
                      description: "Integrate Stripe checkout for payments.",
                      category: "Payments",
                      status: "confirmed",
                      priority: "high",
                      evidence: [
                        {
                          evidence_id: matchedEvId,
                          source_id: matchedSrcId,
                          exact_quote: "Stripe checkout",
                          location: {},
                        },
                      ],
                      ambiguity: null,
                      conflicts: [],
                      clarification_needed: false,
                      clarification_question: null,
                      rationale: "Explicitly stated in client scope.",
                    },
                    {
                      requirement_id: "REQ-02",
                      title: "Currency configuration",
                      description: "Target Stripe currency is unspecified.",
                      category: "Payments",
                      status: "missing",
                      priority: "high",
                      evidence: [],
                      ambiguity: null,
                      conflicts: [],
                      clarification_needed: true,
                      clarification_question: "What is the target Stripe currency?",
                      rationale: "Currency is not specified.",
                    },
                  ],
                  vague_terms: [],
                  missing_information: [
                    {
                      field: "Target currency",
                      category: "Payments",
                      status: "not_stated",
                      why_it_matters: "Needed for Stripe setup",
                      impact_if_unresolved: "Checkout cannot settle",
                      suggested_clarification: "What is the target Stripe currency?",
                    },
                  ],
                  conflicts: [],
                  open_decisions: [],
                }),
              },
            },
          ],
        })
      );
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: "Not found" }));
  });
});

const mockOllamaServer = http.createServer((req, res) => {
  ollamaHitCount += 1;
  const chunks: Buffer[] = [];
  req.on("data", (c: Buffer) => chunks.push(c));
  req.on("end", () => {
    const url = req.url || "/";
    res.setHeader("Content-Type", "application/json");
    if (url === "/api/tags") {
      res.end(
        JSON.stringify({
          models: [
            { name: "qwen3:8b" },
            { name: "glm-ocr:latest" },
            { name: "nomic-embed-text:latest" },
          ],
        })
      );
      return;
    }
    if (url === "/api/embeddings") {
      res.end(JSON.stringify({ embedding: [0.1, 0.2, 0.3, 0.4] }));
      return;
    }
    if (url === "/api/chat") {
      const bodyStr = Buffer.concat(chunks).toString("utf8");
      const srcMatch = /src_[a-zA-Z0-9-]+/.exec(bodyStr);
      const evMatch = /ev_[a-zA-Z0-9-]+/.exec(bodyStr);
      const matchedSrcId = srcMatch?.[0] || "src_mock";
      const matchedEvId = evMatch?.[0] || "ev_mock";
      res.write(
        JSON.stringify({
          message: {
            content: JSON.stringify({
              summary: "Offline Ollama analysis complete.",
              requirements: [
                {
                  requirement_id: "REQ-01",
                  title: "Offline login requirement",
                  description: "Client needs user login.",
                  category: "Auth",
                  status: "confirmed",
                  priority: "high",
                  evidence: [
                    {
                      evidence_id: matchedEvId,
                      source_id: matchedSrcId,
                      exact_quote: "user login",
                      location: {},
                    },
                  ],
                  ambiguity: null,
                  conflicts: [],
                  clarification_needed: false,
                  clarification_question: null,
                  rationale: "Explicitly stated.",
                },
              ],
              vague_terms: [],
              missing_information: [],
              conflicts: [],
              open_decisions: [],
            }),
          },
          done: false,
        }) + "\n"
      );
      res.end(JSON.stringify({ done: true, done_reason: "stop", eval_count: 12 }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: "Not found" }));
  });
});

await new Promise<void>((r) => mockSarvamServer.listen(0, "127.0.0.1", r));
await new Promise<void>((r) => mockOllamaServer.listen(0, "127.0.0.1", r));
const sarvamPort = (mockSarvamServer.address() as { port: number }).port;
const ollamaPort = (mockOllamaServer.address() as { port: number }).port;
process.env.SARVAM_API_BASE_URL = `http://127.0.0.1:${sarvamPort}`;
process.env.SARVAM_API_KEY = "test-sarvam-stage2-key";

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

async function waitForSourcesSettled(projectId: string, token: string, count: number) {
  for (let i = 0; i < 60; i++) {
    const res = await fetch(`${baseUrl}/api/projects/${projectId}/sources`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      sources: Array<{
        id: string;
        processing_status: string;
        storage_bucket: string | null;
        storage_object_path: string | null;
        warnings: string[];
        error_status: string | null;
      }>;
    };
    const active = data.sources.filter((s) =>
      ["Queued", "Extracting", "Normalizing", "Indexing"].includes(s.processing_status)
    );
    if (data.sources.length === count && active.length === 0) {
      return data.sources;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Timed out waiting for sources to settle");
}

test("Stage 2: Online mode processes without local Ollama, retrieves from Supabase after local deletion, cleans temps, & enforces storage auth", async () => {
  // Ensure Online mode points Ollama to an unreachable port to prove zero Ollama dependency
  const prevOllama = process.env.OLLAMA_BASE_URL;
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:59998";
  ollamaHitCount = 0;
  sarvamHitCount = 0;

  try {
    const createProj = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer tok-user-a",
      },
      body: JSON.stringify({
        name: "Stage 2 Online Persistence",
        processing_mode: "online",
      }),
    });
    assert.equal(createProj.status, 201);
    const { project } = (await createProj.json()) as {
      project: { id: string; owner_id: string };
    };

    // Upload TXT file (triggers upload -> BUCKET_ORIGINALS -> pipeline -> temp cleanup)
    const form = new FormData();
    form.append(
      "files",
      new Blob(["Client needs Stripe checkout and weekly progress reports."], {
        type: "text/plain",
      }),
      "scope-online.txt"
    );
    const upRes = await fetch(`${baseUrl}/api/projects/${project.id}/sources/upload`, {
      method: "POST",
      headers: { Authorization: "Bearer tok-user-a" },
      body: form,
    });
    assert.equal(upRes.status, 201);
    const settled = await waitForSourcesSettled(project.id, "tok-user-a", 1);
    const src = settled[0];

    assert.equal(src.processing_status, "Completed");
    assert.equal(src.storage_bucket, BUCKET_ORIGINALS);
    assert.ok(src.storage_object_path);
    assert.equal(ollamaHitCount, 0, "Online mode must never hit local Ollama");

    // Verify local upload temp file was deleted after processing, while Supabase copy remains
    const db = getDb();
    const srcRow = (await db
      .prepare("SELECT storage_path, storage_bucket, storage_object_path FROM source_documents WHERE id = ?")
      .get(src.id)) as { storage_path: string; storage_bucket: string; storage_object_path: string };
    assert.equal(fs.existsSync(srcRow.storage_path), false, "Temp upload must be cleaned up after processing");
    assert.ok(bucketStore(BUCKET_ORIGINALS).has(srcRow.storage_object_path), "Authoritative Supabase copy must remain");

    // Retrieve original file via /file after local deletion -> served from Supabase Storage
    const fileRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/sources/${src.id}/file`,
      { headers: { Authorization: "Bearer tok-user-a" } }
    );
    assert.equal(fileRes.status, 200);
    assert.equal(
      await fileRes.text(),
      "Client needs Stripe checkout and weekly progress reports."
    );

    // Retry source extraction when local file is absent -> retrieves from Supabase Storage, completes, and cleans temp
    const retryRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/sources/${src.id}/retry`,
      {
        method: "POST",
        headers: { Authorization: "Bearer tok-user-a" },
      }
    );
    assert.equal(retryRes.status, 200);
    const retried = await waitForSourcesSettled(project.id, "tok-user-a", 1);
    assert.equal(retried[0].processing_status, "Completed");
    assert.ok(bucketStore(BUCKET_ORIGINALS).has(srcRow.storage_object_path));

    // RAG in Online Mode reports explicit capability state without calling Ollama
    const ragRes = await searchProjectEvidence({
      projectId: project.id,
      query: "Stripe checkout",
    });
    assert.equal(ragRes.semantic_available, false);
    assert.equal(ragRes.retrieval_mode, "keyword_only");
    assert.equal(ragRes.embedding_provider, null);
    assert.equal(ragRes.capability_status, "cloud_embedding_not_configured");
    assert.ok(ragRes.results.length >= 1, "Keyword evidence chunks still retrieved");
    assert.ok(ragRes.results[0].evidence_ids.length >= 1, "Evidence citations preserved");
    assert.equal(ollamaHitCount, 0, "Online RAG search must never hit local Ollama");

    // Run Online analysis (Sarvam mock) -> generates brief -> export MD -> delete local export -> download from Supabase
    const analyzeRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/run`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer tok-user-a",
        },
        body: JSON.stringify({}),
      }
    );
    assert.equal(analyzeRes.status, 201);
    assert.ok(sarvamHitCount >= 1);
    assert.equal(ollamaHitCount, 0);

    const expRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/brief/exports`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer tok-user-a",
        },
        body: JSON.stringify({ format: "md" }),
      }
    );
    assert.equal(expRes.status, 201);
    const { exportRecord } = (await expRes.json()) as {
      exportRecord: {
        id: string;
        storage_bucket: string | null;
        storage_object_path: string | null;
      };
    };
    assert.equal(exportRecord.storage_bucket, BUCKET_GENERATED);
    assert.ok(exportRecord.storage_object_path);

    const expRow = (await db
      .prepare("SELECT file_path FROM brief_exports WHERE id = ?")
      .get(exportRecord.id)) as { file_path: string };
    assert.equal(fs.existsSync(expRow.file_path), false, "Local export temp file must be cleaned up after Supabase upload");

    // Export download & signed URL work after local file deletion
    const dlRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/brief/exports/${exportRecord.id}/download`,
      { headers: { Authorization: "Bearer tok-user-a" } }
    );
    assert.equal(dlRes.status, 200);
    const dlText = await dlRes.text();
    assert.match(dlText, /Stage 2 Online Persistence/);

    const signExp = await fetch(
      `${baseUrl}/api/projects/${project.id}/brief/exports/${exportRecord.id}/signed-url`,
      { headers: { Authorization: "Bearer tok-user-a" } }
    );
    assert.equal(signExp.status, 200);
    const signJson = (await signExp.json()) as { signed_url: string; expires_in: number };
    assert.ok(signJson.signed_url.includes(BUCKET_GENERATED));
    assert.equal(signJson.expires_in, 120);

    // Cross-user authorization denial (403) and unauthenticated denial (401)
    const crossFile = await fetch(
      `${baseUrl}/api/projects/${project.id}/sources/${src.id}/file`,
      { headers: { Authorization: "Bearer tok-user-b" } }
    );
    assert.equal(crossFile.status, 403);

    const crossExport = await fetch(
      `${baseUrl}/api/projects/${project.id}/brief/exports/${exportRecord.id}/download`,
      { headers: { Authorization: "Bearer tok-user-b" } }
    );
    assert.equal(crossExport.status, 403);

    const unauthExport = await fetch(
      `${baseUrl}/api/projects/${project.id}/brief/exports/${exportRecord.id}/download`
    );
    assert.equal(unauthExport.status, 401);

    // Path traversal rejection
    assert.throws(() => assertSafeStoragePath("../etc/passwd"));
    assert.throws(() => assertSafeStoragePath("a/b/../c/d"));
  } finally {
    if (prevOllama === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = prevOllama;
  }
});

test("Stage 2: Temp upload cleanup on failure/rollback and missing storage failure", async () => {
  const createProj = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer tok-user-a",
    },
    body: JSON.stringify({
      name: "Stage 2 Failure Cleanup",
      processing_mode: "online",
    }),
  });
  const { project } = (await createProj.json()) as { project: { id: string } };

  // Inject upload failure on Supabase Storage
  const prevOverride = memoryBuckets;
  void prevOverride;
  setStorageTransportOverrideForTest({
    upload: async () => {
      throw new Error("Simulated storage outage");
    },
    download: async ({ bucket, objectPath }) => {
      const b = bucketStore(bucket).get(objectPath);
      if (!b) throw new Error("Missing object");
      return b;
    },
    remove: async () => {},
  });

  const projectUploadDir = path.join(dataDir, "storage", "sources", project.id);
  const beforeFiles = fs.existsSync(projectUploadDir)
    ? fs.readdirSync(projectUploadDir).length
    : 0;

  const form = new FormData();
  form.append("files", new Blob(["Failure test"], { type: "text/plain" }), "fail.txt");
  const failRes = await fetch(`${baseUrl}/api/projects/${project.id}/sources/upload`, {
    method: "POST",
    headers: { Authorization: "Bearer tok-user-a" },
    body: form,
  });
  assert.equal(failRes.status, 400);

  const afterFiles = fs.existsSync(projectUploadDir)
    ? fs.readdirSync(projectUploadDir).length
    : 0;
  assert.equal(afterFiles, beforeFiles, "Temp upload must be deleted when storage transfer fails");

  // Restore mock storage transport
  setStorageTransportOverrideForTest({
    upload: async ({ bucket, objectPath, buffer }) => {
      bucketStore(bucket).set(objectPath, Buffer.from(buffer));
    },
    download: async ({ bucket, objectPath }) => {
      const buf = bucketStore(bucket).get(objectPath);
      if (!buf) throw new Error(`Missing ${bucket}/${objectPath}`);
      return Buffer.from(buf);
    },
    createSignedUrl: async ({ bucket, objectPath, expiresInSeconds }) =>
      `https://signed.briefready.test/${bucket}/${objectPath}?ttl=${expiresInSeconds}`,
    remove: async ({ bucket, paths }) => {
      const store = bucketStore(bucket);
      for (const p of paths) store.delete(p);
    },
  });
});

test("Stage 2: Offline mode works locally with Ollama, detects unavailable loopback in cloud, and never silently falls back", async () => {
  const prevRender = process.env.RENDER;
  const prevOllama = process.env.OLLAMA_BASE_URL;
  const prevSarvam = process.env.SARVAM_API_KEY;
  delete process.env.RENDER;
  process.env.OLLAMA_BASE_URL = `http://127.0.0.1:${ollamaPort}`;

  try {
    // 1. Local Offline mode works with mock Ollama
    const localCheck = await testOllamaConnection(`http://127.0.0.1:${ollamaPort}`, "qwen3:8b");
    assert.equal(localCheck.status, "Connected");

    const createOff = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer tok-user-a",
      },
      body: JSON.stringify({
        name: "Stage 2 Local Offline",
        processing_mode: "offline",
        ollama_base_url: `http://127.0.0.1:${ollamaPort}`,
      }),
    });
    assert.equal(createOff.status, 201);
    const { project: offProj } = (await createOff.json()) as {
      project: { id: string; processing_config: { configuration_status: string } };
    };
    assert.equal(offProj.processing_config.configuration_status, "Connected");

    // End-to-end local Offline mode processing with mock Ollama (extraction, RAG, reasoning)
    const offMsg = await fetch(
      `${baseUrl}/api/projects/${offProj.id}/sources/message`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer tok-user-a",
        },
        body: JSON.stringify({
          source_label: "Offline Msg",
          content: "We need user login with email.",
        }),
      }
    );
    assert.equal(offMsg.status, 201);
    const settledOff = await waitForSourcesSettled(offProj.id, "tok-user-a", 1);
    assert.equal(
      settledOff[0].processing_status,
      "Completed",
      `Unexpected status: ${JSON.stringify(settledOff[0])}`
    );

    const offRag = await searchProjectEvidence({
      projectId: offProj.id,
      query: "user login",
    });
    assert.equal(offRag.semantic_available, true);
    assert.equal(offRag.retrieval_mode, "hybrid");
    assert.equal(offRag.capability_status, "operational");

    const sarvamHitsBeforeOff = sarvamHitCount;
    const offAnalyze = await fetch(
      `${baseUrl}/api/projects/${offProj.id}/analysis/run`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer tok-user-a",
        },
        body: JSON.stringify({}),
      }
    );
    assert.equal(offAnalyze.status, 201);
    assert.equal(sarvamHitCount, sarvamHitsBeforeOff, "Offline mode must never hit Sarvam");
    assert.ok(ollamaHitCount > 0, "Offline mode must use Ollama");

    // 2. Cloud deployment detects localhost Ollama as Unavailable and never falls back to Sarvam
    setCloudDeploymentOverrideForTest(true);
    const cloudCheck = await testOllamaConnection("http://127.0.0.1:11434", "qwen3:8b");
    assert.equal(cloudCheck.status, "Unavailable");
    assert.match(cloudCheck.detail, /cloud/i);

    const cloudOffCreate = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer tok-user-a",
      },
      body: JSON.stringify({
        name: "Stage 2 Cloud Offline",
        processing_mode: "offline",
      }),
    });
    assert.equal(cloudOffCreate.status, 201);
    const { project: cloudOffProj } = (await cloudOffCreate.json()) as {
      project: { id: string; processing_config: { configuration_status: string } };
    };
    assert.equal(cloudOffProj.processing_config.configuration_status, "Unavailable");

    const sarvamBefore = sarvamHitCount;
    await assert.rejects(() => resolveProjectProvider(cloudOffProj.id), /Offline Mode.*(unavailable|local\/private)/i);
    assert.equal(sarvamHitCount, sarvamBefore, "Offline mode must never silently fall back to Sarvam");

    // 3. Online mode with missing SARVAM_API_KEY never falls back to Ollama
    process.env.SARVAM_API_KEY = "";
    const onlineNoKey = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer tok-user-a",
      },
      body: JSON.stringify({
        name: "Online Missing Key",
        processing_mode: "online",
      }),
    });
    const { project: onProj } = (await onlineNoKey.json()) as { project: { id: string } };
    const ollamaBefore = ollamaHitCount;
    await assert.rejects(() => resolveProjectProvider(onProj.id), /SARVAM_API_KEY/);
    assert.equal(ollamaHitCount, ollamaBefore, "Online mode must never silently fall back to Ollama");
  } finally {
    setCloudDeploymentOverrideForTest(null);
    if (prevRender === undefined) delete process.env.RENDER;
    else process.env.RENDER = prevRender;
    if (prevOllama === undefined) delete process.env.OLLAMA_BASE_URL;
    else process.env.OLLAMA_BASE_URL = prevOllama;
    if (prevSarvam === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = prevSarvam;
  }
});

test("Stage 2: Interrupted job recovery, duplicate prevention, cancellation, and persistent DB paths", async () => {
  // Verify persistent disk path layout & cloudSync flag interaction
  assert.equal(resolveChromaDir(), path.join(dataDir, "chroma"));
  assert.ok(PROJECT_CLOUD_SYNC_TABLES.includes("processing_jobs"));
  assert.ok(PROJECT_CLOUD_SYNC_TABLES.includes("analysis_jobs"));

  const prevDbUrl = process.env.DATABASE_URL;
  const prevDisable = process.env.BRIEFREADY_DISABLE_CLOUD_SYNC;
  try {
    process.env.DATABASE_URL = "postgresql://postgres:test@db.example.supabase.co:5432/postgres";
    delete process.env.BRIEFREADY_DISABLE_CLOUD_SYNC;
    assert.equal(isCloudSyncEnabled(), true);
    process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
    assert.equal(isCloudSyncEnabled(), false);
  } finally {
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    if (prevDisable === undefined) delete process.env.BRIEFREADY_DISABLE_CLOUD_SYNC;
    else process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = prevDisable;
  }

  // Create Online project + message source
  const createProj = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer tok-user-a",
    },
    body: JSON.stringify({
      name: "Stage 2 Job Recovery",
      processing_mode: "online",
    }),
  });
  const { project } = (await createProj.json()) as { project: { id: string } };

  const msgRes = await fetch(`${baseUrl}/api/projects/${project.id}/sources/message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer tok-user-a",
    },
    body: JSON.stringify({
      source_label: "Recovery Note",
      content: "We need Stripe checkout and user dashboard.",
    }),
  });
  assert.equal(msgRes.status, 201);
  const { source } = (await msgRes.json()) as { source: { id: string } };
  await waitForSourcesSettled(project.id, "tok-user-a", 1);

  const db = getDb();
  const now = new Date().toISOString();

  // Simulate an interrupted source processing job ('Extracting') -> recovery resets & re-processes once
  const interruptedSrcJobId = "job_src_interrupted_1";
  await db.prepare(
    `INSERT INTO processing_jobs (id, project_id, source_id, processing_mode, provider, model_identifier, status, error_message, created_at, updated_at)
     VALUES (?, ?, ?, 'online', 'sarvam', 'sarvam-105b', 'Extracting', NULL, ?, ?)`
  ).run(interruptedSrcJobId, project.id, source.id, now, now);
  await db.prepare(
    "UPDATE source_documents SET processing_status = 'Extracting', extraction_status = 'Extracting' WHERE id = ?"
  ).run(source.id);

  assert.equal(await recoverInterruptedSourceJobs(), 1);
  assert.equal(enqueueSourcePipeline(source.id, interruptedSrcJobId), false, "Duplicate source job enqueue must be prevented");
  await waitForSourcesSettled(project.id, "tok-user-a", 1);
  const recoveredSrcJob = (await db
    .prepare("SELECT status FROM processing_jobs WHERE id = ?")
    .get(interruptedSrcJobId)) as { status: string };
  assert.equal(recoveredSrcJob.status, "Completed");

  // Simulate an interrupted analysis job ('analyzing') AND an older duplicate -> older fails, newer recovers and completes once
  const oldJobId = "job_anl_old_dup";
  const interruptedAnlJobId = "job_anl_interrupted_1";
  await db.prepare(
    `INSERT INTO analysis_jobs (id, project_id, analysis_id, provider, model_identifier, status, confirm_replace_approved, created_at, updated_at)
     VALUES (?, ?, NULL, 'sarvam', 'sarvam-105b', 'queued', 0, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
  ).run(oldJobId, project.id);
  await db.prepare(
    `INSERT INTO analysis_jobs (id, project_id, analysis_id, provider, model_identifier, status, confirm_replace_approved, created_at, updated_at)
     VALUES (?, ?, NULL, 'sarvam', 'sarvam-105b', 'analyzing', 0, '2026-01-01T00:01:00.000Z', '2026-01-01T00:01:00.000Z')`
  ).run(interruptedAnlJobId, project.id);

  const recoveredCount = await recoverInterruptedAnalysisJobs();
  assert.equal(recoveredCount, 1, "Only latest active analysis job should recover");
  assert.equal(await recoverInterruptedAnalysisJobs(), 0, "Second recovery call must not duplicate active job");

  const oldState = (await getAnalysisJob(project.id, oldJobId)) as { status: string };
  assert.equal(oldState.status, "failed");

  let finalAnlJob: { status: string; diagnostics?: { recovered_from_status?: string } } | null = null;
  for (let i = 0; i < 60; i++) {
    finalAnlJob = (await getAnalysisJob(project.id, interruptedAnlJobId)) as typeof finalAnlJob;
    if (finalAnlJob && ["completed", "failed", "cancelled"].includes(finalAnlJob.status)) {
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(finalAnlJob?.status, "completed");

  // Verify upsertSqliteRows updates parent project in-place without triggering ON DELETE CASCADE on child jobs
  const existingProjRow = (await db
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get(project.id)) as Record<string, unknown>;
  await upsertSqliteRows(
    "projects",
    [
      "id",
      "owner_id",
      "workspace_id",
      "name",
      "client_name",
      "category",
      "description",
      "status_label",
      "created_at",
      "updated_at",
    ],
    [{ ...existingProjRow, name: "Stage 2 Job Recovery (Hydrated)" }]
  );
  const jobAfterUpsert = (await getAnalysisJob(project.id, interruptedAnlJobId)) as {
    status: string;
  } | null;
  assert.equal(jobAfterUpsert?.status, "completed", "Project upsert must never cascade-delete child jobs");

  // Cancellation semantics: a cancelled queued job stays cancelled and is never recovered
  const cancelledId = "job_anl_cancel_test";
  await db.prepare(
    `INSERT INTO analysis_jobs (id, project_id, analysis_id, provider, model_identifier, status, confirm_replace_approved, created_at, updated_at)
     VALUES (?, ?, NULL, 'sarvam', 'sarvam-105b', 'queued', 0, ?, ?)`
  ).run(cancelledId, project.id, now, now);
  const cancelledJob = (await cancelAnalysisJob(project.id, cancelledId)) as { status: string };
  assert.equal(cancelledJob.status, "cancelled");
  assert.equal(await recoverInterruptedAnalysisJobs(), 0);
});

test("Stage 2: Encryption key enforcement in production", () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevKey = process.env.BRIEFREADY_ENCRYPTION_KEY;
  try {
    process.env.NODE_ENV = "production";
    resetMasterKeyCacheForTest();
    delete process.env.BRIEFREADY_ENCRYPTION_KEY;
    assert.throws(() => validateEncryptionKeyConfig(), /Missing BRIEFREADY_ENCRYPTION_KEY/);

    process.env.BRIEFREADY_ENCRYPTION_KEY = "valid-stage2-production-key-at-least-32-chars";
    validateEncryptionKeyConfig();
    const enc = encryptSecret("stage2-secret");
    assert.equal(decryptSecret(enc.encrypted, enc.iv, enc.authTag), "stage2-secret");
  } finally {
    resetMasterKeyCacheForTest();
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevKey === undefined) delete process.env.BRIEFREADY_ENCRYPTION_KEY;
    else process.env.BRIEFREADY_ENCRYPTION_KEY = prevKey;
  }
});

test.after(async () => {
  setStorageTransportOverrideForTest(null);
  setTokenVerifierOverrideForTest(null);
  server.closeAllConnections?.();
  await new Promise<void>((r) => server.close(() => r()));
  await new Promise<void>((r) => mockSarvamServer.close(() => r()));
  await new Promise<void>((r) => mockOllamaServer.close(() => r()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
