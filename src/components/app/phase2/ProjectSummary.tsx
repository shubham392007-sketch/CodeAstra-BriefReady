import React from "react";
import type { BriefProject } from "@/data/mockProjects";

interface ProjectSummaryProps {
  projects: BriefProject[];
}

export const ProjectSummary: React.FC<ProjectSummaryProps> = ({ projects }) => {
  const inProgress = projects.filter((p) => p.statusLabel === "In Progress").length;
  const needsClarification = projects.filter(
    (p) => p.statusLabel === "Needs Clarification"
  ).length;
  const briefReady = projects.filter(
    (p) => p.statusLabel === "Brief Ready" || p.statusLabel === "Brief Draft"
  ).length;

  const cards = [
    {
      label: "Total Projects",
      value: projects.length,
      note: "Illustrative workspace",
      bg: "bg-cream",
    },
    {
      label: "In Progress",
      value: inProgress,
      note: "Active scoping",
      bg: "bg-[#FBF3B5]",
    },
    {
      label: "Needs Clarification",
      value: needsClarification,
      note: "Open client questions",
      bg: "bg-[#FFD9C2]",
    },
    {
      label: "Brief Ready",
      value: briefReady,
      note: "Draft / review ready",
      bg: "bg-[#D7F7E3]",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className={`rounded-lg border-2 border-ink ${card.bg} p-4 shadow-sticker flex flex-col justify-between`}
        >
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink/70">
            {card.label}
          </span>
          <p className="mt-1.5 font-display text-3xl sm:text-4xl text-ink leading-none">
            {card.value}
          </p>
          <span className="mt-1 font-ui text-[11px] font-semibold text-ink/75">
            {card.note}
          </span>
        </div>
      ))}
    </div>
  );
};
