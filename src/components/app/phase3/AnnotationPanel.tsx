import React, { useState } from "react";
import type { PdfAnnotationItem } from "@/data/mockPhase3";
import { cn } from "@/lib/utils";

type PdfRightTab = "properties" | "annotations" | "comments";

interface AnnotationPanelProps {
  fileName: string;
  totalPages: number;
  zoom: number;
  annotations: PdfAnnotationItem[];
  onJumpToPage: (page: number) => void;
}

export const AnnotationPanel: React.FC<AnnotationPanelProps> = ({
  fileName,
  totalPages,
  zoom,
  annotations,
  onJumpToPage,
}) => {
  const [activeTab, setActiveTab] = useState<PdfRightTab>("annotations");
  const [selectedAnnId, setSelectedAnnId] = useState<string>(
    annotations[0]?.id ?? ""
  );

  const comments = annotations.filter(
    (a) => a.type === "Comment" || a.type === "Sticky Note"
  );

  return (
    <div className="rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-card">
      <div
        role="tablist"
        aria-label="PDF properties and annotations"
        className="flex flex-wrap gap-1 rounded-md border-[1.5px] border-ink bg-cream p-1"
      >
        {(
          [
            { id: "properties", label: "Properties" },
            { id: "annotations", label: "Annotations" },
            { id: "comments", label: "Comments" },
          ] as { id: PdfRightTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "flex-1 min-w-0 rounded px-1.5 py-1.5 font-ui text-[10px] font-bold uppercase tracking-tight transition-colors truncate",
              activeTab === tab.id
                ? "bg-haldi text-ink border border-ink"
                : "text-ink/70 hover:text-ink"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "properties" && (
        <dl className="mt-4 space-y-2.5 font-ui text-xs">
          <div className="rounded border border-ink/20 bg-white p-2.5">
            <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
              FILE NAME
            </dt>
            <dd className="mt-0.5 font-bold text-ink">{fileName}</dd>
          </div>
          <div className="rounded border border-ink/20 bg-white p-2.5">
            <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
              PAGE SIZE
            </dt>
            <dd className="mt-0.5 font-bold text-ink">A4 (210 × 297 mm)</dd>
          </div>
          <div className="rounded border border-ink/20 bg-white p-2.5">
            <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
              NUMBER OF PAGES
            </dt>
            <dd className="mt-0.5 font-bold text-ink">{totalPages} Pages</dd>
          </div>
          <div className="rounded border border-ink/20 bg-white p-2.5">
            <dt className="font-mono text-[10px] font-bold uppercase text-ink/60">
              ORIENTATION &amp; ZOOM
            </dt>
            <dd className="mt-0.5 font-bold text-ink">Portrait · {zoom}%</dd>
          </div>
        </dl>
      )}

      {activeTab === "annotations" && (
        <div className="mt-4 space-y-2.5">
          {annotations.map((ann) => (
            <button
              key={ann.id}
              type="button"
              onClick={() => {
                setSelectedAnnId(ann.id);
                onJumpToPage(ann.page);
              }}
              className={cn(
                "w-full rounded-md border-[1.5px] border-ink p-2.5 text-left transition-colors",
                selectedAnnId === ann.id
                  ? "bg-white shadow-sticker ring-2 ring-jamun"
                  : "bg-cream hover:bg-white"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded border border-ink bg-haldi px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                  {ann.type}
                </span>
                <span className="font-mono text-[10px] font-semibold text-ink/65">
                  Page {ann.page}
                </span>
              </div>
              <p className="mt-1.5 font-ui text-xs font-medium text-ink">
                {ann.excerpt}
              </p>
              <p className="mt-1 font-mono text-[10px] text-ink/60">
                {ann.author}
              </p>
            </button>
          ))}
        </div>
      )}

      {activeTab === "comments" && (
        <div className="mt-4 space-y-2.5">
          {comments.map((c) => (
            <div
              key={c.id}
              className="rounded-md border-[1.5px] border-ink bg-white p-2.5"
            >
              <div className="flex items-center justify-between font-mono text-[10px] font-bold text-ink/70">
                <span>{c.author}</span>
                <span>Page {c.page}</span>
              </div>
              <p className="mt-1 font-ui text-xs text-ink">{c.excerpt}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
