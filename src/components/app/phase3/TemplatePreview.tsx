import React from "react";
import { ArrowRight, FileText, X } from "lucide-react";
import type { DocumentTemplate } from "@/data/mockPhase3";
import { cn } from "@/lib/utils";

interface TemplatePreviewProps {
  template: DocumentTemplate | null;
  onClose: () => void;
  onUseTemplate: (tpl: DocumentTemplate) => void;
}

export const TemplatePreview: React.FC<TemplatePreviewProps> = ({
  template,
  onClose,
  onUseTemplate,
}) => {
  if (!template) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tpl-preview-title"
    >
      <div className="w-full max-w-2xl rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
        <div className="flex items-start justify-between gap-3 border-b-[1.5px] border-ink/15 pb-3">
          <div>
            <span className="inline-block rounded-[6px] border border-ink bg-haldi px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
              {template.category} · {template.pagesLabel}
            </span>
            <h2
              id="tpl-preview-title"
              className="mt-2 font-display text-3xl uppercase text-ink"
            >
              {template.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close template preview"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
          >
            <X size={16} />
          </button>
        </div>

        <p className="mt-3 font-ui text-xs font-medium text-ink/85">
          {template.description}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div
            className={cn(
              "rounded-md border-2 border-ink p-4",
              template.accentBg
            )}
          >
            <div className="rounded border border-ink bg-white p-4 shadow-sticker">
              <p className="font-display text-lg uppercase text-ink">
                {template.name}
              </p>
              <p className="mt-1 font-mono text-[10px] text-ink/60">
                Page Layout Preview · A4 Portrait
              </p>
              <div className="mt-3 space-y-1.5 border-t border-ink/15 pt-2">
                {template.outline.map((sec) => (
                  <div
                    key={sec}
                    className="h-2.5 rounded bg-cream-2 border border-ink/15"
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-md border-[1.5px] border-ink bg-white p-4">
            <p className="font-mono text-[10px] font-bold uppercase text-ink/65 mb-2">
              SECTION OUTLINE
            </p>
            <ul className="space-y-1.5 font-ui text-xs font-semibold text-ink">
              {template.outline.map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <FileText size={12} className="shrink-0 text-ink/65" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="br-btn br-btn-ghost px-4 py-2"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => onUseTemplate(template)}
            className="br-btn br-btn-haldi px-4 py-2"
          >
            <span>Use This Template</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
