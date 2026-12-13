import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { Editor } from "@tiptap/react";
import {
  Check,
  Copy,
  Download,
  Eye,
  FileEdit,
  FilePlus2,
  FileSpreadsheet,
  FileUp,
  GitBranch,
  Maximize2,
  Minimize2,
  Plus,
  Redo2,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { DocumentGenerationWizard } from "@/components/documents/DocumentGenerationWizard";
import { EditorRibbon } from "@/components/documents/EditorRibbon";
import { ExportDialog } from "@/components/documents/ExportDialog";
import { VisualDocumentStudioView } from "@/components/documents/VisualDocumentStudioView";
import { SharedTiptapEditor } from "@/components/documents/tiptap/SharedTiptapEditor";
import { useProjects } from "@/context/ProjectContext";
import type { RealProject } from "@/data/appTypes";
import { getLatestAnalysis, getProject } from "@/lib/api";
import {
  acceptDocumentJobApi,
  createBlankDocumentApi,
  deleteDocumentApi,
  duplicateDocumentApi,
  exportDocumentApi,
  getDocumentApi,
  getDocumentExportDownloadUrl,
  importNativeDocumentApi,
  listAllDocumentsApi,
  listProjectDocumentsApi,
  listThemesApi,
  openNativeAsPdfApi,
  rejectDocumentJobApi,
  reviseDocumentWithAiApi,
  saveDocumentDraftApi,
  saveDocumentVersionApi,
  updateDocumentMetaApi,
  type DocumentDto,
  type PageConfigDto,
  type ThemeConfigDto,
} from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

type SaveStatus = "saved" | "unsaved" | "saving" | "failed" | "conflict";
type RightTab = "ai" | "evidence" | "unresolved" | "properties";

const EXAMPLE_INSTRUCTIONS = [
  "Make this more professional.",
  "Make this concise.",
  "Rewrite the project overview.",
  "Simplify technical language.",
  "Expand the deliverables section.",
  "Make the document easier for the client to understand.",
  "Regenerate the entire document.",
];

export const DocumentStudioPage: React.FC = () => {
  const { id, projectId: routeProjectId } = useParams<{
    id?: string;
    projectId?: string;
  }>();
  const [searchParams] = useSearchParams();
  const templateParam = searchParams.get("template");
  const navigate = useNavigate();
  const { projects, activeProject, setActiveProjectDirect } = useProjects();

  const [project, setProject] = useState<RealProject | null>(activeProject);
  const [documents, setDocuments] = useState<DocumentDto[]>([]);
  const [allDocuments, setAllDocuments] = useState<DocumentDto[]>([]);
  const [libraryScope, setLibraryScope] = useState<"all" | "project">("all");
  const [activeDoc, setActiveDoc] = useState<DocumentDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [themes, setThemes] = useState<ThemeConfigDto[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [zoom, setZoom] = useState(100);
  const [focusMode, setFocusMode] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>("ai");

  const [titleInput, setTitleInput] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [wizardCustomTemplateId, setWizardCustomTemplateId] = useState<string | null>(
    () => searchParams.get("createWithCustomTemplate")
  );
  const [wizardOpen, setWizardOpen] = useState(
    Boolean(templateParam || searchParams.get("createWithCustomTemplate"))
  );
  const [exportOpen, setExportOpen] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [blankModalOpen, setBlankModalOpen] = useState(false);
  const [blankTitle, setBlankTitle] = useState("");
  const [blankProjectId, setBlankProjectId] = useState("");
  const [blankPageSize, setBlankPageSize] = useState<"A4" | "Letter" | "Legal">("A4");
  const [blankOrientation, setBlankOrientation] = useState<"portrait" | "landscape">("portrait");
  const [creatingBlank, setCreatingBlank] = useState(false);

  // AI Revision state
  const [revInstruction, setRevInstruction] = useState("");
  const [revScope, setRevScope] = useState<"whole_document" | "section">(
    "whole_document"
  );
  const [revSectionId, setRevSectionId] = useState("");
  const [revising, setRevising] = useState(false);
  const [revJobId, setRevJobId] = useState<string | null>(null);
  const [revDiff, setRevDiff] = useState<
    Array<{ value: string; added: boolean; removed: boolean }>
  >([]);
  const [revError, setRevError] = useState<string | null>(null);

  // Project Evidence & Unresolved context
  const [evidenceLookup, setEvidenceLookup] = useState<
    Array<{ id: string; quote: string; sourceName: string }>
  >([]);
  const [unresolvedItems, setUnresolvedItems] = useState<
    Array<{ id: string; title: string; status: string; description: string }>
  >([]);

  const draftRevRef = useRef<number>(1);
  const inFlightSaveRef = useRef<boolean>(false);
  const pendingJsonRef = useRef<Record<string, unknown> | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveStatus === "unsaved" || saveStatus === "saving") {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [saveStatus]);

  const loadContext = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const targetId = routeProjectId || id;
      const themesPromise = listThemesApi().catch(() => []);
      if (targetId && targetId.startsWith("doc_")) {
        const [thms, doc, allList] = await Promise.all([
          themesPromise,
          getDocumentApi(targetId),
          listAllDocumentsApi().catch(() => []),
        ]);
        setThemes(thms);
        if (doc.editorType === "pdf") {
          navigate(`/app/pdf-editor/${doc.id}`, { replace: true });
          return;
        }
        setActiveDoc(doc);
        setTitleInput(doc.title);
        draftRevRef.current = doc.draft?.revisionCounter ?? 1;
        setSaveStatus("saved");
        const [proj, list] = await Promise.all([
          getProject(doc.projectId),
          listProjectDocumentsApi(doc.projectId),
        ]);
        setProject(proj);
        setActiveProjectDirect(proj);
        setDocuments(list);
        setAllDocuments(allList.length > 0 ? allList : list);
      } else {
        setActiveDoc(null);
        const pid = routeProjectId || id || activeProject?.id;
        if (pid) {
          const [thms, proj, list, allList] = await Promise.all([
            themesPromise,
            getProject(pid),
            listProjectDocumentsApi(pid),
            listAllDocumentsApi().catch(() => []),
          ]);
          setThemes(thms);
          setProject(proj);
          setActiveProjectDirect(proj);
          setDocuments(list);
          setAllDocuments(allList.length > 0 ? allList : list);
        } else {
          const [thms, allList] = await Promise.all([
            themesPromise,
            listAllDocumentsApi().catch(() => []),
          ]);
          setThemes(thms);
          setDocuments(allList);
          setAllDocuments(allList);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load Document Studio."
      );
    } finally {
      setLoading(false);
    }
  }, [id, routeProjectId, activeProject?.id, navigate, setActiveProjectDirect]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  useEffect(() => {
    const pid = activeDoc?.projectId || project?.id;
    if (!pid) return;
    getLatestAnalysis(pid)
      .then((bundle) => {
        if (!bundle) return;
        const evs: Array<{ id: string; quote: string; sourceName: string }> = [];
        const unr: Array<{
          id: string;
          title: string;
          status: string;
          description: string;
        }> = [];
        for (const r of bundle.requirements) {
          if (r.status !== "confirmed") {
            unr.push({
              id: r.id,
              title: r.title,
              status: r.status,
              description: r.description,
            });
          }
          for (const e of r.evidence || []) {
            evs.push({
              id: e.evidence_id,
              quote: e.exact_quote,
              sourceName: e.source_id || "Source",
            });
          }
        }
        setEvidenceLookup(evs);
        setUnresolvedItems(unr);
      })
      .catch(() => {});
  }, [activeDoc?.projectId, project?.id]);

  const flushAutosave = useCallback(
    async (
      docId: string,
      payload: {
        nativeJson?: Record<string, unknown>;
        themeId?: string;
        pageConfiguration?: Partial<PageConfigDto>;
      }
    ) => {
      if (inFlightSaveRef.current) {
        if (payload.nativeJson) pendingJsonRef.current = payload.nativeJson;
        return;
      }
      inFlightSaveRef.current = true;
      setSaveStatus("saving");
      try {
        const updated = await saveDocumentDraftApi(docId, {
          baseDraftRevision: draftRevRef.current,
          ...payload,
        });
        draftRevRef.current = updated.draft?.revisionCounter ?? draftRevRef.current + 1;
        setActiveDoc(updated);
        setSaveStatus("saved");
      } catch (err) {
        const status = (err as { status?: number }).status;
        setSaveStatus(status === 409 ? "conflict" : "failed");
      } finally {
        inFlightSaveRef.current = false;
        if (pendingJsonRef.current) {
          const next = pendingJsonRef.current;
          pendingJsonRef.current = null;
          void flushAutosave(docId, { nativeJson: next });
        }
      }
    },
    []
  );

  const handleEditorUpdate = useCallback(
    (json: Record<string, unknown>) => {
      if (!activeDoc) return;
      setSaveStatus("unsaved");
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
      autosaveTimerRef.current = window.setTimeout(() => {
        void flushAutosave(activeDoc.id, { nativeJson: json });
      }, 1500);
    },
    [activeDoc, flushAutosave]
  );

  const handleSaveVersion = async () => {
    if (!activeDoc) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (editor && saveStatus === "unsaved") {
      await flushAutosave(activeDoc.id, {
        nativeJson: editor.getJSON() as Record<string, unknown>,
      });
    }
    const summary = window.prompt(
      "Version summary (optional):",
      "Manual edit checkpoint"
    );
    try {
      const updated = await saveDocumentVersionApi(
        activeDoc.id,
        summary || "Manual save"
      );
      draftRevRef.current = updated.draft?.revisionCounter ?? draftRevRef.current;
      setActiveDoc(updated);
      setSaveStatus("saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save version.");
    }
  };

  const handleTitleBlur = async () => {
    if (!activeDoc || !titleInput.trim() || titleInput.trim() === activeDoc.title)
      return;
    const updated = await updateDocumentMetaApi(activeDoc.id, {
      title: titleInput.trim(),
    });
    setActiveDoc(updated);
  };

  const handlePaginatedPreview = async () => {
    if (!activeDoc) return;
    try {
      const rec = await exportDocumentApi(activeDoc.id, {
        documentVersionId: activeDoc.currentVersionId || undefined,
        format: "pdf",
      });
      setPreviewPdfUrl(getDocumentExportDownloadUrl(rec.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview generation failed.");
    }
  };

  const handleOpenAsPdf = async (doc: DocumentDto) => {
    try {
      const pdfDoc = await openNativeAsPdfApi(doc.id);
      navigate(`/app/pdf-editor/${pdfDoc.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create PDF copy.");
    }
  };

  const handleDuplicateDoc = async (doc: DocumentDto) => {
    try {
      const cloned = await duplicateDocumentApi(doc.id);
      setDocuments((prev) => [cloned, ...prev]);
      setAllDocuments((prev) => [cloned, ...prev]);
      navigate(`/app/documents/${cloned.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to duplicate document.");
    }
  };

  const handleCreateBlank = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetPid = blankProjectId || project?.id || projects[0]?.id;
    if (!targetPid) {
      setError("Select or create a project before creating a blank document.");
      return;
    }
    setCreatingBlank(true);
    setError(null);
    try {
      const created = await createBlankDocumentApi(targetPid, {
        title: blankTitle.trim() || "Untitled Document",
        pageSize: blankPageSize,
        orientation: blankOrientation,
      });
      setBlankModalOpen(false);
      setBlankTitle("");
      navigate(`/app/documents/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create blank document.");
    } finally {
      setCreatingBlank(false);
    }
  };

  const handleImportNativeFile = async (file: File) => {
    const targetPid = project?.id || projects[0]?.id;
    if (!targetPid) {
      setError("Select or create a project before importing a document.");
      return;
    }
    setError(null);
    try {
      const res = await importNativeDocumentApi(targetPid, file);
      navigate(`/app/documents/${res.document.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import document.");
    }
  };

  const handleGenerateRevision = async () => {
    if (!activeDoc || !revInstruction.trim() || revising) return;
    setRevising(true);
    setRevError(null);
    try {
      if (editor && saveStatus === "unsaved") {
        await flushAutosave(activeDoc.id, {
          nativeJson: editor.getJSON() as Record<string, unknown>,
        });
      }
      const res = await reviseDocumentWithAiApi(activeDoc.id, {
        instruction: revInstruction.trim(),
        scope: revScope,
        sectionId: revScope === "section" ? revSectionId : undefined,
      });
      setRevJobId(res.jobId);
      setRevDiff(res.diff);
    } catch (err) {
      setRevError(err instanceof Error ? err.message : "AI revision failed.");
    } finally {
      setRevising(false);
    }
  };

  const handleAcceptRevision = async () => {
    if (!revJobId) return;
    try {
      const updated = await acceptDocumentJobApi(revJobId);
      setActiveDoc(updated);
      draftRevRef.current = updated.draft?.revisionCounter ?? draftRevRef.current;
      if (editor && updated.draft?.nativeJson) {
        editor.commands.setContent(updated.draft.nativeJson, false);
      }
      setRevJobId(null);
      setRevDiff([]);
      setSaveStatus("saved");
    } catch (err) {
      setRevError(
        err instanceof Error ? err.message : "Failed to accept AI revision."
      );
    }
  };

  const handleRejectRevision = async () => {
    if (!revJobId) return;
    await rejectDocumentJobApi(revJobId).catch(() => {});
    setRevJobId(null);
    setRevDiff([]);
  };

  const outlineHeadings = useMemo(() => {
    const json = activeDoc?.draft?.nativeJson as
      | { content?: Array<{ type: string; attrs?: Record<string, unknown>; content?: Array<{ text?: string }> }> }
      | undefined;
    if (!json?.content) return [];
    return json.content
      .filter((n) => n.type === "heading")
      .map((n, idx) => ({
        idx,
        level: Number(n.attrs?.level || 2),
        sectionId: String(n.attrs?.sectionId || ""),
        text: (n.content || []).map((c) => c.text || "").join("") || `Section ${idx + 1}`,
      }));
  }, [activeDoc?.draft?.nativeJson]);

  const currentPageCfg = activeDoc?.draft?.pageConfiguration ?? {
    pageSize: "A4",
    orientation: "portrait",
    marginTopMm: 20,
    marginRightMm: 20,
    marginBottomMm: 20,
    marginLeftMm: 20,
    includeCoverPage: false,
    includeHeader: true,
    includeFooter: true,
    includePageNumbers: true,
  };

  const isVisualActiveDoc =
    activeDoc?.draft?.nativeJson?.format === "briefready_visual_document";

  return (
    <AppShell
      activeSection="documents"
      project={project}
      pageTitle="DOCUMENT STUDIO"
      pageDescription="Generate, edit, and revise evidence-backed project documents with Tiptap and Ollama."
      breadcrumbLabel={activeDoc ? activeDoc.title : "Document Studio"}
      hidePageHeader={isVisualActiveDoc}
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/app/templates" className="br-btn br-btn-ghost px-3 py-2 text-xs">
            Browse Templates
          </Link>
          <label className="br-btn br-btn-ghost cursor-pointer px-3 py-2 text-xs">
            <FileUp size={14} />
            <span>Import (.docx/.md/.txt)</span>
            <input
              type="file"
              accept=".docx,.md,.markdown,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportNativeFile(f);
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            data-testid="create-blank-doc-btn"
            onClick={() => {
              setBlankProjectId(project?.id || projects[0]?.id || "");
              setBlankModalOpen(true);
            }}
            className="br-btn br-btn-ghost px-3 py-2 text-xs"
          >
            <FilePlus2 size={14} />
            <span>Blank Document</span>
          </button>
          <button
            type="button"
            onClick={() => setWizardOpen(true)}
            className="br-btn br-btn-haldi px-4 py-2 text-xs"
          >
            <Plus size={14} />
            <span>Create Document</span>
          </button>
        </div>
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
        <div className="h-64 animate-pulse rounded-lg border-2 border-ink/20 bg-cream-2" />
      ) : !activeDoc ? (
        allDocuments.length === 0 && documents.length === 0 ? (
          <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
            <FileEdit size={34} className="mx-auto text-ink/70" />
            <h2 className="mt-3 font-display text-3xl uppercase text-ink">
              {templateParam
                ? `Template selected: ${templateParam}`
                : "No generated documents yet"}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md font-ui text-xs font-medium text-ink/75">
              Generate an evidence-backed document from your verified project
              requirements without inventing missing scope.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setWizardOpen(true)}
                className="br-btn br-btn-haldi px-4 py-2.5 text-xs"
              >
                <Sparkles size={14} />
                <span>Create Document</span>
              </button>
              <Link
                to={project ? `/app/workspace/${project.id}` : "/app/projects"}
                className="br-btn br-btn-ghost px-4 py-2.5 text-xs"
              >
                {project ? "Go to Workspace" : "Go to Projects"}
              </Link>
              <Link to="/app/templates" className="br-btn br-btn-ghost px-4 py-2.5 text-xs">
                Browse Templates
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl uppercase text-ink">
                {libraryScope === "all"
                  ? `ALL DOCUMENTS (${allDocuments.length})`
                  : `PROJECT DOCUMENT LIBRARY (${documents.length})`}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLibraryScope("all")}
                  className={cn(
                    "br-btn px-3 py-1.5 text-[11px]",
                    libraryScope === "all" ? "br-btn-haldi" : "br-btn-ghost"
                  )}
                >
                  All Projects ({allDocuments.length})
                </button>
                {project && (
                  <button
                    type="button"
                    onClick={() => setLibraryScope("project")}
                    className={cn(
                      "br-btn px-3 py-1.5 text-[11px]",
                      libraryScope === "project" ? "br-btn-haldi" : "br-btn-ghost"
                    )}
                  >
                    Current Project ({documents.length})
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {(libraryScope === "all" ? allDocuments : documents).map((doc) => (
                <article
                  key={doc.id}
                  className="flex flex-col justify-between rounded-lg border-2 border-ink bg-white p-4 shadow-card"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded border border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                        {doc.documentType}
                      </span>
                      <span
                        className={cn(
                          "rounded border border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase",
                          doc.status === "saved" ? "bg-neem" : "bg-haldi"
                        )}
                      >
                        v{doc.currentVersion?.versionNumber ?? 1} · {doc.status}
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-2xl uppercase text-ink">
                      {doc.title}
                    </h3>
                    {libraryScope === "all" && doc.projectName && (
                      <p className="mt-0.5 font-ui text-[11px] font-bold text-ink/70">
                        Project: {doc.projectName}
                      </p>
                    )}
                    {(() => {
                      const native = doc.draft?.nativeJson as
                        | { visualDesign?: { name?: string } }
                        | null
                        | undefined;
                      const summaryMatch = doc.currentVersion?.changeSummary?.match(
                        /using\s+(.+?)\s+\(/i
                      );
                      const templateName =
                        native?.visualDesign?.name || summaryMatch?.[1] || null;
                      return templateName ? (
                        <p className="mt-1 font-ui text-xs font-semibold text-ink/80">
                          Template: {templateName}
                        </p>
                      ) : null;
                    })()}
                    <p className="mt-1 font-mono text-[10px] text-ink/65">
                      Updated {new Date(doc.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-ink/15 pt-3">
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          doc.editorType === "pdf"
                            ? `/app/pdf-editor/${doc.id}`
                            : `/app/documents/${doc.id}`
                        )
                      }
                      className="br-btn br-btn-haldi px-3 py-1.5 text-[11px]"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/app/documents/${doc.id}/versions`)}
                      className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
                    >
                      <GitBranch size={12} /> Versions
                    </button>
                    {doc.editorType === "native" && (
                      <button
                        type="button"
                        onClick={() => handleOpenAsPdf(doc)}
                        className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
                      >
                        <FileSpreadsheet size={12} /> PDF Copy
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`duplicate-doc-${doc.id}`}
                      onClick={() => void handleDuplicateDoc(doc)}
                      className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
                    >
                      <Copy size={12} /> Duplicate
                    </button>
                    <button
                      type="button"
                      data-testid={`delete-doc-${doc.id}`}
                      onClick={() => {
                        if (!window.confirm(`Delete "${doc.title}"? This removes its draft, versions, and unreferenced private assets.`)) return;
                        void deleteDocumentApi(doc.id)
                          .then(() => {
                            setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
                            setAllDocuments((prev) => prev.filter((item) => item.id !== doc.id));
                          })
                          .catch((err) => setError(err instanceof Error ? err.message : "Failed to delete document."));
                      }}
                      className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px] text-kesari"
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )
      ) : activeDoc.draft?.nativeJson?.format === "briefready_visual_document" ? (
        <VisualDocumentStudioView
          document={activeDoc}
          onBack={() => navigate("/app/documents")}
        />
      ) : (
        <div className="space-y-3">
          {/* Compact Document Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-cream-2 px-3.5 py-2.5 shadow-sticker">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                onBlur={handleTitleBlur}
                className="min-w-[180px] flex-1 max-w-md rounded border border-ink/30 bg-white px-2.5 py-1 font-display text-lg uppercase text-ink"
              />
              <span className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold">
                v{activeDoc.currentVersion?.versionNumber ?? 1}
              </span>
              <span
                className={cn(
                  "rounded border border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase",
                  saveStatus === "saved"
                    ? "bg-neem"
                    : saveStatus === "conflict" || saveStatus === "failed"
                    ? "bg-[#FFD9C2]"
                    : "bg-haldi"
                )}
              >
                {saveStatus === "saved" && "Saved"}
                {saveStatus === "unsaved" && "Unsaved changes"}
                {saveStatus === "saving" && "Saving..."}
                {saveStatus === "failed" && "Save failed"}
                {saveStatus === "conflict" && "Version conflict"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => editor?.chain().focus().undo().run()}
                disabled={!editor?.can().undo()}
                title="Undo"
                className="rounded border border-ink bg-white p-1.5 hover:bg-haldi disabled:opacity-40"
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                onClick={() => editor?.chain().focus().redo().run()}
                disabled={!editor?.can().redo()}
                title="Redo"
                className="rounded border border-ink bg-white p-1.5 hover:bg-haldi disabled:opacity-40"
              >
                <Redo2 size={14} />
              </button>
              <button
                type="button"
                onClick={handleSaveVersion}
                className="br-btn br-btn-haldi px-3 py-1.5 text-[11px]"
              >
                <Save size={12} /> Save Version
              </button>
              <button
                type="button"
                onClick={handlePaginatedPreview}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
              >
                <Eye size={12} /> Preview
              </button>
              <button
                type="button"
                onClick={() => {
                  setRightTab("ai");
                  setFocusMode(false);
                }}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
              >
                <Sparkles size={12} /> Revise with AI
              </button>
              <button
                type="button"
                onClick={() => setExportOpen(true)}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
              >
                <Download size={12} /> Export
              </button>
              <button
                type="button"
                data-testid="editor-duplicate-doc-btn"
                onClick={() => void handleDuplicateDoc(activeDoc)}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
              >
                <Copy size={12} /> Duplicate
              </button>
              <button
                type="button"
                onClick={() => navigate(`/app/documents/${activeDoc.id}/versions`)}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
              >
                <GitBranch size={12} /> History
              </button>
              <button
                type="button"
                onClick={() => setFocusMode((v) => !v)}
                title="Focus Mode"
                className="rounded border border-ink bg-white p-1.5 hover:bg-haldi"
              >
                {focusMode ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
            </div>
          </div>

          <EditorRibbon
            editor={editor}
            themes={themes}
            currentThemeId={activeDoc.draft?.themeConfiguration.id || "corporate"}
            pageConfig={currentPageCfg}
            zoomPercent={zoom}
            onChangeTheme={(tid) => void flushAutosave(activeDoc.id, { themeId: tid })}
            onChangePageConfig={(patch) =>
              void flushAutosave(activeDoc.id, { pageConfiguration: patch })
            }
            onChangeZoom={setZoom}
            onOpenPreview={handlePaginatedPreview}
            onOpenAiRevision={() => setRightTab("ai")}
            onOpenEvidence={() => setRightTab("evidence")}
            onOpenUnresolved={() => setRightTab("unresolved")}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left Outline Panel */}
            {!focusMode && (
              <aside className="lg:col-span-2 rounded-lg border-2 border-ink bg-cream-2 p-3 space-y-2 max-h-[760px] overflow-y-auto">
                <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                  OUTLINE ({outlineHeadings.length})
                </p>
                {outlineHeadings.map((h) => (
                  <button
                    key={h.idx}
                    type="button"
                    onClick={() => {
                      const el = document.querySelector(
                        `[data-section-id="${h.sectionId}"]`
                      );
                      el?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }}
                    className={cn(
                      "block w-full truncate rounded px-2 py-1 text-left font-ui text-xs hover:bg-haldi",
                      h.level === 1 ? "font-bold" : "pl-4 text-ink/80"
                    )}
                  >
                    {h.text}
                  </button>
                ))}
              </aside>
            )}

            {/* Central Tiptap Canvas */}
            <div
              className={cn(
                "overflow-hidden rounded-lg border-2 border-ink",
                focusMode ? "lg:col-span-12" : "lg:col-span-7"
              )}
            >
              <SharedTiptapEditor
                key={activeDoc.id}
                initialContent={activeDoc.draft?.nativeJson ?? null}
                theme={activeDoc.draft?.themeConfiguration ?? null}
                pageConfig={currentPageCfg}
                zoomPercent={zoom}
                onEditorReady={setEditor}
                onUpdateJson={handleEditorUpdate}
                onEvidenceClick={() => setRightTab("evidence")}
              />
            </div>

            {/* Right Panel */}
            {!focusMode && (
              <aside className="lg:col-span-3 rounded-lg border-2 border-ink bg-cream-2 p-3 flex flex-col gap-3 max-h-[760px] overflow-y-auto">
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ["ai", "AI"],
                      ["evidence", "Evid."],
                      ["unresolved", "Open"],
                      ["properties", "Props"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setRightTab(k)}
                      className={cn(
                        "rounded border border-ink py-1 font-mono text-[10px] font-bold uppercase",
                        rightTab === k ? "bg-haldi" : "bg-white"
                      )}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {rightTab === "ai" && (
                  <div className="space-y-2.5">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                      REVISE WITH AI
                    </p>
                    <select
                      value={revScope}
                      onChange={(e) =>
                        setRevScope(e.target.value as "whole_document" | "section")
                      }
                      className="w-full rounded border border-ink bg-white px-2 py-1.5 font-ui text-xs"
                    >
                      <option value="whole_document">Whole Document</option>
                      <option value="section">Selected Section</option>
                    </select>
                    {revScope === "section" && (
                      <select
                        value={revSectionId}
                        onChange={(e) => setRevSectionId(e.target.value)}
                        className="w-full rounded border border-ink bg-white px-2 py-1.5 font-ui text-xs"
                      >
                        <option value="">Choose section...</option>
                        {outlineHeadings
                          .filter((h) => h.sectionId)
                          .map((h) => (
                            <option key={h.idx} value={h.sectionId}>
                              {h.text}
                            </option>
                          ))}
                      </select>
                    )}
                    <textarea
                      rows={3}
                      value={revInstruction}
                      onChange={(e) => setRevInstruction(e.target.value)}
                      placeholder="Describe how to revise this document..."
                      className="w-full rounded border border-ink bg-white p-2 font-ui text-xs"
                    />
                    <div className="flex flex-wrap gap-1">
                      {EXAMPLE_INSTRUCTIONS.slice(0, 4).map((ex) => (
                        <button
                          key={ex}
                          type="button"
                          onClick={() => setRevInstruction(ex)}
                          className="rounded border border-ink/30 bg-white px-2 py-0.5 font-ui text-[10px] hover:bg-haldi"
                        >
                          {ex}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={revising || !revInstruction.trim()}
                      onClick={handleGenerateRevision}
                      className="br-btn br-btn-haldi w-full py-2 text-xs disabled:opacity-50"
                    >
                      <Sparkles size={13} />
                      <span>
                        {revising ? "Generating Candidate..." : "Generate Revision"}
                      </span>
                    </button>

                    {revError && (
                      <p className="rounded border border-ink bg-[#FFD9C2] p-2 font-ui text-xs font-bold">
                        {revError}
                      </p>
                    )}

                    {revJobId && (
                      <div className="space-y-2 rounded-lg border-2 border-ink bg-white p-2.5">
                        <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                          CANDIDATE DIFF PREVIEW
                        </p>
                        <div className="max-h-56 overflow-y-auto rounded border border-ink/20 bg-slate-50 p-2 font-ui text-[11px] leading-relaxed">
                          {revDiff.map((part, i) => (
                            <span
                              key={i}
                              className={
                                part.added
                                  ? "bg-emerald-200 text-emerald-950"
                                  : part.removed
                                  ? "bg-rose-200 text-rose-950 line-through"
                                  : ""
                              }
                            >
                              {part.value}
                            </span>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={handleAcceptRevision}
                            className="br-btn br-btn-haldi py-1.5 text-[11px]"
                          >
                            <Check size={12} /> Accept
                          </button>
                          <button
                            type="button"
                            onClick={handleRejectRevision}
                            className="br-btn br-btn-ghost py-1.5 text-[11px]"
                          >
                            <X size={12} /> Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {rightTab === "evidence" && (
                  <div className="space-y-2">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                      PROJECT EVIDENCE ({evidenceLookup.length})
                    </p>
                    {evidenceLookup.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded border border-ink bg-white p-2 text-xs"
                      >
                        <p className="font-mono text-[10px] font-bold text-jamun">
                          {ev.sourceName} · {ev.id}
                        </p>
                        <p className="mt-1 font-ui text-[11px] text-ink/85">
                          &ldquo;{ev.quote}&rdquo;
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {rightTab === "unresolved" && (
                  <div className="space-y-2">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                      UNRESOLVED ITEMS ({unresolvedItems.length})
                    </p>
                    {unresolvedItems.map((u) => (
                      <div
                        key={u.id}
                        className="rounded border border-ink bg-[#FBF3B5] p-2 text-xs"
                      >
                        <span className="font-mono text-[9px] font-bold uppercase">
                          {u.status}
                        </span>
                        <p className="font-ui font-bold text-ink">{u.title}</p>
                        <p className="font-ui text-[11px] text-ink/80">
                          {u.description}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {rightTab === "properties" && (
                  <div className="space-y-2 text-xs">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                      DOCUMENT PROPERTIES
                    </p>
                    <div className="rounded border border-ink bg-white p-2.5 space-y-1">
                      <p>
                        <strong>Type:</strong> {activeDoc.documentType}
                      </p>
                      <p>
                        <strong>Version:</strong> v
                        {activeDoc.currentVersion?.versionNumber ?? 1}
                      </p>
                      <p>
                        <strong>Theme:</strong>{" "}
                        {activeDoc.draft?.themeConfiguration.name}
                      </p>
                      <p>
                        <strong>Page:</strong> {currentPageCfg.pageSize} ·{" "}
                        {currentPageCfg.orientation}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenAsPdf(activeDoc)}
                      className="br-btn br-btn-ghost w-full py-2 text-xs"
                    >
                      <FileSpreadsheet size={13} /> Open Derivative in PDF Editor
                    </button>
                  </div>
                )}
              </aside>
            )}
          </div>
        </div>
      )}

      {previewPdfUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl overflow-hidden rounded-xl border-2 border-ink bg-white shadow-card">
            <div className="flex items-center justify-between border-b-2 border-ink bg-cream-2 px-4 py-2.5">
              <span className="font-display text-xl uppercase text-ink">
                AUTHORITATIVE PAGINATED PDF PREVIEW
              </span>
              <button
                type="button"
                onClick={() => setPreviewPdfUrl(null)}
                className="br-btn br-btn-haldi px-3 py-1 text-xs"
              >
                Close
              </button>
            </div>
            <iframe
              title="Paginated PDF Preview"
              src={previewPdfUrl}
              className="h-[600px] w-full"
            />
          </div>
        </div>
      )}

      <DocumentGenerationWizard
        open={wizardOpen}
        onClose={() => {
          setWizardOpen(false);
          setWizardCustomTemplateId(null);
        }}
        initialProjectId={project?.id}
        initialCustomTemplateId={wizardCustomTemplateId}
        onGenerated={() => {
          void loadContext();
        }}
      />

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        document={activeDoc}
      />

      {blankModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleCreateBlank(e)}
            className="w-full max-w-md rounded-xl border-2 border-ink bg-cream p-5 shadow-card space-y-3"
          >
            <div className="flex items-center justify-between border-b border-ink/15 pb-2">
              <h2 className="font-display text-2xl uppercase text-ink">
                New Blank Document
              </h2>
              <button
                type="button"
                onClick={() => setBlankModalOpen(false)}
                className="rounded p-1 hover:bg-white"
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                Document Title
              </label>
              <input
                type="text"
                data-testid="blank-doc-title-input"
                value={blankTitle}
                onChange={(e) => setBlankTitle(e.target.value)}
                placeholder="e.g., Project Kickoff Notes"
                className="w-full rounded border border-ink bg-white px-3 py-2 font-ui text-xs"
              />
            </div>
            {projects.length > 0 && (
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                  Project
                </label>
                <select
                  value={blankProjectId}
                  onChange={(e) => setBlankProjectId(e.target.value)}
                  className="w-full rounded border border-ink bg-white px-3 py-2 font-ui text-xs"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                  Page Size
                </label>
                <select
                  value={blankPageSize}
                  onChange={(e) =>
                    setBlankPageSize(e.target.value as "A4" | "Letter" | "Legal")
                  }
                  className="w-full rounded border border-ink bg-white px-3 py-2 font-ui text-xs"
                >
                  <option value="A4">A4</option>
                  <option value="Letter">Letter</option>
                  <option value="Legal">Legal</option>
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                  Orientation
                </label>
                <select
                  value={blankOrientation}
                  onChange={(e) =>
                    setBlankOrientation(e.target.value as "portrait" | "landscape")
                  }
                  className="w-full rounded border border-ink bg-white px-3 py-2 font-ui text-xs"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBlankModalOpen(false)}
                className="br-btn br-btn-ghost px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="blank-doc-submit-btn"
                disabled={creatingBlank}
                className="br-btn br-btn-haldi px-4 py-2 text-xs disabled:opacity-50"
              >
                {creatingBlank ? "Creating..." : "Create & Edit"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
};
