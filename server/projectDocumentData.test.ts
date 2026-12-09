import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "br-doc-data-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "doc-data.db");
process.env.BRIEFREADY_ENCRYPTION_KEY = "briefready-doc-data-foundation-key-32b";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb } = await import("./db.js");
const { ProjectDocumentDataSchema } = await import(
  "./services/projectDocumentDataService.js"
);

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

async function registerAndLogin(email: string, displayName: string) {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Password123!", display_name: displayName }),
  });
  assert.equal(res.status, 201);
  return (await res.json()) as { user: { id: string }; token: string };
}

test("Level 1 Document Data Foundation: UrbanThread complete data, preservation, missing fields & auth isolation", async () => {
  const owner = await registerAndLogin("urbanthread@example.com", "Alex Rivera");
  const other = await registerAndLogin("outsider@example.com", "Other Freelancer");
  const db = getDb();
  const now = "2026-12-07T12:00:00.000Z";

  // 1. Create UrbanThread project
  const projRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${owner.token}`,
    },
    body: JSON.stringify({
      name: "UrbanThread E-Commerce Revamp",
      client_name: "Maya Lin (UrbanThread Apparel)",
      category: "E-Commerce",
      description: "Mobile-first storefront redesign with inventory sync and checkout.",
      processing_mode: "offline",
    }),
  });
  assert.equal(projRes.status, 201);
  const { project } = (await projRes.json()) as { project: { id: string } };

  // 2. Seed sources, content_blocks, evidence_units, analysis, 11 requirements, 2 clarifications, brief_drafts (13+1 sections), 13 checklist items
  const src1 = "src_ut_whatsapp";
  const src2 = "src_ut_pdf";
  db.prepare(
    `INSERT INTO source_documents (id, project_id, owner_id, source_label, original_filename, source_type, mime_type, storage_path, processing_status, extraction_status, processing_mode_used, uploaded_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Completed', 'Completed', 'offline', ?, ?)`
  ).run(src1, project.id, owner.user.id, "Client WhatsApp Thread", null, "message", "text/plain", null, now, now);
  db.prepare(
    `INSERT INTO source_documents (id, project_id, owner_id, source_label, original_filename, source_type, mime_type, storage_path, processing_status, extraction_status, processing_mode_used, uploaded_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Completed', 'Completed', 'offline', ?, ?)`
  ).run(src2, project.id, owner.user.id, "UrbanThread Scope PDF", "urbanthread-scope.pdf", "pdf", "application/pdf", "/internal/secret/path/scope.pdf", now, now);

  const blk1 = "blk_ut_1";
  const blk2 = "blk_ut_2";
  db.prepare(
    `INSERT INTO content_blocks (id, source_id, project_id, content, content_type, page_number, paragraph_number, line_start, line_end, extraction_method, extraction_confidence, sequence_number, created_at)
     VALUES (?, ?, ?, ?, 'text', NULL, 1, 1, 2, 'message', 1.0, 1, ?)`
  ).run(blk1, src1, project.id, "Customers need mobile checkout with UPI and card payments.", now);
  db.prepare(
    `INSERT INTO content_blocks (id, source_id, project_id, content, content_type, page_number, paragraph_number, line_start, line_end, extraction_method, extraction_confidence, sequence_number, created_at)
     VALUES (?, ?, ?, ?, 'text', 2, 3, 14, 16, 'pdf_text', 0.98, 2, ?)`
  ).run(blk2, src2, project.id, "Real-time Shopify inventory webhook sync every 5 minutes.", now);

  const ev1 = "ev_ut_001";
  const ev2 = "ev_ut_002";
  db.prepare(
    `INSERT INTO evidence_units (id, project_id, source_id, block_id, exact_quote, normalized_text, location_metadata, evidence_type, extraction_metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'quote', '{}', ?)`
  ).run(ev1, project.id, src1, blk1, "Customers need mobile checkout with UPI and card payments.", "customers need mobile checkout with upi and card payments", JSON.stringify({ line_start: 1, line_end: 2, paragraph_index: 1 }), now);
  db.prepare(
    `INSERT INTO evidence_units (id, project_id, source_id, block_id, exact_quote, normalized_text, location_metadata, evidence_type, extraction_metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'quote', '{}', ?)`
  ).run(ev2, project.id, src2, blk2, "Real-time Shopify inventory webhook sync every 5 minutes.", "real-time shopify inventory webhook sync every 5 minutes", JSON.stringify({ page_number: 2, paragraph_index: 3, line_start: 14, line_end: 16 }), now);

  const analysisId = "ana_ut_1";
  db.prepare(
    `INSERT INTO analyses (id, project_id, version_number, provider, model_identifier, summary, created_at)
     VALUES (?, ?, 1, 'ollama', 'qwen3:8b', 'UrbanThread storefront analysis', ?)`
  ).run(analysisId, project.id, now);

  const evJson1 = JSON.stringify([{ evidence_id: ev1, source_id: src1, exact_quote: "Customers need mobile checkout with UPI and card payments.", location: { line_start: 1 } }]);
  const evJson2 = JSON.stringify([{ evidence_id: ev2, source_id: src2, exact_quote: "Real-time Shopify inventory webhook sync every 5 minutes.", location: { page_number: 2, line_start: 14 } }]);

  const reqSeeds: Array<[string, string, string, string, string, string, string, string, number, string | null, string | null]> = [
    ["req_ut_01", "REQ-001", "Mobile-First Product Catalog", "Responsive catalog grid with size/color swatches.", "Design", "confirmed", "high", evJson1, 0, null, "PRIVATE_FREELANCER_NOTE_DO_NOT_EXPOSE"],
    ["req_ut_02", "REQ-002", "UPI & Card Checkout", "Support UPI and card payment methods at checkout.", "Functional", "confirmed", "high", evJson1, 0, null, null],
    ["req_ut_03", "REQ-003", "Shopify Inventory Sync", "Sync stock levels via webhook every 5 minutes.", "Technical", "confirmed", "high", evJson2, 0, null, null],
    ["req_ut_04", "REQ-004", "Guest Checkout Flow", "Allow purchase without mandatory account signup.", "Functional", "confirmed", "medium", evJson1, 0, null, null],
    ["req_ut_05", "REQ-005", "Order Tracking Page", "Customer order status lookup by order ID.", "Functional", "confirmed", "medium", evJson1, 0, null, null],
    ["req_ut_06", "REQ-006", "Brand Typography & Palette", "Use UrbanThread Charcoal and Sand editorial styling.", "Design", "confirmed", "medium", evJson2, 0, null, null],
    ["req_ut_07", "REQ-007", "SEO & Meta Tags", "Structured product schema and clean URLs.", "Technical", "confirmed", "low", evJson2, 0, null, null],
    ["req_ut_08", "REQ-008", "Return & Exchange Portal", "Self-serve return window policy.", "Scope", "unclear", "medium", evJson1, 1, "What is the exact return window (7 days vs 14 days)?", null],
    ["req_ut_09", "REQ-009", "Multi-Currency Pricing", "Client mentioned INR and USD in separate notes.", "Scope", "conflicting", "high", evJson2, 1, "Should launch support INR only or both INR and USD?", null],
    ["req_ut_10", "REQ-010", "Target Launch Date", "Exact go-live milestone date not supplied.", "Timeline", "missing", "high", "[]", 0, null, null],
    ["req_ut_11", "REQ-011", "Final Project Budget", "Commercial budget ceiling not confirmed.", "Commercial", "missing", "medium", "[]", 0, null, null],
  ];

  for (const r of reqSeeds) {
    db.prepare(
      `INSERT INTO requirements (id, analysis_id, project_id, req_code, title, description, category, status, priority, evidence_json, clarification_needed, clarification_question, freelancer_note, user_approved, reviewed, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`
    ).run(r[0], analysisId, project.id, r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], now, now);
  }

  // 2 Clarifications (1 open, 1 resolved with client reply)
  db.prepare(
    `INSERT INTO clarifications (id, analysis_id, project_id, requirement_id, req_code, title, req_status, priority, question, reason_for_asking, status, workflow_status, freelancer_review_status, client_reply, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 'open', 'not_reviewed', NULL, ?, ?)`
  ).run("clr_ut_1", analysisId, project.id, "req_ut_08", "REQ-008", "Return Window Policy", "unclear", "medium", "What is the exact return window (7 days vs 14 days)?", "Client note was ambiguous on return period.", now, now);
  db.prepare(
    `INSERT INTO clarifications (id, analysis_id, project_id, requirement_id, req_code, title, req_status, priority, question, reason_for_asking, status, workflow_status, freelancer_review_status, client_reply, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'resolved', 'resolved', 'addressed', 'Launch with INR only; add USD in Phase 2.', ?, ?)`
  ).run("clr_ut_2", analysisId, project.id, "req_ut_09", "REQ-009", "Launch Currency", "conflicting", "high", "Should launch support INR only or both INR and USD?", "Conflicting mentions across WhatsApp and PDF.", now, now);

  // Brief Draft with dynamic sections (12 standard + 1 custom = 13 sections)
  const briefId = "brf_ut_1";
  const sectionsJson = JSON.stringify([
    { section_id: "exec_sum", key: "executive_summary", heading: "Executive Summary", content: "UrbanThread E-Commerce Revamp brief.", requirement_refs: ["REQ-001"], evidence_refs: [{ evidence_id: ev1, source_id: src1, exact_quote: "Customers need mobile checkout with UPI and card payments." }], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "scope", key: "confirmed_scope", heading: "Confirmed Scope", content: "Mobile catalog, UPI/Card checkout, Shopify sync.", requirement_refs: ["REQ-001", "REQ-002", "REQ-003"], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "design", key: "design_content", heading: "Design and Content Requirements", content: "Charcoal & Sand typography.", requirement_refs: ["REQ-006"], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "tech", key: "technical_requirements", heading: "Technical Requirements", content: "Shopify webhook sync every 5 minutes.", requirement_refs: ["REQ-003", "REQ-007"], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "timeline", key: "timeline_milestones", heading: "Timeline and Milestones", content: "To be confirmed.", requirement_refs: ["REQ-010"], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "roles", key: "roles_responsibilities", heading: "Roles and Responsibilities", content: "Client provides product catalog assets.", requirement_refs: [], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "budget", key: "budget_commercial", heading: "Budget and Commercial Details", content: "To be confirmed.", requirement_refs: ["REQ-011"], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "unclear", key: "unclear_requirements", heading: "Unclear Requirements", content: "REQ-008: Return window policy.", requirement_refs: ["REQ-008"], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "conflicting", key: "conflicting_requirements", heading: "Conflicting Requirements", content: "REQ-009: INR vs USD.", requirement_refs: ["REQ-009"], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "missing", key: "missing_information", heading: "Missing Information", content: "Launch date and final budget missing.", requirement_refs: ["REQ-010", "REQ-011"], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "clar_chk", key: "clarification_checklist", heading: "Clarification Checklist", content: "2 clarification questions tracked.", requirement_refs: [], evidence_refs: [], editable: true, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "ev_app", key: "evidence_appendix", heading: "Evidence Appendix", content: "2 verified excerpts attached.", requirement_refs: [], evidence_refs: [], editable: false, visible: true, is_custom: false, manually_edited: false, evidence_warning: null, last_modified: now },
    { section_id: "custom_ut_1", key: "custom_sustainability", heading: "Sustainability & Packaging Notes", content: "Client requested recyclable packaging badge on product cards.", requirement_refs: [], evidence_refs: [], editable: true, visible: true, is_custom: true, manually_edited: true, evidence_warning: null, last_modified: now },
  ]);
  db.prepare(
    `INSERT INTO brief_drafts (id, analysis_id, project_id, executive_summary, sections_json, current_version_number, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 2, ?, ?)`
  ).run(briefId, analysisId, project.id, "Mobile-first e-commerce revamp for UrbanThread Apparel.", sectionsJson, now, now);

  // 13 Checklist items (11 requirement items + 2 custom)
  for (let i = 1; i <= 13; i++) {
    const isCustom = i > 11 ? 1 : 0;
    const reqId = i <= 11 ? `req_ut_${String(i).padStart(2, "0")}` : null;
    const reqCode = i <= 11 ? `REQ-${String(i).padStart(3, "0")}` : null;
    db.prepare(
      `INSERT INTO brief_checklist_items (id, brief_id, project_id, description, category, priority, related_requirement_id, related_req_code, evidence_refs_json, completed, is_custom, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `chk_ut_${i}`,
      briefId,
      project.id,
      isCustom ? `Custom QA check #${i - 11}` : `Verify ${reqCode} implementation`,
      isCustom ? "Custom QA" : "Requirement Verification",
      i <= 3 ? "high" : "medium",
      reqId,
      reqCode,
      i <= 2 ? evJson1 : "[]",
      i <= 4 ? 1 : 0,
      isCustom,
      now,
      now
    );
  }

  // 3. Call GET /api/projects/:id/document-data as owner
  const res = await fetch(`${baseUrl}/api/projects/${project.id}/document-data`, {
    headers: { Authorization: `Bearer ${owner.token}` },
  });
  assert.equal(res.status, 200);
  const rawText = await res.text();
  assert.ok(!rawText.includes("PRIVATE_FREELANCER_NOTE_DO_NOT_EXPOSE"), "Private freelancer_note must be excluded");
  assert.ok(!rawText.includes("/internal/secret/path/"), "Internal storage_path must be excluded");

  const data = ProjectDocumentDataSchema.parse(JSON.parse(rawText));
  assert.equal(data.schemaVersion, "1.0.0");
  assert.equal(data.project.name, "UrbanThread E-Commerce Revamp");
  assert.equal(data.requirements.length, 11);
  assert.equal(data.clarifications.length, 2);
  assert.equal(data.checklist.length, 13);
  assert.equal(data.brief?.sections.length, 13);
  assert.equal(data.brief?.sections[12].isCustom, true);
  assert.equal(data.brief?.sections[12].heading, "Sustainability & Packaging Notes");
  assert.equal(data.statistics.requirements.confirmed, 7);
  assert.equal(data.statistics.requirements.unclear, 1);
  assert.equal(data.statistics.requirements.conflicting, 1);
  assert.equal(data.statistics.requirements.missing, 2);
  assert.equal(data.statistics.checklist.completed, 4);
  assert.equal(data.statistics.checklist.custom, 2);
  assert.equal(data.evidence.length, 2);
  assert.equal(data.sources.length, 2);

  // Print representative JSON for template design reference
  console.log("URBANTHREAD_DOCUMENT_DATA_JSON_START");
  console.log(JSON.stringify(data, null, 2));
  console.log("URBANTHREAD_DOCUMENT_DATA_JSON_END");

  // 4. Cross-user unauthorized access rejected
  const crossRes = await fetch(`${baseUrl}/api/projects/${project.id}/document-data`, {
    headers: { Authorization: `Bearer ${other.token}` },
  });
  assert.equal(crossRes.status, 403);

  // 5. Missing optional fields handled safely on minimal project
  const minRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${owner.token}`,
    },
    body: JSON.stringify({ name: "Minimal Empty Project", processing_mode: "offline" }),
  });
  assert.equal(minRes.status, 201);
  const { project: minProj } = (await minRes.json()) as { project: { id: string } };
  const minDataRes = await fetch(`${baseUrl}/api/projects/${minProj.id}/document-data`, {
    headers: { Authorization: `Bearer ${owner.token}` },
  });
  assert.equal(minDataRes.status, 200);
  const minData = ProjectDocumentDataSchema.parse(await minDataRes.json());
  assert.equal(minData.brief, null);
  assert.equal(minData.requirements.length, 0);
  assert.equal(minData.project.clientName, null);
});

test.after(() => {
  server.closeAllConnections?.();
  server.close();
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
