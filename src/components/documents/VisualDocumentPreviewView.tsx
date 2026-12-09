import React, { useCallback, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  PDFViewer,
  type DocumentManagerPlugin,
  type PluginRegistry,
  type ZoomPlugin,
} from "@embedpdf/react-pdf-viewer";
import { ArrowLeft, Download, Edit3, History, Loader2, RefreshCw } from "lucide-react";
import {
  fetchSavedVisualDocumentPdf,
  type DocumentDto,
} from "@/lib/documentsApi";

interface VisualDocumentPreviewViewProps {
  document: DocumentDto;
  onBack?: () => void;
}

export const VisualDocumentPreviewView: React.FC<
  VisualDocumentPreviewViewProps
> = ({ document: doc, onBack }) => {
  const navigate = useNavigate();
  const registryRef = useRef<PluginRegistry | null>(null);
  const [pdfLoading, setPdfLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const meta = (doc.draft?.nativeJson ?? {}) as {
    visualDesign?: { name?: string };
    editablePages?: Array<{ pageIndex: number }>;
  };
  const pageCount = meta.editablePages?.length ?? 1;

  const loadPdfInViewer = useCallback(async (docId: string, title: string) => {
    const registry = registryRef.current;
    if (!registry) return;
    setPdfLoading(true);
    setError(null);
    try {
      const { buffer } = await fetchSavedVisualDocumentPdf(docId);
      const docMgr = registry
        .getPlugin<DocumentManagerPlugin>("document-manager")
        ?.provides();
      if (!docMgr) {
        throw new Error("PDF preview engine is not ready.");
      }
      await docMgr.closeAllDocuments().toPromise();
      await docMgr
        .openDocumentBuffer({
          buffer,
          name: `${title}.pdf`,
          autoActivate: true,
        })
        .toPromise();
      window.setTimeout(() => {
        const zoom = registry.getPlugin<ZoomPlugin>("zoom")?.provides();
        zoom?.requestZoom(1);
      }, 150);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load PDF preview."
      );
    } finally {
      setPdfLoading(false);
    }
  }, []);

  return (
    <div
      data-testid="visual-document-readonly-preview"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-ink bg-cream-2 px-4 py-3 shadow-sm">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate("/app/documents"))}
            title="Back to Document Studio"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-ink bg-white hover:bg-haldi"
          >
            <ArrowLeft size={14} />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-display text-xl uppercase text-ink">
                {doc.title}
              </h2>
              {meta.visualDesign?.name && (
                <span className="rounded border border-ink/30 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-ink/80">
                  {meta.visualDesign.name}
                </span>
              )}
              <span className="rounded border border-ink/20 bg-white/80 px-2 py-0.5 font-mono text-[10px] text-ink/70">
                {pageCount} {pageCount === 1 ? "page" : "pages"} · Read-Only Preview
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-testid="preview-version-history-btn"
            onClick={() => navigate(`/app/documents/${doc.id}/versions`)}
            className="br-btn bg-white px-3.5 py-2 text-xs font-bold hover:bg-cream"
          >
            <History size={14} />
            <span>Version History</span>
          </button>
          <button
            type="button"
            data-testid="preview-export-btn"
            onClick={() =>
              navigate(
                `/app/exports?documentId=${encodeURIComponent(doc.id)}&projectId=${encodeURIComponent(doc.projectId)}`
              )
            }
            className="br-btn bg-white px-3.5 py-2 text-xs font-bold hover:bg-cream"
          >
            <Download size={14} />
            <span>Export</span>
          </button>
          <button
            type="button"
            data-testid="open-in-advanced-editor-btn"
            onClick={() => navigate(`/app/pdf-editor/${doc.id}`)}
            className="br-btn br-btn-haldi px-4 py-2 text-xs font-bold"
          >
            <Edit3 size={14} />
            <span>Open in Advanced Editor</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border-2 border-ink bg-[#FFD9C2] px-3.5 py-2.5 text-xs font-bold text-ink"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              setReloadTick((t) => t + 1);
              void loadPdfInViewer(doc.id, doc.title);
            }}
            className="br-btn br-btn-haldi px-3 py-1 text-[11px]"
          >
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      )}

      <div
        data-precision-surface="true"
        className="relative h-[75vh] min-h-[540px] overflow-hidden rounded-xl border-2 border-ink bg-[#D5D2CB]"
      >
        {pdfLoading && (
          <div className="absolute right-4 top-3 z-20 inline-flex items-center gap-2 rounded-full border-2 border-ink bg-cream px-3 py-1 font-mono text-[10px] font-bold shadow-sticker">
            <Loader2 size={12} className="animate-spin" />
            <span>Loading read-only preview...</span>
          </div>
        )}
        <PDFViewer
          key={`${doc.id}-${reloadTick}`}
          config={{
            wasmUrl: "/pdfium.wasm",
            worker: false,
            fontFallback: null,
            fonts: { ui: null, signature: null },
            theme: { preference: "light" },
            tabBar: "never",
            zoom: { defaultZoomLevel: 1 },
          }}
          style={{ width: "100%", height: "100%" }}
          onReady={(registry) => {
            registryRef.current = registry;
            void loadPdfInViewer(doc.id, doc.title);
          }}
        />
      </div>
    </div>
  );
};
