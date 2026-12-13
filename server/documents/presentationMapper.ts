import type { ContentBlock } from "../briefs/contentBlocks.js";
import {
  formatEvidenceLocationLabel,
  type AdaptedDocumentContent,
} from "./visualTemplateDataAdapter.js";

export type PresentationDesignStyle = "editorial" | "proposal" | "studio";

export interface PresentationBlock {
  plainText: string;
  html: string;
  estimatedHeightPx: number;
  reqCode?: string;
}

export interface PresentationRefTracker {
  reqCodes: Set<string>;
  clarIds: Set<string>;
  evIds: Set<string>;
  chkIds: Set<string>;
}

export function escHtml(val: string | undefined | null): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Removes raw internal mapping markers (e.g. [REQ-01], [REQ 01], [CLR-02]),
 * unresolved template placeholders ({{...}}), and literal null/undefined artifacts
 * while preserving meaningful technical brackets (e.g. [0-9], [optional], [sic]).
 */
export function sanitizePresentationText(
  raw: string | undefined | null,
  options?: { showRequirementIds?: boolean }
): string {
  if (raw === null || raw === undefined) return "";
  let text = String(raw);

  // Strip literal unresolved placeholders / JS serialization leaks
  text = text.replace(/\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}/g, "");
  text = text.replace(/\[object Object\]/g, "");
  text = text.replace(/\[(?:ev|src)_[a-z\d-]+\]\s*/gi, "");
  text = text.replace(/\(p\.,\s*line (\d+)\)/gi, "(line $1)");
  text = text.replace(/\b(?:undefined|null)\b(?=\s*(?:$|[,.;:\])]))/g, "");

  // Handle internal requirement / clarification markers: [REQ-01], [REQ 01], [CLR-01]
  if (options?.showRequirementIds) {
    text = text.replace(/\[(REQ)[-\s]?(\d+[A-Za-z0-9-]*)\]/gi, "$1-$2");
    text = text.replace(/\[(CLR)[-\s]?(\d+[A-Za-z0-9-]*)\]/gi, "$1-$2");
  } else {
    text = text.replace(/\s*\[(?:REQ|CLR)[-\s]?\d+[A-Za-z0-9-]*\]\s*:?\s*/gi, " ");
    text = text.replace(/[ \t]*\((?:REQ|CLR)-\d+[A-Za-z0-9-]*\)/gi, "");
  }

  // Strip raw [COMPLETED] / [PENDING] / [OPEN] / [DONE] prefixes
  text = text.replace(/^\s*\[(?:COMPLETED|PENDING|OPEN|DONE)\]\s*/gim, "");

  // Collapse extra spaces introduced by stripped markers while keeping newlines intact
  text = text
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trimEnd())
    .join("\n")
    .trim();

  return text;
}

export function formatClassificationLabel(raw: string | undefined | null): string {
  const norm = String(raw ?? "").trim().toLowerCase();
  if (norm === "confirmed") return "Confirmed";
  if (norm === "conflicting") return "Conflicting";
  if (norm === "unclear" || norm === "ambiguous") return "Needs Clarification";
  if (norm === "missing") return "Missing Detail";
  if (norm === "resolved") return "Resolved";
  if (norm === "open") return "Open";
  return norm ? norm.charAt(0).toUpperCase() + norm.slice(1) : "Active";
}

export function formatPriorityLabel(raw: string | undefined | null): string {
  const norm = String(raw ?? "").trim().toLowerCase();
  if (!norm) return "Standard";
  return `${norm.charAt(0).toUpperCase()}${norm.slice(1)} Priority`;
}

export function estimateTextHeightPx(
  text: string,
  containerWidthPx: number,
  fontSizePx: number,
  lineHeightPx: number
): number {
  const clean = text.trim();
  if (!clean) return 0;
  const avgCharPx = fontSizePx * 0.51;
  const charsPerLine = Math.max(18, Math.floor(containerWidthPx / avgCharPx));
  let totalLines = 0;
  for (const para of clean.split(/\r?\n/)) {
    const len = para.trim().length;
    totalLines += Math.max(1, Math.ceil(len / charsPerLine));
  }
  return Math.ceil(totalLines * lineHeightPx);
}

export function renderPresentationBlocks(
  blocks: ContentBlock[],
  adapted: AdaptedDocumentContent,
  tracker: PresentationRefTracker,
  opts: {
    style: PresentationDesignStyle;
    containerWidthPx: number;
    showRequirementIds?: boolean;
    variant?: "briefready-report";
  }
): PresentationBlock[] {
  const { style, containerWidthPx, showRequirementIds = false, variant } = opts;
  const isBr = variant === "briefready-report";
  const pillColors = (status: string) => {
    const s = status.toLowerCase();
    if (s.includes("confirm") || s.includes("resolv") || s.includes("verif")) return { bg: "#DDF1E4", border: "#102747", text: "#102747" };
    if (s.includes("unclear") || s.includes("partial") || s.includes("open")) return { bg: "#FFF0C2", border: "#102747", text: "#102747" };
    if (s.includes("conflict")) return { bg: "#FCEAEA", border: "#102747", text: "#8B1E1E" };
    return { bg: "#F6DDEB", border: "#102747", text: "#102747" };
  };
  const reqByCode = new Map(adapted.requirements.map((r) => [r.reqCode, r]));
  const reqById = new Map(adapted.requirements.map((r) => [r.id, r]));
  const clarById = new Map(adapted.clarifications.map((c) => [c.id, c]));
  const evById = new Map(adapted.evidence.map((e) => [e.id, e]));
  const chkById = new Map(adapted.checklist.map((c) => [c.id, c]));

  const accent = style === "studio" ? "var(--document-primary)" : style === "proposal" ? "#0B66FF" : "#FE695A";
  const ink = style === "studio" ? "var(--document-heading)" : style === "proposal" ? "#161E24" : "#1F2937";
  const bodyColor = style === "studio" ? "var(--document-text)" : style === "proposal" ? "#334155" : "#2C2C2C";
  const muted = style === "studio" ? "#5B6B85" : style === "proposal" ? "#64748B" : "#6B7280";
  const border = style === "studio" ? "var(--document-table-border)" : style === "proposal" ? "#E2E8F0" : "#E5E7EB";

  const out: PresentationBlock[] = [];

  for (const b of blocks) {
    switch (b.type) {
      case "paragraph": {
        const clean = sanitizePresentationText(b.text, { showRequirementIds });
        if (!clean) break;
        const h = estimateTextHeightPx(clean, containerWidthPx, 11.5, 16.5) + 8;
        out.push({
          plainText: clean,
          html: `<p style="margin:0 0 8px 0;font-size:11.5px;line-height:16.5px;color:${bodyColor};">${escHtml(clean).replace(/\n/g, "<br/>")}</p>`,
          estimatedHeightPx: h,
        });
        break;
      }
      case "heading": {
        const clean = sanitizePresentationText(b.text, { showRequirementIds });
        if (!clean) break;
        const fs = b.level === 2 ? 14 : b.level === 3 ? 12.5 : 11.5;
        const lh = Math.round(fs * 1.35);
        const h = estimateTextHeightPx(clean, containerWidthPx, fs, lh) + 14;
        out.push({
          plainText: clean,
          html: isBr
            ? `<div style="display:flex;align-items:center;gap:8px;margin:10px 0 5px 0;font-size:${fs}px;line-height:${lh}px;font-weight:700;color:#102747;"><span style="display:inline-block;width:9px;height:9px;background:#F5C542;flex-shrink:0;"></span><span>${escHtml(clean)}</span></div>`
            : `<div style="margin:10px 0 4px 0;font-size:${fs}px;line-height:${lh}px;font-weight:700;color:${ink};">${escHtml(clean)}</div>`,
          estimatedHeightPx: h,
        });
        break;
      }
      case "bullet_list": {
        const items = b.items
          .map((it) => sanitizePresentationText(it, { showRequirementIds }))
          .filter(Boolean);
        if (items.length === 0) break;
        const plainText = items.map((it) => `• ${it}`).join("\n");
        const lis = items
          .map((it) => `<li style="margin:0 0 3.5px 0;line-height:16px;">${escHtml(it)}</li>`)
          .join("");
        const h =
          items.reduce(
            (sum, it) => sum + estimateTextHeightPx(it, containerWidthPx - 20, 11.5, 16) + 4,
            0
          ) + 8;
        out.push({
          plainText,
          html: `<ul style="margin:0 0 8px 0;padding-left:18px;list-style-type:disc;color:${bodyColor};font-size:11.5px;">${lis}</ul>`,
          estimatedHeightPx: h,
        });
        break;
      }
      case "numbered_list": {
        const items = b.items
          .map((it) => sanitizePresentationText(it, { showRequirementIds }))
          .filter(Boolean);
        if (items.length === 0) break;
        const plainText = items.map((it, i) => `${i + 1}. ${it}`).join("\n");
        const lis = items
          .map((it) => `<li style="margin:0 0 3.5px 0;line-height:16px;">${escHtml(it)}</li>`)
          .join("");
        const h =
          items.reduce(
            (sum, it) => sum + estimateTextHeightPx(it, containerWidthPx - 20, 11.5, 16) + 4,
            0
          ) + 8;
        out.push({
          plainText,
          html: `<ol style="margin:0 0 8px 0;padding-left:18px;color:${bodyColor};font-size:11.5px;">${lis}</ol>`,
          estimatedHeightPx: h,
        });
        break;
      }
      case "requirement_ref": {
        const req = reqByCode.get(b.requirementRef) ?? reqById.get(b.requirementRef);
        if (!req) break;
        tracker.reqCodes.add(req.reqCode);
        const title = sanitizePresentationText(req.title, { showRequirementIds });
        const desc = sanitizePresentationText(req.description, { showRequirementIds });
        const statusText = formatClassificationLabel(req.classification);
        const priorityText = formatPriorityLabel(req.priority);
        const categoryText = sanitizePresentationText(req.category, { showRequirementIds });
        const metaParts = [
          ...(showRequirementIds ? [req.reqCode] : []),
          statusText,
          priorityText,
          ...(categoryText ? [categoryText] : []),
        ];
        const metaLine = metaParts.join(" · ");
        const plainText = `${title}\n${metaLine}\n${desc}`;

        const titleH = estimateTextHeightPx(title, containerWidthPx, 12, 16);
        const descH = estimateTextHeightPx(desc, containerWidthPx, 11, 16);
        const h = 14 + titleH + descH + 16;

        // Editorial or Proposal specification row — clean typography + hairline rule, or BriefReady PDF rounded pastel pill
        const badge = pillColors(statusText);
        out.push({
          plainText,
          reqCode: req.reqCode,
          html: isBr
            ? `<div data-req-code="${escHtml(req.reqCode)}" style="display:flex;gap:12px;align-items:flex-start;margin:0 0 6px 0;padding:8px 10px;border:1px solid #C9D1DD;border-left:4px solid #102747;background:#FFFFFF;">
                <div style="flex:1;min-width:0;">
                  <div style="font-size:11.5px;line-height:15px;font-weight:700;color:#102747;margin:0 0 2px 0;">${showRequirementIds ? `<span style="font-family:'DejaVu Sans Mono',monospace;font-size:9.5px;background:#F4F5F7;padding:1px 4px;margin-right:6px;">${escHtml(req.reqCode)}</span>` : ""}${escHtml(title)}</div>
                  <div style="font-size:10.5px;line-height:15px;color:#28282D;">${escHtml(desc)}</div>
                </div>
                <div style="flex-shrink:0;text-align:right;max-width:165px;">
                  <span style="display:inline-block;padding:2px 9px;border-radius:999px;font-size:8.5px;font-weight:700;background:${badge.bg};border:1px solid ${badge.border};color:${badge.text};white-space:nowrap;">${escHtml(statusText)}</span>
                  <div style="font-size:8px;color:#5B6B85;margin-top:3px;text-transform:uppercase;letter-spacing:0.04em;">${escHtml([priorityText, categoryText].filter(Boolean).join(" · "))}</div>
                </div>
              </div>`
            : `<div data-req-code="${escHtml(req.reqCode)}" style="margin:0 0 9px 0;padding:0 0 8px 0;border-bottom:1px solid ${border};">
            <div style="font-size:9px;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;color:${muted};margin-bottom:2px;">${
              showRequirementIds
                ? `<span style="color:${accent};margin-right:6px;">${escHtml(req.reqCode)}</span>`
                : ""
            }${escHtml([statusText, priorityText, categoryText].filter(Boolean).join(" · "))}</div>
            <div style="font-size:12px;line-height:16px;font-weight:700;color:${ink};margin:0 0 2px 0;">${escHtml(title)}</div>
            <div style="font-size:11px;line-height:16px;color:${bodyColor};">${escHtml(desc)}</div>
          </div>`,
          estimatedHeightPx: h,
        });
        break;
      }
      case "clarification_ref": {
        const c = clarById.get(b.clarificationRef);
        if (!c) break;
        tracker.clarIds.add(c.id);
        const statusText = formatClassificationLabel(c.resolutionStatus.status);
        const priorityText = formatPriorityLabel(c.priority);
        const question = sanitizePresentationText(c.question, { showRequirementIds });
        const ans = c.clientResponse
          ? sanitizePresentationText(c.clientResponse, { showRequirementIds })
          : c.resolutionStatus.status.toLowerCase() === "resolved"
            ? "No client response recorded"
            : "Awaiting client confirmation";
        const metaLine = [
          ...(showRequirementIds && c.reqCode ? [c.reqCode] : []),
          `Clarification · ${statusText}`,
          priorityText,
        ].join(" · ");
        const plainText = `${metaLine}\n${question}\n${ans}`;
        const qH = estimateTextHeightPx(question, containerWidthPx - 12, 11.5, 16);
        const aH = estimateTextHeightPx(ans, containerWidthPx - 12, 11, 15.5);
        const clrBar = c.resolutionStatus.status.toLowerCase() === "resolved" ? "#2E7D4F" : "#F5C542";
        out.push({
          plainText,
          html: isBr
            ? `<div style="margin:0 0 8px 0;padding:8px 12px;background:#F4F5F7;border-left:5px solid ${clrBar};">
                <div style="font-size:8.5px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#5B6B85;">${escHtml(metaLine)}</div>
                <div style="font-size:11px;line-height:15.5px;font-weight:700;color:#102747;margin:2px 0;">${escHtml(question)}</div>
                <div style="font-size:10.5px;line-height:15px;color:#28282D;">${escHtml(c.clientResponse ? `Response: ${ans}` : ans)}</div>
              </div>`
            : `<div style="margin:0 0 9px 0;padding:2px 0 6px 10px;border-left:2px solid ${accent};">
            <div style="font-size:9px;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;color:${muted};">${escHtml(metaLine)}</div>
            <div style="font-size:11.5px;line-height:16px;font-weight:700;color:${ink};margin:2px 0;">${escHtml(question)}</div>
            <div style="font-size:11px;line-height:15.5px;color:${bodyColor};">${escHtml(c.clientResponse ? `Response: ${ans}` : ans)}</div>
          </div>`,
          estimatedHeightPx: 16 + qH + aH + 12,
        });
        break;
      }
      case "evidence_ref": {
        const ev = evById.get(b.evidenceRef);
        if (!ev) break;
        tracker.evIds.add(ev.id);
        const loc = formatEvidenceLocationLabel(ev.location);
        const attribution = `${ev.sourceTitle}${loc ? ` (${loc})` : ""}`;
        const quote = sanitizePresentationText(ev.originalQuotation, { showRequirementIds });
        const plainText = `“${quote}” — ${attribution}`;
        const qH = estimateTextHeightPx(quote, containerWidthPx - 14, 11, 16);
        out.push({
          plainText,
          html: isBr
            ? `<blockquote style="margin:0 0 8px 0;padding:8px 12px;background:#F4F5F7;border-left:5px solid #F5C542;">
                <div style="font-size:10.5px;line-height:15.5px;font-style:italic;color:#102747;">&ldquo;${escHtml(quote)}&rdquo;</div>
                <div style="font-size:8.5px;color:#5B6B85;margin-top:3px;">&mdash; ${escHtml(attribution)}</div>
              </blockquote>`
            : `<blockquote style="margin:0 0 9px 0;padding:2px 0 2px 12px;border-left:2px solid ${accent};">
            <div style="font-size:11px;line-height:16px;font-style:italic;color:${ink};">&ldquo;${escHtml(quote)}&rdquo;</div>
            <div style="font-size:9.5px;color:${muted};margin-top:3px;">&mdash; ${escHtml(attribution)}</div>
          </blockquote>`,
          estimatedHeightPx: qH + 22,
        });
        break;
      }
      case "checklist_ref": {
        const item = chkById.get(b.checklistRef);
        if (!item) break;
        tracker.chkIds.add(item.id);
        const mark = item.completed ? "✓" : "○";
        const desc = sanitizePresentationText(item.description, { showRequirementIds });
        const plainText = `${mark} ${desc}`;
        const h = estimateTextHeightPx(plainText, containerWidthPx, 11, 16) + 6;
        out.push({
          plainText,
          html: `<div style="margin:0 0 5px 0;font-size:11px;line-height:16px;color:${bodyColor};"><span style="color:${item.completed ? "#15803D" : accent};font-weight:700;margin-right:6px;">${mark}</span>${escHtml(desc)}</div>`,
          estimatedHeightPx: h,
        });
        break;
      }
      case "key_value": {
        const rows = b.entries
          .map((e) => ({
            k: sanitizePresentationText(e.key, { showRequirementIds }),
            v: sanitizePresentationText(e.value, { showRequirementIds }),
          }))
          .filter((e) => e.k && e.v);
        if (rows.length === 0) break;
        const plainText = rows.map((e) => `${e.k}: ${e.v}`).join("\n");
        const trs = rows
          .map(
            (e) =>
              `<tr><td style="padding:4px 10px 4px 0;font-size:10.5px;font-weight:600;color:${muted};vertical-align:top;width:34%;border-bottom:1px solid ${border};">${escHtml(e.k)}</td><td style="padding:4px 0;font-size:11px;color:${bodyColor};border-bottom:1px solid ${border};">${escHtml(e.v)}</td></tr>`
          )
          .join("");
        out.push({
          plainText,
          html: `<table style="width:100%;border-collapse:collapse;margin:4px 0 10px 0;">${trs}</table>`,
          estimatedHeightPx: rows.length * 24 + 14,
        });
        break;
      }
      case "statistic": {
        const items = b.items
          .map((it) => ({
            label: sanitizePresentationText(it.label, { showRequirementIds }),
            value: sanitizePresentationText(it.value, { showRequirementIds }),
          }))
          .filter((it) => it.label || it.value);
        if (items.length === 0) break;
        const plainText = items.map((it) => `${it.value} ${it.label}`).join(" | ");
        const cells = items
          .map((it) =>
            isBr
              ? `<div style="flex:1;min-width:100px;background:#FFFFFF;border:1px solid #C9D1DD;border-top:4px solid #F5C542;padding:8px 10px;"><div style="font-family:var(--font-heading, Anton, Impact, sans-serif);font-size:20px;line-height:24px;color:#102747;">${escHtml(it.value)}</div><div style="font-family:'DejaVu Sans Mono',monospace;font-size:8px;line-height:11px;color:#5B6B85;text-transform:uppercase;letter-spacing:0.04em;margin-top:2px;">${escHtml(it.label)}</div></div>`
              : `<div style="flex:1;min-width:88px;padding-right:10px;"><div style="font-size:17px;line-height:22px;font-weight:700;${style === "studio" ? "color:var(--document-secondary);background:var(--document-primary);padding:2px 4px;" : `color:${accent};`}">${escHtml(it.value)}</div><div style="font-size:9.5px;line-height:13px;color:${muted};margin-top:1px;">${escHtml(it.label)}</div></div>`
          )
          .join("");
        out.push({
          plainText,
          html: isBr
            ? `<div style="display:flex;gap:10px;flex-wrap:wrap;margin:6px 0 10px 0;">${cells}</div>`
            : `<div style="display:flex;gap:12px;flex-wrap:wrap;margin:6px 0 10px 0;padding:8px 0;border-top:1px solid ${border};border-bottom:1px solid ${border};">${cells}</div>`,
          estimatedHeightPx: isBr ? 68 : 58,
        });
        break;
      }
      case "unresolved_decision": {
        const title = sanitizePresentationText(b.title, { showRequirementIds });
        const reason = sanitizePresentationText(b.reason, { showRequirementIds });
        const plainText = `Open Decision: ${title} — ${reason}`;
        const h = estimateTextHeightPx(plainText, containerWidthPx - 14, 11, 15.5) + 18;
        out.push({
          plainText,
          html: `<div style="margin:0 0 8px 0;padding:6px 10px;border-left:2px solid #B45309;background:#FFFDF7;">
            <div style="font-size:9px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#B45309;">Open Decision</div>
            <div style="font-size:11.5px;font-weight:700;color:${ink};margin:2px 0;">${escHtml(title)}</div>
            <div style="font-size:10.5px;line-height:15px;color:#4B5563;">${escHtml(reason)}</div>
          </div>`,
          estimatedHeightPx: h,
        });
        break;
      }
      case "table": {
        const headers = b.headers.map((h) => sanitizePresentationText(h, { showRequirementIds }));
        const rows = b.rows.map((r) =>
          r.map((c) => sanitizePresentationText(c, { showRequirementIds }))
        );
        const plainText = [
          headers.join(" | "),
          ...rows.map((r) => r.join(" | ")),
        ].join("\n");
        const ths = headers
          .map((h) =>
            isBr
              ? `<th style="text-align:left;padding:6px 8px;background:#102747;color:#FFFFFF;border:1px solid #102747;font-size:9.5px;font-weight:700;">${escHtml(h)}</th>`
              : `<th style="text-align:left;padding:5px 7px;border-bottom:1.5px solid ${ink};font-size:10px;font-weight:700;color:${ink};">${escHtml(h)}</th>`
          )
          .join("");
        const trs = rows
          .map(
            (r, idx) =>
              `<tr style="background:${isBr ? (idx % 2 === 1 ? "#F4F5F7" : "#FFFFFF") : idx % 2 === 1 ? "#FAF9F7" : "transparent"};">${r
                .map((cell) =>
                  isBr
                    ? `<td style="padding:5px 8px;border:1px solid #C9D1DD;font-size:10px;line-height:14px;color:#28282D;vertical-align:top;">${escHtml(cell)}</td>`
                    : `<td style="padding:5px 7px;border-bottom:1px solid ${border};font-size:10.5px;line-height:14px;color:${bodyColor};vertical-align:top;">${escHtml(cell)}</td>`
                )
                .join("")}</tr>`
          )
          .join("");
        out.push({
          plainText,
          html: `<table style="width:100%;border-collapse:collapse;margin:4px 0 10px 0;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`,
          estimatedHeightPx: 30 + rows.length * 26 + 14,
        });
        break;
      }
    }
  }

  return out;
}

/**
 * Paginates PresentationBlocks using measured pixel-height budgets so blocks
 * never overflow into footers or adjacent regions.
 */
export function paginatePresentationBlocks(
  blocks: PresentationBlock[],
  maxHeightPx: number,
  containerWidthPx: number
): string[] {
  if (blocks.length === 0) return [""];
  const safeMax = Math.max(120, maxHeightPx);
  const pages: string[] = [];
  let currentParts: string[] = [];
  let usedHeightPx = 0;

  for (const block of blocks) {
    if (block.estimatedHeightPx > safeMax && currentParts.length === 0) {
      // Split an oversized single block into paragraph chunks
      const words = block.plainText.split(/\s+/);
      const avgCharPx = 11.5 * 0.51;
      const charsPerLine = Math.max(20, Math.floor(containerWidthPx / avgCharPx));
      const maxLines = Math.max(5, Math.floor((safeMax - 12) / 16.5));
      let chunkWords: string[] = [];
      let lines = 1;
      let lineChars = 0;
      for (const w of words) {
        const nextChars = lineChars === 0 ? w.length : lineChars + 1 + w.length;
        if (nextChars > charsPerLine) {
          lines += 1;
          lineChars = w.length;
          if (lines > maxLines && chunkWords.length > 0) {
            pages.push(
              `<p style="margin:0 0 8px 0;font-size:11.5px;line-height:16.5px;">${escHtml(chunkWords.join(" "))}</p>`
            );
            chunkWords = [w];
            lines = 1;
            continue;
          }
        } else {
          lineChars = nextChars;
        }
        chunkWords.push(w);
      }
      if (chunkWords.length > 0) {
        pages.push(
          `<p style="margin:0 0 8px 0;font-size:11.5px;line-height:16.5px;">${escHtml(chunkWords.join(" "))}</p>`
        );
      }
      continue;
    }

    if (usedHeightPx + block.estimatedHeightPx > safeMax && currentParts.length > 0) {
      pages.push(currentParts.join(""));
      currentParts = [];
      usedHeightPx = 0;
    }

    currentParts.push(block.html);
    usedHeightPx += block.estimatedHeightPx;
  }

  if (currentParts.length > 0) {
    pages.push(currentParts.join(""));
  }

  return pages.length > 0 ? pages : [""];
}
