import React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface AIProviderCardProps {
  name: string;
  subtitle: string;
  selected: boolean;
  onSelect: () => void;
  statusLabel: string;
}

export const AIProviderCard: React.FC<AIProviderCardProps> = ({
  name,
  subtitle,
  selected,
  onSelect,
  statusLabel,
}) => (
  <button
    type="button"
    onClick={onSelect}
    className={cn(
      "w-full rounded-md border-2 border-ink p-3.5 text-left transition-all",
      selected ? "bg-haldi/35 shadow-btn" : "bg-cream hover:bg-white"
    )}
  >
    <div className="flex items-center justify-between gap-2">
      <span className="font-ui text-xs font-bold uppercase text-ink">
        {name}
      </span>
      <span className="inline-flex items-center gap-1 rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
        {selected && <Check size={10} />}
        {statusLabel}
      </span>
    </div>
    <p className="mt-1 font-ui text-xs text-ink/75">{subtitle}</p>
  </button>
);
