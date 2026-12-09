import React from "react";
import {
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileType2,
  Sparkles,
} from "lucide-react";
import type { ExportFormatType } from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

const FORMAT_ICON: Record<
  ExportFormatType,
  React.ComponentType<{ size?: number; className?: string }>
> = {
  pdf: FileText,
  docx: FileSpreadsheet,
  md: FileCode2,
  txt: FileType2,
  png: FileImage,
  jpeg: FileImage,
  csv: FileSpreadsheet,
  xlsx: FileSpreadsheet,
};

export interface ExportCardModel {
  id: ExportFormatType;
  name: string;
  extension: string;
  description: string;
  isSupported: boolean;
  unsupportedReason?: string;
  reconstructRecommended?: boolean;
}

interface ExportFormatCardProps {
  format: ExportCardModel;
  isSelected: boolean;
  onSelect: (id: ExportFormatType) => void;
  onReconstruct?: () => void;
}

export const ExportFormatCard: React.FC<ExportFormatCardProps> = ({
  format,
  isSelected,
  onSelect,
  onReconstruct,
}) => {
  const Icon = FORMAT_ICON[format.id] || FileText;
  const active = isSelected && format.isSupported;

  return (
    <article
      role="radio"
      aria-checked={active}
      aria-disabled={!format.isSupported}
      tabIndex={format.isSupported ? 0 : -1}
      onClick={() => {
        if (format.isSupported) onSelect(format.id);
      }}
      onKeyDown={(e) => {
        if (format.isSupported && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onSelect(format.id);
        }
      }}
      className={cn(
        "flex flex-col justify-between rounded-lg border-2 border-ink p-4 shadow-card transition-colors focus:outline-none focus:ring-2 focus:ring-jamun focus:ring-offset-1",
        active
          ? "bg-haldi"
          : format.isSupported
          ? "bg-white hover:bg-cream cursor-pointer"
          : "bg-cream-2/75 opacity-85"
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
        {!format.isSupported && format.unsupportedReason && (
          <p className="mt-2 rounded border border-amber-500 bg-amber-50 px-2 py-1 font-ui text-[10px] font-semibold text-amber-950">
            {format.unsupportedReason}
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center gap-2">
        {format.isSupported ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(format.id);
            }}
            className={cn(
              "br-btn w-full py-2 text-[11px]",
              active ? "bg-ink text-cream" : "br-btn-ghost"
            )}
          >
            {active ? "Selected" : "Select Format"}
          </button>
        ) : format.reconstructRecommended && onReconstruct ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onReconstruct();
            }}
            className="br-btn br-btn-mor w-full py-2 text-[11px]"
          >
            <Sparkles size={12} />
            <span>Reconstruct First</span>
          </button>
        ) : (
          <span className="w-full rounded border border-ink/30 bg-taupe/40 py-2 text-center font-mono text-[10px] font-bold uppercase text-ink/60">
            Unsupported
          </span>
        )}
      </div>
    </article>
  );
};
