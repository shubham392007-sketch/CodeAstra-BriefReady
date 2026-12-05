import React, { useState } from "react";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import { BAKERY_PROJECT } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

type RightTab = "properties" | "styles" | "evidence";

interface DocumentPropertiesPanelProps {
  title: string;
  pageSize: string;
  orientation: string;
  margins: string;
  fontFamily: string;
  lineSpacing: string;
  onChangeProp: (key: string, value: string) => void;
}

export const DocumentPropertiesPanel: React.FC<
  DocumentPropertiesPanelProps
> = ({
  title,
  pageSize,
  orientation,
  margins,
  fontFamily,
  lineSpacing,
  onChangeProp,
}) => {
  const [activeTab, setActiveTab] = useState<RightTab>("evidence");

  return (
    <div className="rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-card">
      <div
        role="tablist"
        aria-label="Document inspector tabs"
        className="flex flex-wrap gap-1 rounded-md border-[1.5px] border-ink bg-cream p-1"
      >
        {(
          [
            { id: "properties", label: "Properties" },
            { id: "styles", label: "Styles" },
            { id: "evidence", label: "Evidence" },
          ] as { id: RightTab; label: string }[]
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
        <div className="mt-4 space-y-3 font-ui text-xs">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
              DOCUMENT TITLE
            </p>
            <p className="mt-0.5 font-bold text-ink">{title}</p>
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
              PAGE SIZE
            </label>
            <select
              value={pageSize}
              onChange={(e) => onChangeProp("pageSize", e.target.value)}
              className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-semibold text-ink"
            >
              <option value="A4">A4 (210 × 297 mm)</option>
              <option value="Letter">US Letter</option>
            </select>
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
              ORIENTATION
            </label>
            <select
              value={orientation}
              onChange={(e) => onChangeProp("orientation", e.target.value)}
              className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-semibold text-ink"
            >
              <option value="Portrait">Portrait</option>
              <option value="Landscape">Landscape</option>
            </select>
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
              MARGINS
            </label>
            <select
              value={margins}
              onChange={(e) => onChangeProp("margins", e.target.value)}
              className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-semibold text-ink"
            >
              <option value="Normal">Normal</option>
              <option value="Narrow">Narrow</option>
              <option value="Wide">Wide</option>
            </select>
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
              FONT
            </label>
            <select
              value={fontFamily}
              onChange={(e) => onChangeProp("fontFamily", e.target.value)}
              className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-semibold text-ink"
            >
              <option value="Inter">Inter (Interface)</option>
              <option value="Montserrat Alternates">Montserrat Alternates</option>
            </select>
          </div>
          <div>
            <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
              LINE SPACING
            </label>
            <select
              value={lineSpacing}
              onChange={(e) => onChangeProp("lineSpacing", e.target.value)}
              className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-semibold text-ink"
            >
              <option value="Standard">Standard (1.55)</option>
              <option value="Relaxed">Relaxed (1.8)</option>
            </select>
          </div>
        </div>
      )}

      {activeTab === "styles" && (
        <div className="mt-4 space-y-2.5">
          <div className="rounded border border-ink/25 bg-white p-2.5">
            <span className="font-mono text-[10px] uppercase text-ink/60">
              Heading 1
            </span>
            <p className="font-display text-2xl uppercase text-ink">
              ANTON DISPLAY
            </p>
          </div>
          <div className="rounded border border-ink/25 bg-white p-2.5">
            <span className="font-mono text-[10px] uppercase text-ink/60">
              Heading 2
            </span>
            <p className="font-display text-lg uppercase text-ink">
              SECTION HEADER
            </p>
          </div>
          <div className="rounded border border-ink/25 bg-white p-2.5">
            <span className="font-mono text-[10px] uppercase text-ink/60">
              Heading 3
            </span>
            <p className="font-ui text-sm font-bold text-ink">Subheading</p>
          </div>
          <div className="rounded border border-ink/25 bg-white p-2.5">
            <span className="font-mono text-[10px] uppercase text-ink/60">
              Body Text
            </span>
            <p className="font-ui text-xs text-ink/85">
              Inter readable document paragraph.
            </p>
          </div>
          <div className="rounded border border-ink/25 bg-white p-2.5">
            <span className="font-mono text-[10px] uppercase text-ink/60">
              Caption
            </span>
            <p className="font-mono text-[11px] text-ink/70">
              Source reference &amp; page metadata
            </p>
          </div>
        </div>
      )}

      {activeTab === "evidence" && (
        <div className="mt-4 space-y-2.5">
          <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
            SOURCE-BACKED REQUIREMENTS (SRC-001)
          </p>
          {BAKERY_PROJECT.requirements.map((req) => (
            <div
              key={req.id}
              className="rounded-md border-[1.5px] border-ink bg-white p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold text-ink/70">
                  {req.id}
                </span>
                <RequirementBadge state={req.state} />
              </div>
              <p className="mt-1 font-ui text-xs font-bold text-ink">
                {req.title}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-ink/70">
                {req.sourceId
                  ? `${req.sourceId}: "${req.sourceQuote}"`
                  : "To be confirmed — no source evidence"}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
