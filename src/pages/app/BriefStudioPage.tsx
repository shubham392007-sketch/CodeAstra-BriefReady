import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FileText, Sparkles } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { getProject } from "@/lib/api";
import type { RealProject } from "@/data/appTypes";

export const BriefStudioPage: React.FC = () => {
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
      activeSection="brief"
      project={project}
      pageTitle="BRIEF STUDIO"
      pageDescription="Review and assemble evidence-backed project briefs without invented assumptions."
      breadcrumbLabel="Brief Studio"
      primaryAction={
        project ? (
          <Link
            to={`/app/workspace/${project.id}`}
            className="br-btn br-btn-haldi px-4 py-2.5"
          >
            <Sparkles size={14} />
            <span>Back to Workspace</span>
          </Link>
        ) : undefined
      }
    >
      <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
        <FileText size={34} className="mx-auto text-ink/70" />
        <h2 className="mt-3 font-display text-3xl uppercase text-ink">
          Your project brief will appear here after requirement analysis.
        </h2>
        <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
          Add client messages or documents in the Requirement Workspace first.
        </p>
        <Link
          to={project ? `/app/workspace/${project.id}` : "/app/dashboard"}
          className="br-btn br-btn-haldi mt-5 px-4 py-2.5"
        >
          {project ? "Go to Workspace" : "Go to Dashboard"}
        </Link>
      </div>
    </AppShell>
  );
};
