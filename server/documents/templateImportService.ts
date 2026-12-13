import crypto from "node:crypto";
import JSZip from "jszip";
import mammoth from "mammoth";
import { PDFDocument } from "pdf-lib";
import { extractPdfTextFromBuffer } from "./pdfTextExtractor.js";
import {
  saveFileAsset,
  validateDocxBuffer,
  validatePdfBuffer,
} from "./storage.js";
import { createCustomTemplate } from "./templateService.js";
import type {
  FixedPdfFieldMapping,
  SemanticSectionDefinition,
} from "./types.js";

const MAX_DOCX_ARCHIVE_ENTRIES = 500;
const MAX_DOCX_UNCOMPRESSED_BYTES = 40 * 1024 * 1024;

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripUnsafeHtml(html: string): { clean: string; strippedWarnings: string[] } {
  const warnings: string[] = [];
  let clean = html;
  if (/<(script|iframe|object|embed|svg|form)/i.test(clean)) {
    warnings.push("Unsafe embedded tags (script/iframe/object/svg/form) were stripped.");
  }
  clean = clean
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<(iframe|object|embed|svg|form)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(iframe|object|embed|svg|form)[^>]*\/?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
  return { clean, strippedWarnings: warnings };
}

function inlineHtmlToTiptap(html: string): Record<string, unknown>[] {
  const clean = html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
  const text = decodeHtmlEntities(clean).replace(/\s+\n/g, "\n").trim();
  if (!text) return [];
  return [{ type: "text", text }];
}

export function sanitizedHtmlToTiptap(html: string): {
  tiptapJson: Record<string, unknown>;
  sections: SemanticSectionDefinition[];
} {
  const content: Record<string, unknown>[] = [];
  const sections: SemanticSectionDefinition[] = [];
  let currentSectionId = "imported_intro";

  const blockRegex =
    /<(h[1-4]|p|ul|ol|table|blockquote)[^>]*>([\s\S]*?)<\/\1>|<hr\s*\/?>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(html)) !== null) {
    const tag = (match[1] || "hr").toLowerCase();
    const inner = match[2] || "";

    if (tag === "hr") {
      content.push({ type: "horizontalRule" });
      continue;
    }

    if (tag.startsWith("h")) {
      const level = Number(tag[1]) || 2;
      const inline = inlineHtmlToTiptap(inner);
      if (inline.length === 0) continue;
      const titleText = String(inline[0].text || "Section");
      currentSectionId = `sec_${crypto.randomUUID().slice(0, 6)}`;
      sections.push({
        sectionId: currentSectionId,
        title: titleText.slice(0, 120),
        description: "Imported heading section.",
        required: false,
        defaultBlockType: "paragraph",
      });
      content.push({
        type: "heading",
        attrs: {
          level: Math.min(Math.max(level, 1), 4),
          blockId: `blk_${crypto.randomUUID().slice(0, 8)}`,
          sectionId: currentSectionId,
        },
        content: inline,
      });
      continue;
    }

    if (tag === "p" || tag === "blockquote") {
      const inline = inlineHtmlToTiptap(inner);
      if (inline.length === 0) continue;
      content.push({
        type: tag === "blockquote" ? "blockquote" : "paragraph",
        attrs: {
          blockId: `blk_${crypto.randomUUID().slice(0, 8)}`,
          sectionId: currentSectionId,
        },
        content:
          tag === "blockquote"
            ? [{ type: "paragraph", content: inline }]
            : inline,
      });
      continue;
    }

    if (tag === "ul" || tag === "ol") {
      const items: Record<string, unknown>[] = [];
      const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRegex.exec(inner)) !== null) {
        const inline = inlineHtmlToTiptap(liMatch[1]);
        if (inline.length > 0) {
          items.push({
            type: "listItem",
            content: [{ type: "paragraph", content: inline }],
          });
        }
      }
      if (items.length > 0) {
        content.push({
          type: tag === "ul" ? "bulletList" : "orderedList",
          attrs: {
            blockId: `blk_${crypto.randomUUID().slice(0, 8)}`,
            sectionId: currentSectionId,
          },
          content: items,
        });
      }
      continue;
    }

    if (tag === "table") {
      const rows: Record<string, unknown>[] = [];
      const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      let trMatch: RegExpExecArray | null;
      while ((trMatch = trRegex.exec(inner)) !== null) {
        const cells: Record<string, unknown>[] = [];
        const cellRegex = /<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi;
        let cellMatch: RegExpExecArray | null;
        while ((cellMatch = cellRegex.exec(trMatch[1])) !== null) {
          const isHeader = cellMatch[1].toLowerCase() === "th" && rows.length === 0;
          const inline = inlineHtmlToTiptap(cellMatch[2]);
          cells.push({
            type: isHeader ? "tableHeader" : "tableCell",
            content: [
              {
                type: "paragraph",
                content: inline.length > 0 ? inline : [{ type: "text", text: "" }],
              },
            ],
          });
        }
        if (cells.length > 0) {
          rows.push({ type: "tableRow", content: cells });
        }
      }
      if (rows.length > 0) {
        content.push({
          type: "table",
          attrs: {
            blockId: `blk_${crypto.randomUUID().slice(0, 8)}`,
            sectionId: currentSectionId,
          },
          content: rows,
        });
      }
    }
  }

  if (content.length === 0) {
    content.push({
      type: "paragraph",
      attrs: { blockId: "blk_empty", sectionId: "imported_intro" },
      content: [{ type: "text", text: "Imported document content." }],
    });
  }

  if (sections.length === 0) {
    sections.push({
      sectionId: "imported_intro",
      title: "Imported Content",
      description: "Imported template body.",
      required: true,
      defaultBlockType: "paragraph",
    });
  }

  return {
    tiptapJson: { type: "doc", content },
    sections,
  };
}

export async function importDocxTemplate(input: {
  ownerId: string;
  createdBy: string;
  filename: string;
  buffer: Buffer;
  name?: string;
  category?: string;
}) {
  validateDocxBuffer(input.buffer);

  // Archive expansion & entry count guard (zip-bomb protection)
  const zip = await JSZip.loadAsync(input.buffer);
  const entries = Object.values(zip.files);
  if (entries.length > MAX_DOCX_ARCHIVE_ENTRIES) {
    throw new Error("DOCX archive contains too many entries.");
  }
  let totalUncompressed = 0;
  for (const entry of entries) {
    if (!entry.dir) {
      const data = await entry.async("uint8array");
      totalUncompressed += data.byteLength;
      if (totalUncompressed > MAX_DOCX_UNCOMPRESSED_BYTES) {
        throw new Error("DOCX archive exceeds safe uncompressed size limit.");
      }
    }
  }

  const asset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: null,
    buffer: input.buffer,
    contentType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    originalFilename: input.filename,
  });

  const result = await mammoth.convertToHtml(
    { buffer: input.buffer },
    {
      convertImage: mammoth.images.imgElement(() => {
        return Promise.resolve({ src: "" });
      }),
    }
  );

  const warnings: string[] = [
    "DOCX import preserves headings, paragraphs, lists, and basic tables. Complex Word positioning, macros, and custom styles are not guaranteed.",
  ];
  for (const msg of result.messages) {
    if (msg.message) warnings.push(msg.message);
  }

  const { clean, strippedWarnings } = stripUnsafeHtml(result.value);
  warnings.push(...strippedWarnings);

  const { tiptapJson, sections } = sanitizedHtmlToTiptap(clean);

  const template = await createCustomTemplate({
    ownerId: input.ownerId,
    createdBy: input.createdBy,
    name:
      input.name?.trim() ||
      input.filename.replace(/\.docx$/i, "") ||
      "Imported DOCX Template",
    description: "Imported from DOCX via Mammoth.js.",
    category: input.category || "Custom Templates",
    representation: "native",
    semanticSections: sections,
    nativeTemplateJson: tiptapJson,
    originalFileAssetId: asset.id,
    importWarnings: warnings,
  });

  return { template, warnings };
}

export async function importPdfTemplate(input: {
  ownerId: string;
  createdBy: string;
  filename: string;
  buffer: Buffer;
  mode: "reconstruct" | "fixed_pdf";
  name?: string;
  category?: string;
}) {
  validatePdfBuffer(input.buffer);

  const asset = await saveFileAsset({
    ownerId: input.ownerId,
    projectId: null,
    buffer: input.buffer,
    contentType: "application/pdf",
    originalFilename: input.filename,
  });

  const pdfDoc = await PDFDocument.load(input.buffer, { ignoreEncryption: false });
  const pages = pdfDoc.getPages();

  if (input.mode === "fixed_pdf") {
    const form = pdfDoc.getForm();
    const mappings: FixedPdfFieldMapping[] = [];
    for (const field of form.getFields()) {
      const widgets = field.acroField.getWidgets();
      const firstWidget = widgets[0];
      if (!firstWidget) continue;
      const rect = firstWidget.getRectangle();
      mappings.push({
        id: `fpdf_${crypto.randomUUID().slice(0, 8)}`,
        pageIndex: 0,
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.max(40, Math.round(rect.width)),
        height: Math.max(16, Math.round(rect.height)),
        fieldId: field.getName(),
        bindingKey: "project.name",
        font: "Helvetica",
        fontSize: 10,
        color: "#111827",
        alignment: "left",
        overflowPolicy: "shrink",
        pdfFormFieldName: field.getName(),
      });
    }

    const warnings = [
      `Fixed-layout PDF preserved (${pages.length} page(s)). ${mappings.length} existing AcroForm field(s) detected. Add or map regions in PDF coordinates.`,
    ];

    const template = await createCustomTemplate({
      ownerId: input.ownerId,
      createdBy: input.createdBy,
      name:
        input.name?.trim() ||
        input.filename.replace(/\.pdf$/i, "") ||
        "Fixed PDF Template",
      description: "Fixed-layout PDF background template.",
      category: input.category || "Custom Templates",
      representation: "fixed_pdf",
      originalFileAssetId: asset.id,
      fixedPdfFieldMappings: mappings,
      importWarnings: warnings,
    });

    return { template, warnings };
  }

  // Mode A: Reconstruct as editable native document
  const extracted = await extractPdfTextFromBuffer(input.buffer);
  const lines = (extracted.text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const content: Record<string, unknown>[] = [
    {
      type: "heading",
      attrs: { level: 1, blockId: "blk_pdf_h1", sectionId: "reconstructed" },
      content: [
        {
          type: "text",
          text: input.name?.trim() || input.filename.replace(/\.pdf$/i, ""),
        },
      ],
    },
  ];

  for (const line of lines.slice(0, 200)) {
    const isHeading = line.length < 70 && /^[A-Z0-9][A-Za-z0-9\s\-:&/]+$/.test(line);
    content.push({
      type: isHeading ? "heading" : "paragraph",
      attrs: {
        ...(isHeading ? { level: 2 } : {}),
        blockId: `blk_${crypto.randomUUID().slice(0, 8)}`,
        sectionId: "reconstructed",
      },
      content: [{ type: "text", text: line }],
    });
  }

  const warnings = [
    "Reconstructed from PDF text/OCR into an editable native template. Original visual layout may differ; review and map dynamic fields before saving.",
    ...extracted.warnings,
  ];

  const template = await createCustomTemplate({
    ownerId: input.ownerId,
    createdBy: input.createdBy,
    name:
      input.name?.trim() ||
      `${input.filename.replace(/\.pdf$/i, "")} (Reconstructed)`,
    description: "Reconstructed editable template from uploaded PDF.",
    category: input.category || "Custom Templates",
    representation: "native",
    nativeTemplateJson: { type: "doc", content },
    originalFileAssetId: asset.id,
    importWarnings: warnings,
  });

  return { template, warnings };
}
