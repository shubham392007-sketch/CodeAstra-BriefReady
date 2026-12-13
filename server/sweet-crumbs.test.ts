import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-crumbs-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "crumbs.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-sweet-crumbs-test-key-32b";

const { createApp } = await import("./index.js");
const { getDb, closeDbForTest } = await import("./db.js");
const { createSupabaseTestUser } = await import("./testAuthHelper.js");

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;
const cleanups: Array<() => Promise<void>> = [];

async function waitForSourcesSettled(
  projectId: string,
  token: string,
  expectedCount: number
) {
  for (let i = 0; i < 120; i++) {
    const res = await fetch(`${baseUrl}/api/projects/${projectId}/sources`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      sources: Array<{ id: string; processing_status: string }>;
    };
    const active = data.sources.filter((s) =>
      ["Queued", "Extracting", "Normalizing", "Indexing"].includes(
        s.processing_status
      )
    );
    if (data.sources.length === expectedCount && active.length === 0) {
      return data.sources;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Timed out waiting for sources");
}

test(
  "Sweet Crumbs Offline Ollama Lifecycle: Orphaned Job Recovery, Async Polling, Persistence & Fresh Retrieval",
  { timeout: 960000 },
  async () => {
    const session = await createSupabaseTestUser("Sweet Crumbs Tester", "crumbs");
    cleanups.push(session.cleanup);
    const { token } = session;

    const projRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Sweet Crumbs Website",
        client_name: "Sweet Crumbs",
        category: "Business Website",
        processing_mode: "offline",
      }),
    });
    assert.equal(projRes.status, 201);
    const { project } = (await projRes.json()) as { project: { id: string } };

    // Simulate an orphaned/stuck job left in 'analyzing' from an interrupted process
    const db = getDb();
    const now = new Date().toISOString();
    await db.prepare(
      `INSERT INTO analysis_jobs (
        id, project_id, analysis_id, provider, model_identifier, status,
        confirm_replace_approved, error_message, diagnostics_json,
        started_at, completed_at, created_at, updated_at
      ) VALUES (?, ?, NULL, 'ollama', 'qwen3:8b', 'analyzing', 0, NULL, NULL, ?, NULL, ?, ?)`
    ).run("job_orphaned_1", project.id, now, now, now);

    // /jobs/active must reconcile orphaned job to failed and return null
    const activeCheck = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/jobs/active`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(activeCheck.status, 200);
    const activeJson = (await activeCheck.json()) as { job: unknown };
    assert.equal(activeJson.job, null);

    // Add exact Sweet Crumbs pasted client message
    const sweetCrumbsMessage = [
      "Hi! I own a small bakery called Sweet Crumbs, and I need a website for my business.",
      "",
      "I want the website to have:",
      "- A homepage introducing the bakery.",
      "- An About Us page.",
      "- A menu page displaying cakes, pastries and other products.",
      "- A gallery with pictures of our products.",
      "- A contact page with our phone number, email and location.",
      "- A WhatsApp button so customers can contact us directly.",
      "",
      "The website should work on mobile phones and desktops.",
      "",
      "I will provide the product images and written content. I want the website to be completed by 15 February 2027.",
      "",
      "I don't need online payments or customer login functionality.",
      "",
      "Please let me know what else you need from me.",
    ].join("\n");

    const msgRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/sources/message`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_label: "Pasted Client Message",
          content: sweetCrumbsMessage,
        }),
      }
    );
    assert.equal(msgRes.status, 201);
    await waitForSourcesSettled(project.id, token, 1);

    // Trigger async background analysis job (exact path used by WorkspacePage)
    const jobCreateStartedAt = Date.now();
    const startRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/run`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ async: true }),
      }
    );
    assert.equal(startRes.status, 202);
    const { job } = (await startRes.json()) as {
      job: { id: string; status: string; created_at?: string };
    };
    assert.notEqual(job.id, "job_orphaned_1");

    // Poll until terminal state with deadline & diagnostics
    let finalJobStatus = job.status || "";
    let lastJobSnapshot: {
      id?: string;
      status?: string;
      started_at?: string | null;
      updated_at?: string | null;
      completed_at?: string | null;
      error_message?: string | null;
      diagnostics_json?: string | null;
    } = job;
    let polledResult: {
      analysis: { id: string; provider: string; model_identifier: string };
      requirements: Array<{
        id: string;
        title: string;
        status: string;
        evidence: Array<{ exact_quote: string; source_id: string }>;
      }>;
      clarifications: Array<{ id: string; question: string }>;
      progress_counts: { total_requirements: number; open_clarifications: number };
    } | null = null;

    const maxWaitMs = 900_000;
    const pollIntervalMs = 2_000;
    const deadline = Date.now() + maxWaitMs;

    while (Date.now() < deadline) {
      const pollRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/jobs/${job.id}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      assert.equal(pollRes.status, 200);
      const pollJson = (await pollRes.json()) as {
        job: typeof lastJobSnapshot;
        result: typeof polledResult;
      };
      lastJobSnapshot = pollJson.job;
      finalJobStatus = pollJson.job.status || "";
      if (finalJobStatus === "completed") {
        polledResult = pollJson.result;
        console.log(
          `[SweetCrumbs] job=${job.id} completed in ${Date.now() - jobCreateStartedAt}ms (started_at=${pollJson.job.started_at}, completed_at=${pollJson.job.completed_at})`
        );
        break;
      }
      if (finalJobStatus === "failed" || finalJobStatus === "cancelled") {
        throw new Error(
          pollJson.job.error_message ||
            `Job ${job.id} entered terminal state '${finalJobStatus}'`
        );
      }
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }

    if (finalJobStatus !== "completed") {
      throw new Error(
        `Timed out after ${Date.now() - jobCreateStartedAt}ms waiting for job ${job.id} (last_status=${finalJobStatus}, started_at=${lastJobSnapshot.started_at}, updated_at=${lastJobSnapshot.updated_at}, error=${lastJobSnapshot.error_message}, diagnostics=${lastJobSnapshot.diagnostics_json})`
      );
    }

    assert.equal(finalJobStatus, "completed");
    assert.ok(polledResult, "Completed job must return persisted result");
    assert.equal(polledResult.analysis.provider, "ollama");
    assert.equal(polledResult.analysis.model_identifier, "qwen3:8b");
    assert.ok(polledResult.requirements.length >= 3, "Expected >= 3 requirements");
    assert.ok(polledResult.clarifications.length >= 1, "Expected >= 1 clarification");

    // Re-fetch /analysis/latest (simulating browser refresh / navigating back)
    const latestRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/latest`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(latestRes.status, 200);
    const latestJson = (await latestRes.json()) as {
      result: typeof polledResult;
    };
    assert.equal(
      latestJson.result?.requirements.length,
      polledResult.requirements.length
    );
    assert.equal(
      latestJson.result?.clarifications.length,
      polledResult.clarifications.length
    );
  }
);

test.after(async () => {
  await Promise.all(cleanups.map((fn) => fn()));
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
