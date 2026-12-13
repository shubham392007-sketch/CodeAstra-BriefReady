import type { PdfEditingCapabilities } from "./types.js";

export interface DeepPdfEditingAdapter {
  readonly providerName: "onlyoffice";
  isConfigured(): boolean;
  isEnabled(): boolean;
  getStatusMessage(): string;
}

class OnlyOfficeDisabledAdapter implements DeepPdfEditingAdapter {
  readonly providerName = "onlyoffice" as const;

  isConfigured(): boolean {
    return Boolean(process.env.ONLYOFFICE_DOCSERVER_URL);
  }

  isEnabled(): boolean {
    return false;
  }

  getStatusMessage(): string {
    return "ONLYOFFICE deep PDF text-reflow adapter is disabled until explicit licensing and deployment approval.";
  }
}

export const deepPdfEditingAdapter: DeepPdfEditingAdapter =
  new OnlyOfficeDisabledAdapter();

export function getPdfEditingCapabilities(): PdfEditingCapabilities {
  return {
    canView: true,
    canAnnotate: true,
    canFillForms: true,
    canCreateForms: true,
    canSignVisual: true,
    canSignCryptographic: false,
    canManagePages: true,
    canRedactPermanent: false,
    canEditExistingTextInPlace: true,
    deepEditorProvider: deepPdfEditingAdapter.isEnabled() ? "onlyoffice" : "none",
    deepEditorEnabled: deepPdfEditingAdapter.isEnabled(),
    honestAlternatives: [
      "Select and replace/delete bounded PDF text lines via PyMuPDF content-stream redaction & reinsertion (standard Helvetica/Times/Courier font mapping).",
      "Inspect, move, resize, replace, delete, or add embedded PDF images on any page.",
      "Use 'Reconstruct and Open in Studio' to convert the PDF into a full-reflow TipTap native document.",
    ],
  };
}
