import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, History } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { listGlobalAnalysisHistory } from "@/lib/api";
import type { GlobalAnalysisHistoryRow } from "@/data/appTypes";

export const AnalysisHistoryPage: React.FC = () => {
  const [rows, setRows] = useState<GlobalAnalysisHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listGlobalAnalysisHistory()
      .then(setRows)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell
      activeSection="history"
      project={null}
      pageTitle="ANALYSIS HISTORY"
      pageDescription="Revisit previous AI requirement analyses across your projects."
      breadcrumbLabel="Analysis History"
    >
      {loading ? (
        <div className="h-36 animate-pulse rounded-lg bg-cream-2" />
      ) : rows.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <History size={34} className="mx-auto text-ink/70" />
          <h2 className="mt-3 font-display text-3xl uppercase text-ink">
            No analysis history yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
            Analysis runs will appear here after you run AI analysis on a project&rsquo;s sources.
          </p>
          <Link
            to="/app/projects"
            className="br-btn br-btn-haldi mt-5 px-4 py-2.5"
          >
            View Projects
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border-2 border-ink bg-white shadow-card">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-ink bg-cream-2 font-mono text-[10px] font-bold uppercase text-ink">
                <th className="px-4 py-3">Project</th>
                <th className="px-4 py-3">Version</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3 text-center">Confirmed</th>
                <th className="px-4 py-3 text-center">Unclear</th>
                <th className="px-4 py-3 text-center">Missing</th>
                <th className="px-4 py-3 text-center">Conflicting</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/15 font-ui text-xs">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-bold text-ink">
                    {r.project_name}
                  </td>
                  <td className="px-4 py-3 font-mono font-bold">
                    v{r.version_number}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">
                    {r.provider} ({r.model_identifier})
                  </td>
                  <td className="px-4 py-3 text-center font-mono font-bold">
                    {r.confirmed_count}
                  </td>
                  <td className="px-4 py-3 text-center font-mono font-bold">
                    {r.unclear_count}
                  </td>
                  <td className="px-4 py-3 text-center font-mono font-bold">
                    {r.missing_count}
                  </td>
                  <td className="px-4 py-3 text-center font-mono font-bold">
                    {r.conflicting_count}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/app/workspace/${r.project_id}`}
                      className="br-btn br-btn-haldi px-3 py-1.5 text-[10px]"
                    >
                      <span>Open Workspace</span>
                      <ArrowRight size={11} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
};
