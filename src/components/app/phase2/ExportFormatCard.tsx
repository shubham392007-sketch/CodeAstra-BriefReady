import React from "react";
import { FileCode2, FileSpreadsheet, FileText, FileType2 } from "lucide-react";
import type { ExportFormatId, ExportFormatOption } from "@/data/mockProjects";
import { cn } from "@/lib/utils";

const FORMAT_ICON: Record<
  ExportFormatId,
  React.ComponentType<{ size?: number; className?: string }>
> = {
  pdf: FileText,
  docx: FileSpreadsheet,
  md: FileCode2,
  txt: FileType2,
};

interface ExportFormatCardProps {
  format: ExportFormatOption;
  selected: boolean;
  onSelect: (id: ExportFormatId) => void;
  onPrepare: (id: ExportFormatId) => void;
}

export const ExportFormatCard: React.FC<ExportFormatCardProps> = ({
  format,
  selected,
  onSelect,
  onPrepare,
}) => {
  const Icon = FORMAT_ICON[format.id];

  return (
    <article
      className={cn(
        "flex flex-col justify-between rounded-lg border-2 border-ink p-4 shadow-card transition-all",
        selected ? "bg-haldi/35 ring-2 ring-jamun ring-offset-1" : "bg-white"
      )}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream">
            <Icon size={20} aria-hidden="true" />
          </span>
          <span className="rounded-[6px] border-[1.5px] border-ink bg-cream-2 px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
            {format.extension}
          </span>
        </div>
        <h3 className="mt-3 font-display text-2xl uppercase text-ink">
          {format.name}
        </h3>
        <p className="mt-1 font-ui text-xs font-medium text-ink/80">
          {format.description}
        </p>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            onSelect(format.id);
            onPrepare(format.id);
          }}
          disabled={!format.available}
          className={cn(
            "br-btn w-full py-2 text-[11px]",
            format.available
              ? "br-btn-haldi"
              : "bg-taupe text-ink/50 cursor-not-allowed"
          )}
        >
          {format.available ? "Prepare Export (Prototype)" : "Unavailable"}
        </button>
      </div>
    </article>
  );
};
