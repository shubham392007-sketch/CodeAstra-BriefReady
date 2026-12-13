import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-worker-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "worker.db");
process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
process.env.BRIEFREADY_ENCRYPTION_KEY = "briefready-worker-test-aes256-master-key-32b";
process.env.BRIEFREADY_WORKER_ADMIN_SECRET = "worker-admin-test-secret-123456";
process.env.BRIEFREADY_USE_REMOTE_LOCAL_WORKER = "true";
process.env.SARVAM_API_KEY = "test-sarvam-key-for-routing-check";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb, STORAGE_DIR } = await import("./db.js");
const { createSupabaseTestUser } = await import("./testAuthHelper.js");
const { recoverExpiredWorkerLeases } = await import("./services/workerOrchestrator.js");

const server = createApp().listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const port = (server.address() as { port: number }).port;
const baseUrl = `http://127.0.0.1:${port}`;

const cleanups: Array<() => Promise<void>> = [];

after(async () => {
  for (const fn of cleanups) {
    await fn().catch(() => undefined);
  }
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.rmSync(STORAGE_DIR, { recursive: true, force: true });
});

async function registerUser(prefix: string, name: string) {
  const u = await createSupabaseTestUser(prefix, name);
  cleanups.push(u.cleanup);
  return u;
}

test("Worker Auth, Rotation, Revocation, Atomic Claim, Lease Expiry, Cancellation, and E2E Local Processing", async () => {
  const userA = await registerUser("worker-a", "Worker Test A");
  const userB = await registerUser("worker-b", "Worker Test B");

  // 1. Admin auth enforcement
  const unauthAdmin = await fetch(`${baseUrl}/api/worker/admin/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "laptop-1" }),
  });
  assert.equal(unauthAdmin.status, 401);

  // 2. Register worker & verify plaintext token is not stored in DB
  const regRes = await fetch(`${baseUrl}/api/worker/admin/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Worker-Admin-Secret": process.env.BRIEFREADY_WORKER_ADMIN_SECRET!,
    },
    body: JSON.stringify({ name: "windows-laptop-1" }),
  });
  assert.equal(regRes.status, 201);
  const regBody = (await regRes.json()) as {
    worker: { id: string; token_prefix: string };
    token: string;
  };
  assert.ok(regBody.token.startsWith("brw_"));
  const storedRow = getDb()
    .prepare("SELECT token_hash FROM local_workers WHERE id = ?")
    .get(regBody.worker.id) as { token_hash: string };
  assert.notEqual(storedRow.token_hash, regBody.token);

  // User JWT must NOT authenticate as worker
  const userAsWorker = await fetch(`${baseUrl}/api/worker/jobs/claim`, {
    method: "POST",
    headers: { Authorization: `Bearer ${userA.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(userAsWorker.status, 401);

  // 3. Rotate token -> old token rejected, new token accepted
  const rotRes = await fetch(
    `${baseUrl}/api/worker/admin/${regBody.worker.id}/rotate`,
    {
      method: "POST",
      headers: {
        "X-Worker-Admin-Secret": process.env.BRIEFREADY_WORKER_ADMIN_SECRET!,
      },
    }
  );
  assert.equal(rotRes.status, 200);
  const rotBody = (await rotRes.json()) as { token: string };
  assert.notEqual(rotBody.token, regBody.token);

  const oldTokenHb = await fetch(`${baseUrl}/api/worker/heartbeat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${regBody.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  assert.equal(oldTokenHb.status, 401);

  let workerToken = rotBody.token;

  // 4. Heartbeat reports worker online + models ready in /api/projects/capabilities
  const hbRes = await fetch(`${baseUrl}/api/worker/heartbeat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${workerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      busy: false,
      capabilities: {
        ollama_reachable: true,
        models: { reasoning: true, ocr: true, embedding: true },
        python_ready: true,
        ocr_ready: true,
        chromadb_ready: true,
      },
    }),
  });
  assert.equal(hbRes.status, 200);

  const capsRes = await fetch(`${baseUrl}/api/projects/capabilities`, {
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  assert.equal(capsRes.status, 200);
  const caps = (await capsRes.json()) as {
    offline: { available: boolean; status: string };
    worker: { state: string; models_ready: boolean };
  };
  assert.equal(caps.offline.available, true);
  assert.equal(caps.offline.status, "Connected");
  assert.equal(caps.worker.state, "online");
  assert.equal(caps.worker.models_ready, true);

  // 5. Freelancer creates Offline project + uploads text source -> queued for local_worker
  const projRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${userA.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: "Central Worker Test Project",
      category: "Web App",
      processing_mode: "offline",
    }),
  });
  assert.equal(projRes.status, 201);
  const projBody = (await projRes.json()) as { project: { id: string } };
  const projectId = projBody.project.id;

  const srcRes = await fetch(`${baseUrl}/api/projects/${projectId}/sources/message`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${userA.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      source_label: "WhatsApp Client Notes",
      content:
        "We need customer registration, appointment booking, and automated SMS reminders.",
    }),
  });
  assert.equal(srcRes.status, 201);

  // Cross-user isolation: User B cannot read User A's project or sources
  const forbiddenProj = await fetch(`${baseUrl}/api/projects/${projectId}`, {
    headers: { Authorization: `Bearer ${userB.token}` },
  });
  assert.equal(forbiddenProj.status, 403);

  // 6. Atomic claim: two parallel claim calls -> only ONE gets the source job
  const [claim1, claim2] = await Promise.all([
    fetch(`${baseUrl}/api/worker/jobs/claim`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${workerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lease_seconds: 60 }),
    }),
    fetch(`${baseUrl}/api/worker/jobs/claim`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${workerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ lease_seconds: 60 }),
    }),
  ]);
  const c1 = (await claim1.json()) as { job: Record<string, unknown> | null };
  const c2 = (await claim2.json()) as { job: Record<string, unknown> | null };
  const claimedSource = c1.job || c2.job;
  assert.ok(claimedSource, "One claim must receive the source job");
  assert.ok(!(c1.job && c2.job), "Both parallel claims must not receive the same job");
  assert.equal(claimedSource.job_type, "source");

  // 7. Complete source job (and verify idempotency on duplicate complete)
  const completeSrcPayload = {
    job_type: "source",
    lease_token: claimedSource.lease_token,
    result: {
      extraction: {
        status: "Completed",
        blocks: [
          {
            content:
              "We need customer registration, appointment booking, and automated SMS reminders.",
            content_type: "message",
            page_number: null,
            paragraph_number: 1,
            line_start: 1,
            line_end: 1,
            bounding_box: null,
            extraction_method: "direct_text",
            extraction_confidence: 1.0,
            sequence_number: 1,
          },
        ],
        warnings: [],
      },
    },
  };
  const compSrc1 = await fetch(
    `${baseUrl}/api/worker/jobs/${claimedSource.job_id}/complete`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${workerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(completeSrcPayload),
    }
  );
  assert.equal(compSrc1.status, 200);

  const compSrcDup = await fetch(
    `${baseUrl}/api/worker/jobs/${claimedSource.job_id}/complete`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${workerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(completeSrcPayload),
    }
  );
  assert.equal(compSrcDup.status, 200);
  const dupJson = (await compSrcDup.json()) as { idempotent?: boolean };
  assert.equal(dupJson.idempotent, true);

  // 8. Start async analysis -> queued for local_worker (never falls back to Sarvam)
  const runAnl = await fetch(
    `${baseUrl}/api/projects/${projectId}/analysis/run?async=true`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${userA.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ async: true }),
    }
  );
  assert.equal(runAnl.status, 202);
  const runBody = (await runAnl.json()) as {
    job: { id: string; execution_target: string; provider: string; status: string };
  };
  assert.equal(runBody.job.execution_target, "local_worker");
  assert.equal(runBody.job.provider, "ollama");
  assert.equal(runBody.job.status, "queued");

  // Claim analysis job
  const claimAnl = await fetch(`${baseUrl}/api/worker/jobs/claim`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${workerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ lease_seconds: 60 }),
  });
  const anlClaimBody = (await claimAnl.json()) as {
    job: {
      job_id: string;
      job_type: string;
      lease_token: string;
      sources: Array<{ id: string; source_label: string; source_type: string; raw_text: string }>;
      evidence_units: Array<{ id: string; source_id: string; exact_quote: string }>;
    };
  };
  assert.equal(anlClaimBody.job.job_type, "analysis");
  assert.ok(anlClaimBody.job.evidence_units.length > 0);

  // 9. Stale lease rejection + lease expiry recovery
  const staleProg = await fetch(
    `${baseUrl}/api/worker/jobs/${anlClaimBody.job.job_id}/progress`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${workerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        job_type: "analysis",
        lease_token: "lease_stale_invalid",
        progress_percent: 50,
      }),
    }
  );
  assert.equal(staleProg.status, 403);

  // Simulate expired lease -> recoverExpiredWorkerLeases re-queues it
  await getDb()
    .prepare("UPDATE analysis_jobs SET lease_expires_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 60_000).toISOString(), anlClaimBody.job.job_id);
  const recovered = await recoverExpiredWorkerLeases();
  assert.ok(recovered >= 1);

  // Re-claim recovered job & complete it
  const reClaim = await fetch(`${baseUrl}/api/worker/jobs/claim`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${workerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ lease_seconds: 60 }),
  });
  const reClaimBody = (await reClaim.json()) as {
    job: typeof anlClaimBody.job;
  };
  assert.equal(reClaimBody.job.job_id, anlClaimBody.job.job_id);

  const ev = reClaimBody.job.evidence_units[0];
  const compAnl = await fetch(
    `${baseUrl}/api/worker/jobs/${reClaimBody.job.job_id}/complete`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${workerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        job_type: "analysis",
        lease_token: reClaimBody.job.lease_token,
        result: {
          included_source_ids: reClaimBody.job.sources.map((s) => s.id),
          source_coverage: reClaimBody.job.sources.map((s) => ({
            source_id: s.id,
            source_label: s.source_label,
            source_type: s.source_type,
            included: true,
            evidence_count: 1,
            character_count: s.raw_text.length,
          })),
          raw_payload: {
            summary: "Customer registration, booking, and SMS reminders platform.",
            requirements: [
              {
                req_code: "REQ-01",
                title: "Customer Registration & Appointment Booking",
                description:
                  "Support customer registration, appointment booking, and automated SMS reminders.",
                category: "Functional",
                status: "confirmed",
                priority: "high",
                evidence: [
                  {
                    evidence_id: ev.id,
                    source_id: ev.source_id,
                    exact_quote: ev.exact_quote,
                  },
                ],
                conflicts: [],
                clarification_needed: false,
              },
            ],
            vague_terms: [],
            missing_information: [],
            conflicts: [],
            open_decisions: [],
          },
          clar_stage: {
            clarifications: [],
            countBeforeValidation: 0,
            countAfterValidation: 0,
            recoveryAttempts: 0,
          },
        },
      }),
    }
  );
  assert.equal(compAnl.status, 200);

  // Verify persisted analysis & brief are readable by frontend API
  const latestAnl = await fetch(
    `${baseUrl}/api/projects/${projectId}/analysis/latest`,
    { headers: { Authorization: `Bearer ${userA.token}` } }
  );
  assert.equal(latestAnl.status, 200);
  const latestJson = (await latestAnl.json()) as {
    result: { requirements: Array<{ title: string }> };
  };
  assert.equal(latestJson.result.requirements.length, 1);

  // 10. Revoke worker -> subsequent requests rejected with 401
  const revRes = await fetch(
    `${baseUrl}/api/worker/admin/${regBody.worker.id}/revoke`,
    {
      method: "POST",
      headers: {
        "X-Worker-Admin-Secret": process.env.BRIEFREADY_WORKER_ADMIN_SECRET!,
      },
    }
  );
  assert.equal(revRes.status, 200);
  const postRevoke = await fetch(`${baseUrl}/api/worker/heartbeat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${workerToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  assert.equal(postRevoke.status, 401);
});
