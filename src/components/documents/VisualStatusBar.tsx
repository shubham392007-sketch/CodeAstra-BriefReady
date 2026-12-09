import React, { useEffect, useState } from "react";
import { AlertTriangle, Minus, Plus } from "lucide-react";
import type { DocumentStatistics } from "@/components/documents/visualStatsAndSearch";

interface OverflowItem {
  pageNumber: number;
  pageName: string;
}

interface VisualStatusBarProps {
  currentPage: number;
  totalPages: number;
  stats: DocumentStatistics;
  zoomPercent: number;
  overflows?: OverflowItem[];
  onJumpToPage?: (pageIndex: number) => void;
  onChangeZoom: (nextZoom: number) => void;
  onFitPage: () => void;
  onFitWidth: () => void;
}

export const VisualStatusBar: React.FC<VisualStatusBarProps> = ({
  currentPage,
  totalPages,
  stats,
  zoomPercent,
  overflows = [],
  onJumpToPage,
  onChangeZoom,
  onFitPage,
  onFitWidth,
}) => {
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [zoomDraft, setZoomDraft] = useState(String(Math.round(zoomPercent)));

  useEffect(() => {
    setZoomDraft(String(Math.round(zoomPercent)));
  }, [zoomPercent]);

  const commitZoomDraft = () => {
    const parsed = Number.parseInt(zoomDraft.replace(/[^\d]/g, ""), 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(400, Math.max(10, parsed));
      onChangeZoom(clamped);
      setZoomDraft(String(clamped));
    } else {
      setZoomDraft(String(Math.round(zoomPercent)));
    }
  };

  const affectedPages = Array.from(
    new Map(overflows.map((o) => [o.pageNumber, o])).values()
  );

  return (
    <footer
      data-testid="visual-status-bar"
      className="relative flex h-9 shrink-0 items-center justify-between gap-2 border-t border-ink/20 bg-cream px-3 font-ui text-[11px] font-semibold text-ink"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span data-testid="status-page-indicator">
          Page {currentPage} of {totalPages}
        </span>
        <span className="text-ink/30">|</span>
        <span data-testid="status-word-count">
          {stats.totalWords} words
          {stats.selectedWords > 0 ? ` (${stats.selectedWords} selected)` : ""}
        </span>
        {affectedPages.length > 0 && (
          <>
            <span className="text-ink/30">|</span>
            <button
              type="button"
              data-testid="status-overflow-btn"
              onClick={() => setIssuesOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-ink/40 bg-haldi/50 px-2 py-0.5 text-[10px] font-semibold text-ink hover:bg-haldi"
            >
              <AlertTriangle size={11} />
              <span>
                {affectedPages.length}{" "}
                {affectedPages.length === 1 ? "page needs" : "pages need"} attention
              </span>
            </button>
          </>
        )}
      </div>

      {issuesOpen && affectedPages.length > 0 && (
        <div
          data-testid="status-overflow-popover"
          className="absolute bottom-10 left-3 z-40 w-72 rounded-lg border-2 border-ink bg-cream p-2.5 shadow-card"
        >
          <div className="mb-1.5 flex items-center justify-between border-b border-ink/15 pb-1">
            <span className="text-[11px] font-semibold text-ink">
              Layout &amp; Overflow Warnings ({affectedPages.length})
            </span>
            <button
              type="button"
              onClick={() => setIssuesOpen(false)}
              className="text-[10px] text-ink/60 hover:text-ink"
            >
              Close
            </button>
          </div>
          <div className="max-h-48 space-y-1 overflow-y-auto">
            {affectedPages.map((p) => (
              <button
                key={p.pageNumber}
                type="button"
                onClick={() => {
                  onJumpToPage?.(Math.max(0, p.pageNumber - 1));
                  setIssuesOpen(false);
                }}
                className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] text-ink hover:bg-haldi/30"
              >
                <span className="truncate">
                  Page {p.pageNumber} · {p.pageName}
                </span>
                <span className="ml-2 shrink-0 text-[10px] font-semibold text-ink">
                  Jump →
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          title="Fit Page"
          data-testid="status-fit-page-btn"
          onClick={onFitPage}
          className="h-7 rounded border border-ink/25 bg-cream px-2 text-[11px] font-semibold text-ink hover:bg-haldi/35"
        >
          Fit Page
        </button>
        <button
          type="button"
          title="Fit Width"
          data-testid="status-fit-width-btn"
          onClick={onFitWidth}
          className="h-7 rounded border border-ink/25 bg-cream px-2 text-[11px] font-semibold text-ink hover:bg-haldi/35"
        >
          Fit Width
        </button>
        <button
          type="button"
          title="Zoom Out"
          aria-label="Zoom Out"
          data-testid="status-zoom-out-btn"
          onClick={() => onChangeZoom(Math.max(10, Math.round(zoomPercent) - 10))}
          className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink/25 bg-cream text-ink hover:bg-haldi/35"
        >
          <Minus size={14} />
        </button>
        <input
          type="range"
          min={10}
          max={400}
          step={1}
          value={Math.min(400, Math.max(10, Math.round(zoomPercent)))}
          aria-label="Zoom slider"
          data-testid="status-zoom-slider"
          onChange={(e) => onChangeZoom(Number(e.target.value))}
          className="h-1.5 w-24 cursor-pointer accent-ink"
        />
        <button
          type="button"
          title="Zoom In"
          aria-label="Zoom In"
          data-testid="status-zoom-in-btn"
          onClick={() => onChangeZoom(Math.min(400, Math.round(zoomPercent) + 10))}
          className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink/25 bg-cream text-ink hover:bg-haldi/35"
        >
          <Plus size={14} />
        </button>
        <div className="relative flex items-center">
          <input
            type="text"
            inputMode="numeric"
            aria-label="Zoom percentage"
            data-testid="status-zoom-input"
            value={zoomDraft}
            onChange={(e) => setZoomDraft(e.target.value)}
            onBlur={commitZoomDraft}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitZoomDraft();
                (e.currentTarget as HTMLInputElement).blur();
              } else if (e.key === "Escape") {
                setZoomDraft(String(Math.round(zoomPercent)));
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            className="h-7 w-12 rounded border border-ink/25 bg-cream pr-4 pl-1.5 text-right font-mono text-[11px] font-bold text-ink focus:border-ink focus:outline-none"
          />
          <span className="pointer-events-none absolute right-1.5 font-mono text-[10px] text-ink/60">
            %
          </span>
        </div>
        <span data-testid="status-zoom-percent" className="sr-only">
          {Math.round(zoomPercent)}%
        </span>
      </div>
    </footer>
  );
};
