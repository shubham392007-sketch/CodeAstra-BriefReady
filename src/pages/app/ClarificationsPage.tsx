import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckSquare, MessageSquareQuote, Sparkles, Square } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { RequirementBadge } from "@/components/app/RequirementBadge";
import {
  getLatestAnalysis,
  getProject,
  updateClarificationApi,
} from "@/lib/api";
import type { RealClarification, RealProject } from "@/data/appTypes";
import { cn } from "@/lib/utils";

export const ClarificationsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<RealProject | null>(null);
  const [clarifications, setClarifications] = useState<RealClarification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    Promise.all([getProject(id), getLatestAnalysis(id)])
      .then(([proj, bundle]) => {
        setProject(proj);
        setClarifications(bundle?.clarifications ?? []);
      })
      .catch(() => setProject(null))
      .finally(() => setLoading(false));
  }, [id]);

  const handleToggle = async (item: RealClarification) => {
    if (!project) return;
    const nextStatus = item.status === "resolved" ? "open" : "resolved";
    const updated = await updateClarificationApi(project.id, item.id, {
      status: nextStatus,
    });
    setClarifications((prev) =>
      prev.map((c) =>
        c.id === item.id ? { ...c, status: updated.status } : c
      )
    );
  };

  return (
    <AppShell
      activeSection="clarifications"
      project={project}
      pageTitle="CLARIFICATION CENTRE"
      pageDescription="Track unclear, missing, and conflicting requirements from your AI analysis."
      breadcrumbLabel="Clarifications"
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
      {loading ? (
        <div className="h-36 animate-pulse rounded-lg bg-cream-2" />
      ) : clarifications.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <MessageSquareQuote size={34} className="mx-auto text-ink/70" />
          <h2 className="mt-3 font-display text-3xl uppercase text-ink">
            No clarification questions yet.
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
            Run AI requirement analysis in the Workspace to generate evidence-grounded clarification questions.
          </p>
          <Link
            to={project ? `/app/workspace/${project.id}` : "/app/dashboard"}
            className="br-btn br-btn-haldi mt-5 px-4 py-2.5"
          >
            {project ? "Go to Workspace" : "Go to Dashboard"}
          </Link>
        </div>
      ) : (
        <div className="space-y-3.5">
          {clarifications.map((item) => {
            const isResolved = item.status === "resolved";
            return (
              <article
                key={item.id}
                className={cn(
                  "rounded-lg border-2 border-ink bg-white p-4 sm:p-5 shadow-card",
                  isResolved && "opacity-75 bg-cream"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => handleToggle(item)}
                      aria-label={`Toggle ${item.req_code} resolved`}
                      className="mt-0.5 text-ink hover:text-kesari"
                    >
                      {isResolved ? (
                        <CheckSquare size={20} />
                      ) : (
                        <Square size={20} />
                      )}
                    </button>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-ink/70">
                          {item.req_code}
                        </span>
                        <RequirementBadge state={item.req_status} />
                        <span className="rounded border border-ink/30 bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {item.priority}
                        </span>
                      </div>
                      <h2
                        className={cn(
                          "mt-1 font-ui text-sm font-bold text-ink",
                          isResolved && "line-through"
                        )}
                      >
                        {item.title}
                      </h2>
                      <p className="mt-2 font-ui text-xs font-medium text-ink">
                        {item.question}
                      </p>
                      {item.source_quote && (
                        <p className="mt-1.5 font-mono text-[11px] text-ink/70">
                          Quote: &ldquo;{item.source_quote}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
};
