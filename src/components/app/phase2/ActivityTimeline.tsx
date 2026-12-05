import React from "react";
import { Clock } from "lucide-react";
import type { ActivityRecord } from "@/data/mockProjects";

interface ActivityTimelineProps {
  records: ActivityRecord[];
}

export const ActivityTimeline: React.FC<ActivityTimelineProps> = ({
  records,
}) => (
  <ol className="space-y-3">
    {records.map((item, idx) => (
      <li
        key={item.id}
        className="relative flex items-start gap-3 rounded-md border-[1.5px] border-ink/25 bg-cream p-3"
      >
        <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink bg-haldi font-mono text-[10px] font-bold text-ink">
          {idx + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-ui text-xs font-bold text-ink">{item.title}</p>
            <span className="inline-flex items-center gap-1 rounded border border-ink/25 bg-white px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink/70">
              {item.tag}
            </span>
          </div>
          <p className="mt-0.5 font-ui text-xs text-ink/75">{item.detail}</p>
          <p className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] text-ink/60">
            <Clock size={10} />
            {item.timestamp}
          </p>
        </div>
      </li>
    ))}
  </ol>
);
