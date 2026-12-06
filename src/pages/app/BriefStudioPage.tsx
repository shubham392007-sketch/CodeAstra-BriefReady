import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Check, FileText, Save, Sparkles } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { getLatestAnalysis, getProject, updateBriefApi } from "@/lib/api";
import type { RealBriefDraft, RealProject } from "@/data/appTypes";

export const BriefStudioPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<RealProject | null>(null);
  const [brief, setBrief] = useState<RealBriefDraft | null>(null);
  const [execSummary, setExecSummary] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    Promise.all([getProject(id), getLatestAnalysis(id)])
      .then(([proj, bundle]) => {
        setProject(proj);
        setBrief(bundle?.brief ?? null);
        setExecSummary(bundle?.brief?.executive_summary ?? "");
      })
      .catch(() => setProject(null))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSaveBrief = async () => {
    if (!project || !brief) return;
    const updated = await updateBriefApi(project.id, {
      executive_summary: execSummary,
    });
    setBrief(updated);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1500);
  };

  return (
    <AppShell
      activeSection="brief"
      project={project}
      pageTitle="BRIEF STUDIO"
      pageDescription="Review and edit your evidence-backed project brief."
      breadcrumbLabel="Brief Studio"
      primaryAction={
        project ? (
          <>
            {brief && (
              <button
                type="button"
                onClick={handleSaveBrief}
                className="br-btn br-btn-haldi px-4 py-2.5"
              >
                {savedNotice ? <Check size={14} /> : <Save size={14} />}
                <span>{savedNotice ? "Saved" : "Save Brief"}</span>
              </button>
            )}
            <Link
              to={`/app/workspace/${project.id}`}
              className="br-btn br-btn-ghost px-4 py-2.5"
            >
              <Sparkles size={14} />
              <span>Workspace</span>
            </Link>
          </>
        ) : undefined
      }
    >
      {loading ? (
        <div className="h-36 animate-pulse rounded-lg bg-cream-2" />
      ) : !brief ? (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <FileText size={34} className="mx-auto text-ink/70" />
          <h2 className="mt-3 font-display text-3xl uppercase text-ink">
            Your project brief will appear here after requirement analysis.
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
            Add client messages or documents and run AI analysis in the Requirement Workspace.
          </p>
          <Link
            to={project ? `/app/workspace/${project.id}` : "/app/dashboard"}
            className="br-btn br-btn-haldi mt-5 px-4 py-2.5"
          >
            {project ? "Go to Workspace" : "Go to Dashboard"}
          </Link>
        </div>
      ) : (
        <article className="mx-auto max-w-4xl rounded-lg border-2 border-ink bg-white p-6 sm:p-8 shadow-card space-y-6">
          <div className="border-b-2 border-ink pb-4">
            <h2 className="font-display text-3xl uppercase text-ink">
              {project?.name} — PROJECT BRIEF
            </h2>
          </div>

          <section>
            <label className="block font-display text-xl uppercase text-ink mb-2">
              EXECUTIVE SUMMARY
            </label>
            <textarea
              rows={3}
              value={execSummary}
              onChange={(e) => setExecSummary(e.target.value)}
              className="w-full rounded-md border-[1.5px] border-ink bg-cream/60 p-3 font-ui text-sm text-ink"
            />
          </section>

          {brief.sections.slice(1).map((sec, idx) => (
            <section
              key={idx}
              className="rounded-md border-[1.5px] border-ink bg-cream/45 p-4"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="font-display text-xl uppercase text-ink">
                  {sec.heading}
                </h3>
                {sec.status_tag && (
                  <span className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                    {sec.status_tag}
                  </span>
                )}
              </div>
              <pre className="whitespace-pre-wrap font-ui text-xs leading-relaxed text-ink">
                {sec.content}
              </pre>
            </section>
          ))}
        </article>
      )}
    </AppShell>
  );
};
