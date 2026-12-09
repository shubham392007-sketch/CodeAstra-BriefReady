import "dotenv/config";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { JSDOM } from "jsdom";
import { PDFDocument } from "pdf-lib";
import { getAllVisualDesignTemplates } from "../server/documents/visualTemplatesRegistry.js";
import { ProjectDocumentDataService } from "../server/services/projectDocumentDataService.js";
import { adaptProjectDocumentData } from "../server/documents/visualTemplateDataAdapter.js";
import { closeSharedChromiumBrowser, renderProjectVisualDesignHtml, renderVisualDesignPdfBuffer } from "../server/documents/visualTemplateRenderer.js";
import { createVisualDocument, getSavedVisualDocumentPdf, isVisualDesignCreationSupported, type VisualDocumentRepresentationV1 } from "../server/documents/visualDocumentService.js";

const directory = process.env.BRIEFREADY_MATRIX_OUT || "output/native-template-matrix";
mkdirSync(directory, { recursive: true });
const source = new DatabaseSync(process.env.BRIEFREADY_DB_PATH || "server/data/briefready.db", { readOnly: true });
const copy = join(mkdtempSync(join(tmpdir(), "briefready-template-matrix-")), "matrix.db");
await backup(source, copy);
source.close();
process.env.BRIEFREADY_DB_PATH = copy;
const fixture = new DatabaseSync(copy, { readOnly: true });
const project = fixture.prepare("SELECT id, owner_id, name FROM projects WHERE id = ?")
  .get(process.env.BRIEFREADY_MATRIX_PROJECT || "prj_4998effc-790") as { id: string; owner_id: string; name: string } | undefined;
fixture.close();
assert.ok(project, "Set BRIEFREADY_MATRIX_PROJECT to an existing project with a verified brief.");
const data = ProjectDocumentDataService.getProjectDocumentData(project.id, project.owner_id);
assert.ok(data && data !== "forbidden" && data.requirements.length > 0);
const adapted = adaptProjectDocumentData(data);
const designs = getAllVisualDesignTemplates().filter((design) => !process.env.BRIEFREADY_MATRIX_DESIGN || design.id === process.env.BRIEFREADY_MATRIX_DESIGN);
const report: Array<{ id: string; design: string; pages?: number; editable?: number; status: string; error?: string }> = [];
try {
  for (const design of designs) {
    const row: typeof report[number] = { id: design.id, design: design.name, status: "failed" };
    try {
      assert.ok(isVisualDesignCreationSupported(design.id), "Registry did not validate its native adapter.");
      const preview = await renderProjectVisualDesignHtml(design, adapted);
      const previewDocument = new JSDOM(preview.html);
      const text = previewDocument.window.document.body.textContent || "";
      previewDocument.window.close();
      assert.match(text, new RegExp(project.name.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&")));
      assert.doesNotMatch(text, /\{\{[A-Z_]+\}\}|Explain what is included in this deliverable|\$1000|\$2000/);
      const previewBytes = await renderVisualDesignPdfBuffer(preview.html, preview.resolvedCustomization);
      const created = await createVisualDocument({
        projectId: project.id, ownerId: project.owner_id, designId: design.id,
        title: `Native matrix: ${design.name}`,
      });
      assert.equal(created.status, "ok");
      if (created.status !== "ok") throw new Error(created.status);
      const rep = created.document.draft?.nativeJson as unknown as VisualDocumentRepresentationV1;
      assert.ok(rep.snapshot.renderedBodyHtml.includes('data-editable="true"'));
      const editable = rep.editablePages.flatMap((page) => page.elements || []).filter((element) => element.editable);
      assert.ok(editable.length > 3);
      const native = await getSavedVisualDocumentPdf(created.document.id, project.owner_id);
      assert.equal(native.status, "ok");
      if (native.status !== "ok") throw new Error(native.status);
      const pdf = await PDFDocument.load(native.buffer);
      assert.equal(pdf.getPageCount(), (await PDFDocument.load(previewBytes)).getPageCount(), "Preview/native page count mismatch");
      assert.equal(pdf.getPageCount(), rep.editablePages.length, "PDF/native page count mismatch");
      writeFileSync(join(directory, `${design.id}.pdf`), native.buffer);
      row.pages = pdf.getPageCount();
      row.editable = editable.length;
      row.status = "passed";
    } catch (error) {
      row.error = error instanceof Error ? error.message : String(error);
    }
    report.push(row);
    console.log(JSON.stringify(row));
    writeFileSync(join(directory, "results.json"), JSON.stringify(report, null, 2));
  }
} finally {
  await closeSharedChromiumBrowser();
}
assert.equal(report.filter((item) => item.status === "passed").length, designs.length);
