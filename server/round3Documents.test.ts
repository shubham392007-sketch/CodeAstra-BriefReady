import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Document as DocxDoc, Packer, Paragraph, TextRun } from "docx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { closeDbForTest } from "./db.js";
import { createApp } from "./index.js";
import { inspectPdfPageObjects } from "./documents/pdfObjectEditorService.js";
import { resetTemplateSeedFlagForTest } from "./documents/templatesRegistry.js";
import { createSupabaseTestUser } from "./testAuthHelper.js";

// 1x1 red PNG
const RED_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
// 1x1 blue PNG
const BLUE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

test("Round 3 Complete Features: Blank Doc, Duplicate, TipTap Formatting, Native Import, PDF Text/Image Editing, Extract & Split", async () => {
  const tmpDb = path.join(os.tmpdir(), `briefready-r3-test-${Date.now()}.sqlite`);
  process.env.BRIEFREADY_DB_PATH = tmpDb;
  closeDbForTest();
  resetTemplateSeedFlagForTest();

  const app = createApp();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  let tokenA = "";
  let tokenB = "";
  const cleanups: Array<() => Promise<void>> = [];

  async function req(
    urlPath: string,
    init: RequestInit = {},
    token = tokenA
  ): Promise<{ status: number; body: unknown; raw: Buffer }> {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      ...init,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.body instanceof FormData || init.body instanceof Buffer
          ? {}
          : { "Content-Type": "application/json" }),
        ...(init.headers ?? {}),
      },
    });
    const raw = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get("content-type") || "";
    const body = ct.includes("application/json") ? JSON.parse(raw.toString("utf8")) : null;
    return { status: res.status, body, raw };
  }

  try {
    const sessionA = await createSupabaseTestUser("Round3 Owner", "r3-a");
    const sessionB = await createSupabaseTestUser("Round3 Outsider", "r3-b");
    cleanups.push(sessionA.cleanup, sessionB.cleanup);
    tokenA = sessionA.token;
    tokenB = sessionB.token;

    // Create Project
    const projRes = await req("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        name: "Round 3 Verification Project",
        client_name: "Acme Corp",
        category: "Software",
        description: "Deterministic verification project",
        processing_mode: "offline",
      }),
    });
    assert.equal(projRes.status, 201);
    const projectId = (projRes.body as { project: { id: string } }).project.id;

    // 1. Create Blank Document
    const blankRes = await req(`/api/projects/${projectId}/documents/blank`, {
      method: "POST",
      body: JSON.stringify({
        title: "Blank Kickoff Notes",
        pageSize: "Letter",
        orientation: "portrait",
      }),
    });
    assert.equal(blankRes.status, 201);
    const blankDoc = (blankRes.body as { document: { id: string; title: string; editorType: string } }).document;
    assert.equal(blankDoc.title, "Blank Kickoff Notes");
    assert.equal(blankDoc.editorType, "native");

    // Save TipTap formatting (fontSize, color, lineHeight, indent)
    const draftRes = await req(`/api/documents/${blankDoc.id}/draft`, {
      method: "PUT",
      body: JSON.stringify({
        baseDraftRevision: 1,
        nativeJson: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              attrs: { lineHeight: "1.5", indent: 2 },
              content: [
                {
                  type: "text",
                  text: "Formatted Round 3 Text",
                  marks: [{ type: "textStyle", attrs: { fontSize: "18px", color: "#2563EB" } }],
                },
              ],
            },
          ],
        },
      }),
    });
    assert.equal(draftRes.status, 200);

    // 2. Duplicate Document + Auth Isolation
    const dupUnauth = await req(`/api/documents/${blankDoc.id}/duplicate`, { method: "POST", body: "{}" }, tokenB);
    assert.equal(dupUnauth.status, 403);

    const dupRes = await req(`/api/documents/${blankDoc.id}/duplicate`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    assert.equal(dupRes.status, 201);
    const dupDoc = (dupRes.body as { document: { id: string; title: string; originDocumentId: string } }).document;
    assert.equal(dupDoc.title, "Copy of Blank Kickoff Notes");
    assert.equal(dupDoc.originDocumentId, blankDoc.id);

    // Modify duplicate and confirm original is unchanged
    await req(`/api/documents/${dupDoc.id}/draft`, {
      method: "PUT",
      body: JSON.stringify({
        baseDraftRevision: 1,
        nativeJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Modified Copy" }] }] },
      }),
    });
    const origCheck = await req(`/api/documents/${blankDoc.id}`);
    const origJson = JSON.stringify((origCheck.body as { document: { draft: { nativeJson: unknown } } }).document.draft.nativeJson);
    assert.ok(origJson.includes("Formatted Round 3 Text"));
    assert.ok(!origJson.includes("Modified Copy"));

    // 3. Native Document Import (.md and .docx)
    const mdForm = new FormData();
    mdForm.append("file", new Blob(["# Imported Heading\n\n- Bullet one\n\nBody paragraph."], { type: "text/markdown" }), "notes.md");
    const mdRes = await req(`/api/projects/${projectId}/documents/import-native`, { method: "POST", body: mdForm });
    assert.equal(mdRes.status, 201);
    const mdDoc = (mdRes.body as { document: { id: string; title: string } }).document;
    assert.equal(mdDoc.title, "notes");

    const docx = new DocxDoc({
      sections: [{ children: [new Paragraph({ children: [new TextRun("Hello DOCX Import")] })] }],
    });
    const docxBuf = await Packer.toBuffer(docx);
    const docxForm = new FormData();
    docxForm.append("file", new Blob([new Uint8Array(docxBuf)], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), "spec.docx");
    const docxRes = await req(`/api/projects/${projectId}/documents/import-native`, { method: "POST", body: docxForm });
    assert.equal(docxRes.status, 201);

    // 4. External Multi-Page PDF with Text & Embedded Image
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const pngImg = await pdf.embedPng(Buffer.from(RED_PNG_BASE64, "base64"));
    const p1 = pdf.addPage([595, 842]);
    p1.drawText("ORIGINAL_CONTRACT_VALUE_1000", { x: 72, y: 760, size: 14, font, color: rgb(0, 0, 0) });
    p1.drawImage(pngImg, { x: 72, y: 550, width: 120, height: 80 });
    const p2 = pdf.addPage([595, 842]);
    p2.drawText("SECOND_PAGE_APPENDIX", { x: 72, y: 760, size: 14, font, color: rgb(0, 0, 0) });
    const pdfBytes = Buffer.from(await pdf.save());

    const pdfForm = new FormData();
    pdfForm.append("file", new Blob([pdfBytes], { type: "application/pdf" }), "external-contract.pdf");
    const importPdfRes = await req(`/api/projects/${projectId}/documents/import-pdf`, { method: "POST", body: pdfForm });
    assert.equal(importPdfRes.status, 201);
    const pdfDoc = (importPdfRes.body as { document: { id: string } }).document;

    // Capabilities check
    const capRes = await req(`/api/documents/${pdfDoc.id}/capabilities`);
    assert.equal(capRes.status, 200);
    const caps = (capRes.body as { capabilities: { canRedactPermanent: boolean; canEditExistingTextInPlace: boolean } }).capabilities;
    assert.equal(caps.canRedactPermanent, false);
    assert.equal(caps.canEditExistingTextInPlace, true);

    // Inspect Page 0 Objects
    const objRes = await req(`/api/documents/${pdfDoc.id}/pdf/objects?pageIndex=0`);
    assert.equal(objRes.status, 200);
    const insp = objRes.body as {
      textObjects: Array<{ text: string; bbox: [number, number, number, number] }>;
      imageObjects: Array<{ xref: number; bbox: [number, number, number, number] }>;
    };
    const targetTxt = insp.textObjects.find((t) => t.text.includes("ORIGINAL_CONTRACT_VALUE_1000"));
    assert.ok(targetTxt, "Expected original text object to be detected");
    assert.equal(insp.imageObjects.length, 1, "Expected 1 embedded image on page 0");

    // Edit Existing PDF Text (content-stream redaction + replacement)
    const editTextRes = await req(`/api/documents/${pdfDoc.id}/pdf/edit-text`, {
      method: "POST",
      body: JSON.stringify({
        pageIndex: 0,
        action: "replace",
        bbox: targetTxt.bbox,
        newText: "UPDATED_CONTRACT_VALUE_2500",
        fontSize: 14,
        colorHex: "#111111",
        fontName: "Helvetica",
      }),
    });
    assert.equal(editTextRes.status, 200);

    // Independently verify old text is GONE and new text is PRESENT in saved PDF bytes
    const updatedPdfBytes = await req(`/api/documents/${pdfDoc.id}/pdf`);
    assert.equal(updatedPdfBytes.status, 200);
    const postTextInsp = await inspectPdfPageObjects(updatedPdfBytes.raw, 0);
    const allText = postTextInsp.textObjects.map((t) => t.text).join(" ");
    assert.ok(!allText.includes("ORIGINAL_CONTRACT_VALUE_1000"), "Old text must be removed from PDF content stream");
    assert.ok(allText.includes("UPDATED_CONTRACT_VALUE_2500"), "New text must be extractable from PDF");

    // Edit Existing PDF Image (move/resize, then replace, then delete)
    const imgObj = insp.imageObjects[0];
    const moveImgForm = new FormData();
    moveImgForm.append("pageIndex", "0");
    moveImgForm.append("action", "move_resize");
    moveImgForm.append("xref", String(imgObj.xref));
    moveImgForm.append("oldBbox", JSON.stringify(imgObj.bbox));
    moveImgForm.append("newBbox", JSON.stringify([140, 400, 300, 500]));
    const moveImgRes = await req(`/api/documents/${pdfDoc.id}/pdf/edit-image`, {
      method: "POST",
      body: moveImgForm,
    });
    assert.equal(moveImgRes.status, 200);

    const movedBytes = await req(`/api/documents/${pdfDoc.id}/pdf`);
    const postMoveInsp = await inspectPdfPageObjects(movedBytes.raw, 0);
    assert.equal(postMoveInsp.imageObjects.length, 1);
    assert.ok(Math.abs(postMoveInsp.imageObjects[0].bbox[0] - 140) < 5);

    const repImgForm = new FormData();
    repImgForm.append("pageIndex", "0");
    repImgForm.append("action", "replace");
    repImgForm.append("xref", String(postMoveInsp.imageObjects[0].xref));
    repImgForm.append("oldBbox", JSON.stringify(postMoveInsp.imageObjects[0].bbox));
    repImgForm.append("newBbox", JSON.stringify(postMoveInsp.imageObjects[0].bbox));
    repImgForm.append("image", new Blob([Buffer.from(BLUE_PNG_BASE64, "base64")], { type: "image/png" }), "blue.png");
    const repImgRes = await req(`/api/documents/${pdfDoc.id}/pdf/edit-image`, {
      method: "POST",
      body: repImgForm,
    });
    assert.equal(repImgRes.status, 200);

    // Extract Page 2 into new PDF
    const extractRes = await req(`/api/documents/${pdfDoc.id}/pdf/extract-pages`, {
      method: "POST",
      body: JSON.stringify({ pageIndices: [1], title: "Extracted Page 2" }),
    });
    assert.equal(extractRes.status, 201);
    const extractedDoc = (extractRes.body as { document: { id: string } }).document;
    const extPdfBytes = await req(`/api/documents/${extractedDoc.id}/pdf`);
    const extLoaded = await PDFDocument.load(extPdfBytes.raw);
    assert.equal(extLoaded.getPageCount(), 1);

    // Split 2-page PDF after page 1
    const splitRes = await req(`/api/documents/${pdfDoc.id}/pdf/split`, {
      method: "POST",
      body: JSON.stringify({ splitAfterPage: 1 }),
    });
    assert.equal(splitRes.status, 201);
    const splitDocs = (splitRes.body as { documents: Array<{ id: string }> }).documents;
    assert.equal(splitDocs.length, 2);
  } finally {
    for (const fn of cleanups) {
      await fn().catch(() => {});
    }
    server.close();
    closeDbForTest();
    fs.rmSync(tmpDb, { recursive: true, force: true });
  }
});
