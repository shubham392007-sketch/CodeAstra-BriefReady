import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { PDFDocument } from "pdf-lib";
import type { ContentBlock } from "./briefs/contentBlocks.js";
import type { AdaptedDocumentContent } from "./documents/visualTemplateDataAdapter.js";
import { getVisualDesignById } from "./documents/visualTemplatesRegistry.js";
import { closeSharedChromiumBrowser, renderProjectVisualDesignHtml, renderVisualDesignPdfBuffer } from "./documents/visualTemplateRenderer.js";
import { isVisualDesignCreationSupported } from "./documents/visualDocumentService.js";

test("editorial composition measures headings and preserves oversized paragraphs, lists and table rows", async () => {
  const canary = process.env.BRIEFREADY_CANARY_BROWSER === "1";
  const design = getVisualDesignById(canary ? "pack_crea_weasy_report" : "fig_project_proposal_template")!;
  for (const id of ["fig_project_proposal_template", "fig_white_paper_template", "pack_crea_weasy_report"]) {
    assert.ok(isVisualDesignCreationSupported(id), `Creation eligibility for ${id}`);
  }
  const tokens = Array.from({ length: 2300 }, (_, i) => `p${i.toString().padStart(4, "0")}`);
  const items = Array.from({ length: 120 }, (_, i) => `Listed entry ${i + 1}`);
  const requirementTokens = tokens.map((token) => token.replace("p", "r"));
  const rows = items.map((_, i) => [`Row key ${i + 1}`, `Value ${i + 1}`]);
  const heading = "A long subsection heading with precise information about implementation and delivery ".repeat(3);
  const oversized: ContentBlock[] = [
    { id: "heading", type: "heading", text: heading, level: 3 },
    { id: "paragraph", type: "paragraph", text: tokens.join(" ") },
    { id: "items", type: "numbered_list", items },
    { id: "table", type: "table", headers: ["Key", "Value"], rows },
    { id: "requirement", type: "requirement_ref", requirementRef: "REQ-901" },
  ];
  try {
    const short: ContentBlock[] = [{ id: "short-note", type: "paragraph", text: "Short project note." }];
    for (const blocks of [short, oversized]) {
      const adapted = {
        project: { name: "Composition fixture", statusLabel: "Open" },
        sections: [{ heading: "Fixture section", key: "fixture", content: "", blocks }],
        requirements: blocks === oversized ? [{
          id: "fixture-requirement", reqCode: "REQ-901", title: "Continuation requirement",
          description: requirementTokens.join(" "), classification: "confirmed", priority: "high", category: "Scope",
        }] : [],
        checklist: [], evidence: [], clarifications: [],
        arrangement: { includeCover: false },
      } as unknown as AdaptedDocumentContent;
      const { html, resolvedCustomization } = await renderProjectVisualDesignHtml(design, adapted);
      const { document } = new JSDOM(html).window;
      const pages = Array.from(document.querySelectorAll(".fig-page"));
      const objects = Array.from(document.querySelectorAll<HTMLElement>('[data-instance-id^="section-"]'));
      assert.equal(new Set(objects.map((node) => node.dataset.instanceId)).size, objects.length);
      for (const page of pages) {
        const columnBottoms = new Map<string, number>();
        for (const node of page.querySelectorAll<HTMLElement>('[data-instance-id^="section-"]')) {
          const top = Number.parseFloat(node.style.top);
          const bottom = top + Number.parseFloat(node.style.minHeight);
          assert.ok(top >= (columnBottoms.get(node.style.left) ?? (canary ? 92 : 96)) && bottom <= (canary ? 1058 : 726));
          columnBottoms.set(node.style.left, bottom);
        }
      }
      assert.doesNotMatch(document.body.textContent!, /Explain what is included|\$1000|\$2000/);
      if (blocks === oversized) {
        assert.ok(pages.length > 3);
        assert.deepEqual(document.body.textContent!.match(/p\d{4}/g), tokens);
        assert.deepEqual(document.body.textContent!.match(/r\d{4}/g), requirementTokens);
        assert.ok(objects.filter((node) => node.dataset.reqCode === "REQ-901").length > 1);
        assert.deepEqual(Array.from(document.querySelectorAll("ol li"), (node) => node.textContent), items);
        assert.deepEqual(Array.from(document.querySelectorAll("table thead + tbody tr"), (row) => Array.from(row.children, (cell) => cell.textContent)), rows);
        let nextNumber = 1;
        for (const list of document.querySelectorAll("ol")) {
          assert.equal(list.start, nextNumber);
          nextNumber += list.children.length;
        }
        const headingNode = objects.find((node) => node.textContent!.includes(heading.trim()));
        assert.ok(headingNode?.nextElementSibling?.textContent?.includes(tokens[0]));
      } else {
        assert.equal(pages.length, 1);
        assert.match(document.body.textContent!, /Short project note\./);
      }
      const pdf = await renderVisualDesignPdfBuffer(html, resolvedCustomization);
      assert.equal((await PDFDocument.load(pdf)).getPageCount(), pages.length);
      if (canary) {
        assert.match(html, /studio-sheet/);
        assert.match(html, /Fira Sans/);
        if (blocks === oversized) assert.ok(new Set(objects.map((node) => node.style.left)).size === 2);
      }
      const output = process.env.BRIEFREADY_EDITORIAL_OUT;
      if (output) {
        mkdirSync(output, { recursive: true });
        writeFileSync(join(output, blocks === oversized ? "oversized-fixture.pdf" : "short-fixture.pdf"), pdf);
      }
    }
  } finally {
    await closeSharedChromiumBrowser();
  }
});
