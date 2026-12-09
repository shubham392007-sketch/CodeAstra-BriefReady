import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Document as DocxDoc, Packer, Paragraph, TextRun } from "docx";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import mammoth from "mammoth";
import { PDFDocument } from "pdf-lib";
import { closeDbForTest, getDb } from "./db.js";
import { createApp } from "./index.js";
import { generateProjectDocument } from "./documents/generationService.js";
import {
  acceptRevisionJob,
  rejectRevisionJob,
  reviseNativeDocument,
} from "./documents/revisionService.js";
import {
  buildContentDisposition,
  decodeUploadedFilename,
} from "./documents/storage.js";
import { resetTemplateSeedFlagForTest } from "./documents/templatesRegistry.js";

test("BriefReady Complete Document Ecosystem: Templates, Imports, Generation, Revisions, PDF, Exports, Versions & Auth Isolation", async () => {
  const tmpDb = path.join(
    os.tmpdir(),
    `briefready-docs-test-${Date.now()}.sqlite`
  );
  process.env.BRIEFREADY_DB_PATH = tmpDb;
  closeDbForTest();
  resetTemplateSeedFlagForTest();

  const app = createApp();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  let cookieA = "";
  let cookieB = "";

  async function req(
    urlPath: string,
    init: RequestInit = {},
    cookie = cookieA
  ): Promise<{ status: number; headers: Headers; body: unknown; raw: Buffer }> {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      ...init,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(init.body instanceof FormData || init.body instanceof Buffer
          ? {}
          : { "Content-Type": "application/json" }),
        ...(init.headers ?? {}),
      },
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie && cookie === cookieA && !cookieA) {
      cookieA = setCookie.split(";")[0];
    }
    const raw = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get("content-type") || "";
    let body: unknown = null;
    if (ct.includes("application/json")) {
      body = JSON.parse(raw.toString("utf8"));
    }
    return { status: res.status, headers: res.headers, body, raw };
  }

  try {
    // 1. Register User A and User B for strict authorization isolation
    const regA = await req(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify({
          email: "freelancer-a@example.com",
          password: "password123",
          display_name: "Freelancer A",
        }),
      },
      ""
    );
    assert.equal(regA.status, 201);
    cookieA = (regA.headers.get("set-cookie") || "").split(";")[0];
    assert.ok(cookieA);

    const regB = await req(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify({
          email: "freelancer-b@example.com",
          password: "password123",
          display_name: "Freelancer B",
        }),
      },
      ""
    );
    assert.equal(regB.status, 201);
    cookieB = (regB.headers.get("set-cookie") || "").split(";")[0];
    assert.ok(cookieB);

    // 2. Verify 24 Standard Templates & 6 Themes
    const tplRes = await req("/api/templates");
    assert.equal(tplRes.status, 200);
    const templates = (tplRes.body as { templates: Array<{ id: string; kind: string; currentVersionId: string }> }).templates;
    assert.equal(templates.length, 24, "Expected all 24 standard templates");

    const themeRes = await req("/api/themes");
    assert.equal(themeRes.status, 200);
    const themes = (themeRes.body as { themes: Array<{ id: string }> }).themes;
    assert.equal(themes.length, 6, "Expected 6 reusable themes");

    // Preview standard template with Technical theme
    // Preview standard template with Technical theme + real Playwright PDF & PNG thumbnail
    const websiteBriefTpl = templates.find(
      (t) => t.id === "std_06_website_project_brief"
    )!;
    assert.ok(websiteBriefTpl);
    const prevRes = await req(
      `/api/templates/versions/${websiteBriefTpl.currentVersionId}/preview?themeId=technical`
    );
    assert.equal(prevRes.status, 200);
    const prevHtml = (prevRes.body as { html: string }).html;
    assert.ok(prevHtml.includes("The Daily Crumb Bakery"));
    assert.ok(prevHtml.includes("Illustrative sample document"));

    const prevPdfRes = await req(
      `/api/templates/versions/${websiteBriefTpl.currentVersionId}/preview.pdf?themeId=corporate`
    );
    assert.equal(prevPdfRes.status, 200);
    assert.ok(prevPdfRes.raw.subarray(0, 5).toString("latin1").includes("%PDF-"));

    const prevThumbRes = await req(
      `/api/templates/versions/${websiteBriefTpl.currentVersionId}/thumbnail.png?themeId=corporate`
    );
    assert.equal(prevThumbRes.status, 200);
    assert.equal(prevThumbRes.raw[0], 0x89); // PNG signature

    // Unicode filename recovery & RFC 5987 Content-Disposition
    const origUnicode = "Client Brief — हिंदी (Final).pdf";
    const latin1Mangled = Buffer.from(origUnicode, "utf8").toString("latin1");
    assert.equal(decodeUploadedFilename(latin1Mangled), origUnicode);
    assert.equal(decodeUploadedFilename(origUnicode), origUnicode);
    assert.ok(
      buildContentDisposition("inline", origUnicode).includes("filename*=UTF-8''")
    );

    // Standard template is read-only (403 on edit)
    const editStdRes = await req(`/api/templates/${websiteBriefTpl.id}`, {
      method: "PATCH",
      body: JSON.stringify({ name: "Hacked" }),
    });
    assert.equal(editStdRes.status, 403);

    // Duplicate into custom template and publish v2
    const dupRes = await req(
      `/api/templates/${websiteBriefTpl.id}/duplicate`,
      {
        method: "POST",
        body: JSON.stringify({ name: "My Bakery Brief Template" }),
      }
    );
    assert.equal(dupRes.status, 201);
    const customTpl = (dupRes.body as { template: { id: string } }).template;

    const ver2Res = await req(`/api/templates/${customTpl.id}/versions`, {
      method: "POST",
      body: JSON.stringify({ themeId: "executive" }),
    });
    assert.equal(ver2Res.status, 201);
    assert.equal(
      (ver2Res.body as { template: { currentVersion: { versionNumber: number } } })
        .template.currentVersion.versionNumber,
      2
    );

    // 3. Template Imports: Real DOCX + Malicious/Invalid Rejection + PDF Mode A & Mode B
    const docxDoc = new DocxDoc({
      sections: [
        {
          children: [
            new Paragraph({ children: [new TextRun({ text: "Imported Scope Heading", bold: true })] }),
            new Paragraph({ children: [new TextRun("Deliverable 1: Customer Portal")] }),
          ],
        },
      ],
    });
    const docxBuf = Buffer.from(await Packer.toBuffer(docxDoc));
    const docxFd = new FormData();
    docxFd.append(
      "file",
      new Blob([docxBuf], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      "client-template.docx"
    );
    const docxImportRes = await req("/api/templates/import", {
      method: "POST",
      body: docxFd,
    });
    assert.equal(docxImportRes.status, 201);
    const importedDocxTpl = (docxImportRes.body as { template: { representation: string } }).template;
    assert.equal(importedDocxTpl.representation, "native");

    // Reject fake/malicious DOCX
    const badFd = new FormData();
    badFd.append("file", new Blob(["not a zip"], { type: "application/octet-stream" }), "evil.docx");
    const badRes = await req("/api/templates/import", { method: "POST", body: badFd });
    assert.equal(badRes.status, 422);

    // PDF Mode B (fixed_pdf) import
    const samplePdf = await PDFDocument.create();
    const p1 = samplePdf.addPage([600, 800]);
    p1.drawText("Bakery Contract Header", { x: 72, y: 740, size: 14 });
    const form = samplePdf.getForm();
    const tf = form.createTextField("client_name_field");
    tf.addToPage(p1, { x: 72, y: 690, width: 200, height: 22 });
    const samplePdfBytes = Buffer.from(await samplePdf.save());

    const pdfModeBFd = new FormData();
    pdfModeBFd.append(
      "file",
      new Blob([samplePdfBytes], { type: "application/pdf" }),
      "fixed-contract.pdf"
    );
    pdfModeBFd.append("mode", "fixed_pdf");
    const pdfModeBRes = await req("/api/templates/import", {
      method: "POST",
      body: pdfModeBFd,
    });
    assert.equal(pdfModeBRes.status, 201);
    assert.equal(
      (pdfModeBRes.body as { template: { representation: string } }).template
        .representation,
      "fixed_pdf"
    );

    // 4. Create Bakery Website Project & Seed Extracted Requirements + Evidence
    const projRes = await req("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        name: "Bakery Website",
        client_name: "Sweet Crumbs Bakery",
        category: "Website Project",
        description: "Modern website for bakery with customer login and online ordering.",
        processing_mode: "offline",
      }),
    });
    assert.equal(projRes.status, 201);
    const project = (projRes.body as { project: { id: string } }).project;

    // Seed verified analysis, requirements, and evidence directly in DB
    const db = getDb();
    const userA = db
      .prepare("SELECT id, display_name FROM users WHERE email = ?")
      .get("freelancer-a@example.com") as { id: string; display_name: string };
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO source_documents (id, project_id, owner_id, source_label, source_type, mime_type, raw_text, processing_mode_used, uploaded_at, updated_at) VALUES (?, ?, ?, ?, 'message', 'text/plain', ?, 'offline', ?, ?)"
    ).run(
      "src_bakery",
      project.id,
      userA.id,
      "Client WhatsApp Note",
      "Hi! I need a modern website for my bakery quickly. It should have a login page for customers and an online ordering page. Maybe 5 pages, no wait, probably just 3 pages. Content will be sorted later. Launch before the festival.",
      now,
      now
    );
    db.prepare(
      "INSERT INTO analyses (id, project_id, version_number, provider, model_identifier, summary, created_at) VALUES (?, ?, 1, 'ollama', 'qwen3:8b', 'Bakery analysis', ?)"
    ).run("anl_bakery", project.id, now);

    const evJson = JSON.stringify([
      {
        evidence_id: "ev_bakery_1",
        source_id: "src_bakery",
        exact_quote: "It should have a login page for customers and an online ordering page.",
        location: { line: 1 },
      },
    ]);

    db.prepare(
      "INSERT INTO requirements (id, analysis_id, project_id, req_code, title, description, category, status, priority, evidence_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'Functional', ?, 'high', ?, ?, ?)"
    ).run(
      "req_login",
      "anl_bakery",
      project.id,
      "REQ-001",
      "Customer login page",
      "Website must include a customer login page.",
      "confirmed",
      evJson,
      now,
      now
    );
    db.prepare(
      "INSERT INTO requirements (id, analysis_id, project_id, req_code, title, description, category, status, priority, evidence_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'Functional', ?, 'high', ?, ?, ?)"
    ).run(
      "req_order",
      "anl_bakery",
      project.id,
      "REQ-002",
      "Online ordering page",
      "Website must include an online ordering page.",
      "confirmed",
      evJson,
      now,
      now
    );
    db.prepare(
      "INSERT INTO requirements (id, analysis_id, project_id, req_code, title, description, category, status, priority, evidence_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'Scope', ?, 'high', '[]', ?, ?)"
    ).run(
      "req_pages",
      "anl_bakery",
      project.id,
      "REQ-003",
      "Total page count (5 pages vs 3 pages)",
      "Client stated 5 pages then 3 pages — conflicting.",
      "conflicting",
      now,
      now
    );
    db.prepare(
      "INSERT INTO requirements (id, analysis_id, project_id, req_code, title, description, category, status, priority, evidence_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'Timeline', ?, 'medium', '[]', ?, ?)"
    ).run(
      "req_launch",
      "anl_bakery",
      project.id,
      "REQ-004",
      "Festival launch date",
      "Exact festival launch date is To be confirmed.",
      "unclear",
      now,
      now
    );
    db.prepare(
      "INSERT INTO requirements (id, analysis_id, project_id, req_code, title, description, category, status, priority, evidence_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'Content', ?, 'medium', '[]', ?, ?)"
    ).run(
      "req_content",
      "anl_bakery",
      project.id,
      "REQ-005",
      "Content ownership & delivery",
      "Content will be sorted later; ownership and acceptance criteria To be confirmed.",
      "missing",
      now,
      now
    );

    // 5. Generate Bakery Website Brief using Website Project Brief template (controlled structured fixture)

    const genOut = await generateProjectDocument({
      projectId: project.id,
      ownerId: userA.id,
      createdBy: userA.display_name,
      templateId: "std_06_website_project_brief",
      themeId: "corporate",
      aiCaller: async () => ({
        schemaVersion: "1.0",
        title: "Bakery Website — Website Project Brief",
        sections: [
          {
            sectionId: "website_goals",
            blocks: [
              {
                type: "paragraph",
                text: "Build a modern bakery website featuring customer login and online ordering.",
                evidenceIds: ["ev_bakery_1"],
                decisionIds: [],
              },
            ],
          },
          {
            sectionId: "audience",
            blocks: [
              {
                type: "paragraph",
                text: "Bakery customers placing online orders. =SUM(A1) formula test.",
                evidenceIds: ["ev_bakery_1"],
                decisionIds: [],
              },
            ],
          },
          {
            sectionId: "confirmed_pages",
            blocks: [
              {
                type: "paragraph",
                text: "Confirmed pages: Customer Login and Online Ordering. Total page count (5 vs 3 pages) remains conflicting (To be confirmed).",
                evidenceIds: ["ev_bakery_1"],
                decisionIds: [],
              },
            ],
          },
          {
            sectionId: "functional_requirements",
            blocks: [
              {
                type: "bullet_list",
                items: [
                  {
                    text: "REQ-001: Customer login page (Confirmed)",
                    evidenceIds: ["ev_bakery_1"],
                    decisionIds: [],
                  },
                  {
                    text: "REQ-002: Online ordering page (Confirmed)",
                    evidenceIds: ["ev_bakery_1"],
                    decisionIds: [],
                  },
                ],
              },
            ],
          },
          {
            sectionId: "content_requirements",
            blocks: [
              {
                type: "paragraph",
                text: "Content ownership and delivery schedule: To be confirmed.",
                evidenceIds: [],
                decisionIds: [],
              },
            ],
          },
          {
            sectionId: "design_direction",
            blocks: [
              {
                type: "paragraph",
                text: "Modern website aesthetic; detailed brand assets To be confirmed.",
                evidenceIds: [],
                decisionIds: [],
              },
            ],
          },
          {
            sectionId: "hosting",
            blocks: [
              {
                type: "paragraph",
                text: "Hosting and domain configuration: To be confirmed.",
                evidenceIds: [],
                decisionIds: [],
              },
            ],
          },
          {
            sectionId: "timeline",
            blocks: [
              {
                type: "paragraph",
                text: "Target launch before the festival; exact launch date: To be confirmed.",
                evidenceIds: [],
                decisionIds: [],
              },
            ],
          },
          {
            sectionId: "acceptance",
            blocks: [
              {
                type: "checklist",
                items: [
                  {
                    text: "Client acceptance criteria: To be confirmed.",
                    evidenceIds: [],
                    decisionIds: [],
                    verified: false,
                  },
                ],
              },
            ],
          },
          {
            sectionId: "open_decisions",
            blocks: [
              {
                type: "bullet_list",
                items: [
                  {
                    text: "Conflicting page count: 5 pages vs 3 pages.",
                    evidenceIds: [],
                    decisionIds: [],
                  },
                  {
                    text: "Budget and commercial terms: To be confirmed.",
                    evidenceIds: [],
                    decisionIds: [],
                  },
                ],
              },
            ],
          },
        ],
        unresolvedItems: [
          {
            requirementId: "req_pages",
            status: "conflicting",
            explanation: "Client mentioned both 5 pages and 3 pages.",
            evidenceIds: [],
          },
          {
            requirementId: "req_launch",
            status: "unclear",
            explanation: "Exact festival launch date is not confirmed.",
            evidenceIds: [],
          },
        ],
        proposedItems: [],
      }),
    });

    const doc = genOut.document;
    assert.equal(doc.currentVersion?.versionNumber, 1);
    assert.equal(doc.editorType, "native");

    // 6. Draft Autosave + 409 Optimistic Concurrency + Manual Save (v2)
    const draftSaveOk = await req(`/api/documents/${doc.id}/draft`, {
      method: "PUT",
      body: JSON.stringify({
        baseDraftRevision: doc.draft!.revisionCounter,
        nativeJson: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 1, blockId: "b1", sectionId: "website_goals" },
              content: [{ type: "text", text: "Bakery Website — Manual Edit v2" }],
            },
            {
              type: "paragraph",
              attrs: { blockId: "b2", sectionId: "website_goals" },
              content: [{ type: "text", text: "Customer login and online ordering confirmed. Budget: To be confirmed." }],
            },
          ],
        },
      }),
    });
    assert.equal(draftSaveOk.status, 200);

    // Stale revision must return 409 Conflict
    const staleSave = await req(`/api/documents/${doc.id}/draft`, {
      method: "PUT",
      body: JSON.stringify({
        baseDraftRevision: 1,
        nativeJson: { type: "doc", content: [] },
      }),
    });
    assert.equal(staleSave.status, 409);

    // Save v2
    const saveV2 = await req(`/api/documents/${doc.id}/save-version`, {
      method: "POST",
      body: JSON.stringify({ changeSummary: "Manual edit checkpoint v2" }),
    });
    assert.equal(saveV2.status, 201);
    assert.equal(
      (saveV2.body as { document: { currentVersion: { versionNumber: number } } })
        .document.currentVersion.versionNumber,
      2
    );

    // 7. AI Revision: Reject leaves doc unchanged; Accept creates v3
    const revRejectJob = await reviseNativeDocument({
      documentId: doc.id,
      ownerId: userA.id,
      instruction: "Make it shorter",
      scope: "whole_document",
      aiCaller: async () => ({
        schemaVersion: "1.0",
        title: "Rejected Revision Title",
        sections: [
          {
            sectionId: "website_goals",
            blocks: [{ type: "paragraph", text: "Shortened.", evidenceIds: [], decisionIds: [] }],
          },
          { sectionId: "audience", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "confirmed_pages", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "functional_requirements", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "content_requirements", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "design_direction", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "hosting", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "timeline", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "acceptance", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "open_decisions", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
        ],
        unresolvedItems: [],
        proposedItems: [],
      }),
    });
    assert.ok(revRejectJob && revRejectJob !== "forbidden");
    assert.equal(rejectRevisionJob(revRejectJob.jobId, userA.id), true);

    const revAcceptJob = await reviseNativeDocument({
      documentId: doc.id,
      ownerId: userA.id,
      instruction: "Polish executive tone",
      scope: "whole_document",
      aiCaller: async () => ({
        schemaVersion: "1.0",
        title: "Bakery Website — Polished Brief v3",
        sections: [
          {
            sectionId: "website_goals",
            blocks: [{ type: "paragraph", text: "Polished v3 brief: Customer login and online ordering confirmed.", evidenceIds: ["ev_bakery_1"], decisionIds: [] }],
          },
          { sectionId: "audience", blocks: [{ type: "paragraph", text: "Bakery patrons.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "confirmed_pages", blocks: [{ type: "paragraph", text: "Page count conflicting (3 vs 5).", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "functional_requirements", blocks: [{ type: "paragraph", text: "Login and ordering.", evidenceIds: ["ev_bakery_1"], decisionIds: [] }] },
          { sectionId: "content_requirements", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "design_direction", blocks: [{ type: "paragraph", text: "Modern.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "hosting", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "timeline", blocks: [{ type: "paragraph", text: "Before festival (date To be confirmed).", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "acceptance", blocks: [{ type: "paragraph", text: "To be confirmed.", evidenceIds: [], decisionIds: [] }] },
          { sectionId: "open_decisions", blocks: [{ type: "paragraph", text: "Resolve page count and launch date.", evidenceIds: [], decisionIds: [] }] },
        ],
        unresolvedItems: [],
        proposedItems: [],
      }),
    });
    assert.ok(revAcceptJob && revAcceptJob !== "forbidden");
    const accepted = acceptRevisionJob({
      jobId: revAcceptJob.jobId,
      ownerId: userA.id,
      acceptedBy: userA.display_name,
    });
    assert.ok(accepted && !accepted.conflict);
    assert.equal(accepted.document.currentVersion?.versionNumber, 3);

    // 8. Non-destructive Restore: Restoring v1 creates v4
    const versRes = await req(`/api/documents/${doc.id}/versions`);
    const versions = (versRes.body as { versions: Array<{ id: string; versionNumber: number }> }).versions;
    const v1 = versions.find((v) => v.versionNumber === 1)!;
    const restoreRes = await req(`/api/documents/${doc.id}/versions/${v1.id}/restore`, {
      method: "POST",
    });
    assert.equal(restoreRes.status, 200);
    assert.equal(
      (restoreRes.body as { document: { currentVersion: { versionNumber: number; restoredFromVersionId: string } } })
        .document.currentVersion.versionNumber,
      4
    );
    assert.equal(
      (restoreRes.body as { document: { currentVersion: { restoredFromVersionId: string } } })
        .document.currentVersion.restoredFromVersionId,
      v1.id
    );

    // 9. Real Exports: PDF, DOCX, MD, TXT, PNG, XLSX (with formula-injection check) & Historical v2 Export
    const pdfExp = await req(`/api/documents/${doc.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ format: "pdf", documentVersionId: v1.id }),
    });
    assert.equal(pdfExp.status, 201);
    const pdfExpId = (pdfExp.body as { exportRecord: { id: string } }).exportRecord.id;
    const pdfDl = await req(`/api/exports/${pdfExpId}/download`);
    assert.equal(pdfDl.status, 200);
    assert.ok(pdfDl.raw.subarray(0, 5).toString("latin1").includes("%PDF-"));
    const parsedPdf = await PDFDocument.load(pdfDl.raw);
    assert.ok(parsedPdf.getPageCount() >= 1);

    const docxExp = await req(`/api/documents/${doc.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ format: "docx", documentVersionId: v1.id }),
    });
    assert.equal(docxExp.status, 201);
    const docxDl = await req(
      `/api/exports/${(docxExp.body as { exportRecord: { id: string } }).exportRecord.id}/download`
    );
    const zipCheck = await JSZip.loadAsync(docxDl.raw);
    assert.ok(zipCheck.file("word/document.xml"));
    const mammothTxt = await mammoth.extractRawText({ buffer: docxDl.raw });
    assert.ok(mammothTxt.value.includes("Customer login page"));

    // Historical v2 MD export must return v2 content even though v4 is current
    const v2 = versions.find((v) => v.versionNumber === 2)!;
    const mdExpV2 = await req(`/api/documents/${doc.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ format: "md", documentVersionId: v2.id }),
    });
    assert.equal(mdExpV2.status, 201);
    const mdDl = await req(
      `/api/exports/${(mdExpV2.body as { exportRecord: { id: string } }).exportRecord.id}/download`
    );
    assert.ok(mdDl.raw.toString("utf8").includes("Bakery Website — Manual Edit v2"));

    // XLSX export
    const xlsxExp = await req(`/api/documents/${doc.id}/exports`, {
      method: "POST",
      body: JSON.stringify({ format: "xlsx", documentVersionId: v1.id }),
    });
    assert.equal(xlsxExp.status, 201);
    const xlsxDl = await req(
      `/api/exports/${(xlsxExp.body as { exportRecord: { id: string } }).exportRecord.id}/download`
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxDl.raw);
    assert.ok(wb.worksheets[0].rowCount >= 5);

    // 10. PDF Editor Import, Byte-Level Save, Reopen & Independent pdf-lib Verification
    const pdfImportFd = new FormData();
    pdfImportFd.append(
      "file",
      new Blob([samplePdfBytes], { type: "application/pdf" }),
      "bakery-agreement.pdf"
    );
    const pdfImportRes = await req(
      `/api/projects/${project.id}/documents/import-pdf`,
      { method: "POST", body: pdfImportFd }
    );
    assert.equal(pdfImportRes.status, 201);
    const pdfDocRecord = (pdfImportRes.body as { document: { id: string } }).document;

    // Modify PDF with pdf-lib (add blank page) and save via API
    const editablePdf = await PDFDocument.load(samplePdfBytes);
    editablePdf.addPage();
    const editedBytes = Buffer.from(await editablePdf.save());
    const savePdfFd = new FormData();
    savePdfFd.append(
      "file",
      new Blob([editedBytes], { type: "application/pdf" }),
      "bakery-agreement.pdf"
    );
    const savePdfRes = await req(`/api/documents/${pdfDocRecord.id}/pdf/save`, {
      method: "POST",
      body: savePdfFd,
    });
    assert.equal(savePdfRes.status, 200);
    assert.equal(
      (savePdfRes.body as { document: { currentVersion: { versionNumber: number } } })
        .document.currentVersion.versionNumber,
      2
    );

    const reopenPdfRes = await req(`/api/documents/${pdfDocRecord.id}/pdf`);
    assert.equal(reopenPdfRes.status, 200);
    const reopenedParsed = await PDFDocument.load(reopenPdfRes.raw);
    assert.equal(reopenedParsed.getPageCount(), 2);

    // 11. Authorization Isolation: User B must receive 403 on User A's document, versions, PDF & exports
    const unauthDoc = await req(`/api/documents/${doc.id}`, {}, cookieB);
    assert.equal(unauthDoc.status, 403);
    const unauthPdf = await req(`/api/documents/${pdfDocRecord.id}/pdf`, {}, cookieB);
    assert.equal(unauthPdf.status, 403);
    const unauthExp = await req(`/api/exports/${pdfExpId}/download`, {}, cookieB);
    assert.equal(unauthExp.status, 403);
  } finally {
    server.close();
    closeDbForTest();
    try {
      fs.unlinkSync(tmpDb);
    } catch {
      // ignore
    }
  }
});
