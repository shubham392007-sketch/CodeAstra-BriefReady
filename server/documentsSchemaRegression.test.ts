import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { z } from "zod";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "br-doc-schema-reg-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "reg.db");
process.env.BRIEFREADY_ENCRYPTION_KEY = "briefready-schema-regression-key-32b";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb } = await import("./db.js");
const {
  normalizeGeneratedDocument,
  NormalizationConflictError,
} = await import("./documents/normalizeGeneratedDocument.js");
const {
  assembleCanonicalDocumentFromNarrative,
  createTableCell,
} = await import("./documents/templateResolver.js");
const {
  buildAuthorizedProjectContext,
  defaultStructuredAiCaller,
  DocumentGenerationError,
  generateProjectDocument,
} = await import("./documents/generationService.js");
const { reviseNativeDocument } = await import("./documents/revisionService.js");
const { getAuthorizedDocument } = await import("./documents/documentService.js");
const { getAuthorizedTemplate } = await import("./documents/templateService.js");
const {
  GeneratedDocumentSchema,
  ModelNarrativeOutputSchema,
} = await import("./documents/types.js");

function seedProject() {
  const db = getDb();
  const now = new Date().toISOString();
  const uid = `u_${Math.random().toString(36).slice(2, 8)}`;
  const pid = `p_${Math.random().toString(36).slice(2, 8)}`;
  const aid = `a_${Math.random().toString(36).slice(2, 8)}`;
  const sid = `s_${Math.random().toString(36).slice(2, 8)}`;

  db.prepare(
    "INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?,?,?,?,?)"
  ).run(uid, `${uid}@example.com`, "x", "Reg Tester", now);
  db.prepare(
    "INSERT INTO projects (id, owner_id, name, client_name, category, description, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)"
  ).run(pid, uid, "Hello", "Client Hello", "Project Proposal", "Hello project", now, now);
  db.prepare(
    "INSERT INTO project_processing_config (project_id, processing_mode, provider, model_identifier, ollama_base_url, has_api_key, created_at, updated_at) VALUES (?,?,?,?,?,0,?,?)"
  ).run(pid, "offline", "ollama", "qwen3:8b", "http://127.0.0.1:11434", now, now);
  db.prepare(
    "INSERT INTO source_documents (id, project_id, owner_id, source_label, source_type, mime_type, raw_text, processing_mode_used, uploaded_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
  ).run(sid, pid, uid, "Client Note", "message", "text/plain", "Customer login required. Launch date TBD.", "offline", now, now);
  db.prepare(
    "INSERT INTO analyses (id, project_id, version_number, provider, model_identifier, summary, created_at) VALUES (?,?,1,?,?,?,?)"
  ).run(aid, pid, "ollama", "qwen3:8b", "Hello analysis", now);

  const ev = JSON.stringify([
    { evidence_id: "ev_1", source_id: sid, exact_quote: "Customer login required.", location: { line: 1 } },
  ]);
  const req1Id = `${pid}_req_1`;
  const req2Id = `${pid}_req_2`;
  db.prepare(
    "INSERT INTO requirements (id,analysis_id,project_id,req_code,title,description,category,status,priority,evidence_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)"
  ).run(req1Id, aid, pid, "REQ-001", "Customer login", "Customer login portal", "Functional", "confirmed", "high", ev, now, now);
  db.prepare(
    "INSERT INTO requirements (id,analysis_id,project_id,req_code,title,description,category,status,priority,evidence_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)"
  ).run(req2Id, aid, pid, "REQ-002", "Launch Date", "Launch date not confirmed", "Timeline", "unclear", "medium", ev, now, now);

  return { uid, pid, req1Id, req2Id, ctx: buildAuthorizedProjectContext(pid) };
}

test("Test A: Incorrect table alias { text } normalizes to { value } while preserving evidenceIds", () => {
  const raw = {
    title: "Test Doc",
    sections: [
      {
        sectionId: "deliverables",
        blocks: [
          {
            type: "table",
            headers: ["Item", "Status"],
            rows: [[{ text: "Customer login", evidenceIds: ["ev_1"] }, { text: "Confirmed" }]],
          },
        ],
      },
    ],
    unresolvedItems: [],
    proposedItems: [],
  };
  const normalized = normalizeGeneratedDocument(raw);
  const parsed = GeneratedDocumentSchema.parse(normalized);
  const tbl = parsed.sections[0].blocks[0];
  assert.equal(tbl.type, "table");
  assert.equal(tbl.rows[0][0].value, "Customer login");
  assert.deepEqual(tbl.rows[0][0].evidenceIds, ["ev_1"]);
});

test("Test B: Conflicting table cell alias { text, value } is rejected", () => {
  const raw = {
    title: "Conflict Doc",
    sections: [
      {
        sectionId: "deliverables",
        blocks: [
          {
            type: "table",
            headers: ["Item"],
            rows: [[{ text: "Customer login", value: "Payment gateway" }]],
          },
        ],
      },
    ],
  };
  assert.throws(() => normalizeGeneratedDocument(raw), NormalizationConflictError);
});

test("Test C: Unexpected empty property name in table cell is rejected explicitly", () => {
  const raw = {
    title: "Empty Key Doc",
    sections: [
      {
        sectionId: "deliverables",
        blocks: [
          {
            type: "table",
            headers: ["Item"],
            rows: [[{ "": "oops", value: "Customer login" }]],
          },
        ],
      },
    ],
  };
  assert.throws(() => normalizeGeneratedDocument(raw), NormalizationConflictError);
});

test("Test D & E: Unresolved item aliases (reason/label) and status enumeration", () => {
  const { req2Id, ctx } = seedProject();
  const raw = {
    title: "Unresolved Doc",
    sections: [{ sectionId: "executive_summary", blocks: [{ type: "paragraph", text: "Overview" }] }],
    unresolvedItems: [
      { requirementId: req2Id, label: "Launch Date", reason: "Not confirmed yet", status: "MISSING", evidenceIds: ["ev_1"] },
      { label: "Hosting", reason: "Region not selected", status: "  Missing " },
      { label: "Pages", reason: "3 vs 5", status: "Conflicting" },
    ],
    proposedItems: [],
  };
  const normalized = normalizeGeneratedDocument(raw, ctx);
  const parsed = GeneratedDocumentSchema.parse(normalized);
  // req_2 authoritative status in ctx is "unclear", overriding "MISSING"
  assert.equal(parsed.unresolvedItems[0].status, "unclear");
  assert.ok(parsed.unresolvedItems[0].explanation.includes("Launch Date: Not confirmed yet"));
  assert.equal(parsed.unresolvedItems[1].status, "missing");
  assert.equal(parsed.unresolvedItems[2].status, "conflicting");

  for (const badStatus of ["pending", "unknown", "unconfirmed"]) {
    assert.throws(
      () =>
        normalizeGeneratedDocument({
          title: "Bad Status",
          sections: [],
          unresolvedItems: [{ label: "X", reason: "Y", status: badStatus }],
        }),
      NormalizationConflictError
    );
  }
});

test("Test F: Deterministic table assembly for General Project Proposal passes canonical schema", () => {
  const { uid, req2Id, ctx } = seedProject();
  const tplFound = getAuthorizedTemplate("std_01_general_project_proposal", uid);
  assert.ok(tplFound && tplFound !== "forbidden");
  const sections = tplFound.template.currentVersion!.semanticSections;

  const narrative = ModelNarrativeOutputSchema.parse({
    title: "Hello — General Project Proposal",
    sections: sections.map((s) => ({
      sectionId: s.sectionId,
      paragraphs: [{ text: `Evidence-backed narrative for ${s.title}.`, evidenceIds: ["ev_1"], decisionIds: [] }],
    })),
    proposedItems: [],
  });

  const assembled = assembleCanonicalDocumentFromNarrative(narrative, sections, ctx);
  const validated = GeneratedDocumentSchema.parse(assembled);
  // Check tables in sections[3] (deliverables), sections[5] (timeline), sections[7] (responsibilities)
  for (const idx of [3, 5, 7]) {
    const tbl = validated.sections[idx].blocks.find((b) => b.type === "table");
    assert.ok(tbl && tbl.type === "table", `Section ${idx} must have a canonical table`);
    assert.ok(tbl.rows[0][0].value.length > 0);
  }
  assert.ok(validated.unresolvedItems.some((u) => u.requirementId === req2Id && u.status === "unclear"));
});

test("Test G: Sanitized 61-issue regression fixture (52 table { text } + 9 unresolved label/reason/status)", () => {
  const { ctx } = seedProject();
  const mkRows = (count: number) =>
    Array.from({ length: count }, (_, i) => [
      { text: `Item ${i + 1}`, evidenceIds: ["ev_1"] },
      { text: `Detail ${i + 1}` },
    ]);

  const raw61 = {
    title: "Hello Proposal",
    sections: [
      { sectionId: "executive_summary", blocks: [{ type: "paragraph", text: "Summary" }] },
      { sectionId: "deliverables", blocks: [{ type: "table", headers: ["Item", "Detail"], rows: mkRows(10) }] },
      { sectionId: "timeline", blocks: [{ type: "table", headers: ["Milestone", "Target"], rows: mkRows(8) }] },
      { sectionId: "responsibilities", blocks: [{ type: "table", headers: ["Party", "Role"], rows: mkRows(8) }] },
    ],
    unresolvedItems: [
      { label: "Launch Date", reason: "Not specified", status: "UNCLEAR" },
      { label: "Budget", reason: "Not supplied", status: "Missing" },
      { label: "Pages", reason: "3 vs 5", status: "conflicting" },
    ],
    proposedItems: [],
  };

  const normalized = normalizeGeneratedDocument(raw61, ctx);
  const parsed = GeneratedDocumentSchema.parse(normalized);
  assert.equal(parsed.sections[1].blocks[0].type, "table");
  assert.equal(parsed.unresolvedItems.length, 3);
});

test("Test H: Outgoing Ollama HTTP request passes JSON Schema object in format, not 'json'", async () => {
  let capturedBody: Record<string, unknown> | null = null;
  const mockOllama = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      capturedBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      res.end(
        JSON.stringify({
          message: {
            content: JSON.stringify({
              title: "Hello Proposal",
              sections: [{ sectionId: "executive_summary", paragraphs: [{ text: "Summary", evidenceIds: [], decisionIds: [] }] }],
              proposedItems: [],
            }),
          },
          done: true,
        }) + "\n"
      );
    });
  });

  await new Promise<void>((resolve) => mockOllama.listen(0, "127.0.0.1", resolve));
  const port = (mockOllama.address() as { port: number }).port;
  try {
    const schema = z.toJSONSchema(ModelNarrativeOutputSchema) as Record<string, unknown>;
    await defaultStructuredAiCaller({
      provider: "ollama",
      model: "qwen3:8b",
      baseUrl: `http://127.0.0.1:${port}`,
      systemPrompt: "System",
      userPrompt: "User",
      jsonSchema: schema,
    });
    assert.ok(capturedBody, "Mock Ollama must receive request");
    assert.notEqual(capturedBody!.format, "json", "format must NOT be literal 'json'");
    assert.equal(typeof capturedBody!.format, "object");
    assert.equal((capturedBody!.format as Record<string, unknown>).type, "object");
  } finally {
    mockOllama.close();
  }
});

test("Test I & J: Invalid generation returns structured error; AI revision normalizes aliases & never overwrites on failure", async () => {
  const { uid, pid } = seedProject();

  // Test I: Failing generation throws DocumentGenerationError (no raw Zod array leaked)
  await assert.rejects(
    () =>
      generateProjectDocument({
        projectId: pid,
        ownerId: uid,
        createdBy: "Reg Tester",
        templateId: "std_01_general_project_proposal",
        aiCaller: async () => ({ invalid: "payload" }),
      }),
    (err: unknown) => {
      assert.ok(err instanceof DocumentGenerationError);
      assert.equal(err.code, "DOCUMENT_GENERATION_INVALID_OUTPUT");
      assert.ok(!err.message.trim().startsWith("["));
      return true;
    }
  );

  // Test J: Generate valid proposal, then test revision with { text } table alias & failing revision
  const gen = await generateProjectDocument({
    projectId: pid,
    ownerId: uid,
    createdBy: "Reg Tester",
    templateId: "std_01_general_project_proposal",
    aiCaller: async () => ({
      title: "Hello — General Project Proposal",
      sections: [
        { sectionId: "executive_summary", paragraphs: [{ text: "Initial summary.", evidenceIds: ["ev_1"], decisionIds: [] }] },
      ],
      proposedItems: [],
    }),
  });

  const before = getAuthorizedDocument(gen.document.id, uid);
  assert.ok(before && before !== "forbidden");
  const beforeRevCounter = before.draftRow!.revision_counter;

  const tplFound = getAuthorizedTemplate("std_01_general_project_proposal", uid);
  assert.ok(tplFound && tplFound !== "forbidden");
  const reqSections = tplFound.template.currentVersion!.semanticSections;

  // Revision with legacy { text } table cell alias succeeds via normalizer
  const revOk = await reviseNativeDocument({
    documentId: gen.document.id,
    ownerId: uid,
    instruction: "Make this more professional.",
    scope: "whole_document",
    aiCaller: async () => ({
      title: "Hello — Revised Proposal",
      sections: reqSections.map((s) =>
        s.sectionId === "deliverables"
          ? {
              sectionId: "deliverables",
              blocks: [
                {
                  type: "table",
                  headers: ["Item"],
                  rows: [[{ text: "Customer login", evidenceIds: ["ev_1"] }]],
                },
              ],
            }
          : {
              sectionId: s.sectionId,
              blocks: [
                {
                  type: "paragraph",
                  text: `Polished ${s.title}.`,
                  evidenceIds: ["ev_1"],
                  decisionIds: [],
                },
              ],
            }
      ),
      unresolvedItems: [],
      proposedItems: [],
    }),
  });
  assert.ok(revOk && revOk !== "forbidden");

  // Failing revision must throw DocumentGenerationError and leave draft unchanged
  await assert.rejects(
    () =>
      reviseNativeDocument({
        documentId: gen.document.id,
        ownerId: uid,
        instruction: "Break it",
        scope: "whole_document",
        aiCaller: async () => ({ bad: true }),
      }),
    DocumentGenerationError
  );

  const after = getAuthorizedDocument(gen.document.id, uid);
  assert.ok(after && after !== "forbidden");
  assert.equal(after.draftRow!.revision_counter, beforeRevCounter);
});

test("createTableCell helper always emits canonical { value, type, evidenceIds }", () => {
  const c1 = createTableCell("  ", "text");
  assert.equal(c1.value, "To be confirmed.");
  const c2 = createTableCell("Customer login", "text", ["ev_1"]);
  assert.deepEqual(c2, { value: "Customer login", type: "text", evidenceIds: ["ev_1"] });
});

test.after(() => {
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
