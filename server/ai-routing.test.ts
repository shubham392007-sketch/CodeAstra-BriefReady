import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-ai-router-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "ai-router.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-ai-router-test-master-key-32b";

const { createApp } = await import("./index.js");
const { closeDbForTest } = await import("./db.js");

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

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
  "AI Processing Integration: Central Sarvam Key, Per-Project Online/Offline Isolation, Live Sarvam Reasoning & Zero Fallback",
  { timeout: 180000 },
  async () => {
    assert.ok(
      process.env.SARVAM_API_KEY && process.env.SARVAM_API_KEY.trim().length > 0,
      "SARVAM_API_KEY must be set in .env for live Online Mode test"
    );

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        display_name: "Router Tester",
        email: "router@briefready.local",
        password: "Password123!",
      }),
    });
    assert.equal(regRes.status, 201);
    const { token } = (await regRes.json()) as { token: string };

    // TEST A: Create Online project WITHOUT supplying any API key from frontend
    const pOnlineRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Cloud Sarvam Project",
        client_name: "Kiran Exports",
        category: "B2B Portal",
        processing_mode: "online",
      }),
    });
    assert.equal(pOnlineRes.status, 201);
    const pOnlineText = await pOnlineRes.text();
    assert.ok(
      !pOnlineText.includes(process.env.SARVAM_API_KEY!),
      "SARVAM_API_KEY must never appear in API responses"
    );
    const { project: onlineProj } = JSON.parse(pOnlineText) as {
      project: {
        id: string;
        processing_config: {
          processing_mode: string;
          provider: string;
          model_identifier: string;
          configuration_status: string;
        };
      };
    };
    assert.equal(onlineProj.processing_config.processing_mode, "online");
    assert.equal(onlineProj.processing_config.provider, "sarvam");
    assert.equal(onlineProj.processing_config.model_identifier, "sarvam-105b");
    assert.equal(onlineProj.processing_config.configuration_status, "Ready");

    // Create independent Offline project
    const pOfflineRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Local Ollama Project",
        processing_mode: "offline",
      }),
    });
    assert.equal(pOfflineRes.status, 201);
    const { project: offlineProj } = (await pOfflineRes.json()) as {
      project: {
        id: string;
        processing_config: {
          processing_mode: string;
          provider: string;
          model_identifier: string;
        };
      };
    };
    assert.equal(offlineProj.processing_config.processing_mode, "offline");
    assert.equal(offlineProj.processing_config.provider, "ollama");
    assert.equal(offlineProj.processing_config.model_identifier, "qwen3:8b");

    // TEST B: Online Pasted Text -> Live Sarvam AI (sarvam-105b via /v1/chat/completions)
    const msgRes = await fetch(
      `${baseUrl}/api/projects/${onlineProj.id}/sources/message`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_label: "Client WhatsApp",
          content:
            "We need a B2B dealer login portal and invoice download page. Maybe 4 pages or 6 pages. Launch before Diwali, budget TBD.",
        }),
      }
    );
    assert.equal(msgRes.status, 201);
    await waitForSourcesSettled(onlineProj.id, token, 1);

    const runOnline = await fetch(
      `${baseUrl}/api/projects/${onlineProj.id}/analysis/run`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      }
    );
    const runOnlineText = await runOnline.text();
    assert.equal(runOnline.status, 201, `Sarvam run failed: ${runOnlineText}`);
    const { result } = JSON.parse(runOnlineText) as {
      result: {
        analysis: { provider: string; model_identifier: string };
        requirements: Array<{ title: string; status: string }>;
        clarifications: Array<{ question: string }>;
        brief: { id: string; sections: unknown[] } | null;
      };
    };

    assert.equal(result.analysis.provider, "sarvam");
    assert.equal(result.analysis.model_identifier, "sarvam-105b");
    assert.ok(result.requirements.length >= 1, "Expected Sarvam requirements");
    assert.ok(result.clarifications.length >= 1, "Expected Sarvam clarifications");
    assert.ok(result.brief, "Expected brief generated from Sarvam analysis");

    // Verify Offline project remained untouched
    const checkOffline = await fetch(
      `${baseUrl}/api/projects/${offlineProj.id}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const offlineCheckJson = (await checkOffline.json()) as {
      project: { processing_config: { processing_mode: string; provider: string } };
    };
    assert.equal(offlineCheckJson.project.processing_config.processing_mode, "offline");
    assert.equal(offlineCheckJson.project.processing_config.provider, "ollama");

    // TEST H: Provider isolation (no silent fallback when SARVAM_API_KEY is missing)
    const savedKey = process.env.SARVAM_API_KEY;
    process.env.SARVAM_API_KEY = "";
    try {
      const failRes = await fetch(
        `${baseUrl}/api/projects/${onlineProj.id}/analysis/run`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({}),
        }
      );
      assert.equal(failRes.status, 400);
      const failText = await failRes.text();
      assert.match(failText, /SARVAM_API_KEY|Sarvam/i);
    } finally {
      process.env.SARVAM_API_KEY = savedKey;
    }
  }
);

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
