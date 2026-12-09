import React from "react";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  open: "bg-[#D7F7E3] text-ink",
  accepted: "bg-[#D7F7E3] text-ink",
  completed: "bg-[#D7F7E3] text-ink",
  active: "bg-[#D7F7E3] text-ink",
  submitted: "bg-haldi/70 text-ink",
  pending_start: "bg-haldi/70 text-ink",
  draft: "bg-cream text-ink/80",
  paused: "bg-[#FFE7B3] text-ink",
  on_hold: "bg-[#FFE7B3] text-ink",
  changes_requested: "bg-[#FFE7B3] text-ink",
  closed: "bg-taupe text-ink/80",
  declined: "bg-[#FFD9C2] text-ink",
  cancelled: "bg-[#FFD9C2] text-ink",
};

export const ClientStatusBadge: React.FC<{
  status: string;
  className?: string;
}> = ({ status, className }) => {
  const normalized = status.toLowerCase();
  const label = normalized.replace(/_/g, " ");
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border-[1.5px] border-ink px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide",
        STATUS_STYLES[normalized] ?? "bg-cream text-ink",
        className
      )}
    >
      {label}
    </span>
  );
};
