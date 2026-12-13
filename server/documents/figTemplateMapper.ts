import type { ContentBlock } from "../briefs/contentBlocks.js";
import { getTemplateCompositionAdapter, type LoadedTemplatePack } from "./templatePackLoader.js";
import {
  formatEvidenceLocationLabel,
  type AdaptedDocumentContent,
} from "./visualTemplateDataAdapter.js";
import {
  estimateTextHeightPx,
  formatClassificationLabel,
  formatPriorityLabel,
  paginatePresentationBlocks,
  renderPresentationBlocks,
  sanitizePresentationText,
  type PresentationBlock,
  type PresentationRefTracker,
} from "./presentationMapper.js";

function esc(val: string | undefined | null): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface ParsedFigPage {
  nodeId: string;
  pageName: string;
  html: string;
}

function parseFigPages(layoutHtml: string): ParsedFigPage[] {
  const pages: ParsedFigPage[] = [];
  const sectionRegex =
    /<section\b[^>]*data-fig-node-id="([^"]*)"[^>]*data-page-name="([^"]*)"[^>]*>[\s\S]*?<\/section>/gi;
  let m: RegExpExecArray | null;
  while ((m = sectionRegex.exec(layoutHtml)) !== null) {
    pages.push({
      nodeId: m[1],
      pageName: m[2],
      html: m[0],
    });
  }
  return pages;
}

function findMatchingDivEnd(html: string, openTagEndIdx: number): number {
  let depth = 1;
  let pos = openTagEndIdx;
  const tagRegex = /<\/?div\b[^>]*>/gi;
  tagRegex.lastIndex = openTagEndIdx;
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(html)) !== null) {
    if (m[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) {
        return m.index;
      }
    } else if (!m[0].endsWith("/>")) {
      depth += 1;
    }
    pos = tagRegex.lastIndex;
  }
  return pos;
}

function replaceFigNodeText(
  sectionHtml: string,
  nodeId: string,
  innerHtml: string,
  stylePatch?: Record<string, string>
): string {
  const openRegex = new RegExp(
    `<div\\b[^>]*data-fig-node-id="${nodeId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`,
    "i"
  );
  const match = openRegex.exec(sectionHtml);
  if (!match) return sectionHtml;

  let openTag = match[0];
  if (stylePatch) {
    for (const [prop, val] of Object.entries(stylePatch)) {
      const propRegex = new RegExp(`${prop}:[^;"']+`, "i");
      if (propRegex.test(openTag)) {
        openTag = openTag.replace(propRegex, `${prop}:${val}`);
      } else {
        openTag = openTag.replace(/style="([^"]*)"/i, `style="$1;${prop}:${val}"`);
      }
    }
  }

  const contentStart = match.index + match[0].length;
  const contentEnd = findMatchingDivEnd(sectionHtml, contentStart);
  return (
    sectionHtml.slice(0, match.index) +
    openTag +
    innerHtml +
    sectionHtml.slice(contentEnd)
  );
}

function computeHeadingStylePatch(
  text: string,
  baseFontSizePx: number,
  maxCharsAtBase: number
): Record<string, string> | undefined {
  const len = text.trim().length;
  if (len <= maxCharsAtBase) return undefined;
  if (len <= maxCharsAtBase * 1.8) {
    const fs = Math.max(28, Math.round(baseFontSizePx * 0.65));
    const lh = Math.round(fs * 1.12);
    return { "font-size": `${fs}.00px`, "line-height": `${lh}.00px` };
  }
  const fs = Math.max(24, Math.round(baseFontSizePx * 0.48));
  const lh = Math.round(fs * 1.15);
  return { "font-size": `${fs}.00px`, "line-height": `${lh}.00px` };
}

function splitParagraphIntoChunks(
  paragraph: string,
  maxCharsPerLine: number,
  maxLinesPerPage: number
): string[] {
  const trimmed = paragraph.trim();
  if (!trimmed) return [];
  const words = trimmed.split(/\s+/);
  const chunks: string[] = [];
  let currentWords: string[] = [];
  let currentLines = 1;
  let currentLineLen = 0;

  for (const word of words) {
    const addLen = currentLineLen === 0 ? word.length : word.length + 1;
    if (currentLineLen + addLen > maxCharsPerLine) {
      if (currentLines + 1 > maxLinesPerPage && currentWords.length > 0) {
        chunks.push(currentWords.join(" "));
        currentWords = [word];
        currentLines = 1;
        currentLineLen = word.length;
      } else {
        currentWords.push(word);
        currentLines += 1;
        currentLineLen = word.length;
      }
    } else {
      currentWords.push(word);
      currentLineLen += addLen;
    }
  }
  if (currentWords.length > 0) {
    chunks.push(currentWords.join(" "));
  }
  return chunks;
}

function estimateParagraphLines(text: string, charsPerLine: number): number {
  const lines = text.split(/\r?\n/);
  let total = 0;
  for (const line of lines) {
    const len = line.trim().length;
    total += Math.max(1, Math.ceil(len / charsPerLine));
  }
  return total;
}

export interface TextBlock {
  html: string;
  plainText: string;
  extraLines?: number;
}

export function paginateTextBlocks(
  blocks: TextBlock[],
  charsPerLine: number,
  maxLinesPerPage: number
): string[] {
  const pages: string[] = [];
  let currentHtmlParts: string[] = [];
  let usedLines = 0;

  for (const block of blocks) {
    const blockLines =
      estimateParagraphLines(block.plainText, charsPerLine) + (block.extraLines ?? 1);

    if (blockLines > maxLinesPerPage && currentHtmlParts.length === 0) {
      const chunks = splitParagraphIntoChunks(
        block.plainText,
        charsPerLine,
        Math.max(4, maxLinesPerPage - 2)
      );
      for (const chunk of chunks) {
        pages.push(`<p style="margin:0 0 8px 0;">${esc(chunk)}</p>`);
      }
      continue;
    }

    if (usedLines + blockLines > maxLinesPerPage && currentHtmlParts.length > 0) {
      pages.push(currentHtmlParts.join(""));
      currentHtmlParts = [];
      usedLines = 0;
    }

    if (blockLines > maxLinesPerPage) {
      const chunks = splitParagraphIntoChunks(
        block.plainText,
        charsPerLine,
        Math.max(4, maxLinesPerPage - 2)
      );
      for (const chunk of chunks) {
        pages.push(`<p style="margin:0 0 8px 0;">${esc(chunk)}</p>`);
      }
      continue;
    }

    currentHtmlParts.push(block.html);
    usedLines += blockLines;
  }

  if (currentHtmlParts.length > 0) {
    pages.push(currentHtmlParts.join(""));
  }

  return pages.length > 0 ? pages : [""];
}

export function estimateBlocksTotalLines(
  blocks: TextBlock[],
  charsPerLine: number
): number {
  return blocks.reduce(
    (sum, b) =>
      sum + estimateParagraphLines(b.plainText, charsPerLine) + (b.extraLines ?? 1),
    0
  );
}

interface ResolvedRefTracker {
  reqCodes: Set<string>;
  clarIds: Set<string>;
  evIds: Set<string>;
  chkIds: Set<string>;
}

export function renderSemanticBlocksToTextBlocks(
  blocks: ContentBlock[],
  adapted: AdaptedDocumentContent,
  tracker: ResolvedRefTracker
): TextBlock[] {
  const reqByCode = new Map(adapted.requirements.map((r) => [r.reqCode, r]));
  const reqById = new Map(adapted.requirements.map((r) => [r.id, r]));
  const clarById = new Map(adapted.clarifications.map((c) => [c.id, c]));
  const evById = new Map(adapted.evidence.map((e) => [e.id, e]));
  const chkById = new Map(adapted.checklist.map((c) => [c.id, c]));

  const out: TextBlock[] = [];

  for (const b of blocks) {
    switch (b.type) {
      case "paragraph": {
        if (!b.text.trim()) break;
        out.push({
          plainText: b.text,
          html: `<p style="margin:0 0 7px 0;line-height:16px;">${esc(b.text).replace(/\n/g, "<br/>")}</p>`,
          extraLines: 1,
        });
        break;
      }
      case "heading": {
        const size = b.level === 2 ? "14px" : b.level === 3 ? "12.5px" : "11.5px";
        out.push({
          plainText: b.text,
          html: `<div style="margin:8px 0 4px 0;font-size:${size};font-weight:700;color:#1F2937;">${esc(b.text)}</div>`,
          extraLines: 1,
        });
        break;
      }
      case "bullet_list": {
        if (b.items.length === 0) break;
        const plainText = b.items.map((it) => `• ${it}`).join("\n");
        const lis = b.items
          .map((it) => `<li style="margin:0 0 3px 0;">${esc(it)}</li>`)
          .join("");
        out.push({
          plainText,
          html: `<ul style="margin:0 0 7px 0;padding-left:18px;list-style-type:disc;">${lis}</ul>`,
          extraLines: 1,
        });
        break;
      }
      case "numbered_list": {
        if (b.items.length === 0) break;
        const plainText = b.items.map((it, i) => `${i + 1}. ${it}`).join("\n");
        const lis = b.items
          .map((it) => `<li style="margin:0 0 3px 0;">${esc(it)}</li>`)
          .join("");
        out.push({
          plainText,
          html: `<ol style="margin:0 0 7px 0;padding-left:18px;">${lis}</ol>`,
          extraLines: 1,
        });
        break;
      }
      case "requirement_ref": {
        const req = reqByCode.get(b.requirementRef) ?? reqById.get(b.requirementRef);
        if (!req) break;
        tracker.reqCodes.add(req.reqCode);
        const meta = `[${req.reqCode}] ${req.classification.toUpperCase()} · ${req.priority.toUpperCase()} · ${req.category}`;
        const plainText = `${meta}\n${req.title}: ${req.description}`;
        const badgeBg =
          req.classification === "confirmed"
            ? "#DCFCE7"
            : req.classification === "conflicting"
            ? "#FEE2E2"
            : "#FEF3C7";
        const badgeFg =
          req.classification === "confirmed"
            ? "#166534"
            : req.classification === "conflicting"
            ? "#991B1B"
            : "#92400E";
        out.push({
          plainText,
          html: `<div style="margin:0 0 7px 0;padding:6px 8px;border-left:3px solid #FE695A;background:#FAF8F5;">
            <div style="font-size:9.5px;font-weight:700;color:#4B5563;">
              <span style="color:#FE695A;">${esc(req.reqCode)}</span>
              <span style="margin-left:6px;padding:1px 5px;border-radius:3px;background:${badgeBg};color:${badgeFg};">${esc(req.classification.toUpperCase())}</span>
              <span style="margin-left:6px;">${esc(req.priority.toUpperCase())} · ${esc(req.category)}</span>
            </div>
            <div style="font-size:11.5px;font-weight:700;color:#111827;margin:2px 0;">${esc(req.title)}</div>
            <div style="font-size:11px;color:#2C2C2C;line-height:15px;">${esc(req.description)}</div>
          </div>`,
          extraLines: 2,
        });
        break;
      }
      case "clarification_ref": {
        const c = clarById.get(b.clarificationRef);
        if (!c) break;
        tracker.clarIds.add(c.id);
        const code = c.reqCode ? `${c.reqCode} · ` : "";
        const status = c.resolutionStatus.status.toUpperCase();
        const ans = c.clientResponse
          ? `Client Response: ${c.clientResponse}`
          : "Status: Awaiting client response";
        const plainText = `${code}${status} · ${c.question}\n${ans}`;
        out.push({
          plainText,
          html: `<div style="margin:0 0 7px 0;padding:6px 8px;border:1px solid #E5E7EB;background:#FFFFFF;">
            <div style="font-size:9.5px;font-weight:700;color:#FE695A;">${esc(code + status)} · ${esc(c.priority.toUpperCase())}</div>
            <div style="font-size:11.5px;font-weight:700;color:#111827;margin:2px 0;">${esc(c.question)}</div>
            <div style="font-size:10.5px;color:#374151;">${esc(ans)}</div>
          </div>`,
          extraLines: 2,
        });
        break;
      }
      case "evidence_ref": {
        const ev = evById.get(b.evidenceRef);
        if (!ev) break;
        tracker.evIds.add(ev.id);
        const loc = formatEvidenceLocationLabel(ev.location);
        const header = `${ev.sourceTitle} (${ev.sourceType})${loc ? ` · ${loc}` : ""}`;
        const plainText = `${header}\n"${ev.originalQuotation}"`;
        out.push({
          plainText,
          html: `<div style="margin:0 0 7px 0;padding:5px 8px;border-left:2px solid #9CA3AF;background:#F9FAFB;">
            <div style="font-size:9.5px;font-weight:700;color:#4B5563;">${esc(header)}</div>
            <div style="font-size:11px;font-style:italic;color:#1F2937;margin-top:2px;">&ldquo;${esc(ev.originalQuotation)}&rdquo;</div>
          </div>`,
          extraLines: 2,
        });
        break;
      }
      case "checklist_ref": {
        const item = chkById.get(b.checklistRef);
        if (!item) break;
        tracker.chkIds.add(item.id);
        const state = item.completed ? "[COMPLETED]" : "[PENDING]";
        const plainText = `${state} ${item.description}`;
        out.push({
          plainText,
          html: `<div style="margin:0 0 5px 0;padding-bottom:4px;border-bottom:1px solid #E5E7EB;font-size:11px;">
            <strong style="color:${item.completed ? "#15803D" : "#B45309"};">${esc(state)}</strong>
            <span style="margin-left:6px;color:#2C2C2C;">${esc(item.description)}</span>
          </div>`,
          extraLines: 1,
        });
        break;
      }
      case "key_value": {
        if (b.entries.length === 0) break;
        const plainText = b.entries.map((e) => `${e.key}: ${e.value}`).join("\n");
        const rows = b.entries
          .map(
            (e) =>
              `<tr><td style="padding:3px 6px;font-weight:700;color:#374151;width:36%;vertical-align:top;border-bottom:1px solid #E5E7EB;">${esc(e.key)}</td><td style="padding:3px 6px;color:#1F2937;border-bottom:1px solid #E5E7EB;">${esc(e.value)}</td></tr>`
          )
          .join("");
        out.push({
          plainText,
          html: `<table style="width:100%;border-collapse:collapse;margin:0 0 8px 0;font-size:11px;">${rows}</table>`,
          extraLines: 1,
        });
        break;
      }
      case "statistic": {
        if (b.items.length === 0) break;
        const plainText = b.items.map((it) => `${it.label}: ${it.value}`).join(" | ");
        const cells = b.items
          .map(
            (it) =>
              `<div style="flex:1;min-width:95px;padding:6px 8px;border:1px solid #E5E7EB;background:#FFF7F5;border-radius:4px;"><div style="font-size:16px;font-weight:700;color:#FE695A;">${esc(it.value)}</div><div style="font-size:9.5px;color:#4B5563;">${esc(it.label)}</div></div>`
          )
          .join("");
        out.push({
          plainText,
          html: `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px 0;">${cells}</div>`,
          extraLines: 2,
        });
        break;
      }
      case "unresolved_decision": {
        const plainText = `${b.title}: ${b.reason}`;
        out.push({
          plainText,
          html: `<div style="margin:0 0 6px 0;padding:5px 8px;border-left:3px solid #D97706;background:#FFFBEB;font-size:11px;">
            <strong style="color:#92400E;">${esc(b.title)}</strong>
            <div style="color:#78350F;margin-top:1px;">${esc(b.reason)}</div>
          </div>`,
          extraLines: 2,
        });
        break;
      }
      case "table": {
        if (b.headers.length === 0 && b.rows.length === 0) break;
        const plainText = [b.headers.join(" | "), ...b.rows.map((r) => r.join(" | "))].join("\n");
        const ths = b.headers
          .map(
            (h) =>
              `<th style="text-align:left;padding:4px 6px;background:#F3F4F6;border-bottom:1px solid #D1D5DB;font-size:10px;">${esc(h)}</th>`
          )
          .join("");
        const trs = b.rows
          .map(
            (r) =>
              `<tr>${r
                .map(
                  (c) =>
                    `<td style="padding:4px 6px;border-bottom:1px solid #E5E7EB;font-size:10.5px;">${esc(c)}</td>`
                )
                .join("")}</tr>`
          )
          .join("");
        out.push({
          plainText,
          html: `<table style="width:100%;border-collapse:collapse;margin:0 0 8px 0;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`,
          extraLines: 2,
        });
        break;
      }
    }
  }

  return out;
}

interface TocEntry {
  title: string;
  pageNumber: number;
}

function renderWhitePaperTemplate(
  pack: LoadedTemplatePack,
  adapted: AdaptedDocumentContent
): string {
  const parsedPages = parseFigPages(pack.layoutHtml);
  const byName = new Map<string, string>();
  for (const p of parsedPages) {
    byName.set(p.pageName, p.html);
  }

  const coverName =
    adapted.arrangement.coverVariant === "Title page 2"
      ? "Title page 2"
      : "Title page 1";
  const tocName =
    adapted.arrangement.tocVariant === "Table of contents 2"
      ? "Table of contents 2"
      : "Table of contents 1";

  const coverTemplate = byName.get(coverName) ?? byName.get("Title page 1");
  const tocTemplate = byName.get(tocName) ?? byName.get("Table of contents 1");
  const introTemplate = byName.get("Introduction");
  const quoteTemplate = byName.get("Full-page quote");
  const fullTextTemplate = byName.get("Full-page text");
  const caseStudyTemplate = byName.get("Case study");
  const finalTemplate = byName.get("Final page");

  const showRequirementIds = Boolean(adapted.arrangement.showRequirementIds);
  const renderedPages: string[] = [];
  const tocEntries: TocEntry[] = [];
  const tracker: PresentationRefTracker = {
    reqCodes: new Set(),
    clarIds: new Set(),
    evIds: new Set(),
    chkIds: new Set(),
  };

  // 1. Cover page
  if (coverTemplate) {
    let cover = coverTemplate;
    const subtitleText =
      adapted.project.clientName || adapted.project.category || "";
    if (coverName === "Title page 2") {
      cover = replaceFigNodeText(
        cover,
        "10:117",
        esc(adapted.project.name),
        computeHeadingStylePatch(adapted.project.name, 96, 18)
      );
      cover = replaceFigNodeText(cover, "10:118", esc(subtitleText));
      cover = replaceFigNodeText(cover, "10:120", esc(adapted.project.dateLabel));
    } else {
      cover = replaceFigNodeText(
        cover,
        "1:15",
        esc(adapted.project.name),
        computeHeadingStylePatch(adapted.project.name, 84, 20)
      );
      cover = replaceFigNodeText(cover, "1:16", esc(subtitleText));
      cover = replaceFigNodeText(cover, "1:17", esc(adapted.project.dateLabel));
    }
    renderedPages.push(cover);
  }

  // Reserve slot index for Table of Contents
  const tocInsertIndex = renderedPages.length;
  if (tocTemplate) {
    renderedPages.push(tocTemplate);
  }

  // Helper: render a Full-page text page with measured non-overlapping heading/subheading/body
  const computeFullTextLayout = (heading: string, subheading: string) => {
    const cleanHeading = sanitizePresentationText(heading, { showRequirementIds });
    const cleanSub = sanitizePresentationText(subheading, { showRequirementIds });
    const headingHeight = Math.max(38, estimateTextHeightPx(cleanHeading, 467, 32, 38));
    const hasSub = cleanSub.trim().length > 0;
    const subTopRel = headingHeight + 6;
    const dividerTopAbs = 64 + headingHeight + (hasSub ? 34 : 12);
    const bodyTopAbs = dividerTopAbs + 14;
    const maxBodyHeightPx = Math.max(260, 842 - 62 - bodyTopAbs);
    return {
      cleanHeading,
      cleanSub,
      headingHeight,
      hasSub,
      subTopRel,
      dividerTopAbs,
      bodyTopAbs,
      maxBodyHeightPx,
    };
  };

  const pushFullTextPage = (
    heading: string,
    subheading: string,
    bodyHtml: string,
    recordInToc: boolean
  ) => {
    if (!fullTextTemplate) return;
    const layout = computeFullTextLayout(heading, subheading);
    if (recordInToc) {
      tocEntries.push({
        title: layout.cleanHeading,
        pageNumber: renderedPages.length + 1,
      });
    }
    let page = fullTextTemplate;
    page = replaceFigNodeText(page, "7:164", esc(layout.cleanHeading), {
      "font-size": "32.00px",
      "line-height": "38.00px",
      "min-height": `${layout.headingHeight}.00px`,
    });
    if (layout.hasSub) {
      page = replaceFigNodeText(page, "7:165", esc(layout.cleanSub), {
        "font-size": "15.00px",
        "line-height": "21.00px",
        top: `${layout.subTopRel}.00px`,
        "min-height": "22.00px",
        display: "block",
      });
    } else {
      page = replaceFigNodeText(page, "7:165", "", {
        display: "none",
        "min-height": "0.00px",
        height: "0.00px",
        top: `${layout.subTopRel}.00px`,
      });
    }
    page = replaceFigNodeText(page, "7:171", bodyHtml, {
      top: `${layout.bodyTopAbs}.00px`,
      "min-height": `${layout.maxBodyHeightPx}.00px`,
    });
    page = page.replace(
      /(data-fig-node-id="16:60"[^>]*style="[^"]*top:)294\.00px/,
      `$1${layout.dividerTopAbs}.00px`
    );
    renderedPages.push(page);
  };

  const addPaginatedBlocks = (
    heading: string,
    subheading: string,
    blocks: PresentationBlock[],
    recordInToc = true
  ) => {
    const firstLayout = computeFullTextLayout(heading, subheading);
    const pageBodies = paginatePresentationBlocks(
      blocks,
      firstLayout.maxBodyHeightPx,
      467
    );
    pageBodies.forEach((bodyHtml, idx) => {
      pushFullTextPage(
        idx === 0 ? heading : `${heading} (cont.)`,
        idx === 0 ? subheading : "",
        bodyHtml,
        idx === 0 && recordInToc
      );
    });
  };

  // 2. Brief Studio sections (first section uses Introduction; remaining sections pack efficiently)
  if (adapted.sections.length > 0) {
    const firstSec = adapted.sections[0];
    const firstBlocks = renderPresentationBlocks(
      firstSec.blocks,
      adapted,
      tracker,
      { style: "editorial", containerWidthPx: 467, showRequirementIds }
    );
    const introSub =
      adapted.project.clientName || adapted.project.category || "";

    if (introTemplate) {
      tocEntries.push({
        title: sanitizePresentationText(firstSec.heading, { showRequirementIds }),
        pageNumber: renderedPages.length + 1,
      });
      const introPages = paginatePresentationBlocks(firstBlocks, 300, 467);
      let page = introTemplate;
      const cleanIntroHeading = sanitizePresentationText(firstSec.heading, {
        showRequirementIds,
      });
      page = replaceFigNodeText(
        page,
        "7:121",
        esc(cleanIntroHeading),
        computeHeadingStylePatch(cleanIntroHeading, 54, 20)
      );
      page = replaceFigNodeText(page, "7:122", esc(introSub), {
        "font-size": "20.00px",
        "line-height": "26.00px",
      });
      page = replaceFigNodeText(page, "7:123", introPages[0] ?? "");
      renderedPages.push(page);

      for (let c = 1; c < introPages.length; c++) {
        pushFullTextPage(
          `${cleanIntroHeading} (cont.)`,
          "",
          introPages[c],
          false
        );
      }
    } else {
      addPaginatedBlocks(firstSec.heading, introSub, firstBlocks, true);
    }

    // Pack remaining small/medium Brief Studio sections efficiently onto shared Full-page text pages
    const MAX_HEIGHT_PACKED_PAGE = 560;
    let packedBlocks: PresentationBlock[] = [];
    let packedHeight = 0;
    let packedFirstTitle = "";

    const flushPacked = () => {
      if (packedBlocks.length === 0) return;
      addPaginatedBlocks(packedFirstTitle, "", packedBlocks, true);
      packedBlocks = [];
      packedHeight = 0;
      packedFirstTitle = "";
    };

    for (let i = 1; i < adapted.sections.length; i++) {
      const sec = adapted.sections[i];
      const secBlocks = renderPresentationBlocks(
        sec.blocks,
        adapted,
        tracker,
        { style: "editorial", containerWidthPx: 467, showRequirementIds }
      );
      const secHeight = secBlocks.reduce((s, b) => s + b.estimatedHeightPx, 0);

      if (secHeight > 380) {
        flushPacked();
        addPaginatedBlocks(sec.heading, "", secBlocks, true);
        continue;
      }

      if (packedBlocks.length === 0) {
        packedFirstTitle = sec.heading;
        packedBlocks.push(...secBlocks);
        packedHeight = secHeight;
      } else if (packedHeight + secHeight + 36 <= MAX_HEIGHT_PACKED_PAGE) {
        const cleanSecTitle = sanitizePresentationText(sec.heading, {
          showRequirementIds,
        });
        packedBlocks.push({
          plainText: cleanSecTitle,
          html: `<div style="margin:14px 0 6px 0;padding-top:8px;border-top:1px solid #E5E7EB;font-size:14.5px;font-weight:700;color:#111827;">${esc(cleanSecTitle)}</div>`,
          estimatedHeightPx: 36,
        });
        packedBlocks.push(...secBlocks);
        packedHeight += secHeight + 36;
      } else {
        flushPacked();
        packedFirstTitle = sec.heading;
        packedBlocks.push(...secBlocks);
        packedHeight = secHeight;
      }
    }
    flushPacked();
  }

  // 3. Lead Evidence Quote page (only when evidence is enabled and non-empty)
  if (adapted.evidence.length > 0 && quoteTemplate) {
    const leadEv = adapted.evidence[0];
    const loc = formatEvidenceLocationLabel(leadEv.location);
    const attribution = loc ? `${leadEv.sourceTitle} · ${loc}` : leadEv.sourceTitle;
    const quoteText = sanitizePresentationText(leadEv.originalQuotation, {
      showRequirementIds,
    });
    const quoteStyle =
      quoteText.length > 210
        ? { "font-size": "21.00px", "line-height": "28.00px" }
        : undefined;

    tocEntries.push({
      title: "Client Evidence Highlight",
      pageNumber: renderedPages.length + 1,
    });
    let page = quoteTemplate;
    page = replaceFigNodeText(
      page,
      "7:102",
      esc(quoteText.slice(0, 480)),
      quoteStyle
    );
    page = replaceFigNodeText(page, "7:101", esc(attribution));
    renderedPages.push(page);
  }

  // 4. Structured Requirements not already rendered in Brief Studio sections
  const remainingReqs = adapted.requirements.filter(
    (r) => !tracker.reqCodes.has(r.reqCode)
  );
  if (remainingReqs.length > 0) {
    const reqBlocks: PresentationBlock[] = remainingReqs.map((r, idx) => {
      const title = sanitizePresentationText(r.title, { showRequirementIds });
      const desc = sanitizePresentationText(r.description, { showRequirementIds });
      const statusText = formatClassificationLabel(r.classification);
      const priorityText = formatPriorityLabel(r.priority);
      const categoryText = sanitizePresentationText(r.category, { showRequirementIds });
      const numLabel = String(idx + 1).padStart(2, "0");
      const meta = [
        ...(showRequirementIds ? [r.reqCode] : []),
        statusText,
        priorityText,
        ...(categoryText ? [categoryText] : []),
      ].join(" · ");
      const titleH = estimateTextHeightPx(title, 420, 12, 16);
      const descH = estimateTextHeightPx(desc, 420, 11, 16);
      return {
        plainText: `${numLabel}. ${title}\n${meta}\n${desc}`,
        reqCode: r.reqCode,
        html: `<div data-req-code="${esc(r.reqCode)}" style="display:flex;gap:10px;margin:0 0 10px 0;padding:0 0 9px 0;border-bottom:1px solid #ECEAE6;">
          <div style="width:24px;flex-shrink:0;font-size:11px;font-weight:700;color:#FE695A;padding-top:2px;">${numLabel}</div>
          <div style="flex:1;min-width:0;">
            <div style="font-size:9px;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;color:#6B7280;margin-bottom:2px;">${esc(meta)}</div>
            <div style="font-size:12px;line-height:16px;font-weight:700;color:#1F2937;margin:0 0 2px 0;">${esc(title)}</div>
            <div style="font-size:11px;line-height:16px;color:#2C2C2C;">${esc(desc)}</div>
          </div>
        </div>`,
        estimatedHeightPx: 20 + titleH + descH + 14,
      };
    });
    addPaginatedBlocks(
      "Requirements",
      `${remainingReqs.length} Project Specifications`,
      reqBlocks,
      true
    );
  }

  // 5. Clarifications not already rendered in Brief Studio sections
  const remainingClars = adapted.clarifications.filter(
    (c) => !tracker.clarIds.has(c.id)
  );
  if (remainingClars.length > 0) {
    const clarBlocks: PresentationBlock[] = remainingClars.map((c) => {
      const statusText = formatClassificationLabel(c.resolutionStatus.status);
      const priorityText = formatPriorityLabel(c.priority);
      const question = sanitizePresentationText(c.question, { showRequirementIds });
      const ans = c.clientResponse
        ? sanitizePresentationText(c.clientResponse, { showRequirementIds })
        : "Awaiting client confirmation";
      const meta = [
        ...(showRequirementIds && c.reqCode ? [c.reqCode] : []),
        statusText,
        priorityText,
      ].join(" · ");
      const qH = estimateTextHeightPx(question, 445, 11.5, 16);
      const aH = estimateTextHeightPx(ans, 445, 11, 15.5);
      return {
        plainText: `${meta}\n${question}\n${ans}`,
        html: `<div style="margin:0 0 10px 0;padding:2px 0 6px 10px;border-left:2px solid #FE695A;">
          <div style="font-size:9px;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;color:#6B7280;">${esc(meta)}</div>
          <div style="font-size:11.5px;line-height:16px;font-weight:700;color:#1F2937;margin:2px 0;">${esc(question)}</div>
          <div style="font-size:11px;line-height:15.5px;color:#374151;">${
            c.clientResponse
              ? `<strong>Client Response: </strong>${esc(ans)}`
              : esc(ans)
          }</div>
        </div>`,
        estimatedHeightPx: 18 + qH + aH + 14,
      };
    });
    addPaginatedBlocks(
      "Clarifications",
      `${remainingClars.length} Clarification Items`,
      clarBlocks,
      true
    );
  }

  // 6. Actionable Checklist
  const remainingChk = adapted.checklist.filter((c) => !tracker.chkIds.has(c.id));
  if (remainingChk.length > 0) {
    const chkBlocks: PresentationBlock[] = remainingChk.map((item) => {
      const mark = item.completed ? "✓" : "○";
      const stateLabel = item.completed ? "Completed" : "Pending";
      const ref =
        showRequirementIds && item.associatedReqCode
          ? ` · ${item.associatedReqCode}`
          : "";
      const desc = sanitizePresentationText(item.description, { showRequirementIds });
      const descH = estimateTextHeightPx(desc, 445, 11, 16);
      return {
        plainText: `${mark} ${stateLabel} (${formatPriorityLabel(item.priority)}${ref}) ${desc}`,
        html: `<div style="display:flex;gap:8px;margin:0 0 8px 0;padding-bottom:6px;border-bottom:1px solid #ECEAE6;">
          <span style="font-size:12px;font-weight:700;color:${item.completed ? "#15803D" : "#FE695A"};width:14px;flex-shrink:0;">${mark}</span>
          <div style="flex:1;min-width:0;">
            <div style="font-size:9px;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;color:#6B7280;">${esc(stateLabel)} · ${esc(formatPriorityLabel(item.priority))}${esc(ref)}</div>
            <div style="font-size:11px;line-height:16px;color:#2C2C2C;margin-top:2px;">${esc(desc)}</div>
          </div>
        </div>`,
        estimatedHeightPx: 18 + descH + 10,
      };
    });
    addPaginatedBlocks(
      "Action Checklist",
      `${remainingChk.length} Actionable Items`,
      chkBlocks,
      true
    );
  }

  // 7. Evidence & Source References not already rendered
  const remainingEv = adapted.evidence.filter((e) => !tracker.evIds.has(e.id));
  if (remainingEv.length > 0) {
    const evBlocks: PresentationBlock[] = remainingEv.map((ev) => {
      const loc = formatEvidenceLocationLabel(ev.location);
      const header = `${ev.sourceTitle} (${ev.sourceType})${loc ? ` · ${loc}` : ""}`;
      const quote = sanitizePresentationText(ev.originalQuotation, {
        showRequirementIds,
      });
      const qH = estimateTextHeightPx(quote, 445, 11, 16);
      return {
        plainText: `“${quote}” — ${header}`,
        html: `<blockquote style="margin:0 0 10px 0;padding:2px 0 2px 12px;border-left:2px solid #FE695A;">
          <div style="font-size:11px;line-height:16px;font-style:italic;color:#1F2937;">&ldquo;${esc(quote)}&rdquo;</div>
          <div style="font-size:9.5px;color:#6B7280;margin-top:3px;">&mdash; ${esc(header)}</div>
        </blockquote>`,
        estimatedHeightPx: qH + 24,
      };
    });
    addPaginatedBlocks(
      "Source Evidence",
      `${remainingEv.length} Verified Quotations`,
      evBlocks,
      true
    );
  }

  // 8. Statistics / Case Study page (only when enabled and real counts exist)
  const stats = adapted.statistics;
  const hasRealStats =
    stats !== null &&
    (stats.requirements.total > 0 ||
      stats.clarifications.total > 0 ||
      stats.checklist.total > 0);
  if (hasRealStats && stats && caseStudyTemplate) {
    tocEntries.push({
      title: "Project Statistics",
      pageNumber: renderedPages.length + 1,
    });
    let page = caseStudyTemplate;
    page = replaceFigNodeText(page, "13:220", "PROJECT METRICS");
    const leadSummary =
      adapted.executiveSummary ||
      adapted.project.description ||
      `${adapted.project.name} — deterministic project summary`;
    page = replaceFigNodeText(page, "13:212", esc(leadSummary.slice(0, 180)));
    const quoteSnippet = adapted.evidence[0]
      ? `&ldquo;${esc(adapted.evidence[0].originalQuotation.slice(0, 160))}&rdquo; <br/>- ${esc(adapted.evidence[0].sourceTitle)}`
      : `${esc(adapted.project.name)} · ${esc(adapted.project.statusLabel)}`;
    page = replaceFigNodeText(page, "13:213", quoteSnippet);
    page = replaceFigNodeText(page, "13:214", "REQUIREMENTS");
    page = replaceFigNodeText(
      page,
      "13:215",
      esc(
        `${stats.requirements.total} total requirements (${stats.requirements.confirmed} confirmed, ${stats.requirements.unclear} unclear, ${stats.requirements.missing} missing, ${stats.requirements.conflicting} conflicting).`
      )
    );
    page = replaceFigNodeText(page, "13:216", "CLARIFICATIONS & CHECKLIST");
    page = replaceFigNodeText(
      page,
      "13:217",
      esc(
        `${stats.clarifications.open} open and ${stats.clarifications.resolved} resolved clarifications; ${stats.checklist.completed} of ${stats.checklist.total} checklist items completed.`
      )
    );

    const kpiHtml = (value: string, label: string) =>
      `<span style="font-family:'Roboto',sans-serif;font-weight:600;font-size:64.00px">${esc(value)}<br/></span>` +
      `<span style="font-family:'Roboto',sans-serif;font-weight:400;font-size:12.00px">${esc(label)}</span>`;

    page = replaceFigNodeText(
      page,
      "15:114",
      kpiHtml(
        String(stats.requirements.total),
        `Requirements (${stats.requirements.confirmed} confirmed)`
      )
    );
    page = replaceFigNodeText(
      page,
      "13:219",
      kpiHtml(
        String(stats.clarifications.total),
        `Clarifications (${stats.clarifications.resolved} resolved)`
      )
    );
    page = replaceFigNodeText(
      page,
      "15:22",
      kpiHtml(
        `${Math.round(stats.checklist.completionRatePercent)}%`,
        `Checklist (${stats.checklist.completed}/${stats.checklist.total} done)`
      )
    );
    renderedPages.push(page);
  }

  // 9. Final closing page
  if (finalTemplate) {
    let page = finalTemplate;
    page = replaceFigNodeText(page, "15:129", esc(adapted.project.name));
    const closingBody =
      adapted.project.description ||
      (adapted.project.clientName
        ? `Prepared for ${adapted.project.clientName} · Status: ${adapted.project.statusLabel}`
        : `Status: ${adapted.project.statusLabel}`);
    page = replaceFigNodeText(page, "15:128", esc(closingBody.slice(0, 260)));
    renderedPages.push(page);
  }

  // 10. Populate Table of Contents with actual page numbers
  if (tocTemplate) {
    let tocPage = renderedPages[tocInsertIndex];
    const tocSlots =
      tocName === "Table of contents 2"
        ? [
            ["15:383", "15:382"],
            ["15:381", "15:380"],
            ["15:379", "15:378"],
            ["15:377", "15:376"],
            ["15:375", "15:374"],
            ["15:373", "15:372"],
          ]
        : [
            ["6:32", "6:31"],
            ["6:30", "6:29"],
            ["6:28", "6:27"],
            ["6:26", "6:25"],
            ["6:24", "6:23"],
            ["6:22", "6:21"],
          ];
    tocSlots.forEach(([labelId, numId], i) => {
      const entry = tocEntries[i];
      if (entry) {
        tocPage = replaceFigNodeText(tocPage, labelId, esc(entry.title));
        tocPage = replaceFigNodeText(tocPage, numId, String(entry.pageNumber));
      } else {
        tocPage = replaceFigNodeText(tocPage, labelId, "");
        tocPage = replaceFigNodeText(tocPage, numId, "");
      }
    });
    renderedPages[tocInsertIndex] = tocPage;
  }

  // 11. Update footer page numbers on every page
  return renderedPages
    .map((pageHtml, idx) =>
      replaceFigNodeText(pageHtml, "5:128", String(idx + 1), {
        left: "277.00px",
        width: "41.00px",
      })
    )
    .join("\n");
}

function replaceFigNodeTextBySuffix(
  sectionHtml: string,
  suffix: string,
  innerHtml: string,
  stylePatch?: Record<string, string>
): string {
  const escaped = suffix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const openRegex = new RegExp(
    `<div\\b[^>]*data-fig-node-id="[^"]*${escaped}"[^>]*>`,
    "i"
  );
  const match = openRegex.exec(sectionHtml);
  if (!match) return sectionHtml;

  let openTag = match[0];
  if (stylePatch) {
    for (const [prop, val] of Object.entries(stylePatch)) {
      const propRegex = new RegExp(`${prop}:[^;"']+`, "i");
      if (propRegex.test(openTag)) {
        openTag = openTag.replace(propRegex, `${prop}:${val}`);
      } else {
        openTag = openTag.replace(/style="([^"]*)"/i, `style="$1;${prop}:${val}"`);
      }
    }
  }

  const contentStart = match.index + match[0].length;
  const contentEnd = findMatchingDivEnd(sectionHtml, contentStart);
  return (
    sectionHtml.slice(0, match.index) +
    openTag +
    innerHtml +
    sectionHtml.slice(contentEnd)
  );
}

interface ProposalSectionSlot {
  label: string;
  bodyHtml: string;
  lineCount: number;
}

function renderProjectProposalTemplate(
  pack: LoadedTemplatePack,
  adapted: AdaptedDocumentContent
): string {
  const parsedPages = parseFigPages(pack.layoutHtml);
  const byName = new Map<string, string>();
  for (const p of parsedPages) {
    byName.set(p.pageName, p.html);
  }

  const coverTemplate = byName.get("Cover");
  const introTemplate = byName.get("Introduction");
  const aboutTemplate = byName.get("Page/About");
  const approachTemplate = byName.get("My Approach");
  const deliverablesTemplate = byName.get("Deliverables");
  const signOffTemplate = byName.get("Sign off");
  const backTemplate = byName.get("Back");

  const showRequirementIds = Boolean(adapted.arrangement.showRequirementIds);
  const tracker: PresentationRefTracker = {
    reqCodes: new Set(),
    clarIds: new Set(),
    evIds: new Set(),
    chkIds: new Set(),
  };

  // Build ordered ProposalSectionSlots from user-selected sections & project data
  const slotQueue: ProposalSectionSlot[] = [];

  for (const sec of adapted.sections) {
    const blocks = renderPresentationBlocks(sec.blocks, adapted, tracker, {
      style: "proposal",
      containerWidthPx: 356,
      showRequirementIds,
    });
    if (blocks.length === 0) continue;
    const totalHeight = blocks.reduce((s, b) => s + b.estimatedHeightPx, 0);
    if (totalHeight <= 350) {
      slotQueue.push({
        label: sanitizePresentationText(sec.heading, { showRequirementIds }),
        bodyHtml: blocks.map((b) => b.html).join(""),
        lineCount: Math.max(2, Math.ceil(totalHeight / 16)),
      });
    } else {
      const chunks = paginatePresentationBlocks(blocks, 350, 356);
      const cleanHeading = sanitizePresentationText(sec.heading, {
        showRequirementIds,
      });
      chunks.forEach((chunkHtml, idx) => {
        const plainLen = chunkHtml.replace(/<[^>]+>/g, " ").trim().length;
        slotQueue.push({
          label: idx === 0 ? cleanHeading : `${cleanHeading} (cont.)`,
          bodyHtml: chunkHtml,
          lineCount: Math.max(4, Math.min(24, Math.ceil(plainLen / 54) + 2)),
        });
      });
    }
  }

  const remainingReqs = adapted.requirements.filter(
    (r) => !tracker.reqCodes.has(r.reqCode)
  );
  if (remainingReqs.length > 0) {
    for (let i = 0; i < remainingReqs.length; i += 2) {
      const slice = remainingReqs.slice(i, i + 2);
      const html = slice
        .map((r) => {
          const title = sanitizePresentationText(r.title, { showRequirementIds });
          const desc = sanitizePresentationText(r.description, {
            showRequirementIds,
          });
          const status = formatClassificationLabel(r.classification);
          const priority = formatPriorityLabel(r.priority);
          const meta = [
            ...(showRequirementIds ? [r.reqCode] : []),
            status,
            priority,
          ].join(" · ");
          return `<div data-req-code="${esc(r.reqCode)}" style="margin:0 0 8px 0;padding-bottom:6px;border-bottom:1px solid #E2E8F0;"><div style="font-size:9px;font-weight:600;color:#0B66FF;text-transform:uppercase;letter-spacing:0.04em;">${esc(meta)}</div><div style="font-size:11.5px;font-weight:600;color:#161E24;margin:1px 0;">${esc(title)}</div><div style="font-size:10.5px;line-height:14.5px;color:#334155;">${esc(desc)}</div></div>`;
        })
        .join("");
      const approxLines = slice.reduce(
        (s, r) => s + Math.ceil((r.title.length + r.description.length) / 54) + 3,
        0
      );
      slotQueue.push({
        label: i === 0 ? "Requirements" : "Requirements (cont.)",
        bodyHtml: html,
        lineCount: Math.min(16, Math.max(4, approxLines)),
      });
    }
  }

  const remainingClars = adapted.clarifications.filter(
    (c) => !tracker.clarIds.has(c.id)
  );
  if (remainingClars.length > 0) {
    for (let i = 0; i < remainingClars.length; i += 2) {
      const slice = remainingClars.slice(i, i + 2);
      const html = slice
        .map((c) => {
          const q = sanitizePresentationText(c.question, { showRequirementIds });
          const ans = c.clientResponse
            ? sanitizePresentationText(c.clientResponse, { showRequirementIds })
            : "";
          const st = formatClassificationLabel(c.resolutionStatus.status);
          return `<div style="margin:0 0 8px 0;padding-left:8px;border-left:2px solid #0B66FF;"><div style="font-size:11px;font-weight:600;color:#161E24;">${esc(q)}</div><div style="font-size:9.5px;color:#64748B;">${esc(st)}</div>${ans ? `<div style="font-size:10.5px;color:#334155;margin-top:2px;">${esc(ans)}</div>` : ""}</div>`;
        })
        .join("");
      slotQueue.push({
        label: i === 0 ? "Clarifications" : "Clarifications (cont.)",
        bodyHtml: html,
        lineCount: Math.min(16, Math.max(3, slice.length * 4)),
      });
    }
  }

  const remainingEv = adapted.evidence.filter((e) => !tracker.evIds.has(e.id));
  if (remainingEv.length > 0) {
    for (let i = 0; i < remainingEv.length; i += 2) {
      const slice = remainingEv.slice(i, i + 2);
      const html = slice
        .map((e) => {
          const q = sanitizePresentationText(e.originalQuotation, {
            showRequirementIds,
          });
          return `<div style="margin:0 0 8px 0;padding-left:8px;border-left:2px solid #CBD5E1;"><div style="font-size:10.5px;font-style:italic;color:#161E24;">&ldquo;${esc(q)}&rdquo;</div><div style="font-size:9.5px;color:#64748B;margin-top:2px;">&mdash; ${esc(e.sourceTitle)} (${esc(formatEvidenceLocationLabel(e.location) || e.sourceType)})</div></div>`;
        })
        .join("");
      slotQueue.push({
        label: i === 0 ? "Source Evidence" : "Source Evidence (cont.)",
        bodyHtml: html,
        lineCount: Math.min(16, Math.max(3, slice.length * 4)),
      });
    }
  }

  const remainingChk = adapted.checklist.filter((c) => !tracker.chkIds.has(c.id));
  if (remainingChk.length > 0) {
    for (let i = 0; i < remainingChk.length; i += 5) {
      const slice = remainingChk.slice(i, i + 5);
      const html = `<ul style="margin:0;padding-left:14px;list-style-type:none;">${slice
        .map((c) => {
          const mark = c.completed ? "✓" : "○";
          const desc = sanitizePresentationText((c as { title?: string }).title || c.description, {
            showRequirementIds,
          });
          return `<li style="margin:0 0 4px 0;font-size:10.5px;color:#334155;"><span style="color:${c.completed ? "#15803D" : "#0B66FF"};font-weight:700;margin-right:5px;">${mark}</span>${esc(desc)}</li>`;
        })
        .join("")}</ul>`;
      slotQueue.push({
        label: i === 0 ? "Checklist" : "Checklist (cont.)",
        bodyHtml: html,
        lineCount: Math.min(14, slice.length * 2 + 1),
      });
    }
  }

  const renderedPages: string[] = [];

  // 1. Cover page
  if (coverTemplate && adapted.arrangement.includeCover !== false) {
    let cover = coverTemplate;
    cover = replaceFigNodeText(cover, "4:619", "");
    cover = replaceFigNodeText(
      cover,
      "4:620",
      esc(adapted.project.name),
      computeHeadingStylePatch(adapted.project.name, 48, 22)
    );
    cover = replaceFigNodeText(
      cover,
      "4:621",
      esc(adapted.project.clientName || adapted.project.category || "")
    );
    cover = replaceFigNodeText(cover, "4:623", esc(adapted.project.statusLabel || "Project Brief"));
    cover = replaceFigNodeText(cover, "4:624", esc(adapted.project.dateLabel || ""));
    renderedPages.push(cover);
  }

  // Helper to pop slots fitting a page budget (~20 lines + 36px gaps)
  const popPageSlots = (maxSlots: number, maxLinesBudget: number): ProposalSectionSlot[] => {
    const picked: ProposalSectionSlot[] = [];
    let lines = 0;
    while (slotQueue.length > 0 && picked.length < maxSlots) {
      const next = slotQueue[0];
      if (picked.length > 0 && lines + next.lineCount + 3 > maxLinesBudget) {
        break;
      }
      slotQueue.shift();
      picked.push(next);
      lines += next.lineCount + 3;
    }
    return picked;
  };

  // 2. Introduction (3-slot page)
  if (introTemplate && slotQueue.length > 0) {
    const picked = popPageSlots(3, 21);
    let page = introTemplate;
    const introHeading = picked[0]?.label || "Overview";
    page = replaceFigNodeTextBySuffix(
      page,
      "/4:132",
      esc(introHeading),
      computeHeadingStylePatch(introHeading, 32, 22)
    );
    const slotIds = ["4:558/4:470/4:477", "4:558/4:470/4:478", "4:558/4:470/4:479"];
    // Fallback suffix matching for 4:477, 4:478, 4:479
    const slotInstIds = ["4:477", "4:478", "4:479"];
    slotInstIds.forEach((instId, idx) => {
      const item = picked[idx];
      if (item) {
        page = replaceFigNodeTextBySuffix(page, `/${instId}/4:114`, esc(item.label));
        page = replaceFigNodeTextBySuffix(page, `/${instId}/4:115`, item.bodyHtml);
      } else {
        page = replaceFigNodeTextBySuffix(page, `/${instId}/4:114`, "");
        page = replaceFigNodeTextBySuffix(page, `/${instId}/4:115`, "");
      }
    });
    void slotIds;
    renderedPages.push(page);
  }

  // 3. About / Project Context page (if description or statistics exist)
  if (
    aboutTemplate &&
    (adapted.project.description ||
      (adapted.statistics?.requirements?.total ?? 0) > 0 ||
      (adapted.statistics?.evidenceCount ?? 0) > 0)
  ) {
    let page = aboutTemplate.replace(
      /(<div\b[^>]*data-fig-node-id="[^"]*\/4:796"[^>]*style="[^"]*)background:url\([^)]*\)[^;"]*;/i,
      "$1"
    );
    page = replaceFigNodeTextBySuffix(
      page,
      "/4:795",
      esc(adapted.project.category || "Project Context"),
      computeHeadingStylePatch(adapted.project.category || "Project Context", 32, 18)
    );
    const lead =
      adapted.project.description ||
      `${adapted.project.name} (${adapted.project.statusLabel})`;
    page = replaceFigNodeTextBySuffix(
      page,
      "/4:797",
      esc(lead.slice(0, 140))
    );
    const statsParts: string[] = [];
    if ((adapted.statistics?.requirements?.total ?? 0) > 0) {
      statsParts.push(
        `Requirements: ${adapted.statistics!.requirements.total} total (${adapted.statistics!.requirements.approved} approved)`
      );
    }
    if ((adapted.statistics?.clarifications?.open ?? 0) > 0) {
      statsParts.push(`Open clarifications: ${adapted.statistics!.clarifications.open}`);
    }
    if ((adapted.statistics?.evidenceCount ?? 0) > 0) {
      statsParts.push(`Supporting evidence items: ${adapted.statistics!.evidenceCount}`);
    }
    if ((adapted.statistics?.checklist?.total ?? 0) > 0) {
      statsParts.push(
        `Checklist progress: ${adapted.statistics!.checklist.completed}/${adapted.statistics!.checklist.total}`
      );
    }
    page = replaceFigNodeTextBySuffix(
      page,
      "/4:798",
      statsParts.length > 0
        ? statsParts.map((s) => `<div>${esc(s)}</div>`).join("")
        : esc(adapted.project.statusLabel)
    );
    renderedPages.push(page);
  }

  // 4. My Approach (4-slot page) + Continuation pages for all remaining slots
  let contCounter = 0;
  while (approachTemplate && slotQueue.length > 0) {
    const picked = popPageSlots(4, 28);
    if (picked.length === 0) break;
    let page = approachTemplate;
    if (contCounter > 0) {
      page = page.replace(
        'data-fig-node-id="4:821"',
        `data-fig-node-id="4:821-cont-${contCounter}"`
      );
    }
    const pageTitle =
      contCounter === 0
        ? picked[0]?.label || "Project Details"
        : `${picked[0]?.label || "Project Details"}`;
    page = replaceFigNodeTextBySuffix(
      page,
      "/4:132",
      esc(pageTitle),
      computeHeadingStylePatch(pageTitle, 32, 22)
    );
    const slotInstIds = ["4:173", "4:195", "4:198", "4:201"];
    slotInstIds.forEach((instId, idx) => {
      const item = picked[idx];
      if (item) {
        page = replaceFigNodeTextBySuffix(page, `/${instId}/4:114`, esc(item.label));
        page = replaceFigNodeTextBySuffix(page, `/${instId}/4:115`, item.bodyHtml);
      } else {
        page = replaceFigNodeTextBySuffix(page, `/${instId}/4:114`, "");
        page = replaceFigNodeTextBySuffix(page, `/${instId}/4:115`, "");
      }
    });
    renderedPages.push(page);
    contCounter += 1;
  }

  // 5. Deliverables table page(s) mapped from structured table blocks or adapted.requirements
  if (deliverablesTemplate) {
    const rowInstIds = ["4:1390", "4:1392", "4:1394", "4:1396"];
    const tableBlocks: Array<{ title: string; headers: string[]; rows: string[][] }> = [];
    for (const sec of adapted.sections) {
      for (const blk of sec.blocks) {
        if (blk.type === "table" && blk.rows.length > 0) {
          tableBlocks.push({
            title: sec.heading,
            headers: blk.headers || [],
            rows: blk.rows.map((r) => r.map((cell) => String(cell ?? ""))),
          });
        }
      }
    }
    if (tableBlocks.length > 0) {
      const tbl = tableBlocks[0];
      const rowsPerPage = rowInstIds.length;
      for (let start = 0, pageIdx = 0; start < Math.max(1, tbl.rows.length); start += rowsPerPage, pageIdx++) {
        let page = deliverablesTemplate;
        if (pageIdx > 0) {
          page = page.replace(
            'data-fig-node-id="4:1618"',
            `data-fig-node-id="4:1618-cont-${pageIdx}"`
          );
        }
        const heading = pageIdx === 0 ? tbl.title : `${tbl.title} (cont.)`;
        page = replaceFigNodeTextBySuffix(
          page,
          "/4:1383",
          esc(heading),
          computeHeadingStylePatch(heading, 32, 16)
        );
        page = replaceFigNodeTextBySuffix(page, "/4:1387", esc(tbl.headers[0] || "Item"));
        page = replaceFigNodeTextBySuffix(page, "/4:1388", esc(tbl.headers[1] || ""));
        page = replaceFigNodeTextBySuffix(page, "/4:1389", esc(tbl.headers[2] || ""));
        const slice = tbl.rows.slice(start, start + rowsPerPage);
        rowInstIds.forEach((rowId, idx) => {
          const row = slice[idx];
          if (row) {
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1272`, esc((row[0] || "").slice(0, 64)));
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1273`, esc((row[1] || "").slice(0, 48)));
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1274`, esc(row[2] || ""));
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1275`, esc(row[3] || ""));
          } else {
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1272`, "");
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1273`, "");
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1274`, "");
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1275`, "");
          }
        });
        page = replaceFigNodeTextBySuffix(page, "/4:1400", "TOTAL");
        page = replaceFigNodeTextBySuffix(page, "/4:1401", `${tbl.rows.length} ROWS`);
        page = replaceFigNodeTextBySuffix(page, "/4:1402", esc(adapted.project.statusLabel));
        renderedPages.push(page);
        if (tbl.rows.length === 0) break;
      }
    } else if (adapted.requirements.length > 0) {
      const reqs = adapted.requirements;
      const rowsPerPage = rowInstIds.length;
      for (let start = 0, pageIdx = 0; start < reqs.length; start += rowsPerPage, pageIdx++) {
        let page = deliverablesTemplate;
        if (pageIdx > 0) {
          page = page.replace(
            'data-fig-node-id="4:1618"',
            `data-fig-node-id="4:1618-cont-${pageIdx}"`
          );
        }
        const heading = pageIdx === 0 ? "Requirements Matrix" : "Requirements Matrix (cont.)";
        page = replaceFigNodeTextBySuffix(
          page,
          "/4:1383",
          esc(heading),
          computeHeadingStylePatch(heading, 32, 18)
        );
        page = replaceFigNodeTextBySuffix(page, "/4:1387", "Requirement");
        page = replaceFigNodeTextBySuffix(page, "/4:1388", "Status");
        page = replaceFigNodeTextBySuffix(page, "/4:1389", "Priority");
        const slice = reqs.slice(start, start + rowsPerPage);
        rowInstIds.forEach((rowId, idx) => {
          const r = slice[idx];
          if (r) {
            const cleanTitle = sanitizePresentationText(r.title, { showRequirementIds });
            const cleanDesc = sanitizePresentationText(r.description, { showRequirementIds });
            const reqTitle = showRequirementIds ? `${r.reqCode} · ${cleanTitle}` : cleanTitle;
            page = replaceFigNodeTextBySuffix(
              page,
              `/${rowId}/4:1272`,
              esc(reqTitle.slice(0, 72))
            );
            page = replaceFigNodeTextBySuffix(
              page,
              `/${rowId}/4:1273`,
              esc(cleanDesc.slice(0, 105))
            );
            page = replaceFigNodeTextBySuffix(
              page,
              `/${rowId}/4:1274`,
              esc(formatClassificationLabel(r.classification))
            );
            page = replaceFigNodeTextBySuffix(
              page,
              `/${rowId}/4:1275`,
              esc(formatPriorityLabel(r.priority))
            );
          } else {
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1272`, "");
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1273`, "");
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1274`, "");
            page = replaceFigNodeTextBySuffix(page, `/${rowId}/4:1275`, "");
          }
        });
        page = replaceFigNodeTextBySuffix(page, "/4:1400", "TOTAL");
        page = replaceFigNodeTextBySuffix(
          page,
          "/4:1401",
          `${reqs.length} REQS`
        );
        page = replaceFigNodeTextBySuffix(
          page,
          "/4:1402",
          `${adapted.statistics?.requirements?.approved ?? reqs.length} APPROVED`
        );
        renderedPages.push(page);
      }
    }
  }

  // 6. Sign-off page
  if (signOffTemplate) {
    let page = signOffTemplate;
    page = replaceFigNodeTextBySuffix(page, "/4:1069", "Project Sign-Off");
    page = replaceFigNodeTextBySuffix(
      page,
      "/4:1071",
      esc(
        adapted.project.clientName
          ? `Prepared for ${adapted.project.clientName} based on authoritative project records for ${adapted.project.name}.`
          : `Prepared from authoritative project records for ${adapted.project.name}.`
      )
    );
    page = replaceFigNodeTextBySuffix(page, "/4:1076", esc(adapted.project.name));
    page = replaceFigNodeTextBySuffix(page, "/4:1077", "(Project)");
    page = replaceFigNodeTextBySuffix(
      page,
      "/4:1078",
      esc(adapted.project.dateLabel || "Date")
    );
    page = replaceFigNodeTextBySuffix(
      page,
      "/4:1083",
      esc(adapted.project.clientName || "Stakeholder")
    );
    page = replaceFigNodeTextBySuffix(page, "/4:1084", "");
    page = replaceFigNodeTextBySuffix(page, "/4:1085", "(Reviewer)");
    page = replaceFigNodeTextBySuffix(page, "/4:1086", "Date");
    renderedPages.push(page);
  }

  // 7. Back cover page
  if (backTemplate) {
    let page = backTemplate;
    page = replaceFigNodeText(
      page,
      "4:907",
      esc(adapted.project.name),
      computeHeadingStylePatch(adapted.project.name, 48, 20)
    );
    page = replaceFigNodeText(
      page,
      "4:910",
      esc(adapted.project.clientName || adapted.project.statusLabel)
    );
    page = replaceFigNodeText(page, "4:911", esc(adapted.project.dateLabel || ""));
    renderedPages.push(page);
  }

  // 8. Update running header/footer and two-digit page numbers on all pages
  const clientOrStatus = adapted.project.clientName || adapted.project.statusLabel;
  return renderedPages
    .map((pageHtml, idx) => {
      let p = pageHtml;
      p = replaceFigNodeTextBySuffix(p, "/4:32", esc(adapted.project.name));
      p = replaceFigNodeTextBySuffix(p, "/4:33", esc(clientOrStatus));
      p = replaceFigNodeTextBySuffix(p, "/4:34", String(idx + 1).padStart(2, "0"));
      p = replaceFigNodeTextBySuffix(p, "/4:63", esc(adapted.project.name));
      p = replaceFigNodeTextBySuffix(p, "/4:64", "");
      return p;
    })
    .join("\n");
}

export function renderFigPackWithProjectData(
  pack: LoadedTemplatePack,
  adapted: AdaptedDocumentContent
): string {
  const adapter = getTemplateCompositionAdapter(pack);
  if (adapter === "fig-white-paper") {
    return renderWhitePaperTemplate(pack, adapted);
  }
  if (adapter === "fig-proposal") {
    return renderProjectProposalTemplate(pack, adapted);
  }
  let html = pack.layoutHtml;
  html = replaceFigNodeText(html, "1:15", esc(adapted.project.name));
  return html;
}
