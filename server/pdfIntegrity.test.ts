import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import {
  editPdfImageObject,
  editPdfTextObject,
  inspectPdfPageObjects,
} from "./documents/pdfObjectEditorService.js";

const RED_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

test("PDF Editing Integrity: Repeated image xrefs, rotated pages, tables, existing annotations, and malformed PDFs", async () => {
  // 1. Multi-page PDF with repeated shared image xref on Page 0 and Page 1, plus a table-like grid and rotated Page 1
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const sharedPng = await pdf.embedPng(Buffer.from(RED_PNG_BASE64, "base64"));

  const p0 = pdf.addPage([595, 842]);
  p0.drawText("HEADER_ROW_PRESERVED", { x: 72, y: 780, size: 12, font, color: rgb(0, 0, 0) });
  p0.drawText("CELL_TARGET_REPLACE", { x: 72, y: 740, size: 12, font, color: rgb(0, 0, 0) });
  p0.drawText("CELL_NEIGHBOR_KEEP", { x: 260, y: 740, size: 12, font, color: rgb(0, 0, 0) });
  p0.drawImage(sharedPng, { x: 72, y: 500, width: 100, height: 80 });

  const p1 = pdf.addPage([595, 842]);
  p1.setRotation(degrees(90));
  p1.drawText("ROTATED_PAGE_TEXT", { x: 72, y: 740, size: 12, font, color: rgb(0, 0, 0) });
  p1.drawImage(sharedPng, { x: 72, y: 500, width: 100, height: 80 });

  let buf: Buffer = Buffer.from(await pdf.save());

  // Add a real PDF Highlight annotation on Page 0 via PyMuPDF (below the target text)
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "br-annot-seed-"));
  try {
    const inP = path.join(tmpDir, "in.pdf");
    const outP = path.join(tmpDir, "out.pdf");
    fs.writeFileSync(inP, buf);
    execFileSync("python", [
      "-c",
      `import pymupdf as fitz; d=fitz.open(r'${inP}'); d[0].add_highlight_annot(fitz.Rect(72, 200, 200, 220)); d.save(r'${outP}')`,
    ]);
    buf = fs.readFileSync(outP);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Verify repeated image xref deletion on Page 0 leaves Page 1's image intact
  const insp0 = await inspectPdfPageObjects(buf, 0);
  const insp1 = await inspectPdfPageObjects(buf, 1);
  assert.equal(insp0.imageObjects.length, 1);
  assert.equal(insp1.imageObjects.length, 1);

  buf = await editPdfImageObject(buf, {
    pageIndex: 0,
    action: "delete",
    xref: insp0.imageObjects[0].xref,
    oldBbox: insp0.imageObjects[0].bbox,
  });

  const postDel0 = await inspectPdfPageObjects(buf, 0);
  const postDel1 = await inspectPdfPageObjects(buf, 1);
  assert.equal(postDel0.imageObjects.length, 0, "Page 0 image should be deleted");
  assert.equal(postDel1.imageObjects.length, 1, "Page 1 shared image occurrence must remain intact");

  // Verify table cell replacement preserves neighbor & header
  const targetCell = insp0.textObjects.find((t) => t.text.includes("CELL_TARGET_REPLACE"));
  assert.ok(targetCell);
  const textEdited = await editPdfTextObject(buf, {
    pageIndex: 0,
    action: "replace",
    bbox: targetCell.bbox,
    newText: "CELL_UPDATED_OK",
    fontSize: 12,
    fontName: "Helvetica",
  });
  buf = textEdited.buffer;

  const postText0 = await inspectPdfPageObjects(buf, 0);
  const joined0 = postText0.textObjects.map((t) => t.text).join(" ");
  assert.ok(!joined0.includes("CELL_TARGET_REPLACE"), "Old cell text must be removed");
  assert.ok(joined0.includes("CELL_UPDATED_OK"), "Updated cell text must be present");
  assert.ok(joined0.includes("HEADER_ROW_PRESERVED"), "Header row must be preserved");
  assert.ok(joined0.includes("CELL_NEIGHBOR_KEEP"), "Neighbor cell must be preserved");

  // Verify existing highlight annotation survived text & image edits
  const tmpCheck = fs.mkdtempSync(path.join(os.tmpdir(), "br-annot-chk-"));
  try {
    const chkP = path.join(tmpCheck, "chk.pdf");
    fs.writeFileSync(chkP, buf);
    const annotCount = execFileSync("python", [
      "-c",
      `import pymupdf as fitz; d=fitz.open(r'${chkP}'); print(len(list(d[0].annots() or [])))`,
    ])
      .toString()
      .trim();
    assert.equal(Number(annotCount), 1, "Existing PDF annotation must survive edits");
  } finally {
    fs.rmSync(tmpCheck, { recursive: true, force: true });
  }

  // Verify rotated Page 1 text replacement
  const rotTarget = insp1.textObjects.find((t) => t.text.includes("ROTATED_PAGE_TEXT"));
  assert.ok(rotTarget);
  const rotEdited = await editPdfTextObject(buf, {
    pageIndex: 1,
    action: "replace",
    bbox: rotTarget.bbox,
    newText: "ROTATED_TEXT_UPDATED",
    fontSize: 12,
    fontName: "Helvetica",
  });
  const postRot1 = await inspectPdfPageObjects(rotEdited.buffer, 1);
  const joined1 = postRot1.textObjects.map((t) => t.text).join(" ");
  assert.ok(!joined1.includes("ROTATED_PAGE_TEXT"));
  assert.ok(joined1.includes("ROTATED_TEXT_UPDATED"));

  // Verify malformed PDF fails gracefully
  await assert.rejects(
    () => inspectPdfPageObjects(Buffer.from("NOT_A_PDF_BYTES"), 0),
    /valid PDF|PDF/i
  );
});
