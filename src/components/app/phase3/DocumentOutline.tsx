import React from "react";
import type { NativeDocSection } from "@/data/mockPhase3";
import { cn } from "@/lib/utils";

interface DocumentOutlineProps {
  sections: NativeDocSection[];
  activeSectionId: string;
  onSelectSection: (id: string) => void;
}

export const DocumentOutline: React.FC<DocumentOutlineProps> = ({
  sections,
  activeSectionId,
  onSelectSection,
}) => (
  <div className="rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-card">
    <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/65">
      DOCUMENT OUTLINE
    </p>
    <nav aria-label="Document sections" className="mt-3 space-y-1">
      {sections.map((sec) => {
        const isActive = sec.id === activeSectionId;
        return (
          <button
            key={sec.id}
            type="button"
            onClick={() => onSelectSection(sec.id)}
            className={cn(
              "flex w-full items-center justify-between rounded-md px-3 py-2 text-left font-ui text-xs font-bold transition-all",
              isActive
                ? "border-2 border-ink bg-haldi text-ink shadow-sticker"
                : "border border-transparent text-ink/80 hover:border-ink/25 hover:bg-cream"
            )}
          >
            <span className="truncate">{sec.label}</span>
          </button>
        );
      })}
    </nav>
  </div>
);
