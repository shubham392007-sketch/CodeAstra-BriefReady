import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, FileText } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { ExportFormatCard } from "@/components/app/phase2/ExportFormatCard";
import {
  EXPORT_FORMATS,
  type ExportFormatId,
} from "@/data/mockProjects";
import {
  createBriefExportApi,
  downloadBriefExportApi,
  getFullBriefApi,
  listProjects,
} from "@/lib/api";
import type {
  BriefExportRecord,
  RealBriefDraft,
  RealProject,
} from "@/data/appTypes";

interface ProjectBriefRow {
  project: RealProject;
  brief: RealBriefDraft | null;
  exports: BriefExportRecord[];
}

export const ExportCentrePage: React.FC = () => {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormatId>("pdf");
  const [rows, setRows] = useState<ProjectBriefRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const projects = await listProjects();
      const states = await Promise.all(
        projects.map(async (project) => {
          try {
            const full = await getFullBriefApi(project.id);
            return {
              project,
              brief: full.brief,
              exports: full.exports,
            };
          } catch {
            return { project, brief: null, exports: [] };
          }
        })
      );
      setRows(states);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load exportable briefs."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async (
    projectId: string,
    format: "pdf" | "docx" | "md" | "txt"
  ) => {
    const key = `${projectId}-${format}`;
    setExportingKey(key);
    setError(null);
    try {
      const rec = await createBriefExportApi(projectId, format);
      setRows((prev) =>
        prev.map((r) =>
          r.project.id === projectId
            ? { ...r, exports: [rec, ...r.exports] }
            : r
        )
      );
      await downloadBriefExportApi(projectId, rec.id, rec.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExportingKey(null);
    }
  };

  const exportable = rows.filter((r) => r.brief !== null);

  return (
    <AppShell
      activeSection="exports"
      project={null}
      pageTitle="EXPORT CENTRE"
      pageDescription="Export your saved, evidence-backed project briefs as PDF, DOCX, Markdown, or TXT."
      breadcrumbLabel="Export Centre"
    >
      <section aria-label="Available export formats" className="mb-8">
        <h2 className="font-display text-2xl uppercase text-ink mb-3">
          AVAILABLE EXPORT FORMATS
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {EXPORT_FORMATS.map((fmt) => (
            <ExportFormatCard
              key={fmt.id}
              format={fmt}
              selected={selectedFormat === fmt.id}
              onSelect={setSelectedFormat}
              onPrepare={setSelectedFormat}
            />
          ))}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-36 animate-pulse rounded-lg border-2 border-ink/20 bg-cream-2" />
      ) : exportable.length === 0 ? (
        <section className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <h2 className="font-display text-2xl uppercase text-ink">
            No exportable briefs yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
            Create a project, run requirement analysis, and generate a brief in Brief Studio before exporting.
          </p>
          <Link to="/app/projects" className="br-btn br-btn-haldi mt-5 px-4 py-2.5">
            Go to Projects
          </Link>
        </section>
      ) : (
        <section className="space-y-4">
          <h2 className="font-display text-2xl uppercase text-ink">
            SAVED PROJECT BRIEFS ({exportable.length})
          </h2>
          {exportable.map(({ project, brief, exports }) => (
            <article
              key={project.id}
              className="rounded-lg border-2 border-ink bg-white p-5 shadow-card space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-2xl uppercase text-ink">
                    {project.name}
                  </h3>
                  <p className="font-mono text-[11px] font-bold text-ink/65">
                    Brief v{brief?.current_version_number ?? 1} · Updated{" "}
                    {brief ? new Date(brief.updated_at).toLocaleString() : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(["pdf", "docx", "md", "txt"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => handleExport(project.id, fmt)}
                      disabled={exportingKey === `${project.id}-${fmt}`}
                      className={
                        selectedFormat === fmt
                          ? "br-btn br-btn-haldi px-3 py-2 text-[11px]"
                          : "br-btn br-btn-ghost px-3 py-2 text-[11px]"
                      }
                    >
                      <Download size={12} />
                      <span>
                        {exportingKey === `${project.id}-${fmt}`
                          ? `Exporting ${fmt.toUpperCase()}...`
                          : `Export ${fmt.toUpperCase()}`}
                      </span>
                    </button>
                  ))}
                  <Link
                    to={`/app/brief/${project.id}`}
                    className="br-btn br-btn-mor px-3 py-2 text-[11px]"
                  >
                    <FileText size={12} />
                    <span>Edit Brief</span>
                  </Link>
                </div>
              </div>

              {exports.length > 0 && (
                <div className="border-t border-ink/15 pt-3">
                  <p className="font-mono text-[10px] font-bold uppercase text-ink/60 mb-2">
                    Generated Export Files
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {exports.slice(0, 8).map((exp) => (
                      <button
                        key={exp.id}
                        type="button"
                        onClick={() => {
                          void downloadBriefExportApi(
                            project.id,
                            exp.id,
                            exp.filename
                          ).catch((err) =>
                            setError(
                              err instanceof Error
                                ? err.message
                                : "Export download failed."
                            )
                          );
                        }}
                        className="inline-flex items-center gap-1.5 rounded border border-ink bg-cream px-2.5 py-1 font-mono text-[11px] font-bold text-ink hover:bg-haldi"
                      >
                        <Download size={11} />
                        <span>{exp.filename}</span>
                        <span className="text-ink/55">
                          ({Math.max(1, Math.round(exp.byte_size / 1024))} KB)
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </article>
          ))}
        </section>
      )}
    </AppShell>
  );
};
