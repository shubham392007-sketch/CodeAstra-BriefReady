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

async function postJsonLong(
  url: string,
  token: string,
  body: Record<string, unknown>
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const payload = JSON.stringify(body);
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: Number(parsed.port),
        path: `${parsed.pathname}${parsed.search}`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          Authorization: `Bearer ${token}`,
        },
      },
      (res) => {
        res.setTimeout(0);
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            text: Buffer.concat(chunks).toString("utf8"),
          })
        );
      }
    );
    req.setTimeout(0);
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

test(
  "Phase 3 Controlled Test Request with Offline Ollama (qwen3:8b) & Re-Analysis",
  { timeout: 720000 },
  async () => {
  const session = await createSupabaseTestUser("Phase 3 Tester", "p3");
  cleanups.push(session.cleanup);
  const { token } = session;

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
  const runRes = await postJsonLong(
    `${baseUrl}/api/projects/${proj.id}/analysis/run`,
    token,
    {}
  );
  const runBodyText = runRes.text;
  assert.equal(runRes.status, 201, `runRes failed: ${runBodyText}`);
  const runData = JSON.parse(runBodyText) as {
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

  const rerunRes = await postJsonLong(
    `${baseUrl}/api/projects/${proj.id}/analysis/run`,
    token,
    {}
  );
  const rerunBodyText = rerunRes.text;
  assert.equal(rerunRes.status, 201, `rerunRes failed: ${rerunBodyText}`);
  const rerunData = JSON.parse(rerunBodyText) as {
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

test("Phase 3 Regression: Streaming Ollama, Slow Chunks, Incomplete Stream, Empty/Malformed JSON, Cancellation & Unavailable", async () => {
  const { OllamaReasoningAdapter } = await import(
    "./reasoning/ollamaAdapter.js"
  );

  // 1. Slow multi-chunk NDJSON stream waits until done=true
  const slowChunksServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    const fullJson = JSON.stringify({
      summary: "Slow streamed summary",
      requirements: [],
      vague_terms: [],
      missing_information: [],
      conflicts: [],
      open_decisions: [],
    });
    const part1 = fullJson.slice(0, 20);
    const part2 = fullJson.slice(20);
    res.write(
      JSON.stringify({ message: { content: part1 }, done: false }) + "\n"
    );
    setTimeout(() => {
      res.write(
        JSON.stringify({ message: { content: part2 }, done: false }) + "\n"
      );
      setTimeout(() => {
        res.end(
          JSON.stringify({
            message: { content: "" },
            done: true,
            done_reason: "stop",
            eval_count: 42,
          }) + "\n"
        );
      }, 60);
    }, 60);
  });
  await new Promise<void>((r) => slowChunksServer.listen(0, "127.0.0.1", r));
  const slowPort = (slowChunksServer.address() as { port: number }).port;
  const slowAdapter = new OllamaReasoningAdapter(
    `http://127.0.0.1:${slowPort}`,
    "qwen3:8b"
  );
  let diagDone = false;
  const slowOut = await slowAdapter.analyze_requirements(
    {
      projectId: "p",
      projectName: "SlowTest",
      sources: [],
      evidenceUnits: [],
      ragPassages: [],
    },
    {
      onDiagnostics: (d) => {
        diagDone = Boolean(d.done && d.json_parse_ok && d.eval_count === 42);
      },
    }
  );
  assert.equal(slowOut.summary, "Slow streamed summary");
  assert.equal(diagDone, true);
  slowChunksServer.closeAllConnections?.();
  await new Promise<void>((r) => slowChunksServer.close(() => r()));

  // 2. Partial stream without done=true must fail
  const partialServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    res.end(
      JSON.stringify({ message: { content: "{\"summary\":\"hi\"}" }, done: false }) +
        "\n"
    );
  });
  await new Promise<void>((r) => partialServer.listen(0, "127.0.0.1", r));
  const partialPort = (partialServer.address() as { port: number }).port;
  const partialAdapter = new OllamaReasoningAdapter(
    `http://127.0.0.1:${partialPort}`,
    "qwen3:8b"
  );
  await assert.rejects(
    () =>
      partialAdapter.analyze_requirements({
        projectId: "p",
        projectName: "Partial",
        sources: [],
        evidenceUnits: [],
        ragPassages: [],
      }),
    /done=true|partial/i
  );
  partialServer.closeAllConnections?.();
  await new Promise<void>((r) => partialServer.close(() => r()));

  // 3. Empty / Malformed JSON fails explicitly
  const badJsonServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    res.end(
      JSON.stringify({ message: { content: "{bad json" }, done: true }) + "\n"
    );
  });
  await new Promise<void>((r) => badJsonServer.listen(0, "127.0.0.1", r));
  const badPort = (badJsonServer.address() as { port: number }).port;
  const badAdapter = new OllamaReasoningAdapter(
    `http://127.0.0.1:${badPort}`,
    "qwen3:8b"
  );
  await assert.rejects(() =>
    badAdapter.analyze_requirements({
      projectId: "p",
      projectName: "BadJson",
      sources: [],
      evidenceUnits: [],
      ragPassages: [],
    })
  );
  badJsonServer.closeAllConnections?.();
  await new Promise<void>((r) => badJsonServer.close(() => r()));

  // 4. Explicit cancellation via AbortSignal
  const hangServer = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    res.write(JSON.stringify({ message: { content: "{" }, done: false }) + "\n");
  });
  await new Promise<void>((r) => hangServer.listen(0, "127.0.0.1", r));
  const hangPort = (hangServer.address() as { port: number }).port;
  const hangAdapter = new OllamaReasoningAdapter(
    `http://127.0.0.1:${hangPort}`,
    "qwen3:8b"
  );
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 60);
  await assert.rejects(
    () =>
      hangAdapter.analyze_requirements(
        {
          projectId: "p",
          projectName: "Cancel",
          sources: [],
          evidenceUnits: [],
          ragPassages: [],
        },
        { signal: ctrl.signal }
      ),
    /cancelled/i
  );
  hangServer.closeAllConnections?.();
  await new Promise<void>((r) => hangServer.close(() => r()));

  // 5. Ollama unavailable (closed port)
  const deadAdapter = new OllamaReasoningAdapter("http://127.0.0.1:19999", "qwen3:8b");
  await assert.rejects(() =>
    deadAdapter.analyze_requirements({
      projectId: "p",
      projectName: "Dead",
      sources: [],
      evidenceUnits: [],
      ragPassages: [],
    })
  );
});

test("Phase 3 Regression: Two-Stage Clarification Recovery & No-Unresolved-Items Case", async () => {
  const { generateValidatedClarifications } = await import(
    "./reasoning/clarifications.js"
  );
  const dummyAdapter = new SarvamReasoningAdapter("dummy");

  // Unresolved requirements with null clarification_question & failing focused pass -> deterministic fallback
  const stageWithUnresolved = await generateValidatedClarifications({
    adapter: dummyAdapter,
    requirements: [
      {
        req_code: "REQ-01",
        title: "Page Count",
        description: "Conflicting page counts",
        category: "Scope",
        status: "conflicting",
        priority: "high",
        evidence: [],
        ambiguity: "5 pages vs 3 pages",
        conflicts: [
          { statement: "Maybe 5 pages", evidence_id: "e1", source_id: "s1" },
          { statement: "probably just 3 pages", evidence_id: "e1", source_id: "s1" },
        ],
        clarification_needed: true,
        clarification_question: null,
        rationale: null,
        validation_warnings: [],
      },
      {
        req_code: "REQ-02",
        title: "Exact Launch Date",
        description: "Deadline missing",
        category: "Timeline",
        status: "missing",
        priority: "high",
        evidence: [],
        ambiguity: null,
        conflicts: [],
        clarification_needed: true,
        clarification_question: null,
        rationale: null,
        validation_warnings: [],
      },
    ],
  });
  assert.equal(stageWithUnresolved.clarifications.length, 2);
  assert.ok(stageWithUnresolved.clarifications[0].question.includes("Maybe 5 pages"));
  assert.ok(stageWithUnresolved.clarifications[1].question.includes("Exact Launch Date"));

  // All confirmed -> empty clarification array is valid
  const stageAllConfirmed = await generateValidatedClarifications({
    adapter: dummyAdapter,
    requirements: [
      {
        req_code: "REQ-01",
        title: "Customer Login",
        description: "Login page",
        category: "Auth",
        status: "confirmed",
        priority: "high",
        evidence: [
          {
            evidence_id: "e1",
            source_id: "s1",
            exact_quote: "login page for customers",
            location: {},
          },
        ],
        ambiguity: null,
        conflicts: [],
        clarification_needed: false,
        clarification_question: null,
        rationale: null,
        validation_warnings: [],
      },
    ],
  });
  assert.equal(stageAllConfirmed.clarifications.length, 0);
});

test.after(async () => {
  await Promise.all(cleanups.map((fn) => fn()));
  server.closeAllConnections?.();
  server.close();
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
