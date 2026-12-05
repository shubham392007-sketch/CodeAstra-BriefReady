import React from "react";
import type { WorkspaceRole } from "@/data/mockPhase3";
import { cn } from "@/lib/utils";

const ROLE_STYLES: Record<WorkspaceRole, string> = {
  OWNER: "bg-haldi text-ink border-ink",
  EDITOR: "bg-[#D7F7E3] text-ink border-ink",
  REVIEWER: "bg-[#DDF0FA] text-ink border-ink",
  VIEWER: "bg-cream-2 text-ink border-ink",
};

interface RoleBadgeProps {
  role: WorkspaceRole;
  className?: string;
}

export const RoleBadge: React.FC<RoleBadgeProps> = ({
  role,
  className = "",
}) => (
  <span
    className={cn(
      "inline-flex items-center rounded-[6px] border-[1.5px] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider shadow-sticker",
      ROLE_STYLES[role],
      className
    )}
  >
    {role}
  </span>
);
