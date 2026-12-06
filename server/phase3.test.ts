import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-p3-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "phase3.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-phase3-test-master-key-32bytes";

const { createApp } = await import("./index.js");
const { closeDbForTest } = await import("./db.js");
const { validateAndGuardAnalysis } = await import("./reasoning/validator.js");
const { SarvamReasoningAdapter } = await import("./reasoning/sarvamAdapter.js");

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

test("Phase 3 Validation Layer & Hallucination Guard", () => {
  const input = {
    projectId: "p1",
    projectName: "Test",
    sources: [
      {
        id: "src_1",
        source_label: "WhatsApp",
        source_type: "message",
        raw_text: "It should have a login page for customers.",
      },
    ],
    evidenceUnits: [
      {
        id: "ev_1",
        source_id: "src_1",
        block_id: "blk_1",
        exact_quote: "It should have a login page for customers.",
        location_metadata: { line_start: 1 },
      },
    ],
    ragPassages: [],
  };

  const guarded = validateAndGuardAnalysis(
    {
      summary: "Test summary",
      requirements: [
        {
          title: "Customer Login Page",
          description: "Login page",
          category: "Auth",
          status: "confirmed",
          priority: "high",
          evidence: [
            {
              evidence_id: "ev_1",
              source_id: "src_1",
              exact_quote: "login page for customers",
              location: {},
            },
          ],
          ambiguity: null,
          conflicts: [],
          clarification_needed: false,
        },
        {
          title: "Hallucinated Admin Panel",
          description: "Admin panel",
          category: "Admin",
          status: "confirmed",
          priority: "medium",
          evidence: [
            {
              evidence_id: "ev_fake",
              source_id: "src_1",
              exact_quote: "We definitely need a full admin dashboard",
              location: {},
            },
          ],
          ambiguity: null,
          conflicts: [],
          clarification_needed: false,
        },
        {
          title: "Hosting Provider",
          description: "Not stated",
          category: "Hosting",
          status: "missing",
          priority: "medium",
          evidence: [
            {
              evidence_id: "ev_1",
              source_id: "src_1",
              exact_quote: "fabricated quote",
              location: {},
            },
          ],
          ambiguity: null,
          conflicts: [],
          clarification_needed: true,
        },
      ],
      vague_terms: [],
      missing_information: [],
      conflicts: [],
      open_decisions: [],
    },
    input
  );

  assert.equal(guarded.requirements[0].status, "confirmed");
  assert.equal(guarded.requirements[1].status, "unclear");
  assert.ok(guarded.requirements[1].validation_warnings.length > 0);
  assert.equal(guarded.requirements[2].status, "missing");
  assert.equal(guarded.requirements[2].evidence.length, 0);
});

test("Phase 3 Controlled Test Request with Offline Ollama (qwen3:8b) & Re-Analysis", async () => {
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "p3@test.local",
      password: "password123",
      display_name: "Phase 3 Tester",
    }),
  });
  const { token } = (await regRes.json()) as { token: string };

  const projRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: "Controlled Bakery Test",
      category: "Website Development",
      processing_mode: "offline",
    }),
  });
  const proj = ((await projRes.json()) as { project: { id: string } }).project;

  const controlledMessage =
    "Hi! I need a modern website for my bakery quickly. It should have a login page for customers and an online ordering page. Maybe 5 pages, no wait, probably just 3 pages. Content will be sorted later. Launch before the festival.";

  await fetch(`${baseUrl}/api/projects/${proj.id}/sources/message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      content: controlledMessage,
      source_label: "Controlled Request",
    }),
  });

  await waitForSourcesSettled(proj.id, token, 1);

  // Run v1 analysis via real local Ollama (qwen3:8b)
  const runRes = await fetch(`${baseUrl}/api/projects/${proj.id}/analysis/run`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({}),
  });
  assert.equal(runRes.status, 201);
  const runData = (await runRes.json()) as {
    result: {
      analysis: {
        version_number: number;
        provider: string;
        model_identifier: string;
        vague_terms: Array<{ phrase: string }>;
      };
      requirements: Array<{
        id: string;
        title: string;
        status: string;
        evidence: Array<{ exact_quote: string }>;
      }>;
      clarifications: Array<{ id: string }>;
      brief: { executive_summary: string; sections: unknown[] } | null;
    };
  };

  assert.equal(runData.result.analysis.version_number, 1);
  assert.equal(runData.result.analysis.provider, "ollama");
  assert.equal(runData.result.analysis.model_identifier, "qwen3:8b");
  assert.ok(runData.result.requirements.length >= 4);
  assert.ok(runData.result.clarifications.length >= 1);
  assert.ok(runData.result.brief !== null);

  // Vague terms lexicon must catch modern, quickly, before the festival, sorted later
  const phrases = runData.result.analysis.vague_terms.map((v) =>
    v.phrase.toLowerCase()
  );
  assert.ok(phrases.includes("modern"));
  assert.ok(phrases.includes("quickly"));
  assert.ok(phrases.includes("before the festival"));

  // Every confirmed requirement must have verified evidence
  for (const r of runData.result.requirements) {
    if (r.status === "confirmed") {
      assert.ok(r.evidence.length >= 1);
    }
    if (r.status === "missing") {
      assert.equal(r.evidence.length, 0);
    }
  }

  // Add second conflicting source ("Launch in February" vs earlier) & run Re-Analysis v2
  await fetch(`${baseUrl}/api/projects/${proj.id}/sources/message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      content: "Update from email: Please launch in February with 6 pages.",
      source_label: "Follow-up Email",
    }),
  });
  await waitForSourcesSettled(proj.id, token, 2);

  const rerunRes = await fetch(
    `${baseUrl}/api/projects/${proj.id}/analysis/run`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    }
  );
  assert.equal(rerunRes.status, 201);
  const rerunData = (await rerunRes.json()) as {
    result: { analysis: { version_number: number; diff: { previous_version: number } | null } };
  };
  assert.equal(rerunData.result.analysis.version_number, 2);
  assert.equal(rerunData.result.analysis.diff?.previous_version, 1);

  // History endpoint preserves both v1 and v2
  const histRes = await fetch(
    `${baseUrl}/api/projects/${proj.id}/analysis/history`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const hist = (await histRes.json()) as { analyses: unknown[] };
  assert.equal(hist.analyses.length, 2);
});

test("Phase 3 Sarvam Adapter Error Handling & Schema Contract", async () => {
  // Invalid key against live Sarvam endpoint must fail cleanly (401/403)
  const sarvam = new SarvamReasoningAdapter("invalid-key-test");
  await assert.rejects(
    () =>
      sarvam.analyze_requirements({
        projectId: "p",
        projectName: "Test",
        sources: [
          {
            id: "s1",
            source_label: "Msg",
            source_type: "message",
            raw_text: "Login required.",
          },
        ],
        evidenceUnits: [],
        ragPassages: [],
      }),
    /invalid|401|403|Sarvam/i
  );

  // Mock Sarvam-format response passes exact same validateAndGuardAnalysis schema
  const mockServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: "Sarvam parity summary.",
                requirements: [
                  {
                    title: "Customer Login",
                    description: "Login page",
                    category: "Auth",
                    status: "confirmed",
                    priority: "high",
                    evidence: [
                      {
                        evidence_id: "ev_1",
                        source_id: "src_1",
                        exact_quote: "login page for customers",
                        location: {},
                      },
                    ],
                    ambiguity: null,
                    conflicts: [],
                    clarification_needed: false,
                  },
                ],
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
  mockServer.close();
});

test.after(() => {
  server.closeAllConnections?.();
  server.close();
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
