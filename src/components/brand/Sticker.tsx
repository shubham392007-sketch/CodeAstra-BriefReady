import React from "react";
import {
  CheckCircle2,
  HelpCircle,
  CircleDashed,
  GitCompareArrows,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface StickerProps {
  children: React.ReactNode;
  color?: "mor" | "haldi" | "rani" | "neem" | "kesari" | "cream";
  rotate?: number;
  className?: string;
}

const COLOR_MAP: Record<NonNullable<StickerProps["color"]>, string> = {
  mor: "bg-mor text-ink",
  haldi: "bg-haldi text-ink",
  rani: "bg-rani text-ink",
  neem: "bg-neem text-ink",
  kesari: "bg-kesari text-ink",
  cream: "bg-cream text-ink",
};

export const Sticker: React.FC<StickerProps> = ({
  children,
  color = "mor",
  rotate = -3,
  className = "",
}) => {
  return (
    <span
      style={{ transform: `rotate(${rotate}deg)` }}
      className={cn(
        "inline-block rounded-[6px] border-[1.5px] border-ink px-3 py-1.5 font-body text-[11px] sm:text-xs font-semibold uppercase tracking-[0.04em] shadow-sticker select-none",
        COLOR_MAP[color],
        className
      )}
    >
      {children}
    </span>
  );
};

export const SampleDataBadge: React.FC<{ className?: string }> = ({
  className = "",
}) => (
  <span
    className={cn(
      "inline-flex items-center gap-1 rounded-[6px] border-[1.5px] border-ink bg-rani px-2 py-0.5 font-ui text-[10px] font-bold uppercase tracking-wider text-ink shadow-sticker select-none",
      className
    )}
  >
    SAMPLE DATA
  </span>
);

export type RequirementState = "confirmed" | "unclear" | "missing" | "conflicting";

const STATE_CONFIG: Record<
  RequirementState,
  {
    label: string;
    icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
    cls: string;
  }
> = {
  confirmed: {
    label: "Confirmed",
    icon: CheckCircle2,
    cls: "bg-neem border-solid border-ink",
  },
  unclear: {
    label: "Unclear",
    icon: HelpCircle,
    cls: "bg-haldi border-solid border-ink",
  },
  missing: {
    label: "Missing",
    icon: CircleDashed,
    cls: "bg-mor border-dashed border-ink",
  },
  conflicting: {
    label: "Conflicting",
    icon: GitCompareArrows,
    cls: "bg-kesari border-solid border-ink",
  },
};

export const StatusBadge: React.FC<{
  state: RequirementState;
  size?: "sm" | "md";
  className?: string;
}> = ({ state, size = "md", className = "" }) => {
  const { label, icon: Icon, cls } = STATE_CONFIG[state];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border-[1.5px] font-ui font-semibold uppercase tracking-wide text-ink",
        size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]",
        cls,
        className
      )}
    >
      <Icon size={size === "sm" ? 12 : 14} strokeWidth={2.25} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
