import React, { useState } from "react";
import { Download, Loader2, X } from "lucide-react";
import {
  downloadAuthorizedExport,
  exportDocumentApi,
  type DocumentDto,
  type ExportFormatType,
} from "@/lib/documentsApi";

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  document: DocumentDto | null;
  documentVersionId?: string;
}

export const ExportDialog: React.FC<ExportDialogProps> = ({
  open,
  onClose,
  document,
  documentVersionId,
}) => {
  const [format, setFormat] = useState<ExportFormatType>("pdf");
  const [filename, setFilename] = useState(document?.title || "document");
  const [includeCoverPage, setIncludeCoverPage] = useState(false);
  const [includePageNumbers, setIncludePageNumbers] = useState(true);
  const [includeEvidenceAppendix, setIncludeEvidenceAppendix] = useState(true);
  const [flattenAnnotations, setFlattenAnnotations] = useState(false);
  const [imageDpi, setImageDpi] = useState<96 | 150 | 200>(150);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open || !document) return null;

  const allowedFormats: ExportFormatType[] =
    document.editorType === "pdf"
      ? ["pdf", "png", "jpeg"]
      : ["pdf", "docx", "md", "txt", "png", "jpeg", "csv", "xlsx"];

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      const rec = await exportDocumentApi(document.id, {
        documentVersionId: documentVersionId || document.currentVersionId || undefined,
        format,
        settings: {
          filename,
          includeCoverPage,
          includePageNumbers,
          includeEvidenceAppendix,
          flattenAnnotations,
          imageDpi,
        },
      });
      await downloadAuthorizedExport(rec.id, rec.filename);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Export Document"
    >
      <div className="w-full max-w-md rounded-xl border-2 border-ink bg-cream p-5 shadow-card">
        <div className="flex items-center justify-between border-b border-ink/15 pb-3">
          <div>
            <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
              SHARED EXPORT SERVICE
            </span>
            <h2 className="font-display text-2xl uppercase text-ink">
              EXPORT {document.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
              FORMAT
            </label>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as ExportFormatType)}
              className="w-full rounded border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs font-semibold"
            >
              {allowedFormats.map((f) => (
                <option key={f} value={f}>
                  {f.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
              FILE NAME
            </label>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              className="w-full rounded border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs"
            />
          </div>

          {document.editorType === "native" && (format === "pdf" || format === "docx") && (
            <div className="space-y-1.5 rounded border border-ink/25 bg-cream-2 p-3">
              <label className="flex items-center gap-2 font-ui text-xs">
                <input
                  type="checkbox"
                  checked={includeCoverPage}
                  onChange={(e) => setIncludeCoverPage(e.target.checked)}
                />
                Include Cover Page
              </label>
              <label className="flex items-center gap-2 font-ui text-xs">
                <input
                  type="checkbox"
                  checked={includePageNumbers}
                  onChange={(e) => setIncludePageNumbers(e.target.checked)}
                />
                Include Page Numbers
              </label>
              <label className="flex items-center gap-2 font-ui text-xs">
                <input
                  type="checkbox"
                  checked={includeEvidenceAppendix}
                  onChange={(e) => setIncludeEvidenceAppendix(e.target.checked)}
                />
                Include Evidence Appendix
              </label>
            </div>
          )}

          {document.editorType === "pdf" && format === "pdf" && (
            <label className="flex items-center gap-2 rounded border border-ink/25 bg-cream-2 p-3 font-ui text-xs">
              <input
                type="checkbox"
                checked={flattenAnnotations}
                onChange={(e) => setFlattenAnnotations(e.target.checked)}
              />
              Flatten AcroForm fields
            </label>
          )}

          {(format === "png" || format === "jpeg") && (
            <div>
              <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                IMAGE RESOLUTION
              </label>
              <select
                value={imageDpi}
                onChange={(e) =>
                  setImageDpi(Number(e.target.value) as 96 | 150 | 200)
                }
                className="w-full rounded border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs"
              >
                <option value={96}>Standard (96 DPI)</option>
                <option value={150}>High (150 DPI)</option>
                <option value={200}>Print (200 DPI)</option>
              </select>
            </div>
          )}

          {error && (
            <p className="rounded border border-ink bg-[#FFD9C2] p-2 font-ui text-xs font-bold text-ink">
              {error}
            </p>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="br-btn br-btn-ghost px-4 py-2 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="br-btn br-btn-haldi px-5 py-2 text-xs"
          >
            {exporting ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            <span>{exporting ? "Exporting..." : "Generate & Download"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
