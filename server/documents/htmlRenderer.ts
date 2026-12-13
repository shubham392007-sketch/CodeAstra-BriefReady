import type { PageConfig, ThemeConfig } from "./types.js";
import { DEFAULT_PAGE_CONFIG, getThemeConfig } from "./themes.js";

export interface TiptapNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: TiptapNode[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

export function escapeHtml(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeSafeUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("data:image/png;base64,") ||
    trimmed.startsWith("data:image/jpeg;base64,") ||
    trimmed.startsWith("data:image/webp;base64,") ||
    trimmed.startsWith("/")
  ) {
    return trimmed;
  }
  return null;
}

function sanitizeCssColor(color: unknown): string | null {
  if (typeof color !== "string") return null;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function renderMarks(
  text: string,
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>
): string {
  let out = escapeHtml(text);
  if (!marks || marks.length === 0) return out;

  for (const mark of marks) {
    if (mark.type === "bold" || mark.type === "strong") {
      out = `<strong>${out}</strong>`;
    } else if (mark.type === "italic" || mark.type === "em") {
      out = `<em>${out}</em>`;
    } else if (mark.type === "underline") {
      out = `<u>${out}</u>`;
    } else if (mark.type === "strike") {
      out = `<s>${out}</s>`;
    } else if (mark.type === "code") {
      out = `<code>${out}</code>`;
    } else if (mark.type === "superscript") {
      out = `<sup>${out}</sup>`;
    } else if (mark.type === "subscript") {
      out = `<sub>${out}</sub>`;
    } else if (mark.type === "highlight") {
      const c = sanitizeCssColor(mark.attrs?.color) || "#FEF08A";
      out = `<mark style="background:${c};padding:0 2px;">${out}</mark>`;
    } else if (mark.type === "textStyle") {
      const styles: string[] = [];
      const c = sanitizeCssColor(mark.attrs?.color);
      if (c) styles.push(`color:${c}`);
      if (typeof mark.attrs?.fontFamily === "string") {
        styles.push(`font-family:${escapeHtml(mark.attrs.fontFamily)}`);
      }
      if (
        typeof mark.attrs?.fontSize === "string" &&
        /^\d+(?:\.\d+)?(px|pt|em|rem)$/i.test(mark.attrs.fontSize.trim())
      ) {
        styles.push(`font-size:${mark.attrs.fontSize.trim()}`);
      }
      if (styles.length > 0) {
        out = `<span style="${styles.join(";")}">${out}</span>`;
      }
    } else if (mark.type === "link") {
      const href = sanitizeSafeUrl(mark.attrs?.href);
      if (href) {
        out = `<a href="${escapeHtml(href)}">${out}</a>`;
      }
    } else if (mark.type === "evidenceRef") {
      const ids = Array.isArray(mark.attrs?.evidenceIds)
        ? (mark.attrs?.evidenceIds as string[]).filter(Boolean)
        : [];
      const badge = ids.length > 0 ? `<sup class="br-ev-badge">[${escapeHtml(ids.join(","))}]</sup>` : "";
      out = `<span class="br-ev-span">${out}${badge}</span>`;
    }
  }
  return out;
}

function renderInline(nodes?: TiptapNode[]): string {
  if (!nodes) return "";
  return nodes
    .map((n) => {
      if (n.type === "text") {
        return renderMarks(n.text || "", n.marks);
      }
      if (n.type === "hardBreak") {
        return "<br />";
      }
      if (n.type === "dynamicField") {
        const resolved =
          typeof n.attrs?.resolvedValue === "string"
            ? n.attrs.resolvedValue
            : `{{${String(n.attrs?.label || n.attrs?.bindingKey || "Field")}}}`;
        const isResolved = typeof n.attrs?.resolvedValue === "string";
        return `<span class="${isResolved ? "br-field-resolved" : "br-field-chip"}">${escapeHtml(resolved)}</span>`;
      }
      return renderNode(n);
    })
    .join("");
}

function buildBlockStyleAttr(attrs?: Record<string, unknown>): string {
  const styles: string[] = [];
  if (
    typeof attrs?.textAlign === "string" &&
    ["left", "center", "right", "justify"].includes(attrs.textAlign)
  ) {
    styles.push(`text-align:${attrs.textAlign}`);
  }
  if (
    typeof attrs?.lineHeight === "string" &&
    /^\d+(?:\.\d+)?$/.test(attrs.lineHeight.trim())
  ) {
    styles.push(`line-height:${attrs.lineHeight.trim()}`);
  }
  const indent = Number(attrs?.indent || 0);
  if (Number.isFinite(indent) && indent > 0) {
    styles.push(`margin-left:${Math.min(Math.round(indent), 6) * 24}px`);
  }
  return styles.length > 0 ? ` style="${styles.join(";")}"` : "";
}

function renderNode(node: TiptapNode): string {
  const align = buildBlockStyleAttr(node.attrs);

  switch (node.type) {
    case "doc":
      return (node.content || []).map(renderNode).join("\n");
    case "heading": {
      const lvl = Math.min(Math.max(Number(node.attrs?.level || 2), 1), 4);
      return `<h${lvl}${align}>${renderInline(node.content)}</h${lvl}>`;
    }
    case "paragraph":
      return `<p${align}>${renderInline(node.content) || "&nbsp;"}</p>`;
    case "bulletList":
      return `<ul>${(node.content || []).map(renderNode).join("")}</ul>`;
    case "orderedList":
      return `<ol>${(node.content || []).map(renderNode).join("")}</ol>`;
    case "listItem":
      return `<li>${(node.content || []).map(renderNode).join("")}</li>`;
    case "taskList":
      return `<ul class="br-task-list">${(node.content || []).map(renderNode).join("")}</ul>`;
    case "taskItem": {
      const checked = Boolean(node.attrs?.checked);
      return `<li class="br-task-item"><span class="br-chk">${checked ? "☑" : "☐"}</span><div>${(node.content || []).map(renderNode).join("")}</div></li>`;
    }
    case "blockquote":
      return `<blockquote>${(node.content || []).map(renderNode).join("")}</blockquote>`;
    case "codeBlock":
      return `<pre><code>${escapeHtml((node.content || []).map((c) => c.text || "").join(""))}</code></pre>`;
    case "horizontalRule":
      return `<hr class="br-divider" />`;
    case "pageBreak":
      return `<div class="br-page-break"></div>`;
    case "image": {
      const src = sanitizeSafeUrl(node.attrs?.src);
      if (!src) return "";
      const alt = escapeHtml(String(node.attrs?.alt || ""));
      return `<figure class="br-figure"><img src="${escapeHtml(src)}" alt="${alt}" /></figure>`;
    }
    case "table": {
      const rows = node.content || [];
      const firstIsHeader = rows[0]?.content?.every((c) => c.type === "tableHeader");
      if (firstIsHeader && rows.length > 0) {
        const head = renderNode(rows[0]);
        const body = rows.slice(1).map(renderNode).join("");
        return `<table><thead>${head}</thead><tbody>${body}</tbody></table>`;
      }
      return `<table><tbody>${rows.map(renderNode).join("")}</tbody></table>`;
    }
    case "tableRow":
      return `<tr>${(node.content || []).map(renderNode).join("")}</tr>`;
    case "tableHeader":
      return `<th>${(node.content || []).map(renderNode).join("")}</th>`;
    case "tableCell":
      return `<td>${(node.content || []).map(renderNode).join("")}</td>`;
    default:
      return (node.content || []).map(renderNode).join("");
  }
}

export function buildThemeCss(theme: ThemeConfig, page: PageConfig): string {
  const dividerBorder =
    theme.dividerStyle === "dashed"
      ? `1px dashed ${theme.borderColor}`
      : theme.dividerStyle === "accent"
      ? `2px solid ${theme.accentColor}`
      : `1px solid ${theme.borderColor}`;

  return `
    @page {
      size: ${page.pageSize} ${page.orientation};
      margin: ${page.marginTopMm}mm ${page.marginRightMm}mm ${page.marginBottomMm}mm ${page.marginLeftMm}mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      color: ${theme.textColor};
      font-family: ${theme.bodyFont};
      font-size: ${theme.bodySizePt}pt;
      line-height: ${theme.lineHeight};
      background: #ffffff;
    }
    .br-doc-root {
      width: 100%;
    }
    .br-cover {
      min-height: 85vh;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: 28pt;
      border-left: 6pt solid ${theme.accentColor};
      background: ${theme.surfaceTint};
      page-break-after: always;
    }
    .br-cover-kicker {
      font-family: ${theme.monoFont};
      font-size: 9pt;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: ${theme.accentColor};
      margin-bottom: 10pt;
    }
    .br-cover-title {
      font-family: ${theme.headingFont};
      font-size: ${theme.h1SizePt + 6}pt;
      margin: 0 0 12pt 0;
      color: ${theme.textColor};
    }
    .br-cover-meta {
      font-size: 10.5pt;
      color: ${theme.mutedColor};
      margin: 4pt 0;
    }
    h1, h2, h3, h4 {
      font-family: ${theme.headingFont};
      color: ${theme.textColor};
      break-after: avoid;
      page-break-after: avoid;
      margin-top: 16pt;
      margin-bottom: 6pt;
    }
    h1 { font-size: ${theme.h1SizePt}pt; border-bottom: 2px solid ${theme.accentColor}; padding-bottom: 4pt; }
    h2 { font-size: ${theme.h2SizePt}pt; color: ${theme.accentColor}; }
    h3 { font-size: ${theme.h3SizePt}pt; }
    p { margin: 0 0 ${theme.paragraphSpacingPt}pt 0; }
    ul, ol { margin: 0 0 ${theme.paragraphSpacingPt}pt 0; padding-left: 18pt; }
    li { margin-bottom: 3pt; }
    li p { margin: 0; }
    .br-task-list { list-style: none; padding-left: 4pt; }
    .br-task-item { display: flex; gap: 6pt; align-items: flex-start; margin-bottom: 4pt; }
    .br-chk { font-size: 11pt; color: ${theme.accentColor}; }
    blockquote {
      margin: 8pt 0;
      padding: 6pt 12pt;
      border-left: 3pt solid ${theme.accentColor};
      background: ${theme.surfaceTint};
      color: ${theme.mutedColor};
    }
    code, pre {
      font-family: ${theme.monoFont};
      font-size: 9pt;
      background: ${theme.surfaceTint};
    }
    pre { padding: 8pt; border: 1px solid ${theme.borderColor}; overflow-x: auto; }
    .br-divider { border: 0; border-top: ${dividerBorder}; margin: 12pt 0; }
    .br-page-break { page-break-after: always; break-after: page; height: 0; }
    .br-figure { margin: 10pt 0; break-inside: avoid; }
    .br-figure img { max-width: 100%; height: auto; border: 1px solid ${theme.borderColor}; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10pt 0;
      font-size: ${Math.max(theme.bodySizePt - 1, 8.5)}pt;
    }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th, td {
      border: 1px solid ${theme.tableBorderColor};
      padding: 5pt 7pt;
      text-align: left;
      vertical-align: top;
      word-break: break-word;
    }
    th {
      background: ${theme.tableHeaderBg};
      color: ${theme.tableHeaderText};
      font-weight: 700;
    }
    .br-field-chip {
      display: inline-block;
      padding: 1pt 5pt;
      border-radius: 3pt;
      border: 1px solid ${theme.accentColor};
      background: ${theme.surfaceTint};
      font-family: ${theme.monoFont};
      font-size: 8.5pt;
    }
    .br-ev-badge {
      font-family: ${theme.monoFont};
      font-size: 7.5pt;
      color: ${theme.accentColor};
      margin-left: 2pt;
    }
    .br-appendix {
      margin-top: 20pt;
      padding-top: 10pt;
      border-top: 2px solid ${theme.borderColor};
    }
  `;
}

export function renderDocumentToHtml(input: {
  title: string;
  tiptapJson: Record<string, unknown>;
  themeId?: string | null;
  themeConfig?: ThemeConfig | null;
  pageConfig?: Partial<PageConfig> | null;
  clientName?: string | null;
  projectName?: string | null;
  versionNumber?: number;
  isSamplePreview?: boolean;
  evidenceAppendix?: Array<{
    id: string;
    sourceName: string;
    excerpt: string;
  }>;
}): string {
  const theme = input.themeConfig ?? getThemeConfig(input.themeId);
  const page: PageConfig = {
    ...DEFAULT_PAGE_CONFIG,
    ...(input.pageConfig ?? {}),
  };

  const css = buildThemeCss(theme, page);
  const bodyHtml = renderNode(input.tiptapJson as unknown as TiptapNode);

  const coverHtml = page.includeCoverPage
    ? `<section class="br-cover">
        <div class="br-cover-kicker">${escapeHtml(
          input.isSamplePreview ? "SAMPLE PREVIEW · BRIEFREADY" : "BRIEFREADY EVIDENCE-BACKED DOCUMENT"
        )}</div>
        <h1 class="br-cover-title" style="border:none;">${escapeHtml(input.title)}</h1>
        ${input.projectName ? `<p class="br-cover-meta"><strong>Project:</strong> ${escapeHtml(input.projectName)}</p>` : ""}
        <p class="br-cover-meta"><strong>Client:</strong> ${escapeHtml(input.clientName || "To be confirmed.")}</p>
        ${input.versionNumber ? `<p class="br-cover-meta"><strong>Version:</strong> v${input.versionNumber}</p>` : ""}
        <p class="br-cover-meta"><strong>Generated:</strong> ${escapeHtml(new Date().toISOString().slice(0, 10))}</p>
      </section>`
    : "";

  const sampleBanner = input.isSamplePreview
    ? `<div style="padding:7pt 11pt;margin-bottom:14pt;border:1px solid ${theme.accentColor};border-left:4pt solid ${theme.accentColor};background:${theme.surfaceTint};font-size:8.5pt;color:${theme.mutedColor};">
        <strong style="color:${theme.textColor};">Illustrative sample document — not your project data.</strong> Rendered with the <strong>${escapeHtml(theme.name)}</strong> theme.
      </div>`
    : "";

  const appendixHtml =
    input.evidenceAppendix && input.evidenceAppendix.length > 0
      ? `<section class="br-appendix">
          <h2>Evidence Appendix</h2>
          <table>
            <thead><tr><th>Evidence ID</th><th>Source</th><th>Verified Excerpt</th></tr></thead>
            <tbody>
              ${input.evidenceAppendix
                .map(
                  (e) =>
                    `<tr><td><code>${escapeHtml(e.id)}</code></td><td>${escapeHtml(
                      e.sourceName
                    )}</td><td>${escapeHtml(e.excerpt)}</td></tr>`
                )
                .join("")}
            </tbody>
          </table>
        </section>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(input.title)}</title>
  <style>${css}</style>
</head>
<body>
  <div class="br-doc-root">
    ${coverHtml}
    ${sampleBanner}
    ${bodyHtml}
    ${appendixHtml}
  </div>
</body>
</html>`;
}

export function tiptapJsonToPlainText(doc: Record<string, unknown>): string {
  const lines: string[] = [];
  const walk = (n: TiptapNode) => {
    if (n.type === "text") {
      return n.text || "";
    }
    if (n.type === "dynamicField") {
      return typeof n.attrs?.resolvedValue === "string"
        ? n.attrs.resolvedValue
        : `To be confirmed`;
    }
    if (n.type === "hardBreak") return "\n";
    if (n.type === "pageBreak") {
      lines.push("\n--- PAGE BREAK ---\n");
      return "";
    }
    if (n.type === "heading") {
      const txt = (n.content || []).map(walk).join("");
      lines.push(txt, "");
      return "";
    }
    if (n.type === "paragraph") {
      const txt = (n.content || []).map(walk).join("");
      if (txt.trim()) lines.push(txt);
      return "";
    }
    if (n.type === "listItem" || n.type === "taskItem") {
      const prefix =
        n.type === "taskItem" ? (n.attrs?.checked ? "[x] " : "[ ] ") : "• ";
      const inner = (n.content || [])
        .map((c) => (c.content ? c.content.map(walk).join("") : walk(c)))
        .join(" ");
      lines.push(`${prefix}${inner}`);
      return "";
    }
    if (n.type === "tableRow") {
      const cells = (n.content || []).map((cell) =>
        (cell.content || [])
          .map((c) => (c.content ? c.content.map(walk).join("") : walk(c)))
          .join(" ")
          .trim()
      );
      lines.push(cells.join(" | "));
      return "";
    }
    if (n.content) {
      for (const child of n.content) walk(child);
    }
    return "";
  };
  walk(doc as unknown as TiptapNode);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function tiptapJsonToMarkdown(doc: Record<string, unknown>): string {
  const lines: string[] = [];
  const walkInline = (nodes?: TiptapNode[]): string => {
    if (!nodes) return "";
    return nodes
      .map((n) => {
        if (n.type === "text") {
          let t = n.text || "";
          for (const m of n.marks || []) {
            if (m.type === "bold") t = `**${t}**`;
            else if (m.type === "italic") t = `*${t}*`;
            else if (m.type === "code") t = `\`${t}\``;
            else if (m.type === "strike") t = `~~${t}~~`;
            else if (m.type === "link" && typeof m.attrs?.href === "string") {
              t = `[${t}](${m.attrs.href})`;
            }
          }
          return t;
        }
        if (n.type === "dynamicField") {
          return typeof n.attrs?.resolvedValue === "string"
            ? n.attrs.resolvedValue
            : `To be confirmed.`;
        }
        if (n.type === "hardBreak") return "  \n";
        return "";
      })
      .join("");
  };

  const walk = (n: TiptapNode) => {
    switch (n.type) {
      case "doc":
        (n.content || []).forEach(walk);
        break;
      case "heading": {
        const lvl = Math.min(Math.max(Number(n.attrs?.level || 2), 1), 6);
        lines.push(`${"#".repeat(lvl)} ${walkInline(n.content)}`, "");
        break;
      }
      case "paragraph": {
        const txt = walkInline(n.content);
        if (txt.trim()) lines.push(txt, "");
        break;
      }
      case "bulletList":
        (n.content || []).forEach((li) => {
          const text = (li.content || [])
            .map((c) => walkInline(c.content))
            .join(" ");
          lines.push(`- ${text}`);
        });
        lines.push("");
        break;
      case "orderedList":
        (n.content || []).forEach((li, idx) => {
          const text = (li.content || [])
            .map((c) => walkInline(c.content))
            .join(" ");
          lines.push(`${idx + 1}. ${text}`);
        });
        lines.push("");
        break;
      case "taskList":
        (n.content || []).forEach((ti) => {
          const chk = ti.attrs?.checked ? "x" : " ";
          const text = (ti.content || [])
            .map((c) => walkInline(c.content))
            .join(" ");
          lines.push(`- [${chk}] ${text}`);
        });
        lines.push("");
        break;
      case "blockquote":
        (n.content || []).forEach((c) => {
          lines.push(`> ${walkInline(c.content)}`);
        });
        lines.push("");
        break;
      case "horizontalRule":
      case "pageBreak":
        lines.push("---", "");
        break;
      case "table": {
        const rows = n.content || [];
        rows.forEach((row, rIdx) => {
          const cells = (row.content || []).map((cell) =>
            (cell.content || [])
              .map((c) => walkInline(c.content))
              .join(" ")
              .replace(/\|/g, "\\|")
              .trim()
          );
          lines.push(`| ${cells.join(" | ")} |`);
          if (rIdx === 0) {
            lines.push(`| ${cells.map(() => "---").join(" | ")} |`);
          }
        });
        lines.push("");
        break;
      }
      default:
        (n.content || []).forEach(walk);
    }
  };

  walk(doc as unknown as TiptapNode);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
