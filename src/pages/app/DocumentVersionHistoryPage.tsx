import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { GitBranch } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { getProject } from "@/lib/api";
import type { RealProject } from "@/data/appTypes";

export const DocumentVersionHistoryPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<RealProject | null>(null);

  useEffect(() => {
    if (!id) return;
    getProject(id)
      .then(setProject)
      .catch(() => setProject(null));
  }, [id]);

  return (
    <AppShell
      activeSection="versions"
      project={project}
      pageTitle="VERSION HISTORY"
      pageDescription="Review previous document versions and changes."
      breadcrumbLabel="Version History"
    >
      <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
        <GitBranch size={34} className="mx-auto text-ink/70" />
        <h2 className="mt-3 font-display text-3xl uppercase text-ink">
          No document versions yet
        </h2>
        <p className="mx-auto mt-1.5 max-w-md font-ui text-xs text-ink/75">
          Document snapshots will appear here once briefs or proposals are generated for this project.
        </p>
        <Link
          to={project ? `/app/workspace/${project.id}` : "/app/projects"}
          className="br-btn br-btn-haldi mt-5 px-4 py-2.5"
        >
          {project ? "Back to Workspace" : "Go to Projects"}
        </Link>
      </div>
    </AppShell>
  );
};
