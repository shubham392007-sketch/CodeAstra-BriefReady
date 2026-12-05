import React from "react";
import { Eye, ArrowRight } from "lucide-react";
import type { DocumentTemplate } from "@/data/mockPhase3";
import { cn } from "@/lib/utils";

interface TemplateCardProps {
  template: DocumentTemplate;
  onPreview: (tpl: DocumentTemplate) => void;
  onUse: (tpl: DocumentTemplate) => void;
}

export const TemplateCard: React.FC<TemplateCardProps> = ({
  template,
  onPreview,
  onUse,
}) => (
  <article className="flex flex-col justify-between rounded-lg border-2 border-ink bg-white p-4 shadow-card transition-transform hover:-translate-y-0.5">
    <div>
      {/* Miniature Document Thumbnail */}
      <div
        className={cn(
          "rounded-md border-[1.5px] border-ink p-3 mb-3.5",
          template.accentBg
        )}
      >
        <div className="rounded border border-ink bg-white p-2.5 shadow-sticker">
          <div className="flex items-center justify-between gap-2 border-b border-ink/15 pb-1.5 mb-2">
            <span className="h-2 w-14 rounded bg-ink" />
            <span className="font-mono text-[9px] font-bold text-ink/60">
              {template.pagesLabel}
            </span>
          </div>
          <div className="space-y-1">
            {template.outline.slice(0, 3).map((line) => (
              <div
                key={line}
                className="flex items-center gap-1.5 font-mono text-[9px] text-ink/75 truncate"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ink/60" />
                <span className="truncate">{line}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <span className="inline-block rounded-[6px] border border-ink bg-cream px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
        {template.category}
      </span>
      <h2 className="mt-2 font-display text-2xl uppercase leading-tight text-ink">
        {template.name}
      </h2>
      <p className="mt-1 font-ui text-xs font-medium leading-relaxed text-ink/80">
        {template.description}
      </p>
    </div>

    <div className="mt-4 flex items-center gap-2 border-t border-ink/15 pt-3">
      <button
        type="button"
        onClick={() => onPreview(template)}
        className="br-btn br-btn-ghost flex-1 py-2 text-[11px]"
      >
        <Eye size={13} />
        <span>Preview</span>
      </button>
      <button
        type="button"
        onClick={() => onUse(template)}
        className="br-btn br-btn-haldi flex-1 py-2 text-[11px]"
      >
        <span>Use Template</span>
        <ArrowRight size={13} />
      </button>
    </div>
  </article>
);
