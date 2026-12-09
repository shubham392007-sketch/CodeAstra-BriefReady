import React, { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  RotateCcw,
  Square,
} from "lucide-react";
import type {
  DocumentArrangementDto,
  ProjectBriefSectionDto,
  ProjectDocumentDataDto,
} from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

interface DocumentArrangementPanelProps {
  documentData: ProjectDocumentDataDto;
  arrangement: DocumentArrangementDto;
  onChange: (next: DocumentArrangementDto) => void;
  onResetDefault: () => void;
  coverVariants?: string[];
  compact?: boolean;
}

export const DocumentArrangementPanel: React.FC<
  DocumentArrangementPanelProps
> = ({
  documentData,
  arrangement,
  onChange,
  onResetDefault,
  coverVariants,
  compact = false,
}) => {
  const orderedSections = useMemo(() => {
    const map = new Map<string, ProjectBriefSectionDto>();
    for (const s of documentData.brief?.sections ?? []) {
      map.set(s.sectionId, s);
    }
    const list: ProjectBriefSectionDto[] = [];
    for (const id of arrangement.sectionOrder) {
      const sec = map.get(id);
      if (sec) list.push(sec);
    }
    for (const s of documentData.brief?.sections ?? []) {
      if (!arrangement.sectionOrder.includes(s.sectionId)) {
        list.push(s);
      }
    }
    return list;
  }, [documentData.brief?.sections, arrangement.sectionOrder]);

  const selectedSet = useMemo(
    () => new Set(arrangement.selectedSectionIds),
    [arrangement.selectedSectionIds]
  );

  const toggleSection = (sectionId: string) => {
    const nextSelected = selectedSet.has(sectionId)
      ? arrangement.selectedSectionIds.filter((id) => id !== sectionId)
      : arrangement.sectionOrder.filter(
          (id) => id === sectionId || selectedSet.has(id)
        );
    onChange({ ...arrangement, selectedSectionIds: nextSelected });
  };

  const selectAllSections = () => {
    const allIds = orderedSections.map((s) => s.sectionId);
    onChange({
      ...arrangement,
      sectionOrder: allIds,
      selectedSectionIds: allIds,
    });
  };

  const clearSections = () => {
    onChange({
      ...arrangement,
      selectedSectionIds: [],
    });
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= orderedSections.length) return;
    const nextOrder = orderedSections.map((s) => s.sectionId);
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(target, 0, moved);
    const nextSelected = nextOrder.filter((id) => selectedSet.has(id));
    onChange({
      ...arrangement,
      sectionOrder: nextOrder,
      selectedSectionIds: nextSelected,
    });
  };

  const collections: Array<{
    key:
      | "includeRequirements"
      | "includeClarifications"
      | "includeChecklist"
      | "includeEvidence"
      | "includeStatistics";
    label: string;
    count: number;
    detail: string;
  }> = [
    {
      key: "includeRequirements",
      label: "Structured Requirements",
      count: documentData.requirements.length,
      detail: `${documentData.statistics.requirements.confirmed} confirmed`,
    },
    {
      key: "includeClarifications",
      label: "Clarifications & Client Responses",
      count: documentData.clarifications.length,
      detail: `${documentData.statistics.clarifications.open} open`,
    },
    {
      key: "includeChecklist",
      label: "Actionable Project Checklist",
      count: documentData.checklist.length,
      detail: `${documentData.statistics.checklist.completed} completed`,
    },
    {
      key: "includeEvidence",
      label: "Evidence Quotations & Sources",
      count: documentData.evidence.length,
      detail: `${documentData.sources.length} sources`,
    },
    {
      key: "includeStatistics",
      label: "Deterministic Project Statistics",
      count:
        documentData.requirements.length +
        documentData.clarifications.length +
        documentData.checklist.length,
      detail: `${Math.round(documentData.statistics.checklist.completionRatePercent)}% checklist`,
    },
  ];

  return (
    <div className={cn("space-y-4", compact && "space-y-3")}>
      {/* Brief Studio Sections */}
      <div className="rounded-lg border border-ink/20 bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-ink/10">
          <div>
            <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink">
              Brief Studio Sections ({arrangement.selectedSectionIds.length}/
              {orderedSections.length})
            </h4>
            <p className="text-[11px] text-ink/60">
              Select sections and adjust their order. Exact project wording is
              preserved.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={selectAllSections}
              className="rounded border border-ink/20 bg-cream-2 px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink hover:bg-cream"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={clearSections}
              className="rounded border border-ink/20 bg-cream-2 px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink hover:bg-cream"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={onResetDefault}
              className="inline-flex items-center gap-1 rounded border border-ink/20 bg-white px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink hover:bg-cream"
            >
              <RotateCcw size={10} /> Restore Default
            </button>
          </div>
        </div>

        {orderedSections.length === 0 ? (
          <p className="py-4 text-center text-xs text-ink/55">
            No Brief Studio sections exist for this project yet.
          </p>
        ) : (
          <div className="mt-2.5 space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {orderedSections.map((section, idx) => {
              const checked = selectedSet.has(section.sectionId);
              return (
                <div
                  key={section.sectionId}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 transition-colors",
                    checked
                      ? "border-ink/25 bg-[#FBF9F5]"
                      : "border-ink/10 bg-white opacity-70"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => toggleSection(section.sectionId)}
                    className="flex flex-1 items-start gap-2.5 text-left min-w-0"
                  >
                    {checked ? (
                      <CheckSquare
                        size={15}
                        className="mt-0.5 shrink-0 text-accent"
                      />
                    ) : (
                      <Square
                        size={15}
                        className="mt-0.5 shrink-0 text-ink/40"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold text-ink truncate">
                          {section.heading}
                        </span>
                        {section.isCustom && (
                          <span className="rounded bg-ink/10 px-1.5 py-0.5 font-mono text-[9px] uppercase text-ink/75">
                            Custom
                          </span>
                        )}
                        {!section.visible && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[9px] uppercase text-amber-800">
                            Hidden in Studio
                          </span>
                        )}
                      </div>
                      {!compact && section.content && (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-ink/60">
                          {section.content}
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSection(idx, -1)}
                      aria-label={`Move ${section.heading} up`}
                      className="rounded border border-ink/15 p-1 text-ink/70 hover:bg-cream disabled:opacity-30"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedSections.length - 1}
                      onClick={() => moveSection(idx, 1)}
                      aria-label={`Move ${section.heading} down`}
                      className="rounded border border-ink/15 p-1 text-ink/70 hover:bg-cream disabled:opacity-30"
                    >
                      <ArrowDown size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Structured Data Collections */}
      <div className="rounded-lg border border-ink/20 bg-white p-3.5">
        <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink pb-2 border-b border-ink/10">
          Structured Project Information
        </h4>
        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {collections.map((col) => {
            const active = arrangement[col.key];
            return (
              <button
                key={col.key}
                type="button"
                onClick={() =>
                  onChange({ ...arrangement, [col.key]: !active })
                }
                className={cn(
                  "flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition-colors",
                  active
                    ? "border-ink bg-[#FBF9F5]"
                    : "border-ink/15 bg-white opacity-70"
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {active ? (
                    <CheckSquare size={14} className="shrink-0 text-accent" />
                  ) : (
                    <Square size={14} className="shrink-0 text-ink/40" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink truncate">
                      {col.label}
                    </div>
                    <div className="font-mono text-[10px] text-ink/55">
                      {col.count} items · {col.detail}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() =>
              onChange({
                ...arrangement,
                showRequirementIds: !arrangement.showRequirementIds,
              })
            }
            className={cn(
              "flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition-colors sm:col-span-2",
              arrangement.showRequirementIds
                ? "border-ink bg-[#FBF9F5]"
                : "border-ink/15 bg-white opacity-80"
            )}
          >
            <div className="flex items-center gap-2 min-w-0">
              {arrangement.showRequirementIds ? (
                <CheckSquare size={14} className="shrink-0 text-accent" />
              ) : (
                <Square size={14} className="shrink-0 text-ink/40" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink truncate">
                  Display Internal Requirement IDs (REQ-XX)
                </div>
                <div className="font-mono text-[10px] text-ink/55">
                  Off by default for client-facing documents; traceability preserved internally
                </div>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Cover Variant Selector (when design provides alternative covers) */}
      {coverVariants && coverVariants.length > 1 && (
        <div className="rounded-lg border border-ink/20 bg-white p-3.5">
          <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink pb-2 border-b border-ink/10">
            Cover Composition
          </h4>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {coverVariants.map((variant) => {
              const selected =
                (arrangement.coverVariant || coverVariants[0]) === variant;
              return (
                <button
                  key={variant}
                  type="button"
                  onClick={() =>
                    onChange({ ...arrangement, coverVariant: variant })
                  }
                  className={cn(
                    "rounded-md border px-3 py-1.5 font-mono text-[11px] font-bold uppercase transition-colors",
                    selected
                      ? "border-ink bg-ink text-cream"
                      : "border-ink/20 bg-white text-ink hover:bg-cream"
                  )}
                >
                  {variant}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
