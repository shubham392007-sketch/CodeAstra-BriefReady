import React from "react";
import { Clock, Eye } from "lucide-react";
import type { DocumentVersionRecord } from "@/data/mockPhase3";
import { cn } from "@/lib/utils";

interface VersionTimelineProps {
  versions: DocumentVersionRecord[];
  selectedVersion: string;
  onSelectVersion: (version: string) => void;
}

export const VersionTimeline: React.FC<VersionTimelineProps> = ({
  versions,
  selectedVersion,
  onSelectVersion,
}) => (
  <ol className="space-y-3">
    {versions.map((ver) => {
      const isSelected = ver.version === selectedVersion;
      return (
        <li
          key={ver.version}
          className={cn(
            "rounded-lg border-2 border-ink p-4 transition-all",
            isSelected
              ? "bg-white shadow-card ring-2 ring-jamun ring-offset-1"
              : "bg-cream hover:bg-white"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-[6px] border border-ink bg-haldi px-2 py-0.5 font-mono text-xs font-bold text-ink">
                Version {ver.version}
              </span>
              <span
                className={cn(
                  "rounded-[6px] border border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase",
                  ver.isCurrent ? "bg-[#D7F7E3] text-ink" : "bg-cream-2 text-ink/75"
                )}
              >
                {ver.isCurrent ? "Current" : "Previous"}
              </span>
              <span className="rounded border border-ink/25 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink/70">
                {ver.actionType}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onSelectVersion(ver.version)}
              className="br-btn br-btn-ghost px-2.5 py-1 text-[10px]"
            >
              <Eye size={11} />
              <span>View Version</span>
            </button>
          </div>

          <p className="mt-2 font-ui text-xs font-bold text-ink">
            {ver.summary}
          </p>
          <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-[10px] text-ink/70">
            <Clock size={11} />
            <span>
              Created by {ver.author} · {ver.date} (Sample Record)
            </span>
          </p>
        </li>
      );
    })}
  </ol>
);
