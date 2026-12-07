import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-ms-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "multisource.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-ms-test-master-key-32bytes";

const { createApp } = await import("./index.js");
const { getDb, closeDbForTest } = await import("./db.js");
const { validateAndGuardAnalysis, mergeValidatedAnalyses } = await import(
  "./reasoning/validator.js"
);
const { buildAnalysisUserPrompt } = await import("./reasoning/prompts.js");
const { searchProjectEvidence } = await import("./intelligence/rag.js");
const { runProjectAnalysis } = await import("./reasoning/engine.js");

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

async function createSampleDocx(filePath: string, title: string, paragraphs: string[], tableRows: string[][]) {
  const py = `
import json, sys, docx
doc = docx.Document()
doc.add_heading(sys.argv[2], level=1)
for p in json.loads(sys.argv[3]):
    doc.add_paragraph(p)
rows = json.loads(sys.argv[4])
if rows:
    t = doc.add_table(rows=len(rows), cols=len(rows[0]))
    for r_i, row in enumerate(rows):
        for c_i, val in enumerate(row):
            t.cell(r_i, c_i).text = val
doc.save(sys.argv[1])
`;
  await execFileAsync("python", [
    "-c",
    py,
    filePath,
    title,
    JSON.stringify(paragraphs),
    JSON.stringify(tableRows),
  ]);
}

async function waitForSources(projectId: string, token: string, expected: number) {
  for (let i = 0; i < 160; i++) {
    const res = await fetch(`${baseUrl}/api/projects/${projectId}/sources`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      sources: Array<{
        id: string;
        source_type: string;
        source_label: string;
        processing_status: string;
        error_status: string | null;
      }>;
    };
    const active = data.sources.filter((s) =>
      ["Queued", "Extracting", "Normalizing", "Indexing"].includes(
        s.processing_status
      )
    );
    if (data.sources.length === expected && active.length === 0) {
      return data.sources;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Timed out waiting for source extraction");
}

test(
  "Global Multi-Source Pipeline: DOCX + TXT + Message extraction, prompt compaction, validator consolidation, conflict preservation, failed-source guard & project isolation",
  async () => {
    try {
      // Register Freelancer
      const reg = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: "MultiSource Tester",
          email: "multisource@briefready.local",
          password: "Password123!",
        }),
      });
      assert.equal(reg.status, 201);
      const { token } = (await reg.json()) as { token: string };

      // Project A: Healthcare Clinic Portal (Message + DOCX + TXT)
      const projARes = await fetch(`${baseUrl}/api/projects`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: "CareBridge Clinic Portal",
          client_name: "Dr. Nair",
          category: "Healthcare",
          description: "Patient appointment and lab report portal",
          processing_mode: "offline",
          model_identifier: "qwen3:8b",
        }),
      });
      assert.equal(projARes.status, 201);
      const { project: projA } = (await projARes.json()) as {
        project: { id: string };
      };

      // Project B: E-commerce Store (Isolation check)
      const projBRes = await fetch(`${baseUrl}/api/projects`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: "CraftBazaar Storefront",
          client_name: "Meera",
          category: "E-commerce",
          description: "Artisan marketplace",
          processing_mode: "offline",
          model_identifier: "qwen3:8b",
        }),
      });
      assert.equal(projBRes.status, 201);
      const { project: projB } = (await projBRes.json()) as {
        project: { id: string };
      };

      // 1. Add WhatsApp message to Project A
      const msgRes = await fetch(
        `${baseUrl}/api/projects/${projA.id}/sources/message`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            source_label: "WhatsApp Client Chat",
            content:
              "Patients must be able to book appointments online.\nPayment is collected at the clinic reception only.\nDesign should be simple and calm.",
          }),
        }
      );
      assert.equal(msgRes.status, 201);

      // 2. Upload DOCX + TXT to Project A
      const docxPath = path.join(tmpDir, "clinic_notes.docx");
      await createSampleDocx(
        docxPath,
        "CareBridge Functional Notes",
        [
          "Patients must register with phone OTP before viewing lab reports.",
          "Online card payment is required at the time of appointment booking.",
          "Doctors need a daily schedule calendar view.",
        ],
        [
          ["Module", "Requirement"],
          ["Billing", "Generate downloadable PDF receipts"],
        ]
      );

      const form = new FormData();
      form.append(
        "files",
        new Blob([fs.readFileSync(docxPath)], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
        "clinic_notes.docx"
      );
      form.append(
        "files",
        new Blob(
          [
            "Clinic Working Hours: Monday to Saturday 9 AM to 7 PM.\nCancellation policy is not finalized yet.\n",
          ],
          { type: "text/plain" }
        ),
        "clinic_hours.txt"
      );

      const upRes = await fetch(
        `${baseUrl}/api/projects/${projA.id}/sources/upload`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        }
      );
      assert.equal(upRes.status, 201);

      const settledA = await waitForSources(projA.id, token, 3);
      for (const s of settledA) {
        assert.notEqual(
          s.processing_status,
          "Failed",
          `Source ${s.source_label} failed: ${s.error_status}`
        );
      }

      // Verify all 3 sources have persisted extractions & evidence_units
      const db = getDb();
      const extractions = db
        .prepare(
          "SELECT source_id, status, length(extracted_text) as len FROM source_extractions WHERE project_id = ?"
        )
        .all(projA.id) as Array<{
        source_id: string;
        status: string;
        len: number;
      }>;
      assert.equal(extractions.length, 3);
      for (const ext of extractions) {
        assert.equal(ext.status, "Completed");
        assert.ok(ext.len > 30, "Extracted text must be non-empty");
      }

      const evRows = db
        .prepare(
          "SELECT id, source_id, block_id, exact_quote, location_metadata FROM evidence_units WHERE project_id = ?"
        )
        .all(projA.id) as Array<{
        id: string;
        source_id: string;
        block_id: string;
        exact_quote: string;
        location_metadata: string;
      }>;
      const evBySource = new Set(evRows.map((e) => e.source_id));
      assert.equal(evBySource.size, 3, "All 3 sources must have evidence units");

      // Verify DOCX table row was extracted into evidence_units
      assert.ok(
        evRows.some((e) =>
          e.exact_quote.includes("Generate downloadable PDF receipts")
        ),
        "DOCX table content must be extracted into evidence units"
      );

      // 3. Verify compact prompt includes all 3 sources without 3x duplication
      const srcRows = db
        .prepare(
          `SELECT sd.id, sd.source_label, sd.source_type,
                  COALESCE(NULLIF(sd.raw_text, ''), se.extracted_text) AS raw_text
           FROM source_documents sd
           LEFT JOIN source_extractions se ON se.source_id = sd.id
           WHERE sd.project_id = ?`
        )
        .all(projA.id) as Array<{
        id: string;
        source_label: string;
        source_type: string;
        raw_text: string | null;
      }>;
      const evidenceUnits = evRows.map((e) => ({
        id: e.id,
        source_id: e.source_id,
        block_id: e.block_id,
        exact_quote: e.exact_quote,
        location_metadata: JSON.parse(e.location_metadata) as Record<
          string,
          unknown
        >,
      }));
      const prompt = buildAnalysisUserPrompt({
        projectId: projA.id,
        projectName: "CareBridge Clinic Portal",
        projectCategory: "Healthcare",
        projectDescription: "Clinic portal",
        sources: srcRows,
        evidenceUnits,
        ragPassages: [],
      });
      for (const s of srcRows) {
        assert.ok(prompt.includes(s.id), `Prompt must include source ${s.id}`);
      }
      assert.ok(
        prompt.length < 4000,
        `Compact prompt should avoid bloat (got ${prompt.length} chars)`
      );

      // 4. Verify RAG balanced retrieval & strict cross-project isolation
      await fetch(`${baseUrl}/api/projects/${projB.id}/sources/message`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_label: "Artisan WhatsApp",
          content: "Handmade pottery checkout with GST invoice.",
        }),
      });
      await waitForSources(projB.id, token, 1);

      const ragA = await searchProjectEvidence({
        projectId: projA.id,
        query: "payment appointment clinic hours",
        topK: 6,
      });
      assert.ok(ragA.results.length >= 2);
      assert.ok(
        !ragA.results.some((r) => r.chunk_text.includes("pottery")),
        "Project A RAG must never leak Project B chunks"
      );

      // 5. Verify validator guards:
      // 5a. Empty requirements array NEVER synthesizes a lone "Clarify 'simple'" item
      const emptyValidated = validateAndGuardAnalysis(
        {
          summary: "",
          requirements: [],
          vague_terms: [],
          missing_information: [],
          conflicts: [],
          open_decisions: [],
        },
        {
          projectId: projA.id,
          projectName: "CareBridge Clinic Portal",
          sources: srcRows,
          evidenceUnits,
          ragPassages: [],
        }
      );
      assert.equal(
        emptyValidated.requirements.length,
        0,
        "Empty model requirements must remain 0 so recovery triggers instead of synthesizing Clarify 'simple'"
      );

      // 5b. Semantic consolidation retains evidence across multiple sources & conflict preserves both sides
      const msgEv = evidenceUnits.find((u) =>
        u.exact_quote.includes("Payment is collected at the clinic reception")
      )!;
      const docxEv = evidenceUnits.find((u) =>
        u.exact_quote.includes("Online card payment is required")
      )!;
      const txtEv = evidenceUnits.find((u) =>
        u.exact_quote.includes("Monday to Saturday")
      )!;

      const batch1 = validateAndGuardAnalysis(
        {
          summary: "Clinic appointment and billing requirements.",
          requirements: [
            {
              title: "Appointment Booking",
              description: "Patients can book appointments online.",
              category: "Functional",
              status: "confirmed",
              priority: "high",
              evidence: [
                {
                  evidence_id: msgEv.id,
                  source_id: msgEv.source_id,
                  exact_quote: "Patients must be able to book appointments online.",
                  location: {},
                },
              ],
            },
            {
              title: "Payment Policy",
              description: "Conflict between reception-only payment and online card payment.",
              category: "Payments",
              status: "conflicting",
              priority: "high",
              evidence: [
                {
                  evidence_id: msgEv.id,
                  source_id: msgEv.source_id,
                  exact_quote: msgEv.exact_quote,
                  location: {},
                },
                {
                  evidence_id: docxEv.id,
                  source_id: docxEv.source_id,
                  exact_quote: docxEv.exact_quote,
                  location: {},
                },
              ],
              clarification_needed: true,
              clarification_question:
                "Should payments be collected only at reception or online during booking?",
            },
          ],
          vague_terms: [],
          missing_information: [
            {
              field: "Budget Range",
              category: "Budget",
              status: "not_stated",
              why_it_matters: "Scope sizing",
              impact_if_unresolved: "Cannot finalize estimate",
              suggested_clarification: "What is your approved budget range?",
            },
          ],
          conflicts: [],
          open_decisions: [],
        },
        {
          projectId: projA.id,
          projectName: "CareBridge Clinic Portal",
          sources: srcRows,
          evidenceUnits,
          ragPassages: [],
        }
      );

      const batch2 = validateAndGuardAnalysis(
        {
          summary: "Clinic hours & appointment consolidation.",
          requirements: [
            {
              title: "Appointment Booking",
              description: "Booking aligns with clinic operating hours.",
              category: "Functional",
              status: "confirmed",
              priority: "high",
              evidence: [
                {
                  evidence_id: txtEv.id,
                  source_id: txtEv.source_id,
                  exact_quote: txtEv.exact_quote,
                  location: {},
                },
              ],
            },
          ],
          vague_terms: [],
          missing_information: [],
          conflicts: [],
          open_decisions: [],
        },
        {
          projectId: projA.id,
          projectName: "CareBridge Clinic Portal",
          sources: srcRows,
          evidenceUnits,
          ragPassages: [],
        }
      );

      const merged = mergeValidatedAnalyses([batch1, batch2]);
      const booking = merged.requirements.find(
        (r) => r.title === "Appointment Booking"
      )!;
      assert.ok(booking);
      assert.equal(
        new Set(booking.evidence.map((e) => e.source_id)).size,
        2,
        "Consolidated requirement must retain evidence from both contributing sources"
      );
      const conflictReq = merged.requirements.find(
        (r) => r.status === "conflicting"
      )!;
      assert.ok(conflictReq);
      assert.equal(conflictReq.evidence.length, 2);
      const missingReq = merged.requirements.find(
        (r) => r.status === "missing"
      )!;
      assert.ok(missingReq);
      assert.equal(
        missingReq.evidence.length,
        0,
        "Missing requirement must never have fabricated evidence"
      );

      // 6. Verify failed source is NEVER silently skipped by runProjectAnalysis
      const badDocxPath = path.join(tmpDir, "corrupt.docx");
      fs.writeFileSync(badDocxPath, "not-a-valid-zip-docx");
      const badForm = new FormData();
      badForm.append(
        "files",
        new Blob([fs.readFileSync(badDocxPath)], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
        "corrupt.docx"
      );
      const badUpRes = await fetch(
        `${baseUrl}/api/projects/${projB.id}/sources/upload`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: badForm,
        }
      );
      assert.equal(badUpRes.status, 201);
      const settledB = await waitForSources(projB.id, token, 2);
      const failedSrc = settledB.find((s) => s.source_label === "corrupt.docx");
      assert.equal(failedSrc?.processing_status, "Failed");

      await assert.rejects(
        () => runProjectAnalysis({ projectId: projB.id }),
        /failed extraction/i
      );
    } finally {
      server.close();
      closeDbForTest();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
);
