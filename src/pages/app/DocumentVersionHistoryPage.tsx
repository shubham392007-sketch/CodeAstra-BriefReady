import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Eye, FileText, GitBranch, RotateCcw } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import {
  getFullBriefApi,
  getProject,
  restoreBriefVersionApi,
} from "@/lib/api";
import type { BriefVersionRecord, RealProject } from "@/data/appTypes";

export const DocumentVersionHistoryPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<RealProject | null>(null);
  const [versions, setVersions] = useState<BriefVersionRecord[]>([]);
  const [selectedVer, setSelectedVer] = useState<BriefVersionRecord | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [proj, full] = await Promise.all([
        getProject(id),
        getFullBriefApi(id),
      ]);
      setProject(proj);
      setVersions(full.versions);
      setSelectedVer(full.versions[0] ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load version history."
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRestore = async (versionId: string) => {
    if (!id) return;
    setRestoringId(versionId);
    setError(null);
    try {
      const next = await restoreBriefVersionApi(id, versionId);
      setVersions(next.versions);
      setSelectedVer(next.versions[0] ?? null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to restore version."
      );
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <AppShell
      activeSection="versions"
      project={project}
      pageTitle="VERSION HISTORY"
      pageDescription="Inspect immutable brief snapshots and restore earlier versions."
      breadcrumbLabel="Version History"
      primaryAction={
        project ? (
          <Link
            to={`/app/brief/${project.id}`}
            className="br-btn br-btn-haldi px-4 py-2.5"
          >
            <FileText size={14} />
            <span>Open Brief Studio</span>
          </Link>
        ) : undefined
      }
    >
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-40 animate-pulse rounded-lg border-2 border-ink/20 bg-cream-2" />
      ) : versions.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <GitBranch size={34} className="mx-auto text-ink/70" />
          <h2 className="mt-3 font-display text-3xl uppercase text-ink">
            No document versions yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs text-ink/75">
            Brief snapshots will appear here once a project brief is generated or saved.
          </p>
          <Link
            to={project ? `/app/brief/${project.id}` : "/app/projects"}
            className="br-btn br-btn-haldi mt-5 px-4 py-2.5"
          >
            {project ? "Go to Brief Studio" : "Go to Projects"}
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            {versions.map((ver) => {
              const active = selectedVer?.id === ver.id;
              return (
                <article
                  key={ver.id}
                  onClick={() => setSelectedVer(ver)}
                  className={`cursor-pointer rounded-lg border-2 border-ink p-4 shadow-sticker transition-colors ${
                    active ? "bg-[#FFFBEA]" : "bg-white hover:bg-cream-2"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded border border-ink bg-haldi px-2 py-0.5 font-mono text-[11px] font-bold text-ink">
                      v{ver.version_number}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedVer(ver);
                        }}
                        className="rounded border border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold hover:bg-mor"
                      >
                        <Eye size={11} className="inline mr-1" />
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRestore(ver.id);
                        }}
                        disabled={restoringId === ver.id}
                        className="rounded border border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold hover:bg-haldi disabled:opacity-50"
                      >
                        <RotateCcw size={11} className="inline mr-1" />
                        {restoringId === ver.id ? "Restoring..." : "Restore"}
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 font-ui text-xs font-semibold text-ink">
                    {ver.change_summary}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-ink/60">
                    {ver.created_by} ·{" "}
                    {new Date(ver.created_at).toLocaleString()}
                  </p>
                </article>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {selectedVer && (
              <div className="rounded-lg border-2 border-ink bg-white p-6 shadow-card space-y-4">
                <div className="border-b-2 border-ink pb-3 flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-2xl uppercase text-ink">
                      SNAPSHOT v{selectedVer.version_number}
                    </h2>
                    <p className="font-ui text-xs text-ink/70">
                      {selectedVer.change_summary}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] font-bold text-ink/65">
                    {selectedVer.sections.length} sections
                  </span>
                </div>

                <div>
                  <h3 className="font-display text-lg uppercase text-ink">
                    Executive Summary
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap font-ui text-xs text-ink/90">
                    {selectedVer.executive_summary}
                  </p>
                </div>

                <div className="space-y-3">
                  {selectedVer.sections.map((sec) => (
                    <div
                      key={sec.section_id}
                      className="rounded border border-ink/40 bg-cream/40 p-3"
                    >
                      <h4 className="font-display text-base uppercase text-ink">
                        {sec.heading}
                      </h4>
                      <p className="mt-1 whitespace-pre-wrap font-ui text-xs text-ink/85">
                        {sec.content}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
};
