import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckSquare,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  GitBranch,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { DocumentGenerationWizard } from "@/components/documents/DocumentGenerationWizard";
import {
  addChecklistItemApi,
  createBriefExportApi,
  deleteChecklistItemApi,
  downloadBriefExportApi,
  generateFullBriefApi,
  getFullBriefApi,
  getProject,
  listConversationsApi,
  regenerateBriefSectionApi,
  restoreBriefVersionApi,
  saveBriefStateApi,
  saveBriefVersionApi,
  shareBriefViaChatApi,
  updateChecklistItemApi,
  type ConversationSummary,
} from "@/lib/api";
import type {
  BriefChecklistItem,
  BriefSection,
  BriefVersionRecord,
  RealBriefDraft,
  RealProject,
} from "@/data/appTypes";
import { cn } from "@/lib/utils";

export const BriefStudioPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<RealProject | null>(null);
  const [brief, setBrief] = useState<RealBriefDraft | null>(null);
  const [checklist, setChecklist] = useState<BriefChecklistItem[]>([]);
  const [versions, setVersions] = useState<BriefVersionRecord[]>([]);
  const [execSummary, setExecSummary] = useState("");
  const [sections, setSections] = useState<BriefSection[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(
    null
  );
  const [previewMode, setPreviewMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<
    "idle" | "dirty" | "autosaving" | "saved"
  >("idle");
  const [lastSavedLabel, setLastSavedLabel] = useState<string>("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [versionSummary, setVersionSummary] = useState("");
  const [newTaskText, setNewTaskText] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const autosaveTimer = useRef<number | null>(null);
  const isHydrating = useRef(false);

  const applyFullState = useCallback(
    (data: {
      brief: RealBriefDraft | null;
      checklist: BriefChecklistItem[];
      versions: BriefVersionRecord[];
    }) => {
      isHydrating.current = true;
      setBrief(data.brief);
      setChecklist(data.checklist);
      setVersions(data.versions);
      if (data.brief) {
        setExecSummary(data.brief.executive_summary);
        setSections(data.brief.sections);
        setSelectedSectionId((prev) =>
          prev && data.brief!.sections.some((s) => s.section_id === prev)
            ? prev
            : data.brief!.sections[0]?.section_id ?? null
        );
      }
      setSaveState("saved");
      setLastSavedLabel(new Date().toLocaleTimeString());
      window.setTimeout(() => {
        isHydrating.current = false;
      }, 50);
    },
    []
  );

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([getProject(id), getFullBriefApi(id)])
      .then(([proj, full]) => {
        setProject(proj);
        applyFullState(full);
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load brief.")
      )
      .finally(() => setLoading(false));
  }, [id, applyFullState]);

  // Debounced autosave when user edits execSummary or sections
  useEffect(() => {
    if (!project || !brief || isHydrating.current || saveState !== "dirty") {
      return;
    }
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(async () => {
      setSaveState("autosaving");
      try {
        const next = await saveBriefStateApi(project.id, {
          executive_summary: execSummary,
          sections,
          autosave: true,
        });
        setBrief(next.brief);
        setSections(next.brief?.sections ?? sections);
        setSaveState("saved");
        setLastSavedLabel(`Autosaved ${new Date().toLocaleTimeString()}`);
      } catch {
        setSaveState("dirty");
      }
    }, 1500);

    return () => {
      if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    };
  }, [execSummary, sections, project, brief, saveState]);

  const handleSaveManual = async () => {
    if (!project || !brief) return;
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    setBusyAction("save");
    setError(null);
    try {
      const next = await saveBriefStateApi(project.id, {
        executive_summary: execSummary,
        sections,
        autosave: false,
        create_version: true,
        change_summary: "Saved edits in Brief Studio.",
      });
      applyFullState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save brief.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateBrief = async (preserveManual = true) => {
    if (!project) return;
    setBusyAction("generate");
    setError(null);
    try {
      const next = await generateFullBriefApi(
        project.id,
        preserveManual,
        preserveManual
          ? "Generated brief preserving manual edits."
          : "Full brief regeneration from latest analysis."
      );
      applyFullState(next);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate brief."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerateSection = async (sectionId: string) => {
    if (!project) return;
    setBusyAction(`regen-${sectionId}`);
    setError(null);
    try {
      const next = await regenerateBriefSectionApi(project.id, sectionId);
      applyFullState(next);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to regenerate section."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveVersionSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !brief) return;
    setBusyAction("version");
    try {
      const next = await saveBriefVersionApi(
        project.id,
        versionSummary.trim() || "Manual snapshot saved by freelancer."
      );
      setVersionSummary("");
      applyFullState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save version.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!project) return;
    setBusyAction(`restore-${versionId}`);
    try {
      const next = await restoreBriefVersionApi(project.id, versionId);
      applyFullState(next);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to restore version."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const [shareChatOpen, setShareChatOpen] = useState(false);
  const [shareConversations, setShareConversations] = useState<ConversationSummary[]>([]);
  const [shareConvId, setShareConvId] = useState("");
  const [shareFormat, setShareFormat] = useState<"pdf" | "docx" | "md">("pdf");
  const [sharingBrief, setSharingBrief] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const openShareChatModal = async () => {
    setShareChatOpen(true);
    setShareFeedback(null);
    try {
      const list = await listConversationsApi({ filter: "all" });
      setShareConversations(list);
      const linked = list.find((c) => c.linkedWorkspaceProjectId === project?.id);
      setShareConvId(linked?.id ?? list[0]?.id ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load conversations.");
    }
  };

  const handleConfirmShareBrief = async () => {
    if (!project || !brief || !shareConvId) return;
    setSharingBrief(true);
    setError(null);
    try {
      const rec = await createBriefExportApi(project.id, shareFormat);
      await shareBriefViaChatApi(project.id, {
        conversationId: shareConvId,
        exportId: rec.id,
      });
      setShareFeedback("Shared brief snapshot via chat.");
      setShareChatOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not share brief via chat.");
    } finally {
      setSharingBrief(false);
    }
  };

  const handleQuickExport = async (format: "pdf" | "docx" | "md" | "txt") => {
    if (!project || !brief) return;
    setBusyAction(`export-${format}`);
    setError(null);
    try {
      const rec = await createBriefExportApi(project.id, format);
      await downloadBriefExportApi(project.id, rec.id, rec.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const updateSection = (
    sectionId: string,
    patch: Partial<BriefSection>
  ) => {
    setSections((prev) =>
      prev.map((s) =>
        s.section_id === sectionId
          ? {
              ...s,
              ...patch,
              manually_edited:
                patch.content !== undefined || patch.heading !== undefined
                  ? true
                  : s.manually_edited,
              last_modified: new Date().toISOString(),
            }
          : s
      )
    );
    setSaveState("dirty");
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= sections.length) return;
    setSections((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    setSaveState("dirty");
  };

  const handleAddSection = () => {
    const now = new Date().toISOString();
    const idStr = `sec_custom_${Date.now().toString(36)}`;
    const newSec: BriefSection = {
      section_id: idStr,
      key: `custom_${Date.now().toString(36)}`,
      heading: "Custom Section",
      content: "Add manual project notes here...",
      generated_content: "",
      requirement_refs: [],
      evidence_refs: [],
      editable: true,
      visible: true,
      is_custom: true,
      manually_edited: true,
      evidence_warning:
        "Manual addition — not derived from original AI-extracted evidence.",
      status_tag: "manual",
      last_modified: now,
    };
    setSections((prev) => [...prev, newSec]);
    setSelectedSectionId(idStr);
    setSaveState("dirty");
  };

  const handleDeleteSection = (sectionId: string) => {
    setSections((prev) => prev.filter((s) => s.section_id !== sectionId));
    setConfirmDeleteId(null);
    setSaveState("dirty");
  };

  const handleRestoreGenerated = (sectionId: string) => {
    setSections((prev) =>
      prev.map((s) =>
        s.section_id === sectionId
          ? {
              ...s,
              content: s.generated_content,
              manually_edited: false,
              evidence_warning: null,
              last_modified: new Date().toISOString(),
            }
          : s
      )
    );
    setSaveState("dirty");
  };

  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || !newTaskText.trim()) return;
    const next = await addChecklistItemApi(project.id, {
      description: newTaskText.trim(),
      category: "Manual Task",
      priority: "medium",
    });
    setChecklist(next.checklist);
    setNewTaskText("");
  };

  const selectedSection =
    sections.find((s) => s.section_id === selectedSectionId) ?? sections[0];

  return (
    <AppShell
      activeSection="brief"
      project={project}
      pageTitle="BRIEF STUDIO"
      pageDescription="Evidence-backed 13-section project brief. Unresolved fields stay explicitly marked To be confirmed."
      breadcrumbLabel="Brief Studio"
      primaryAction={
        project ? (
          <>
            {brief && (
              <>
                <button
                  type="button"
                  onClick={() => setPreviewMode((p) => !p)}
                  className="br-btn br-btn-ghost px-3.5 py-2.5"
                >
                  {previewMode ? <FileText size={14} /> : <Eye size={14} />}
                  <span>{previewMode ? "Edit Mode" : "Preview"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveManual}
                  disabled={busyAction === "save"}
                  className="br-btn br-btn-haldi px-4 py-2.5"
                >
                  {saveState === "saved" ? (
                    <Check size={14} />
                  ) : (
                    <Save size={14} />
                  )}
                  <span>
                    {busyAction === "save" ? "Saving..." : "Save Brief"}
                  </span>
                </button>
                <Link
                  to={`/app/documents/${project.id}/versions`}
                  className="br-btn br-btn-mor px-3.5 py-2.5"
                >
                  <GitBranch size={14} />
                  <span>v{brief.current_version_number ?? 1}</span>
                </Link>
                <Link
                  to="/app/exports"
                  className="br-btn br-btn-dark px-4 py-2.5"
                >
                  <span>Next: Export Centre</span>
                  <ArrowRight size={14} />
                </Link>
              </>
            )}
            <button
              type="button"
              onClick={() => setWizardOpen(true)}
              className="br-btn br-btn-ghost px-3.5 py-2.5"
            >
              <Sparkles size={14} />
              <span>Generate Document</span>
            </button>
            <Link
              to={`/app/workspace/${project.id}`}
              className="br-btn br-btn-ghost px-3.5 py-2.5"
            >
              <Sparkles size={14} />
              <span>Workspace</span>
            </Link>
          </>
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
        <div className="h-44 animate-pulse rounded-lg border-2 border-ink/20 bg-cream-2" />
      ) : !brief ? (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <FileText size={34} className="mx-auto text-ink/70" />
          <h2 className="mt-3 font-display text-3xl uppercase text-ink">
            No project brief generated yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
            Run requirement analysis in Workspace or generate the 13-section evidence-backed brief now.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {project && (
              <button
                type="button"
                onClick={() => handleGenerateBrief(true)}
                disabled={busyAction === "generate"}
                className="br-btn br-btn-haldi px-4 py-2.5"
              >
                <Sparkles size={14} />
                <span>
                  {busyAction === "generate"
                    ? "Generating..."
                    : "Generate Brief"}
                </span>
              </button>
            )}
            <Link
              to={project ? `/app/workspace/${project.id}` : "/app/dashboard"}
              className="br-btn br-btn-ghost px-4 py-2.5"
            >
              {project ? "Go to Workspace" : "Go to Dashboard"}
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* LEFT / MAIN BRIEF DOCUMENT & CHECKLIST */}
          <div className="lg:col-span-8 space-y-6">
            {/* Status & Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-cream-2 px-4 py-2.5 shadow-sticker">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold text-ink">
                <span>
                  {saveState === "autosaving"
                    ? "Autosaving..."
                    : saveState === "dirty"
                      ? "Unsaved edits (autosave pending)"
                      : lastSavedLabel || "All changes saved"}
                </span>
                <span className="text-ink/45">·</span>
                <span>
                  {sections.filter((s) => s.visible).length}/{sections.length} visible
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleGenerateBrief(true)}
                  disabled={busyAction === "generate"}
                  className="rounded border border-ink bg-white px-2.5 py-1 font-ui text-[11px] font-bold text-ink hover:bg-haldi"
                >
                  <RefreshCw size={11} className="inline mr-1" />
                  Refresh from Analysis
                </button>
                {(["pdf", "docx", "md", "txt"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => handleQuickExport(fmt)}
                    disabled={busyAction === `export-${fmt}`}
                    className="rounded border border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink hover:bg-mor"
                  >
                    <Download size={10} className="inline mr-1" />
                    {fmt}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void openShareChatModal()}
                  className="rounded border border-ink bg-haldi px-2.5 py-1 font-ui text-[11px] font-bold text-ink hover:bg-haldi/80"
                >
                  <Send size={11} className="inline mr-1" />
                  Share Brief via Chat
                </button>
              </div>
            </div>
            {shareFeedback && (
              <div className="rounded border border-ink bg-[#D7F7E3] px-3 py-2 text-xs font-bold text-ink">
                {shareFeedback}
              </div>
            )}

            <article className="rounded-lg border-2 border-ink bg-white p-6 sm:p-8 shadow-card space-y-6">
              <div className="border-b-2 border-ink pb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-3xl uppercase text-ink">
                    {project?.name} — PROJECT BRIEF
                  </h2>
                  <p className="font-mono text-[11px] font-bold text-ink/65">
                    Version v{brief.current_version_number ?? 1} · Client:{" "}
                    {project?.client_name || "To be confirmed"}
                  </p>
                </div>
                {!previewMode && (
                  <button
                    type="button"
                    onClick={handleAddSection}
                    className="br-btn br-btn-ghost px-3 py-1.5 text-[11px]"
                  >
                    <Plus size={12} />
                    <span>Add Section</span>
                  </button>
                )}
              </div>

              {/* Executive Summary (shown standalone only if not already present in sections) */}
              {!sections.some(
                (s) =>
                  s.key === "executive_summary" ||
                  s.heading.trim().toLowerCase() === "executive summary"
              ) && (
                <section className="rounded-md border-[1.5px] border-ink bg-cream/55 p-4">
                  <label className="block font-display text-xl uppercase text-ink mb-2">
                    EXECUTIVE SUMMARY
                  </label>
                  {previewMode ? (
                    <p className="whitespace-pre-wrap font-ui text-sm text-ink leading-relaxed">
                      {execSummary}
                    </p>
                  ) : (
                    <textarea
                      rows={4}
                      value={execSummary}
                      onChange={(e) => {
                        setExecSummary(e.target.value);
                        setSaveState("dirty");
                      }}
                      className="w-full rounded-md border-[1.5px] border-ink bg-white p-3 font-ui text-sm text-ink"
                    />
                  )}
                </section>
              )}

              {/* Sections */}
              {sections.map((sec, idx) => {
                if (previewMode && !sec.visible) return null;
                const isSelected = selectedSection?.section_id === sec.section_id;
                return (
                  <section
                    key={sec.section_id}
                    onClick={() => setSelectedSectionId(sec.section_id)}
                    className={cn(
                      "rounded-md border-[1.5px] p-4 transition-colors",
                      !sec.visible
                        ? "border-dashed border-ink/40 bg-cream/30 opacity-65"
                        : isSelected
                          ? "border-ink bg-[#FFFBEA] shadow-sticker"
                          : "border-ink bg-cream/45"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      {previewMode ? (
                        <h3 className="font-display text-xl uppercase text-ink">
                          {sec.heading}
                        </h3>
                      ) : (
                        <input
                          type="text"
                          value={sec.heading}
                          onChange={(e) =>
                            updateSection(sec.section_id, {
                              heading: e.target.value,
                            })
                          }
                          aria-label={`Heading for ${sec.heading}`}
                          className="font-display text-xl uppercase text-ink bg-transparent border-b border-transparent focus:border-ink focus:outline-none flex-1 min-w-[200px]"
                        />
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "rounded border border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase",
                            sec.is_custom
                              ? "bg-[#FCD8F8]"
                              : sec.manually_edited
                                ? "bg-[#FCF4A3]"
                                : "bg-[#D7F7E3]"
                          )}
                        >
                          {sec.is_custom
                            ? "Manual Addition"
                            : sec.manually_edited
                              ? "Manually Edited"
                              : "Evidence-Backed"}
                        </span>

                        {!previewMode && (
                          <>
                            <button
                              type="button"
                              onClick={() => moveSection(idx, -1)}
                              disabled={idx === 0}
                              title="Move Up"
                              className="rounded border border-ink bg-white p-1 disabled:opacity-40"
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveSection(idx, 1)}
                              disabled={idx === sections.length - 1}
                              title="Move Down"
                              className="rounded border border-ink bg-white p-1 disabled:opacity-40"
                            >
                              <ArrowDown size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSection(sec.section_id, {
                                  visible: !sec.visible,
                                })
                              }
                              title={sec.visible ? "Hide section" : "Show section"}
                              className="rounded border border-ink bg-white p-1"
                            >
                              {sec.visible ? (
                                <Eye size={12} />
                              ) : (
                                <EyeOff size={12} />
                              )}
                            </button>
                            {!sec.is_custom && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleRegenerateSection(sec.section_id)
                                }
                                disabled={
                                  busyAction === `regen-${sec.section_id}`
                                }
                                title="Regenerate this section"
                                className="rounded border border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold hover:bg-mor"
                              >
                                <RotateCcw size={11} className="inline mr-1" />
                                Regen
                              </button>
                            )}
                            {sec.manually_edited && sec.generated_content && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleRestoreGenerated(sec.section_id)
                                }
                                className="rounded border border-ink bg-white px-2 py-1 font-mono text-[10px] font-bold hover:bg-haldi"
                              >
                                Restore AI
                              </button>
                            )}
                            {confirmDeleteId === sec.section_id ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteSection(sec.section_id)
                                }
                                className="rounded border border-ink bg-kesari px-2 py-1 font-mono text-[10px] font-bold text-white"
                              >
                                Confirm Remove
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteId(sec.section_id)
                                }
                                title="Remove section"
                                className="rounded border border-ink bg-white p-1 hover:bg-[#FFD9C2]"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {sec.evidence_warning && (
                      <div className="mb-2 flex items-start gap-2 rounded border border-ink bg-[#FCF4A3] px-3 py-2 font-ui text-[11px] font-semibold text-ink">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                        <span>{sec.evidence_warning}</span>
                      </div>
                    )}

                    {previewMode ? (
                      <div className="whitespace-pre-wrap font-ui text-sm text-ink leading-relaxed">
                        {sec.content}
                      </div>
                    ) : (
                      <textarea
                        rows={Math.min(
                          12,
                          Math.max(4, sec.content.split("\n").length + 1)
                        )}
                        value={sec.content}
                        onChange={(e) =>
                          updateSection(sec.section_id, {
                            content: e.target.value,
                          })
                        }
                        className="w-full rounded-md border-[1.5px] border-ink bg-white p-3 font-ui text-xs leading-relaxed text-ink"
                      />
                    )}
                  </section>
                );
              })}
            </article>

            {/* Editable Actionable Checklist */}
            <section className="rounded-lg border-2 border-ink bg-white p-6 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-display text-2xl uppercase text-ink">
                    ACTIONABLE PROJECT CHECKLIST
                  </h2>
                  <p className="font-ui text-xs text-ink/70">
                    Derived from confirmed deliverables, unresolved decisions, and required client clarifications.
                  </p>
                </div>
                <span className="rounded border border-ink bg-cream px-2.5 py-1 font-mono text-[11px] font-bold text-ink">
                  {checklist.filter((c) => c.completed).length}/
                  {checklist.length} done
                </span>
              </div>

              <div className="space-y-2">
                {checklist.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-md border-[1.5px] border-ink bg-cream/40 px-3 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={async () => {
                        if (!project) return;
                        const next = await updateChecklistItemApi(
                          project.id,
                          item.id,
                          { completed: !item.completed }
                        );
                        setChecklist(next.checklist);
                      }}
                      className="mt-0.5 text-ink shrink-0"
                    >
                      {item.completed ? (
                        <CheckSquare size={16} className="text-neem" />
                      ) : (
                        <Square size={16} />
                      )}
                    </button>
                    <div className="flex-1 min-w-0">
                      <p
                        className={cn(
                          "font-ui text-xs font-semibold text-ink",
                          item.completed && "line-through text-ink/55"
                        )}
                      >
                        {item.description}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <span className="rounded border border-ink/40 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {item.category}
                        </span>
                        <span className="rounded border border-ink/40 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {item.priority}
                        </span>
                        {item.related_req_code && (
                          <span className="rounded border border-ink/40 bg-[#DDF0FA] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                            {item.related_req_code}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!project) return;
                        const next = await deleteChecklistItemApi(
                          project.id,
                          item.id
                        );
                        setChecklist(next.checklist);
                      }}
                      className="rounded border border-ink/40 bg-white p-1 hover:bg-[#FFD9C2]"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddChecklist} className="mt-4 flex gap-2">
                <input
                  type="text"
                  value={newTaskText}
                  onChange={(e) => setNewTaskText(e.target.value)}
                  placeholder="Add a custom checklist item..."
                  className="flex-1 rounded-md border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs text-ink"
                />
                <button
                  type="submit"
                  className="br-btn br-btn-haldi px-3.5 py-2 text-[11px]"
                >
                  <Plus size={13} />
                  <span>Add Item</span>
                </button>
              </form>
            </section>
          </div>

          {/* RIGHT INSPECTOR: EVIDENCE REFERENCES & VERSION SNAPSHOTS */}
          <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
            <section className="rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-sticker">
              <h3 className="font-display text-lg uppercase text-ink">
                EVIDENCE INSPECTOR
              </h3>
              {selectedSection ? (
                <div className="mt-2 space-y-3">
                  <p className="font-ui text-xs font-bold text-ink">
                    Section: {selectedSection.heading}
                  </p>

                  {selectedSection.requirement_refs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedSection.requirement_refs.map((code) => (
                        <Link
                          key={code}
                          to={`/app/workspace/${project?.id}`}
                          className="rounded border border-ink bg-[#DDF0FA] px-2 py-0.5 font-mono text-[10px] font-bold text-ink hover:underline"
                        >
                          {code}
                        </Link>
                      ))}
                    </div>
                  )}

                  {selectedSection.evidence_refs.length > 0 ? (
                    <div className="space-y-2 max-h-72 overflow-y-auto overflow-x-hidden pr-1.5">
                      {selectedSection.evidence_refs.map((ev, i) => (
                        <div
                          key={`${ev.source_id}-${i}`}
                          className="rounded border border-ink bg-white p-2.5 overflow-hidden"
                        >
                          <p className="font-ui text-xs italic text-ink break-words">
                            &ldquo;{ev.exact_quote}&rdquo;
                          </p>
                          <div className="mt-1.5 flex items-center justify-between gap-2 min-w-0">
                            <span
                              title={ev.source_label || ev.source_id}
                              className="min-w-0 flex-1 truncate font-mono text-[10px] font-bold text-ink/70"
                            >
                              {ev.source_label || ev.source_id}
                            </span>
                            <Link
                              to={`/app/workspace/${project?.id}?source=${encodeURIComponent(ev.source_id)}`}
                              className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 font-mono text-[10px] font-bold text-ink underline"
                            >
                              <span>Open Source</span>
                              <ExternalLink size={10} />
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="font-ui text-xs text-ink/70">
                      No direct source quotations linked to this section.
                    </p>
                  )}
                </div>
              ) : null}
            </section>

            {/* Save Version & Version History */}
            <section className="rounded-lg border-2 border-ink bg-white p-4 shadow-sticker space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg uppercase text-ink">
                  BRIEF VERSIONS ({versions.length})
                </h3>
                <Link
                  to={`/app/documents/${project?.id}/versions`}
                  className="font-mono text-[10px] font-bold uppercase text-ink underline"
                >
                  Full History →
                </Link>
              </div>

              <form onSubmit={handleSaveVersionSnapshot} className="space-y-2">
                <input
                  type="text"
                  value={versionSummary}
                  onChange={(e) => setVersionSummary(e.target.value)}
                  placeholder="Version note (e.g. Client call updates)"
                  className="w-full rounded border-[1.5px] border-ink bg-cream/40 px-2.5 py-1.5 font-ui text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={busyAction === "version"}
                  className="br-btn br-btn-mor w-full justify-center py-2 text-[11px]"
                >
                  <GitBranch size={13} />
                  <span>Save Version Snapshot</span>
                </button>
              </form>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="rounded border border-ink/50 bg-cream/40 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-ink">
                        v{ver.version_number}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRestoreVersion(ver.id)}
                        disabled={busyAction === `restore-${ver.id}`}
                        className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold hover:bg-haldi"
                      >
                        Restore
                      </button>
                    </div>
                    <p className="mt-1 font-ui text-[11px] text-ink/85">
                      {ver.change_summary}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-ink/55">
                      {ver.created_by} ·{" "}
                      {new Date(ver.created_at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </aside>
        </div>
      )}
      <DocumentGenerationWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        initialProjectId={project?.id}
      />
      {shareChatOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-ink/15 pb-3">
              <div>
                <h2 className="font-display text-xl uppercase text-ink">
                  Share Brief via Chat
                </h2>
                <p className="font-ui text-xs text-ink/70">
                  Exports an immutable snapshot of v{brief?.current_version_number ?? 1} and shares only that file with the client.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareChatOpen(false)}
                className="rounded px-2 py-1 text-xs font-bold hover:bg-white"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                  Export Format
                </label>
                <select
                  value={shareFormat}
                  onChange={(e) => setShareFormat(e.target.value as "pdf" | "docx" | "md")}
                  className="w-full rounded border-[1.5px] border-ink bg-white px-2.5 py-2 text-xs text-ink"
                >
                  <option value="pdf">PDF Document</option>
                  <option value="docx">Word (DOCX)</option>
                  <option value="md">Markdown (MD)</option>
                </select>
              </div>

              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                  Target Conversation
                </label>
                {shareConversations.length === 0 ? (
                  <p className="text-xs text-ink/70">
                    No active conversations found. Link this project from Messages first.
                  </p>
                ) : (
                  <select
                    value={shareConvId}
                    onChange={(e) => setShareConvId(e.target.value)}
                    className="w-full rounded border-[1.5px] border-ink bg-white px-2.5 py-2 text-xs text-ink"
                  >
                    {shareConversations.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.otherParticipant.displayName} — {c.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShareChatOpen(false)}
                className="br-btn bg-white px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sharingBrief || !shareConvId}
                onClick={() => void handleConfirmShareBrief()}
                className="br-btn br-btn-haldi px-4 py-1.5 text-xs"
              >
                <Send size={12} />
                <span>{sharingBrief ? "Sharing..." : "Share Brief"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
