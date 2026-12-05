import React from "react";
import type { PdfPageMock } from "@/data/mockPhase3";
import { cn } from "@/lib/utils";

interface PDFPageThumbnailProps {
  page: PdfPageMock;
  active: boolean;
  onSelect: (pageNumber: number) => void;
}

export const PDFPageThumbnail: React.FC<PDFPageThumbnailProps> = ({
  page,
  active,
  onSelect,
}) => (
  <button
    type="button"
    onClick={() => onSelect(page.pageNumber)}
    aria-current={active ? "page" : undefined}
    className={cn(
      "w-full rounded-md border-2 p-2.5 text-left transition-all",
      active
        ? "border-ink bg-haldi/35 shadow-btn ring-2 ring-jamun ring-offset-1"
        : "border-ink/30 bg-cream hover:border-ink hover:bg-white"
    )}
  >
    <div className="rounded border border-ink/40 bg-white p-2.5">
      <div className="h-2 w-12 rounded bg-ink/80 mb-1.5" />
      <div className="space-y-1">
        <div className="h-1.5 w-full rounded bg-cream-2" />
        <div className="h-1.5 w-5/6 rounded bg-cream-2" />
        <div className="h-1.5 w-4/6 rounded bg-cream-2" />
      </div>
    </div>
    <p className="mt-1.5 text-center font-mono text-[10px] font-bold uppercase text-ink">
      Page {page.pageNumber}
    </p>
  </button>
);
