import crypto from "node:crypto";
import {
  AlignmentType,
  Document as DocxDocument,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { launchChromiumBrowser } from "./playwrightBrowser.js";
import { getDb } from "../db.js";
import {
  getAuthorizedDocument,
  getDocumentVersion,
} from "./documentService.js";
import { buildAuthorizedProjectContext } from "./generationService.js";
import {
  renderDocumentToHtml,
  tiptapJsonToMarkdown,
  tiptapJsonToPlainText,
  type TiptapNode,
} from "./htmlRenderer.js";
import {
  getFileAssetMeta,
  readFileAssetBuffer,
  saveFileAsset,
} from "./storage.js";
import {
  RENDERER_VERSION,
  type ExportFormatType,
  type PageConfig,
  type ThemeConfig,
} from "./types.js";

export interface ExportRequestSettings {
  filename?: string;
  pageSize?: "A4" | "Letter" | "Legal";
  orientation?: "portrait" | "landscape";
  includeCoverPage?: boolean;
  includePageNumbers?: boolean;
  includeEvidenceAppendix?: boolean;
  headerText?: string;
  footerText?: string;
  pageRange?: string;
  imageDpi?: 96 | 150 | 200;
  flattenAnnotations?: boolean;
}

function sanitizeSpreadsheetCell(val: string): string {
  const str = String(val ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function sanitizeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "briefready-document"
  );
}

function hashSettings(settings: ExportRequestSettings): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(settings))
    .digest("hex")
    .slice(0, 16);
}

export async function renderHtmlToPdfBuffer(input: {
  html: string;
  pageConfig: PageConfig;
  title: string;
}): Promise<Buffer> {
  const browser = await launchChromiumBrowser();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    // Block all external network requests during rendering (SSRF + offline guarantee)
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("about:")) {
        void route.continue();
      } else {
        void route.abort();
      }
    });

    await page.setContent(input.html, { waitUntil: "load" });
    const pdfBytes = await page.pdf({
      format: input.pageConfig.pageSize,
      landscape: input.pageConfig.orientation === "landscape",
      printBackground: true,
      displayHeaderFooter:
        input.pageConfig.includeHeader ||
        input.pageConfig.includeFooter ||
        input.pageConfig.includePageNumbers,
      headerTemplate: input.pageConfig.includeHeader
        ? `<div style="font-size:8px;color:#666;width:100%;padding:0 20px;display:flex;justify-content:space-between;"><span>${(input.pageConfig.headerText || input.title).replace(/</g, "&lt;")}</span><span>BriefReady</span></div>`
        : "<span></span>",
      footerTemplate:
        input.pageConfig.includeFooter || input.pageConfig.includePageNumbers
          ? `<div style="font-size:8px;color:#666;width:100%;padding:0 20px;display:flex;justify-content:space-between;"><span>${(input.pageConfig.footerText || "").replace(/</g, "&lt;")}</span>${
              input.pageConfig.includePageNumbers
                ? '<span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>'
                : "<span></span>"
            }</div>`
          : "<span></span>",
      margin: {
        top: `${input.pageConfig.marginTopMm}mm`,
        right: `${input.pageConfig.marginRightMm}mm`,
        bottom: `${input.pageConfig.marginBottomMm}mm`,
        left: `${input.pageConfig.marginLeftMm}mm`,
      },
    });
    return Buffer.from(pdfBytes);
  } finally {
    await browser.close();
  }
}

async function renderHtmlToImageArchiveOrSingle(input: {
  html: string;
  format: "png" | "jpeg";
  pageConfig: PageConfig;
  imageDpi?: number;
}): Promise<{ buffer: Buffer; contentType: string; ext: string }> {
  const scale = input.imageDpi === 200 ? 2 : input.imageDpi === 150 ? 1.5 : 1;
  const browser = await launchChromiumBrowser();
  try {
    const context = await browser.newContext({
      viewport: {
        width: input.pageConfig.orientation === "landscape" ? 1122 : 794,
        height: input.pageConfig.orientation === "landscape" ? 794 : 1122,
      },
      deviceScaleFactor: scale,
    });
    const page = await context.newPage();
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("about:")) {
        void route.continue();
      } else {
        void route.abort();
      }
    });
    await page.setContent(input.html, { waitUntil: "load" });
    const imgBuf = await page.screenshot({
      type: input.format,
      quality: input.format === "jpeg" ? 90 : undefined,
      fullPage: true,
    });
    return {
      buffer: Buffer.from(imgBuf),
      contentType: input.format === "png" ? "image/png" : "image/jpeg",
      ext: input.format,
    };
  } finally {
    await browser.close();
  }
}

async function renderTiptapToDocxBuffer(input: {
  title: string;
  tiptapJson: Record<string, unknown>;
  pageConfig: PageConfig;
  evidenceAppendix?: Array<{ id: string; sourceName: string; excerpt: string }>;
}): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [];

  const toTextRuns = (nodes?: TiptapNode[]): TextRun[] => {
    if (!nodes) return [];
    const runs: TextRun[] = [];
    for (const n of nodes) {
      if (n.type === "text") {
        const marks = n.marks || [];
        const textStyle = marks.find((m) => m.type === "textStyle");
        const rawColor =
          typeof textStyle?.attrs?.color === "string" ? textStyle.attrs.color.trim() : "";
        const hexColor = /^#[0-9a-fA-F]{6}$/.test(rawColor)
          ? rawColor.slice(1).toUpperCase()
          : undefined;
        const rawFontSize =
          typeof textStyle?.attrs?.fontSize === "string"
            ? textStyle.attrs.fontSize.trim()
            : "";
        const pxMatch = rawFontSize.match(/^(\d+(?:\.\d+)?)px$/i);
        const halfPtSize = pxMatch
          ? Math.max(12, Math.min(96, Math.round(Number(pxMatch[1]) * 0.75 * 2)))
          : undefined;
        const fontFamily =
          typeof textStyle?.attrs?.fontFamily === "string"
            ? textStyle.attrs.fontFamily.trim()
            : undefined;
        runs.push(
          new TextRun({
            text: n.text || "",
            bold: marks.some((m) => m.type === "bold"),
            italics: marks.some((m) => m.type === "italic"),
            underline: marks.some((m) => m.type === "underline") ? {} : undefined,
            strike: marks.some((m) => m.type === "strike"),
            superScript: marks.some((m) => m.type === "superscript"),
            subScript: marks.some((m) => m.type === "subscript"),
            ...(hexColor ? { color: hexColor } : {}),
            ...(halfPtSize ? { size: halfPtSize } : {}),
            ...(fontFamily ? { font: fontFamily } : {}),
          })
        );
      } else if (n.type === "dynamicField") {
        const val =
          typeof n.attrs?.resolvedValue === "string"
            ? n.attrs.resolvedValue
            : "To be confirmed.";
        runs.push(new TextRun({ text: val }));
      } else if (n.type === "hardBreak") {
        runs.push(new TextRun({ break: 1 }));
      }
    }
    return runs;
  };

  const docNode = input.tiptapJson as unknown as TiptapNode;
  for (const node of docNode.content || []) {
    if (node.type === "heading") {
      const lvl = Number(node.attrs?.level || 2);
      const heading =
        lvl === 1
          ? HeadingLevel.HEADING_1
          : lvl === 2
          ? HeadingLevel.HEADING_2
          : lvl === 3
          ? HeadingLevel.HEADING_3
          : HeadingLevel.HEADING_4;
      const indentCount = Number(node.attrs?.indent || 0);
      const lineHt = Number(node.attrs?.lineHeight || 0);
      children.push(
        new Paragraph({
          heading,
          ...(indentCount > 0 ? { indent: { left: Math.min(indentCount, 6) * 360 } } : {}),
          ...(lineHt > 0 ? { spacing: { line: Math.round(lineHt * 240) } } : {}),
          children: toTextRuns(node.content),
        })
      );
    } else if (node.type === "paragraph") {
      const indentCount = Number(node.attrs?.indent || 0);
      const lineHt = Number(node.attrs?.lineHeight || 0);
      children.push(
        new Paragraph({
          alignment:
            node.attrs?.textAlign === "center"
              ? AlignmentType.CENTER
              : node.attrs?.textAlign === "right"
              ? AlignmentType.RIGHT
              : node.attrs?.textAlign === "justify"
              ? AlignmentType.JUSTIFIED
              : AlignmentType.LEFT,
          ...(indentCount > 0 ? { indent: { left: Math.min(indentCount, 6) * 360 } } : {}),
          children: toTextRuns(node.content),
          spacing: {
            after: 120,
            ...(lineHt > 0 ? { line: Math.round(lineHt * 240) } : {}),
          },
        })
      );
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      for (const li of node.content || []) {
        const runs = (li.content || []).flatMap((c) => toTextRuns(c.content));
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            children: runs,
          })
        );
      }
    } else if (node.type === "taskList") {
      for (const ti of node.content || []) {
        const prefix = ti.attrs?.checked ? "☑ " : "☐ ";
        const runs = (ti.content || []).flatMap((c) => toTextRuns(c.content));
        children.push(
          new Paragraph({
            children: [new TextRun({ text: prefix }), ...runs],
          })
        );
      }
    } else if (node.type === "pageBreak") {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    } else if (node.type === "table") {
      const rows = (node.content || []).map(
        (tr) =>
          new TableRow({
            children: (tr.content || []).map(
              (cell) =>
                new TableCell({
                  children: (cell.content || []).map(
                    (p) => new Paragraph({ children: toTextRuns(p.content) })
                  ),
                })
            ),
          })
      );
      if (rows.length > 0) {
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows,
          })
        );
      }
    }
  }

  if (input.evidenceAppendix && input.evidenceAppendix.length > 0) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        children: [new TextRun({ text: "Evidence Appendix" })],
      })
    );
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: ["Evidence ID", "Source", "Excerpt"].map(
              (h) =>
                new TableCell({
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: h, bold: true })],
                    }),
                  ],
                })
            ),
          }),
          ...input.evidenceAppendix.map(
            (e) =>
              new TableRow({
                children: [e.id, e.sourceName, e.excerpt].map(
                  (val) =>
                    new TableCell({
                      children: [new Paragraph({ children: [new TextRun({ text: val })] })],
                    })
                ),
              })
          ),
        ],
      })
    );
  }

  const doc = new DocxDocument({
    sections: [
      {
        headers: input.pageConfig.includeHeader
          ? {
              default: new Header({
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: input.pageConfig.headerText || input.title,
                        size: 16,
                        color: "666666",
                      }),
                    ],
                  }),
                ],
              }),
            }
          : undefined,
        footers: input.pageConfig.includeFooter
          ? {
              default: new Footer({
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: input.pageConfig.footerText || "BriefReady Document",
                        size: 16,
                        color: "666666",
                      }),
                    ],
                  }),
                ],
              }),
            }
          : undefined,
        children,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

async function renderProjectRequirementsSpreadsheet(input: {
  projectId: string;
  format: "csv" | "xlsx";
}): Promise<Buffer> {
  const ctx = await buildAuthorizedProjectContext(input.projectId);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Requirements Traceability");

  sheet.columns = [
    { header: "Requirement ID", key: "code", width: 16 },
    { header: "Title", key: "title", width: 32 },
    { header: "Status", key: "status", width: 16 },
    { header: "Priority", key: "priority", width: 14 },
    { header: "Description", key: "description", width: 48 },
    { header: "Evidence IDs", key: "evidenceIds", width: 24 },
  ];

  const allRows = [
    ...ctx.confirmedRequirements.map((r) => ({ ...r, status: "confirmed" })),
    ...ctx.unclearRequirements.map((r) => ({
      ...r,
      status: "unclear",
      priority: "medium",
    })),
    ...ctx.missingRequirements.map((r) => ({
      ...r,
      status: "missing",
      priority: "medium",
      evidenceIds: [] as string[],
    })),
    ...ctx.conflictingRequirements.map((r) => ({
      ...r,
      status: "conflicting",
      priority: "high",
    })),
  ];

  for (const r of allRows) {
    sheet.addRow({
      code: sanitizeSpreadsheetCell(r.reqCode),
      title: sanitizeSpreadsheetCell(r.title),
      status: sanitizeSpreadsheetCell(r.status),
      priority: sanitizeSpreadsheetCell(r.priority),
      description: sanitizeSpreadsheetCell(r.description),
      evidenceIds: sanitizeSpreadsheetCell(r.evidenceIds.join(", ")),
    });
  }

  if (input.format === "csv") {
    const csvBuf = await workbook.csv.writeBuffer();
    return Buffer.from(csvBuf);
  }
  const xlsxBuf = await workbook.xlsx.writeBuffer();
  return Buffer.from(xlsxBuf);
}

export async function exportDocumentVersion(input: {
  documentId: string;
  documentVersionId?: string;
  ownerId: string;
  createdBy: string;
  format: ExportFormatType;
  settings?: ExportRequestSettings;
}) {
  const found = await getAuthorizedDocument(input.documentId, input.ownerId);
  if (!found || found === "forbidden") return found;

  const targetVersionId =
    input.documentVersionId || found.row.current_version_id;
  if (!targetVersionId) {
    throw new Error("Document has no saved version to export.");
  }

  const ver = await getDocumentVersion(found.row.id, targetVersionId, input.ownerId);
  if (!ver || ver === "forbidden") {
    throw new Error("Target document version not found.");
  }

  const settings: ExportRequestSettings = input.settings ?? {};
  const settingsHash = hashSettings(settings);
  const db = getDb();

  // Check export cache for immutable version + format + settingsHash + rendererVersion
  const cached = (await db
    .prepare(
      `SELECT * FROM document_exports
       WHERE document_version_id = ? AND format = ? AND settings_hash = ? AND renderer_version = ?
       LIMIT 1`
    )
    .get(ver.id, input.format, settingsHash, RENDERER_VERSION)) as
    | {
        id: string;
        document_id: string;
        document_version_id: string;
        format: ExportFormatType;
        file_asset_id: string;
        renderer_version: string;
        created_at: string;
      }
    | undefined;

  if (cached) {
    const asset = await getFileAssetMeta(cached.file_asset_id);
    if (asset) {
      return {
        id: cached.id,
        documentId: cached.document_id,
        documentVersionId: cached.document_version_id,
        format: cached.format,
        filename: asset.original_filename,
        byteSize: asset.byte_size,
        rendererVersion: cached.renderer_version,
        createdAt: cached.created_at,
        cached: true,
      };
    }
  }

  const baseName = sanitizeSlug(settings.filename || found.row.title);
  const pageCfg: PageConfig = {
    ...ver.pageConfigurationSnapshot,
    ...(settings.pageSize ? { pageSize: settings.pageSize } : {}),
    ...(settings.orientation ? { orientation: settings.orientation } : {}),
    ...(settings.includeCoverPage !== undefined
      ? { includeCoverPage: settings.includeCoverPage }
      : {}),
    ...(settings.includePageNumbers !== undefined
      ? { includePageNumbers: settings.includePageNumbers }
      : {}),
    ...(settings.headerText !== undefined ? { headerText: settings.headerText } : {}),
    ...(settings.footerText !== undefined ? { footerText: settings.footerText } : {}),
  };

  let outBuffer: Buffer;
  let contentType: string;
  let filename: string;

  if (found.row.editor_type === "pdf") {
    if (!ver.pdfAssetId) {
      throw new Error("PDF version has no stored file bytes.");
    }
    const { buffer: pdfBytes } = await readFileAssetBuffer(ver.pdfAssetId);

    if (input.format === "pdf") {
      if (settings.flattenAnnotations) {
        const pdfDoc = await PDFDocument.load(pdfBytes);
        try {
          pdfDoc.getForm().flatten();
        } catch {
          // ignore if no AcroForm
        }
        outBuffer = Buffer.from(await pdfDoc.save());
      } else {
        outBuffer = pdfBytes;
      }
      contentType = "application/pdf";
      filename = `${baseName}-v${ver.versionNumber}.pdf`;
    } else if (input.format === "png" || input.format === "jpeg") {
      const pdfDoc = await PDFDocument.load(pdfBytes);
      const count = pdfDoc.getPageCount();
      const html = renderDocumentToHtml({
        title: found.row.title,
        tiptapJson: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 1 },
              content: [{ type: "text", text: found.row.title }],
            },
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: `PDF Document (${count} page(s)) · Version v${ver.versionNumber}`,
                },
              ],
            },
          ],
        },
        themeConfig: ver.themeSnapshot,
        pageConfig: pageCfg,
      });
      const rendered = await renderHtmlToImageArchiveOrSingle({
        html,
        format: input.format,
        pageConfig: pageCfg,
        imageDpi: settings.imageDpi,
      });
      outBuffer = rendered.buffer;
      contentType = rendered.contentType;
      filename = `${baseName}-v${ver.versionNumber}.${rendered.ext}`;
    } else {
      throw new Error(
        `Format '${input.format}' is not directly supported for PDF documents. Use Reconstruct to convert to native first.`
      );
    }
  } else {
    // Native Document Export Matrix
    const tiptapJson = ver.nativeJson || { type: "doc", content: [] };
    const ctx = await buildAuthorizedProjectContext(found.row.project_id);
    const appendix = settings.includeEvidenceAppendix
      ? ctx.evidenceItems.map((e) => ({
          id: e.id,
          sourceName: e.sourceName,
          excerpt: e.excerpt,
        }))
      : undefined;

    if (input.format === "md") {
      outBuffer = Buffer.from(tiptapJsonToMarkdown(tiptapJson), "utf8");
      contentType = "text/markdown; charset=utf-8";
      filename = `${baseName}-v${ver.versionNumber}.md`;
    } else if (input.format === "txt") {
      outBuffer = Buffer.from(tiptapJsonToPlainText(tiptapJson), "utf8");
      contentType = "text/plain; charset=utf-8";
      filename = `${baseName}-v${ver.versionNumber}.txt`;
    } else if (input.format === "docx") {
      outBuffer = await renderTiptapToDocxBuffer({
        title: found.row.title,
        tiptapJson,
        pageConfig: pageCfg,
        evidenceAppendix: appendix,
      });
      contentType =
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      filename = `${baseName}-v${ver.versionNumber}.docx`;
    } else if (input.format === "csv" || input.format === "xlsx") {
      outBuffer = await renderProjectRequirementsSpreadsheet({
        projectId: found.row.project_id,
        format: input.format,
      });
      contentType =
        input.format === "csv"
          ? "text/csv; charset=utf-8"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      filename = `${baseName}-v${ver.versionNumber}.${input.format}`;
    } else {
      const html = renderDocumentToHtml({
        title: found.row.title,
        tiptapJson,
        themeConfig: ver.themeSnapshot as ThemeConfig,
        pageConfig: pageCfg,
        clientName: ctx.project.clientName,
        projectName: ctx.project.name,
        versionNumber: ver.versionNumber,
        evidenceAppendix: appendix,
      });

      if (input.format === "pdf") {
        outBuffer = await renderHtmlToPdfBuffer({
          html,
          pageConfig: pageCfg,
          title: found.row.title,
        });
        contentType = "application/pdf";
        filename = `${baseName}-v${ver.versionNumber}.pdf`;
      } else {
        // PNG / JPEG
        const rendered = await renderHtmlToImageArchiveOrSingle({
          html,
          format: input.format,
          pageConfig: pageCfg,
          imageDpi: settings.imageDpi,
        });
        // If multi-page ZIP requested or default single raster
        if (settings.pageRange && settings.pageRange.includes("-")) {
          const zip = new JSZip();
          zip.file(`page-1.${rendered.ext}`, rendered.buffer);
          outBuffer = Buffer.from(await zip.generateAsync({ type: "nodebuffer" }));
          contentType = "application/zip";
          filename = `${baseName}-v${ver.versionNumber}-images.zip`;
        } else {
          outBuffer = rendered.buffer;
          contentType = rendered.contentType;
          filename = `${baseName}-v${ver.versionNumber}.${rendered.ext}`;
        }
      }
    }
  }

  const asset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: found.row.project_id,
    buffer: outBuffer,
    contentType,
    originalFilename: filename,
  });

  const exportId = `exp_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO document_exports (
      id, document_id, document_version_id, owner_id, format,
      export_settings_json, settings_hash, file_asset_id, renderer_version,
      created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    exportId,
    found.row.id,
    ver.id,
    input.ownerId,
    input.format,
    JSON.stringify(settings),
    settingsHash,
    asset.id,
    RENDERER_VERSION,
    input.createdBy,
    now
  );

  return {
    id: exportId,
    documentId: found.row.id,
    documentVersionId: ver.id,
    format: input.format,
    filename: asset.original_filename,
    byteSize: asset.byte_size,
    rendererVersion: RENDERER_VERSION,
    createdAt: now,
    cached: false,
  };
}

export async function listDocumentExports(documentId: string, ownerId: string) {
  const found = await getAuthorizedDocument(documentId, ownerId);
  if (!found || found === "forbidden") return found;
  const db = getDb();
  const rows = (await db
    .prepare(
      `SELECT e.*, fa.original_filename, fa.byte_size, fa.content_type
       FROM document_exports e
       JOIN file_assets fa ON fa.id = e.file_asset_id
       WHERE e.document_id = ? AND e.owner_id = ?
       ORDER BY e.created_at DESC`
    )
    .all(found.row.id, ownerId)) as Array<{
    id: string;
    document_id: string;
    document_version_id: string;
    format: ExportFormatType;
    renderer_version: string;
    created_at: string;
    original_filename: string;
    byte_size: number;
    content_type: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    documentVersionId: r.document_version_id,
    format: r.format,
    filename: r.original_filename,
    byteSize: r.byte_size,
    contentType: r.content_type,
    rendererVersion: r.renderer_version,
    createdAt: r.created_at,
  }));
}

export async function getAuthorizedExportDownload(exportId: string, ownerId: string) {
  const db = getDb();
  const row = (await db
    .prepare("SELECT * FROM document_exports WHERE id = ?")
    .get(exportId)) as
    | {
        id: string;
        owner_id: string;
        file_asset_id: string;
        format: ExportFormatType;
      }
    | undefined;
  if (!row) return null;
  if (row.owner_id !== ownerId) return "forbidden" as const;

  const { meta, buffer } = await readFileAssetBuffer(row.file_asset_id);
  return { meta, buffer };
}
