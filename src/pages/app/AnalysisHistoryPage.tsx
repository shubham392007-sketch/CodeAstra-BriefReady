import React from "react";
import { Link } from "react-router-dom";
import { History } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";

export const AnalysisHistoryPage: React.FC = () => {
  return (
    <AppShell
      activeSection="history"
      project={null}
      pageTitle="ANALYSIS HISTORY"
      pageDescription="Revisit previous analyses and continue working on your projects."
      breadcrumbLabel="Analysis History"
    >
      <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
        <History size={34} className="mx-auto text-ink/70" />
        <h2 className="mt-3 font-display text-3xl uppercase text-ink">
          No analysis history yet
        </h2>
        <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
          Analysis runs will appear here after you extract requirements from a project&rsquo;s sources.
        </p>
        <Link to="/app/projects" className="br-btn br-btn-haldi mt-5 px-4 py-2.5">
          View Projects
        </Link>
      </div>
    </AppShell>
  );
};
