import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-ai-router-"));
process.env.BRIEFREADY_DATA_DIR = tmpDir;
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "ai-router.db");
process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-ai-router-test-master-key-32b";
process.env.SUPABASE_URL = "https://ai-router-test.supabase.co";
process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ai_router_test_key";
process.env.SUPABASE_SECRET_KEY = "sb_secret_ai_router_test_key";
process.env.SARVAM_API_KEY = "sarvam-ai-router-test-key";

type MockScenario = "unresolved" | "complete" | "malformed" | "missing_output";
let currentScenario: MockScenario = "unresolved";

const mockSarvamServer = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c: Buffer) => chunks.push(c));
  req.on("end", () => {
    const url = req.url || "/";
    res.setHeader("Content-Type", "application/json");
    if (url === "/v2/models") {
      res.end(JSON.stringify({ models: [{ id: "sarvam-105b" }] }));
      return;
    }
    if (url === "/v1/chat/completions") {
      const bodyStr = Buffer.concat(chunks).toString("utf8");
      const srcMatch = /src_[a-zA-Z0-9-]+/.exec(bodyStr);
      const evMatch = /ev_[a-zA-Z0-9-]+/.exec(bodyStr);
      const matchedSrcId = srcMatch?.[0] || "src_mock";
      const matchedEvId = evMatch?.[0] || "ev_mock";

      if (currentScenario === "malformed") {
        res.end(
          JSON.stringify({
            choices: [{ message: { content: "not valid json {" } }],
          })
        );
        return;
      }

      if (currentScenario === "missing_output") {
        res.end(JSON.stringify({ choices: [] }));
        return;
      }

      if (
        bodyStr.includes("FOCUSED CLARIFICATION") ||
        bodyStr.includes("req_code")
      ) {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    clarifications:
                      currentScenario === "unresolved"
                        ? [
                            {
                              req_code: "REQ-02",
                              question:
                                "Should the portal contain 4 or 6 pages, and what is the approved budget?",
                              reason:
                                "Page count range and TBD budget leave scope open.",
                              priority: "high",
                            },
                          ]
                        : [],
                  }),
                },
              },
            ],
          })
        );
        return;
      }

      if (currentScenario === "complete") {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    summary: "All project scope requirements are confirmed.",
                    requirements: [
                      {
                        requirement_id: "REQ-01",
                        title: "B2B dealer login portal and invoice download",
                        description:
                          "Deliver a 5-page B2B dealer login portal with PDF invoice download on November 15.",
                        category: "Authentication",
                        status: "confirmed",
                        priority: "high",
                        evidence: [
                          {
                            evidence_id: matchedEvId,
                            source_id: matchedSrcId,
                            exact_quote:
                              "Deliver a 5-page B2B dealer login portal and invoice download page by November 15.",
                          },
                        ],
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
        return;
      }

      // Default: "unresolved"
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary:
                    "B2B portal requested with ambiguous page count and unconfirmed budget.",
                  requirements: [
                    {
                      requirement_id: "REQ-01",
                      title: "B2B dealer login portal and invoice download page",
                      description:
                        "Build B2B dealer authentication and invoice downloads.",
                      category: "Authentication",
                      status: "confirmed",
                      priority: "high",
                      evidence: [
                        {
                          evidence_id: matchedEvId,
                          source_id: matchedSrcId,
                          exact_quote:
                            "We need a B2B dealer login portal and invoice download page.",
                        },
                      ],
                    },
                    {
                      requirement_id: "REQ-02",
                      title: "Page count and project budget",
                      description:
                        "Confirm whether scope includes 4 or 6 pages and approve budget.",
                      category: "Scope",
                      status: "unclear",
                      priority: "high",
                      ambiguity: "Client gave 4-6 page range and TBD budget.",
                      clarification_question:
                        "Should we scope 4 or 6 pages, and what is the finalized project budget?",
                      evidence: [
                        {
                          evidence_id: matchedEvId,
                          source_id: matchedSrcId,
                          exact_quote:
                            "Maybe 4 pages or 6 pages. Launch before Diwali, budget TBD.",
                        },
                      ],
                    },
                  ],
                  vague_terms: ["TBD", "Maybe"],
                  missing_information: ["Confirmed budget"],
                  conflicts: [],
                  open_decisions: ["Page count"],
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

await new Promise<void>((resolve) =>
  mockSarvamServer.listen(0, "127.0.0.1", () => resolve())
);
const sarvamAddr = mockSarvamServer.address() as { port: number };
process.env.SARVAM_API_BASE_URL = `http://127.0.0.1:${sarvamAddr.port}`;

const { createApp } = await import("./index.js");
const { closeDbForTest } = await import("./db.js");
const { setTokenVerifierOverrideForTest } = await import("./supabase.js");

setTokenVerifierOverrideForTest(async (token: string) => {
  if (token === "tok-router-tester") {
    return {
      id: "user-router-tester",
      email: "router@briefready-test.local",
      displayName: "Router Tester",
      avatarUrl: null,
      role: "freelancer" as const,
    };
  }
  throw new Error("Invalid test token");
});

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;
const token = "tok-router-tester";

async function waitForSourcesSettled(
  projectId: string,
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
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Timed out waiting for sources");
}

test(
  "AI Processing Contract: Routing Isolation, Unresolved vs Complete Clarification Outcomes, Malformed Output Failure & Zero Fallback",
  { timeout: 60000 },
  async () => {
    // 1. Create Online project without exposing SARVAM_API_KEY
    const pOnlineRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Cloud Sarvam Contract Project",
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

    // Create independent Offline project and confirm isolation
    const pOfflineRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Local Ollama Contract Project",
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

    // 2. Outcome A: Unresolved requirements MUST produce clarification questions
    currentScenario = "unresolved";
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
    await waitForSourcesSettled(onlineProj.id, 1);

    const runUnresolved = await fetch(
      `${baseUrl}/api/projects/${onlineProj.id}/analysis/run`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ confirm_replace_approved: true }),
      }
    );
    const unresolvedText = await runUnresolved.text();
    assert.equal(runUnresolved.status, 201, `Unresolved run failed: ${unresolvedText}`);
    const { result: unresolvedResult } = JSON.parse(unresolvedText) as {
      result: {
        analysis: { provider: string; model_identifier: string };
        requirements: Array<{ title: string; status: string }>;
        clarifications: Array<{ question: string }>;
        brief: { id: string; sections: unknown[] } | null;
      };
    };
    assert.equal(unresolvedResult.analysis.provider, "sarvam");
    assert.equal(unresolvedResult.analysis.model_identifier, "sarvam-105b");
    assert.ok(unresolvedResult.requirements.some((r) => r.status !== "confirmed"));
    assert.ok(
      unresolvedResult.clarifications.length >= 1,
      "Unresolved requirements must produce clarification questions"
    );
    assert.ok(unresolvedResult.brief);

    // 3. Outcome B: Sufficiently complete requirements may legitimately produce zero clarifications
    const pCompleteRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Complete Scope Project",
        processing_mode: "online",
      }),
    });
    assert.equal(pCompleteRes.status, 201);
    const { project: completeProj } = (await pCompleteRes.json()) as {
      project: { id: string };
    };
    const completeMsgRes = await fetch(
      `${baseUrl}/api/projects/${completeProj.id}/sources/message`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_label: "Final Spec",
          content:
            "Deliver a 5-page B2B dealer login portal and invoice download page by November 15.",
        }),
      }
    );
    assert.equal(completeMsgRes.status, 201);
    await waitForSourcesSettled(completeProj.id, 1);

    currentScenario = "complete";
    const runComplete = await fetch(
      `${baseUrl}/api/projects/${completeProj.id}/analysis/run`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ confirm_replace_approved: true }),
      }
    );
    const completeText = await runComplete.text();
    assert.equal(runComplete.status, 201, `Complete run failed: ${completeText}`);
    const { result: completeResult } = JSON.parse(completeText) as {
      result: {
        requirements: Array<{ status: string }>;
        clarifications: Array<{ question: string }>;
        brief: { id: string } | null;
      };
    };
    assert.ok(completeResult.requirements.length >= 1);
    assert.ok(completeResult.requirements.every((r) => r.status === "confirmed"));
    assert.equal(completeResult.clarifications.length, 0);
    assert.ok(completeResult.brief);

    // Verify Offline project remained untouched
    const checkOffline = await fetch(
      `${baseUrl}/api/projects/${offlineProj.id}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const offlineCheckJson = (await checkOffline.json()) as {
      project: { processing_config: { processing_mode: string; provider: string } };
    };
    assert.equal(
      offlineCheckJson.project.processing_config.processing_mode,
      "offline"
    );
    assert.equal(offlineCheckJson.project.processing_config.provider, "ollama");

    // 4. Malformed & missing LLM outputs must fail cleanly (never silently succeed)
    for (const badScenario of ["malformed", "missing_output"] as const) {
      currentScenario = badScenario;
      const badRes = await fetch(
        `${baseUrl}/api/projects/${completeProj.id}/analysis/run`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ confirm_replace_approved: true }),
        }
      );
      assert.equal(
        badRes.status,
        400,
        `Expected 400 failure for ${badScenario} model response`
      );
    }

    // 5. Provider isolation: missing SARVAM_API_KEY fails explicitly without fallback to Ollama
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
          body: JSON.stringify({ confirm_replace_approved: true }),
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
  setTokenVerifierOverrideForTest(null);
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  mockSarvamServer.closeAllConnections?.();
  await new Promise<void>((resolve) => mockSarvamServer.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
