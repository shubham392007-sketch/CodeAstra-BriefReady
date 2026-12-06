import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { FileUp } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { getProject } from "@/lib/api";
import type { RealProject } from "@/data/appTypes";

export const PdfEditorPage: React.FC = () => {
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
      activeSection="pdf-editor"
      project={project}
      pageTitle="ADVANCED PDF EDITOR"
      pageDescription="Dedicated workspace for reviewing and annotating imported PDF files."
      breadcrumbLabel="PDF Editor"
    >
      <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-12 text-center shadow-sticker">
        <FileUp size={36} className="mx-auto text-ink/70" />
        <h2 className="mt-3 font-display text-3xl uppercase text-ink">
          Open a PDF to begin editing.
        </h2>
        <p className="mx-auto mt-1.5 max-w-md font-ui text-xs text-ink/75">
          Upload a PDF document inside your Requirement Workspace first, then open it here for review.
        </p>
        <Link
          to={project ? `/app/workspace/${project.id}` : "/app/projects"}
          className="br-btn br-btn-haldi mt-5 px-5 py-2.5"
        >
          {project ? "Upload PDF in Workspace" : "Go to Projects"}
        </Link>
      </div>
    </AppShell>
  );
};
