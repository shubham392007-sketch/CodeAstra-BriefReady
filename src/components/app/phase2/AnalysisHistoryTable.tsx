import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, MoreVertical } from "lucide-react";
import { ProjectStatusBadge } from "./ProjectStatusBadge";
import type { AnalysisHistoryRecord } from "@/data/mockProjects";

interface AnalysisHistoryTableProps {
  records: AnalysisHistoryRecord[];
}

export const AnalysisHistoryTable: React.FC<AnalysisHistoryTableProps> = ({
  records,
}) => {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-card">
      <table className="w-full min-w-[760px] border-collapse text-left">
        <thead>
          <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
            <th className="px-4 py-3">Project</th>
            <th className="px-4 py-3">Source</th>
            <th className="px-4 py-3">Analysis Date</th>
            <th className="px-4 py-3 text-center">Confirmed</th>
            <th className="px-4 py-3 text-center">Unclear</th>
            <th className="px-4 py-3 text-center">Missing</th>
            <th className="px-4 py-3 text-center">Conflicting</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3 text-right">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink/15 font-ui text-xs">
          {records.map((rec) => (
            <tr key={rec.id} className="hover:bg-cream/60 transition-colors">
              <td className="px-4 py-3.5 font-bold text-ink">
                <Link
                  to={`/app/projects/${rec.projectId}`}
                  className="hover:text-kesari underline-offset-2 hover:underline"
                >
                  {rec.projectName}
                </Link>
              </td>
              <td className="px-4 py-3.5 text-ink/80">
                <span className="font-mono text-[11px] font-bold text-ink">
                  {rec.sourceId}
                </span>{" "}
                · {rec.sourceLabel}
              </td>
              <td className="px-4 py-3.5 font-mono text-[11px] text-ink/75">
                {rec.analysisDate}
              </td>
              <td className="px-4 py-3.5 text-center">
                <span className="inline-block min-w-[26px] rounded border border-ink bg-[#D7F7E3] px-1.5 py-0.5 font-mono text-[11px] font-bold">
                  {rec.confirmed}
                </span>
              </td>
              <td className="px-4 py-3.5 text-center">
                <span className="inline-block min-w-[26px] rounded border border-ink bg-[#FBF3B5] px-1.5 py-0.5 font-mono text-[11px] font-bold">
                  {rec.unclear}
                </span>
              </td>
              <td className="px-4 py-3.5 text-center">
                <span className="inline-block min-w-[26px] rounded border border-dashed border-ink bg-[#ECE8E2] px-1.5 py-0.5 font-mono text-[11px] font-bold">
                  {rec.missing}
                </span>
              </td>
              <td className="px-4 py-3.5 text-center">
                <span className="inline-block min-w-[26px] rounded border border-ink bg-[#FFD9C2] px-1.5 py-0.5 font-mono text-[11px] font-bold">
                  {rec.conflicting}
                </span>
              </td>
              <td className="px-4 py-3.5">
                <ProjectStatusBadge status={rec.status} />
              </td>
              <td className="px-4 py-3.5 text-right">
                <div className="inline-flex items-center gap-1.5">
                  <Link
                    to={`/app/workspace/${rec.projectId}`}
                    className="br-btn br-btn-haldi px-2.5 py-1.5 text-[10px]"
                  >
                    <span>View Workspace</span>
                    <ArrowRight size={11} />
                  </Link>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenuId((cur) => (cur === rec.id ? null : rec.id))
                      }
                      aria-label={`More actions for ${rec.projectName}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded border-[1.5px] border-ink bg-cream hover:bg-haldi"
                    >
                      <MoreVertical size={13} />
                    </button>
                    {openMenuId === rec.id && (
                      <>
                        <div
                          className="fixed inset-0 z-10"
                          onClick={() => setOpenMenuId(null)}
                        />
                        <div
                          role="menu"
                          className="absolute right-0 z-20 mt-1 w-40 rounded-md border-2 border-ink bg-cream p-1 text-left shadow-btn"
                        >
                          <Link
                            to={`/app/projects/${rec.projectId}`}
                            onClick={() => setOpenMenuId(null)}
                            className="block rounded px-2 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                          >
                            Open Project
                          </Link>
                          <Link
                            to={`/app/clarifications/${rec.projectId}`}
                            onClick={() => setOpenMenuId(null)}
                            className="block rounded px-2 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                          >
                            Clarifications
                          </Link>
                          <Link
                            to={`/app/brief/${rec.projectId}`}
                            onClick={() => setOpenMenuId(null)}
                            className="block rounded px-2 py-1.5 font-ui text-xs font-semibold text-ink hover:bg-haldi"
                          >
                            Brief Studio
                          </Link>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
