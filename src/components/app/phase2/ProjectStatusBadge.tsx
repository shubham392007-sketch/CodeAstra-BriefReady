import React from "react";
import { cn } from "@/lib/utils";
import type { ProjectStatusLabel } from "@/data/mockProjects";

const STATUS_STYLES: Record<ProjectStatusLabel, string> = {
  "Needs Clarification": "bg-[#FFD9C2] text-ink border-ink",
  "In Progress": "bg-[#FBF3B5] text-ink border-ink",
  "Brief Draft": "bg-[#DDF0FA] text-ink border-ink",
  "Brief Ready": "bg-[#D7F7E3] text-ink border-ink",
};

interface ProjectStatusBadgeProps {
  status: ProjectStatusLabel;
  className?: string;
}

export const ProjectStatusBadge: React.FC<ProjectStatusBadgeProps> = ({
  status,
  className = "",
}) => (
  <span
    className={cn(
      "inline-flex items-center rounded-[6px] border-[1.5px] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider shadow-sticker whitespace-nowrap",
      STATUS_STYLES[status],
      className
    )}
  >
    {status}
  </span>
);
