import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { fontAlias } from "../src/lib/fontCatalogTypes.js";
import { loadFontCatalog, standaloneFontAssets, documentWordFonts } from "../server/documents/runtimeFontCatalog.js";
import { closeSharedChromiumBrowser, renderVisualDesignPdfBuffer } from "../server/documents/visualTemplateRenderer.js";
import { getVisualDesignById } from "../server/documents/visualTemplatesRegistry.js";

const catalog = loadFontCatalog();
const examples = [
  ["EB Garamond", "Serif italic", 500, "italic", ""],
  ["Roboto", "Sans variable", 650, "normal", ""],
  ["Caveat", "Handwriting", 500, "normal", ""],
  ["Bebas Neue", "Display", 400, "normal", ""],
  ["JetBrains Mono", "Monospace", 550, "normal", ""],
  ["Recursive", "Variation settings", 620, "normal", "&quot;CASL&quot; .7"],
  ["Noto Serif Devanagari", "नमस्ते दुनिया", 500, "normal", ""],
] as const;

const body = examples.map(([name, sample, weight, style, axes]) => {
  const family = catalog.families.find((item) => item.name === name);
  assert.ok(family, name);
  return '<p style="font: ' + style + " " + weight + " 22px " + fontAlias(family, catalog.revision) +
    (axes ? "; font-variation-settings:" + axes : "") + '">' + sample + "</p>";
}).join("");
const markup = "<!doctype html><html><head><meta charset=\"utf-8\"></head><body>" + body + "</body></html>";
const output = "output/playwright/stage7";
mkdirSync(output, { recursive: true });
const design = getVisualDesignById("fig_project_proposal_template")!;
try {
  const pdf = await renderVisualDesignPdfBuffer(markup, design.defaultStyling);
  const display = catalog.families.find((item) => item.name === "Bebas Neue")!;
  const htmlAssets = await standaloneFontAssets(fontAlias(display, catalog.revision));
  assert.match(htmlAssets.css, /data:font\/ttf;base64,/);
  assert.ok([...htmlAssets.notices.values()].some((notice) => notice.includes("SIL OPEN FONT LICENSE")));
  assert.ok((await documentWordFonts(fontAlias(display, catalog.revision))).fonts.some((item) => item.name === "Bebas Neue"));
  process.env.BRIEFREADY_FONT_OFFLINE = "true";
  const offline = await renderVisualDesignPdfBuffer(markup, design.defaultStyling);
  writeFileSync(output + "/typography-matrix.pdf", pdf);
  writeFileSync(output + "/typography-matrix-offline.pdf", offline);
  console.log("Rendered seven families online and offline, and verified standalone HTML data and static Word embedding.");
} finally {
  await closeSharedChromiumBrowser();
}
