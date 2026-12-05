import React from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import type { PdfPageMock } from "@/data/mockPhase3";
import type { PdfToolId } from "./PDFToolbar";

interface PDFCanvasProps {
  fileName: string;
  page: PdfPageMock;
  totalPages: number;
  zoom: number;
  activeTool: PdfToolId;
  onZoomIn: () => void;
  onZoomOut: () => void;
}

export const PDFCanvas: React.FC<PDFCanvasProps> = ({
  fileName,
  page,
  totalPages,
  zoom,
  activeTool,
  onZoomIn,
  onZoomOut,
}) => (
  <div className="rounded-lg border-2 border-ink bg-cream-2 p-4 sm:p-6 shadow-card">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <span className="font-mono text-[11px] font-bold text-ink">
        Page {page.pageNumber} of {totalPages} · Tool: {activeTool}
      </span>

      <div className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-white px-2.5 py-1">
        <button
          type="button"
          onClick={onZoomOut}
          aria-label="Zoom out"
          className="p-0.5 text-ink hover:text-kesari"
        >
          <ZoomOut size={14} />
        </button>
        <span className="font-mono text-[11px] font-bold text-ink min-w-[42px] text-center">
          {zoom}%
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          aria-label="Zoom in"
          className="p-0.5 text-ink hover:text-kesari"
        >
          <ZoomIn size={14} />
        </button>
      </div>
    </div>

    {/* Neutral White PDF Page */}
    <div className="overflow-x-auto pb-2">
      <div
        style={{
          transform: `scale(${zoom / 100})`,
          transformOrigin: "top center",
        }}
        className="mx-auto min-h-[440px] max-w-2xl rounded border-2 border-ink bg-white p-6 sm:p-10 shadow-card transition-transform"
      >
        <div className="flex items-center justify-between border-b border-ink/20 pb-3 mb-5">
          <span className="font-mono text-[10px] font-bold uppercase text-ink/60">
            {fileName} (ILLUSTRATIVE SAMPLE PDF)
          </span>
          <span className="font-mono text-[10px] font-bold text-ink/60">
            {page.pageNumber} / {totalPages}
          </span>
        </div>

        <h3 className="font-display text-2xl uppercase text-ink mb-4">
          {page.title}
        </h3>

        <div className="space-y-3 font-ui text-sm leading-relaxed text-ink/90">
          {page.bodyLines.map((line, idx) => (
            <p key={idx}>{line}</p>
          ))}
        </div>

        <div className="mt-6 rounded-md border-[1.5px] border-ink bg-[#FBF3B5] p-3 font-mono text-xs font-semibold text-ink">
          {page.highlightNote}
        </div>
      </div>
    </div>
  </div>
);
