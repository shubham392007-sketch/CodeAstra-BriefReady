import React from "react";
import type { WorkspaceRole } from "@/data/appTypes";
import { cn } from "@/lib/utils";

type RoleInput = WorkspaceRole | "OWNER" | "ADMIN" | "EDITOR" | "REVIEWER" | "VIEWER";

const ROLE_STYLES: Record<string, string> = {
  owner: "bg-haldi text-ink border-ink",
  admin: "bg-[#E2DCFF] text-ink border-ink",
  editor: "bg-[#D7F7E3] text-ink border-ink",
  reviewer: "bg-[#DDF0FA] text-ink border-ink",
  viewer: "bg-cream-2 text-ink border-ink",
};

interface RoleBadgeProps {
  role: RoleInput;
  className?: string;
}

export const RoleBadge: React.FC<RoleBadgeProps> = ({
  role,
  className = "",
}) => {
  const normalized = String(role || "viewer").toLowerCase();
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[6px] border-[1.5px] px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider shadow-sticker",
        ROLE_STYLES[normalized] ?? ROLE_STYLES.viewer,
        className
      )}
    >
      {normalized.toUpperCase()}
    </span>
  );
};
