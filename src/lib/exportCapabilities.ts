import type { DocumentDto, ExportFormatType } from "@/lib/documentsApi";

export interface ExportFormatDescriptor {
  id: ExportFormatType;
  name: string;
  extension: string;
  group: "primary" | "secondary";
  description: string;
  isSupported: boolean;
  unsupportedReason?: string;
  reconstructRecommended?: boolean;
}

export function resolveDocumentExportCapabilities(
  doc: DocumentDto | null,
  hasStructuredRequirements = true
): ExportFormatDescriptor[] {
  const isPdf = doc?.editorType === "pdf";

  return [
    {
      id: "pdf",
      name: "PDF Document",
      extension: ".pdf",
      group: "primary",
      description: isPdf
        ? "Export the edited fixed-layout PDF with optional form flattening."
        : "Print-grade paginated PDF rendered via Chromium print CSS.",
      isSupported: Boolean(doc),
      unsupportedReason: doc ? undefined : "Select a document first.",
    },
    {
      id: "docx",
      name: "Word (DOCX)",
      extension: ".docx",
      group: "primary",
      description:
        "Editable Microsoft Word document preserving headings, tables, and lists.",
      isSupported: Boolean(doc) && !isPdf,
      unsupportedReason: !doc
        ? "Select a document first."
        : isPdf
        ? "DOCX requires an editable native document."
        : undefined,
      reconstructRecommended: isPdf,
    },
    {
      id: "md",
      name: "Markdown",
      extension: ".md",
      group: "primary",
      description:
        "Clean structured Markdown with headings, tables, and unresolved markers.",
      isSupported: Boolean(doc) && !isPdf,
      unsupportedReason: !doc
        ? "Select a document first."
        : isPdf
        ? "Markdown requires an editable native document."
        : undefined,
      reconstructRecommended: isPdf,
    },
    {
      id: "txt",
      name: "Plain Text",
      extension: ".txt",
      group: "primary",
      description: isPdf
        ? "Extracted plain text from PDF pages (best-effort)."
        : "Deterministic plain-text export without markup.",
      isSupported: Boolean(doc) && !isPdf,
      unsupportedReason: !doc
        ? "Select a document first."
        : isPdf
        ? "Reconstruct as native document for clean text export."
        : undefined,
      reconstructRecommended: isPdf,
    },
    {
      id: "png",
      name: "PNG Image",
      extension: ".png / .zip",
      group: "secondary",
      description: "High-resolution rasterized page image(s).",
      isSupported: Boolean(doc),
      unsupportedReason: doc ? undefined : "Select a document first.",
    },
    {
      id: "jpeg",
      name: "JPEG Image",
      extension: ".jpg / .zip",
      group: "secondary",
      description: "Compressed rasterized page image(s).",
      isSupported: Boolean(doc),
      unsupportedReason: doc ? undefined : "Select a document first.",
    },
    {
      id: "csv",
      name: "CSV Matrix",
      extension: ".csv",
      group: "secondary",
      description: "Structured requirements, statuses, and evidence IDs.",
      isSupported: Boolean(doc) && !isPdf && hasStructuredRequirements,
      unsupportedReason: !doc
        ? "Select a document first."
        : isPdf
        ? "CSV requires a native project document."
        : !hasStructuredRequirements
        ? "No structured requirements available."
        : undefined,
    },
    {
      id: "xlsx",
      name: "Excel (XLSX)",
      extension: ".xlsx",
      group: "secondary",
      description: "Traceability workbook with formula-injection protection.",
      isSupported: Boolean(doc) && !isPdf && hasStructuredRequirements,
      unsupportedReason: !doc
        ? "Select a document first."
        : isPdf
        ? "XLSX requires a native project document."
        : !hasStructuredRequirements
        ? "No structured requirements available."
        : undefined,
    },
  ];
}
