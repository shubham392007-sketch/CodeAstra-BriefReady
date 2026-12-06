import React, { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { FileEdit } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { getProject } from "@/lib/api";
import type { RealProject } from "@/data/appTypes";

export const DocumentStudioPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const templateParam = searchParams.get("template");
  const [project, setProject] = useState<RealProject | null>(null);

  useEffect(() => {
    if (!id) return;
    getProject(id)
      .then(setProject)
      .catch(() => setProject(null));
  }, [id]);

  return (
    <AppShell
      activeSection="documents"
      project={project}
      pageTitle="DOCUMENT STUDIO"
      pageDescription="Native document editor for structured BriefReady proposals and briefs."
      breadcrumbLabel="Document Studio"
    >
      <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
        <FileEdit size={34} className="mx-auto text-ink/70" />
        <h2 className="mt-3 font-display text-3xl uppercase text-ink">
          {templateParam
            ? `Template selected: ${templateParam}`
            : "No generated documents yet"}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
          Add client inputs in the Requirement Workspace first. Structured documents are generated from verified project sources without inventing missing scope.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <Link
            to={project ? `/app/workspace/${project.id}` : "/app/projects"}
            className="br-btn br-btn-haldi px-4 py-2.5"
          >
            {project ? "Go to Workspace" : "Go to Projects"}
          </Link>
          <Link to="/app/templates" className="br-btn br-btn-ghost px-4 py-2.5">
            Browse Templates
          </Link>
        </div>
      </div>
    </AppShell>
  );
};
