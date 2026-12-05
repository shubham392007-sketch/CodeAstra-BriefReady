import React from "react";
import {
  CheckCircle2,
  CircleDashed,
  GitCompareArrows,
  HelpCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ReqState } from "@/data/mockProjects";

export const REQ_STATE_META: Record<
  ReqState,
  {
    label: string;
    shortDesc: string;
    badgeCls: string;
    tintCls: string;
    borderCls: string;
    dotCls: string;
    icon: React.ComponentType<{
      size?: number;
      strokeWidth?: number;
      className?: string;
    }>;
  }
> = {
  confirmed: {
    label: "CONFIRMED",
    shortDesc: "Clearly stated and backed by source evidence",
    badgeCls: "bg-neem text-ink border-solid border-ink",
    tintCls: "bg-[#D7F7E3]",
    borderCls: "border-neem",
    dotCls: "bg-neem",
    icon: CheckCircle2,
  },
  unclear: {
    label: "UNCLEAR",
    shortDesc: "Mentioned in source, but ambiguous or subjective",
    badgeCls: "bg-haldi text-ink border-solid border-ink",
    tintCls: "bg-[#FBF3B5]",
    borderCls: "border-haldi",
    dotCls: "bg-haldi",
    icon: HelpCircle,
  },
  missing: {
    label: "MISSING",
    shortDesc: "Required for delivery, not stated in source",
    badgeCls: "bg-taupe text-ink border-dashed border-ink",
    tintCls: "bg-[#ECE8E2]",
    borderCls: "border-ink/40",
    dotCls: "bg-taupe",
    icon: CircleDashed,
  },
  conflicting: {
    label: "CONFLICTING",
    shortDesc: "Contradictory statements found in source",
    badgeCls: "bg-kesari text-cream border-solid border-ink",
    tintCls: "bg-[#FFD9C2]",
    borderCls: "border-kesari",
    dotCls: "bg-kesari",
    icon: GitCompareArrows,
  },
};

interface RequirementBadgeProps {
  state: ReqState;
  size?: "sm" | "md";
  className?: string;
}

export const RequirementBadge: React.FC<RequirementBadgeProps> = ({
  state,
  size = "sm",
  className = "",
}) => {
  const cfg = REQ_STATE_META[state];
  const Icon = cfg.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[6px] border-[1.5px] font-ui font-bold uppercase tracking-wider shadow-sticker select-none whitespace-nowrap",
        size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]",
        cfg.badgeCls,
        className
      )}
    >
      <Icon
        size={size === "sm" ? 12 : 14}
        strokeWidth={2.4}
        aria-hidden="true"
      />
      <span>{cfg.label}</span>
    </span>
  );
};
