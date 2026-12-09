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
    canRedactPermanent: true,
    canEditExistingTextInPlace: false,
    deepEditorProvider: deepPdfEditingAdapter.isEnabled() ? "onlyoffice" : "none",
    deepEditorEnabled: deepPdfEditingAdapter.isEnabled(),
    honestAlternatives: [
      "Edit the native original in Document Studio (if generated from a native document).",
      "Add new text boxes, annotations, form fields, signatures, or page operations in this PDF editor.",
      "Use 'Reconstruct and Revise with AI' to convert the PDF into a linked editable native document.",
    ],
  };
}
