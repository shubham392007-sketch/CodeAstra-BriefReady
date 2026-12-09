import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  PDFViewer,
  type DocumentManagerPlugin,
  type PluginRegistry,
  type ScrollPlugin,
  type ZoomPlugin,
} from "@embedpdf/react-pdf-viewer";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileText,
  GitBranch,
  GitCompare,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { useProjects } from "@/context/ProjectContext";
import type { BriefVersionRecord, RealProject } from "@/data/appTypes";
import { getFullBriefApi, getProject, restoreBriefVersionApi } from "@/lib/api";
import {
  compareVisualDocumentVersionsApi,
  fetchHistoricalVersionPdf,
  getDocumentApi,
  listDocumentVersionsApi,
  listProjectDocumentsApi,
  restoreDocumentVersionApi,
  restoreVisualDocumentVersionApi,
  type DocumentDto,
  type DocumentVersionDto,
  type VersionDiffChangeDto,
  type VisualVersionComparisonDto,
} from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

type PanelMode = "preview" | "compare";
type CompareTab = "structured" | "visual";

export const DocumentVersionHistoryPage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { projects, activeProject, setActiveProjectDirect } = useProjects();

  const [project, setProject] = useState<RealProject | null>(activeProject);
  const [documents, setDocuments] = useState<DocumentDto[]>([]);
  const [activeDoc, setActiveDoc] = useState<DocumentDto | null>(null);
  const [docVersions, setDocVersions] = useState<DocumentVersionDto[]>([]);
  const [selectedVer, setSelectedVer] = useState<DocumentVersionDto | null>(null);

  const [panelMode, setPanelMode] = useState<PanelMode>("preview");
  const [compareTab, setCompareTab] = useState<CompareTab>("structured");
  const [leftVerId, setLeftVerId] = useState<string>("");
  const [rightVerId, setRightVerId] = useState<string>("");
  const [comparison, setComparison] = useState<VisualVersionComparisonDto | null>(
    null
  );
  const [comparing, setComparing] = useState(false);
  const [diffFilter, setDiffFilter] = useState<string>("all");

  // Historical Preview EmbedPDF state
  const previewRegistryRef = useRef<PluginRegistry | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Visual side-by-side EmbedPDF state
  const leftCompareRegistryRef = useRef<PluginRegistry | null>(null);
  const rightCompareRegistryRef = useRef<PluginRegistry | null>(null);
  const [leftCompareLoading, setLeftCompareLoading] = useState(false);
  const [rightCompareLoading, setRightCompareLoading] = useState(false);
  const [leftComparePages, setLeftComparePages] = useState<number>(1);
  const [rightComparePages, setRightComparePages] = useState<number>(1);
  const [syncComparePages, setSyncComparePages] = useState<boolean>(true);
  const [visualSyncPage, setVisualSyncPage] = useState<number>(1);
  const [visualZoom, setVisualZoom] = useState<number>(100);

  // Restore confirmation modal
  const [restoreTarget, setRestoreTarget] = useState<DocumentVersionDto | null>(
    null
  );
  const [createCheckpoint, setCreateCheckpoint] = useState<boolean>(true);
  const [restoring, setRestoring] = useState<boolean>(false);
  const [restoredNotice, setRestoredNotice] = useState<string | null>(null);

  // Legacy Brief Studio fallback
  const [briefVersions, setBriefVersions] = useState<BriefVersionRecord[]>([]);
  const [selectedBriefVer, setSelectedBriefVer] =
    useState<BriefVersionRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isVisualNativeDoc = useMemo(() => {
    const nj = activeDoc?.draft?.nativeJson as { format?: string } | undefined;
    return (
      activeDoc?.editorType === "native" &&
      nj?.format === "briefready_visual_document"
    );
  }, [activeDoc]);

  const latestVersion = docVersions[0] ?? null;

  const hasUnsnapshottedDraftChanges = useMemo(() => {
    if (!activeDoc || !latestVersion) return false;
    const rev = activeDoc.draft?.revisionCounter ?? 1;
    const baseVerId = activeDoc.draft?.baseVersionId;
    if (baseVerId && baseVerId !== latestVersion.id) return true;
    if (
      latestVersion.sourceDraftRevision !== null &&
      latestVersion.sourceDraftRevision !== undefined &&
      rev > latestVersion.sourceDraftRevision
    ) {
      return true;
    }
    const nj = activeDoc.draft?.nativeJson as { pdfNeedsSync?: boolean } | undefined;
    return Boolean(nj?.pdfNeedsSync);
  }, [activeDoc, latestVersion]);

  const loadHistoricalPdfIntoEmbedPdf = useCallback(
    async (docId: string, ver: DocumentVersionDto) => {
      if (!previewRegistryRef.current) return;
      setPreviewLoading(true);
      try {
        const buffer = await fetchHistoricalVersionPdf(docId, ver.id);
        const dm = previewRegistryRef.current
          .getPlugin<DocumentManagerPlugin>("document-manager")
          ?.provides();
        if (dm) {
          await dm
            .openDocumentBuffer({
              buffer,
              name: `${activeDoc?.title || "document"}-v${ver.versionNumber}.pdf`,
              autoActivate: true,
            })
            .toPromise();
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to render historical preview."
        );
      } finally {
        setPreviewLoading(false);
      }
    },
    [activeDoc?.title]
  );

  const loadDocumentById = useCallback(
    async (docId: string) => {
      const doc = await getDocumentApi(docId);
      setActiveDoc(doc);
      const [proj, vers, docs] = await Promise.all([
        getProject(doc.projectId),
        listDocumentVersionsApi(doc.id),
        listProjectDocumentsApi(doc.projectId),
      ]);
      setProject(proj);
      setActiveProjectDirect(proj);
      setDocuments(docs);
      setDocVersions(vers);
      setSelectedVer(vers[0] ?? null);
      if (vers.length >= 2) {
        setLeftVerId(vers[1].id);
        setRightVerId(vers[0].id);
      } else if (vers[0]) {
        setLeftVerId(vers[0].id);
        setRightVerId(vers[0].id);
      }
      setBriefVersions([]);
    },
    [setActiveProjectDirect]
  );

  const fallbackProjectId = activeProject?.id || projects[0]?.id || "";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setComparison(null);
    try {
      if (id && id.startsWith("doc_")) {
        await loadDocumentById(id);
      } else {
        const pid = id || fallbackProjectId;
        if (!pid) {
          setLoading(false);
          return;
        }
        const [proj, docs, briefFull] = await Promise.all([
          getProject(pid),
          listProjectDocumentsApi(pid),
          getFullBriefApi(pid).catch(() => ({ versions: [] })),
        ]);
        setProject(proj);
        setActiveProjectDirect(proj);
        setDocuments(docs);
        if (docs[0]) {
          await loadDocumentById(docs[0].id);
        } else {
          setActiveDoc(null);
          setDocVersions([]);
          const vers = (briefFull.versions || []) as BriefVersionRecord[];
          setBriefVersions(vers);
          setSelectedBriefVer(vers[0] ?? null);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load version history."
      );
    } finally {
      setLoading(false);
    }
  }, [id, fallbackProjectId, loadDocumentById, setActiveProjectDirect]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (
      panelMode === "preview" &&
      activeDoc &&
      selectedVer &&
      isVisualNativeDoc &&
      previewRegistryRef.current
    ) {
      void loadHistoricalPdfIntoEmbedPdf(activeDoc.id, selectedVer);
    }
  }, [
    panelMode,
    activeDoc,
    selectedVer,
    isVisualNativeDoc,
    loadHistoricalPdfIntoEmbedPdf,
  ]);

  const runComparison = useCallback(
    async (lId: string, rId: string) => {
      if (!activeDoc || !lId || !rId) return;
      setComparing(true);
      setError(null);
      try {
        const res = await compareVisualDocumentVersionsApi(
          activeDoc.id,
          lId,
          rId
        );
        setComparison(res);
        setPanelMode("compare");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Comparison failed.");
      } finally {
        setComparing(false);
      }
    },
    [activeDoc]
  );

  const openPdfInCompareViewer = useCallback(
    async (
      side: "left" | "right",
      docId: string,
      versionId: string
    ) => {
      const reg =
        side === "left"
          ? leftCompareRegistryRef.current
          : rightCompareRegistryRef.current;
      if (!reg) return;
      const setSideLoading =
        side === "left" ? setLeftCompareLoading : setRightCompareLoading;
      const setSidePages =
        side === "left" ? setLeftComparePages : setRightComparePages;
      setSideLoading(true);
      try {
        const buffer = await fetchHistoricalVersionPdf(docId, versionId);
        const dm = reg
          .getPlugin<DocumentManagerPlugin>("document-manager")
          ?.provides();
        if (dm) {
          await dm
            .openDocumentBuffer({
              buffer,
              name: `${side}-${versionId}.pdf`,
              autoActivate: true,
            })
            .toPromise();
          const verMeta = docVersions.find((v) => v.id === versionId);
          setSidePages(verMeta?.pageCountSnapshot ?? 1);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : `Failed to load ${side} comparison PDF.`
        );
      } finally {
        setSideLoading(false);
      }
    },
    []
  );

  // Load side-by-side EmbedPDF viewers when Visual Comparison tab is active
  useEffect(() => {
    if (
      panelMode !== "compare" ||
      compareTab !== "visual" ||
      !activeDoc ||
      !leftVerId ||
      !rightVerId
    ) {
      return;
    }
    if (leftCompareRegistryRef.current) {
      void openPdfInCompareViewer("left", activeDoc.id, leftVerId);
    }
    if (rightCompareRegistryRef.current) {
      void openPdfInCompareViewer("right", activeDoc.id, rightVerId);
    }
  }, [
    panelMode,
    compareTab,
    activeDoc,
    leftVerId,
    rightVerId,
    openPdfInCompareViewer,
  ]);

  const applyCompareZoom = useCallback((zoomPct: number) => {
    setVisualZoom(zoomPct);
    const level = zoomPct / 100;
    for (const reg of [
      leftCompareRegistryRef.current,
      rightCompareRegistryRef.current,
    ]) {
      if (!reg) continue;
      reg.getPlugin<ZoomPlugin>("zoom")?.provides()?.requestZoom(level as never);
    }
  }, []);

  const applyCompareSyncPage = useCallback(
    (pageNum: number) => {
      const clamped = Math.max(1, pageNum);
      setVisualSyncPage(clamped);
      if (!syncComparePages) return;
      const pairs: Array<[PluginRegistry | null, number]> = [
        [leftCompareRegistryRef.current, leftComparePages],
        [rightCompareRegistryRef.current, rightComparePages],
      ];
      for (const [reg, maxPages] of pairs) {
        if (!reg) continue;
        const target = Math.min(clamped, Math.max(1, maxPages));
        const sc = reg.getPlugin<ScrollPlugin>("scroll")?.provides();
        sc?.scrollToPage({ pageNumber: target });
      }
    },
    [syncComparePages, leftComparePages, rightComparePages]
  );

  const handleConfirmRestore = async () => {
    if (!activeDoc || !restoreTarget || restoring) return;
    setRestoring(true);
    setError(null);
    setRestoredNotice(null);
    try {
      if (isVisualNativeDoc) {
        const res = await restoreVisualDocumentVersionApi(
          activeDoc.id,
          restoreTarget.id,
          {
            expectedDraftRevision: activeDoc.draft?.revisionCounter,
            createRecoveryCheckpoint: createCheckpoint,
          }
        );
        setRestoreTarget(null);
        await loadDocumentById(activeDoc.id);
        setRestoredNotice(
          `Restored v${restoreTarget.versionNumber} as new permanent version v${res.restoredVersion.versionNumber}${
            res.recoveryCheckpointVersion
              ? ` (saved recovery checkpoint v${res.recoveryCheckpointVersion.versionNumber})`
              : ""
          }.`
        );
      } else {
        await restoreDocumentVersionApi(activeDoc.id, restoreTarget.id);
        setRestoreTarget(null);
        await loadDocumentById(activeDoc.id);
        setRestoredNotice(`Restored v${restoreTarget.versionNumber}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restore failed.");
    } finally {
      setRestoring(false);
    }
  };

  const handleRestoreBriefVersion = async (verId: string) => {
    if (!project) return;
    setRestoring(true);
    setError(null);
    try {
      await restoreBriefVersionApi(project.id, verId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restore failed.");
    } finally {
      setRestoring(false);
    }
  };

  const filteredDiffs: VersionDiffChangeDto[] = useMemo(() => {
    if (!comparison) return [];
    if (diffFilter === "all") return comparison.changes;
    return comparison.changes.filter((c) => c.category === diffFilter);
  }, [comparison, diffFilter]);

  return (
    <AppShell
      activeSection="versions"
      project={project}
      pageTitle="VERSION HISTORY"
      pageDescription="Inspect immutable document snapshots, compare revisions deterministically, export historical versions, or safely restore."
      breadcrumbLabel="Version History"
    >
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
        >
          {error}
        </div>
      )}

      {restoredNotice && (
        <div
          data-testid="restore-success-banner"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-ink bg-[#D7F7E3] p-3 font-ui text-xs font-semibold text-ink"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{restoredNotice}</span>
          </div>
          {activeDoc && (
            <button
              type="button"
              data-testid="open-restored-in-editor-btn"
              onClick={() => navigate(`/app/pdf-editor/${activeDoc.id}`)}
              className="br-btn br-btn-haldi px-3 py-1.5 text-xs font-bold"
            >
              <Edit3 size={12} /> Open in Advanced Editor
            </button>
          )}
        </div>
      )}

      {documents.length > 0 && activeDoc && (
        <div className="mb-5 rounded-lg border-2 border-ink bg-white p-4 shadow-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                  DOCUMENT
                </label>
                <select
                  aria-label="Select Document"
                  data-testid="vh-document-select"
                  value={activeDoc.id}
                  onChange={(e) => void loadDocumentById(e.target.value)}
                  className="rounded border-[1.5px] border-ink bg-cream px-3 py-1.5 font-ui text-xs font-semibold"
                >
                  {documents.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.editorType.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-4">
                <span
                  data-testid="vh-draft-revision-badge"
                  className="rounded border border-ink bg-cream-2 px-2.5 py-1 font-mono text-[10px] font-bold"
                >
                  Working Draft Rev #{activeDoc.draft?.revisionCounter ?? 1}
                </span>
                {latestVersion && (
                  <span
                    data-testid="vh-latest-version-badge"
                    className="rounded border border-ink bg-ink px-2.5 py-1 font-mono text-[10px] font-bold text-cream"
                  >
                    Latest Permanent Version: v{latestVersion.versionNumber}
                  </span>
                )}
                {hasUnsnapshottedDraftChanges && (
                  <span
                    data-testid="vh-unsnapshotted-badge"
                    className="inline-flex items-center gap-1 rounded border border-ink bg-[#FFF4C2] px-2.5 py-1 font-mono text-[10px] font-bold text-ink"
                  >
                    <AlertTriangle size={11} /> Working draft has unsnapshotted edits
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigate(`/app/pdf-editor/${activeDoc.id}`)}
                className="br-btn bg-haldi px-3 py-1.5 text-xs font-bold"
              >
                <Edit3 size={12} /> Open in Advanced Editor
              </button>
              <button
                type="button"
                onClick={() => navigate(`/app/documents/${activeDoc.id}`)}
                className="br-btn bg-white px-3 py-1.5 text-xs font-bold"
              >
                Document Studio
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-lg border-2 border-ink bg-white/60" />
      ) : docVersions.length > 0 && activeDoc ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Chronological Permanent Versions */}
          <div className="lg:col-span-5 space-y-3">
            {docVersions.map((ver) => {
              const isSelected = selectedVer?.id === ver.id;
              const displayTitle =
                ver.versionName ||
                (ver.versionNumber === 1
                  ? "Initial document creation"
                  : ver.changeSummary);
              return (
                <article
                  key={ver.id}
                  data-testid={`version-card-v${ver.versionNumber}`}
                  className={cn(
                    "rounded-lg border-2 border-ink p-4 shadow-card transition-colors",
                    isSelected ? "bg-haldi/35" : "bg-white"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-ink bg-ink px-2 py-0.5 font-mono text-[11px] font-bold text-cream">
                        v{ver.versionNumber}
                      </span>
                      <span className="rounded border border-ink/30 bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                        {ver.changeType.replace("_", " ")}
                      </span>
                      {ver.restoredFromVersionId && (
                        <span className="rounded border border-ink/30 bg-[#D7F7E3] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                          Restored
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-ink/65">
                      {new Date(ver.createdAt).toLocaleString()}
                    </span>
                  </div>

                  <p className="mt-2 font-ui text-sm font-bold text-ink">
                    {displayTitle}
                  </p>
                  {ver.versionDescription && (
                    <p className="mt-0.5 font-ui text-xs text-ink/80">
                      {ver.versionDescription}
                    </p>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-3 font-mono text-[10px] text-ink/65">
                    <span>Author: {ver.createdBy}</span>
                    {ver.pageCountSnapshot && (
                      <span>{ver.pageCountSnapshot} page(s)</span>
                    )}
                    {ver.sourceDraftRevision && (
                      <span>Draft Rev #{ver.sourceDraftRevision}</span>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-testid={`version-preview-btn-${ver.versionNumber}`}
                      onClick={() => {
                        setSelectedVer(ver);
                        setPanelMode("preview");
                      }}
                      className="br-btn bg-white px-2.5 py-1 text-[11px] font-bold"
                    >
                      <Eye size={12} /> Preview
                    </button>
                    {docVersions.length >= 2 && (
                      <button
                        type="button"
                        data-testid={`version-compare-btn-${ver.versionNumber}`}
                        onClick={() => {
                          const other =
                            docVersions.find((v) => v.id !== ver.id) ?? ver;
                          setLeftVerId(other.id);
                          setRightVerId(ver.id);
                          void runComparison(other.id, ver.id);
                        }}
                        className="br-btn bg-white px-2.5 py-1 text-[11px] font-bold"
                      >
                        <GitCompare size={12} /> Compare
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`version-restore-btn-${ver.versionNumber}`}
                      onClick={() => {
                        setCreateCheckpoint(true);
                        setRestoreTarget(ver);
                      }}
                      className="br-btn br-btn-haldi px-2.5 py-1 text-[11px] font-bold"
                    >
                      <RotateCcw size={12} /> Restore
                    </button>
                    <button
                      type="button"
                      data-testid={`version-export-btn-${ver.versionNumber}`}
                      onClick={() =>
                        navigate(
                          `/app/exports?documentId=${encodeURIComponent(
                            activeDoc.id
                          )}&projectId=${encodeURIComponent(
                            activeDoc.projectId
                          )}&versionId=${encodeURIComponent(ver.id)}`
                        )
                      }
                      className="br-btn bg-cream-2 px-2.5 py-1 text-[11px] font-bold"
                    >
                      <Download size={12} /> Export
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Right: Read-Only Historical Preview OR Deterministic Comparison */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-white px-4 py-2.5 shadow-sticker">
              <div className="inline-flex rounded border border-ink bg-cream p-0.5">
                <button
                  type="button"
                  data-testid="vh-mode-preview-tab"
                  onClick={() => setPanelMode("preview")}
                  className={cn(
                    "rounded px-3 py-1 font-mono text-[11px] font-bold uppercase",
                    panelMode === "preview"
                      ? "bg-ink text-cream"
                      : "text-ink/75"
                  )}
                >
                  Historical Preview
                </button>
                <button
                  type="button"
                  data-testid="vh-mode-compare-tab"
                  disabled={docVersions.length < 2}
                  onClick={() => {
                    setPanelMode("compare");
                    if (!comparison && leftVerId && rightVerId) {
                      void runComparison(leftVerId, rightVerId);
                    }
                  }}
                  className={cn(
                    "rounded px-3 py-1 font-mono text-[11px] font-bold uppercase disabled:opacity-40",
                    panelMode === "compare"
                      ? "bg-ink text-cream"
                      : "text-ink/75"
                  )}
                >
                  Compare Versions
                </button>
              </div>

              {panelMode === "preview" && selectedVer && (
                <span
                  data-testid="historical-preview-banner"
                  className="font-mono text-[11px] font-bold text-ink"
                >
                  Read-Only Preview · v{selectedVer.versionNumber} (
                  {selectedVer.documentTitleSnapshot || activeDoc.title})
                </span>
              )}
            </div>

            {panelMode === "preview" && selectedVer && (
              <section className="rounded-lg border-2 border-ink bg-white p-4 shadow-card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-xl uppercase text-ink">
                      v{selectedVer.versionNumber} ·{" "}
                      {selectedVer.versionName || selectedVer.changeSummary}
                    </h2>
                    <p className="font-ui text-xs text-ink/70">
                      Captured {new Date(selectedVer.createdAt).toLocaleString()}{" "}
                      by {selectedVer.createdBy}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/app/exports?documentId=${encodeURIComponent(
                          activeDoc.id
                        )}&projectId=${encodeURIComponent(
                          activeDoc.projectId
                        )}&versionId=${encodeURIComponent(selectedVer.id)}`
                      )
                    }
                    className="br-btn br-btn-haldi px-3 py-1.5 text-xs font-bold"
                  >
                    <Download size={12} /> Export v{selectedVer.versionNumber}
                  </button>
                </div>

                <div
                  data-testid="historical-pdf-viewer"
                  className="relative h-[640px] overflow-hidden rounded-lg border-2 border-ink bg-[#D5D2CB]"
                >
                  {previewLoading && (
                    <div className="absolute right-3 top-3 z-20 inline-flex items-center gap-2 rounded-full border-2 border-ink bg-cream px-3 py-1 font-mono text-[10px] font-bold">
                      <Loader2 size={12} className="animate-spin" />
                      <span>Loading v{selectedVer.versionNumber}...</span>
                    </div>
                  )}
                  <PDFViewer
                    config={{
                      wasmUrl: "/pdfium.wasm",
                      worker: false,
                      fontFallback: null,
                      fonts: { ui: null, signature: null },
                      theme: { preference: "light" },
                      tabBar: "never",
                    }}
                    style={{ width: "100%", height: "100%" }}
                    onReady={(registry) => {
                      previewRegistryRef.current = registry;
                      if (selectedVer) {
                        void loadHistoricalPdfIntoEmbedPdf(
                          activeDoc.id,
                          selectedVer
                        );
                      }
                    }}
                  />
                </div>
              </section>
            )}

            {panelMode === "compare" && (
              <section className="rounded-lg border-2 border-ink bg-white p-4 shadow-card space-y-4">
                {/* Version Pair Controls */}
                <div className="flex flex-wrap items-end gap-3 rounded-lg border border-ink/25 bg-cream-2 p-3">
                  <div className="flex-1 min-w-[160px]">
                    <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                      LEFT (BASE) VERSION
                    </label>
                    <select
                      aria-label="Left Version"
                      data-testid="compare-left-select"
                      value={leftVerId}
                      onChange={(e) => {
                        setLeftVerId(e.target.value);
                        void runComparison(e.target.value, rightVerId);
                      }}
                      className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs font-semibold"
                    >
                      {docVersions.map((v) => (
                        <option key={v.id} value={v.id}>
                          v{v.versionNumber} · {v.versionName || v.changeSummary}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    data-testid="compare-swap-btn"
                    onClick={() => {
                      const nextL = rightVerId;
                      const nextR = leftVerId;
                      setLeftVerId(nextL);
                      setRightVerId(nextR);
                      void runComparison(nextL, nextR);
                    }}
                    className="br-btn bg-white px-2.5 py-1.5 text-xs"
                    title="Swap left and right versions"
                  >
                    <ArrowLeftRight size={14} />
                  </button>

                  <div className="flex-1 min-w-[160px]">
                    <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                      RIGHT (TARGET) VERSION
                    </label>
                    <select
                      aria-label="Right Version"
                      data-testid="compare-right-select"
                      value={rightVerId}
                      onChange={(e) => {
                        setRightVerId(e.target.value);
                        void runComparison(leftVerId, e.target.value);
                      }}
                      className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs font-semibold"
                    >
                      {docVersions.map((v) => (
                        <option key={v.id} value={v.id}>
                          v{v.versionNumber} · {v.versionName || v.changeSummary}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Comparison Mode Tabs */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded border border-ink bg-cream p-0.5">
                    <button
                      type="button"
                      data-testid="compare-mode-structured"
                      onClick={() => setCompareTab("structured")}
                      className={cn(
                        "rounded px-3 py-1 font-mono text-[10px] font-bold uppercase",
                        compareTab === "structured"
                          ? "bg-ink text-cream"
                          : "text-ink/75"
                      )}
                    >
                      Structured Comparison
                    </button>
                    <button
                      type="button"
                      data-testid="compare-mode-visual"
                      onClick={() => setCompareTab("visual")}
                      className={cn(
                        "rounded px-3 py-1 font-mono text-[10px] font-bold uppercase",
                        compareTab === "visual"
                          ? "bg-ink text-cream"
                          : "text-ink/75"
                      )}
                    >
                      Visual Comparison
                    </button>
                  </div>

                  {comparing && (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold">
                      <Loader2 size={12} className="animate-spin" /> Comparing...
                    </span>
                  )}
                </div>

                {/* STRUCTURED COMPARISON */}
                {compareTab === "structured" && comparison && (
                  <div data-testid="structured-comparison-panel" className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {[
                        { k: "all", label: "Total", count: comparison.summary.total },
                        { k: "text", label: "Text", count: comparison.summary.text },
                        {
                          k: "formatting",
                          label: "Formatting",
                          count: comparison.summary.formatting,
                        },
                        {
                          k: "elements",
                          label: "Elements",
                          count: comparison.summary.elements,
                        },
                        {
                          k: "geometry",
                          label: "Geometry",
                          count: comparison.summary.geometry,
                        },
                        { k: "pages", label: "Pages", count: comparison.summary.pages },
                      ].map((stat) => (
                        <button
                          key={stat.k}
                          type="button"
                          onClick={() => setDiffFilter(stat.k)}
                          className={cn(
                            "rounded border border-ink p-2 text-left transition-colors",
                            diffFilter === stat.k
                              ? "bg-haldi font-bold"
                              : "bg-cream-2 hover:bg-cream"
                          )}
                        >
                          <div className="font-mono text-[10px] uppercase text-ink/70">
                            {stat.label}
                          </div>
                          <div className="font-display text-xl text-ink">
                            {stat.count}
                          </div>
                        </button>
                      ))}
                    </div>

                    {comparison.uncertainMatches.length > 0 && (
                      <div className="rounded border border-amber-400 bg-amber-50 p-2.5 text-xs text-amber-950">
                        <p className="font-bold">Conservative Matching Notice</p>
                        <ul className="list-disc pl-4 mt-1">
                          {comparison.uncertainMatches.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {filteredDiffs.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-ink/30 bg-cream-2 p-6 text-center font-ui text-xs text-ink/70">
                        No differences detected in this category between v
                        {comparison.leftVersion.versionNumber} and v
                        {comparison.rightVersion.versionNumber}.
                      </div>
                    ) : (
                      <div className="max-h-[480px] overflow-y-auto space-y-2 pr-1">
                        {filteredDiffs.map((chg) => (
                          <div
                            key={chg.id}
                            data-testid={`diff-item-${chg.category}`}
                            className="rounded-lg border border-ink/30 bg-cream-2 p-3 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-ink">
                                {chg.label}
                              </span>
                              <span className="rounded border border-ink/30 bg-white px-2 py-0.5 font-mono text-[10px] uppercase">
                                {chg.category} · {chg.changeKind.replace(/_/g, " ")}
                              </span>
                            </div>
                            {chg.before !== undefined && (
                              <div className="rounded bg-[#FFD9C2]/70 px-2 py-1 font-mono text-[11px] text-ink">
                                <span className="font-bold uppercase mr-1">
                                  Before:
                                </span>
                                {chg.before}
                              </div>
                            )}
                            {chg.after !== undefined && (
                              <div className="rounded bg-[#D7F7E3]/80 px-2 py-1 font-mono text-[11px] text-ink">
                                <span className="font-bold uppercase mr-1">
                                  After:
                                </span>
                                {chg.after}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* VISUAL COMPARISON */}
                {compareTab === "visual" && (
                  <div data-testid="visual-comparison-panel" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-ink/25 bg-cream-2 px-3 py-2">
                      <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                        <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                          <input
                            type="checkbox"
                            data-testid="visual-compare-sync-toggle"
                            checked={syncComparePages}
                            onChange={(e) => setSyncComparePages(e.target.checked)}
                          />
                          <span>Sync Page Navigation</span>
                        </label>
                        {syncComparePages && (
                          <div className="flex items-center gap-1">
                            <span>Page:</span>
                            <input
                              type="number"
                              min={1}
                              data-testid="visual-compare-sync-page"
                              value={visualSyncPage}
                              onChange={(e) =>
                                applyCompareSyncPage(Number(e.target.value))
                              }
                              className="w-16 rounded border border-ink bg-white px-2 py-0.5 text-xs"
                            />
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span>Zoom:</span>
                        <select
                          aria-label="Visual Comparison Zoom"
                          data-testid="visual-compare-zoom"
                          value={visualZoom}
                          onChange={(e) => applyCompareZoom(Number(e.target.value))}
                          className="rounded border border-ink bg-white px-2 py-0.5 text-xs"
                        >
                          <option value={75}>75%</option>
                          <option value={100}>100%</option>
                          <option value={125}>125%</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div
                        data-testid="visual-compare-left-pane"
                        className="rounded-lg border-2 border-ink bg-cream-2 overflow-hidden"
                      >
                        <div className="flex items-center justify-between border-b border-ink bg-ink px-3 py-1.5 font-mono text-[11px] font-bold text-cream">
                          <span>
                            Left: v
                            {docVersions.find((v) => v.id === leftVerId)
                              ?.versionNumber ?? "?"}{" "}
                            ({leftComparePages}p)
                          </span>
                          {leftCompareLoading && (
                            <Loader2 size={12} className="animate-spin" />
                          )}
                        </div>
                        <div className="relative h-[520px] w-full bg-[#D5D2CB]">
                          <PDFViewer
                            config={{
                              wasmUrl: "/pdfium.wasm",
                              worker: false,
                              fontFallback: null,
                              fonts: { ui: null, signature: null },
                              theme: { preference: "light" },
                              tabBar: "never",
                            }}
                            style={{ width: "100%", height: "100%" }}
                            onReady={(registry) => {
                              leftCompareRegistryRef.current = registry;
                              if (activeDoc && leftVerId) {
                                void openPdfInCompareViewer(
                                  "left",
                                  activeDoc.id,
                                  leftVerId
                                );
                              }
                            }}
                          />
                        </div>
                      </div>

                      <div
                        data-testid="visual-compare-right-pane"
                        className="rounded-lg border-2 border-ink bg-cream-2 overflow-hidden"
                      >
                        <div className="flex items-center justify-between border-b border-ink bg-ink px-3 py-1.5 font-mono text-[11px] font-bold text-cream">
                          <span>
                            Right: v
                            {docVersions.find((v) => v.id === rightVerId)
                              ?.versionNumber ?? "?"}{" "}
                            ({rightComparePages}p)
                          </span>
                          {rightCompareLoading && (
                            <Loader2 size={12} className="animate-spin" />
                          )}
                        </div>
                        <div className="relative h-[520px] w-full bg-[#D5D2CB]">
                          <PDFViewer
                            config={{
                              wasmUrl: "/pdfium.wasm",
                              worker: false,
                              fontFallback: null,
                              fonts: { ui: null, signature: null },
                              theme: { preference: "light" },
                              tabBar: "never",
                            }}
                            style={{ width: "100%", height: "100%" }}
                            onReady={(registry) => {
                              rightCompareRegistryRef.current = registry;
                              if (activeDoc && rightVerId) {
                                void openPdfInCompareViewer(
                                  "right",
                                  activeDoc.id,
                                  rightVerId
                                );
                              }
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      ) : briefVersions.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-3">
            {briefVersions.map((ver) => (
              <article
                key={ver.id}
                className={cn(
                  "rounded-lg border-2 border-ink p-4 shadow-card",
                  selectedBriefVer?.id === ver.id ? "bg-haldi/35" : "bg-white"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="rounded border border-ink bg-ink px-2 py-0.5 font-mono text-[11px] font-bold text-cream">
                    Brief v{ver.version_number}
                  </span>
                  <span className="font-mono text-[10px] text-ink/60">
                    {new Date(ver.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="mt-2 font-ui text-xs font-bold text-ink">
                  {ver.change_summary}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedBriefVer(ver)}
                    className="br-btn bg-white px-2.5 py-1 text-[11px]"
                  >
                    <Eye size={12} /> Inspect
                  </button>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleRestoreBriefVersion(ver.id)}
                    className="br-btn br-btn-haldi px-2.5 py-1 text-[11px]"
                  >
                    <RotateCcw size={12} /> Restore
                  </button>
                </div>
              </article>
            ))}
          </div>
          {selectedBriefVer && (
            <div className="lg:col-span-7 rounded-lg border-2 border-ink bg-white p-5 shadow-card space-y-3">
              <h3 className="font-display text-2xl uppercase text-ink">
                BRIEF SNAPSHOT v{selectedBriefVer.version_number}
              </h3>
              <p className="font-ui text-xs text-ink/85">
                {selectedBriefVer.executive_summary}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker">
          <GitBranch size={34} className="mx-auto text-ink/70" />
          <h2 className="mt-3 font-display text-3xl uppercase text-ink">
            No document versions yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md font-ui text-xs text-ink/75">
            Generate or import a document in Document Studio or Advanced PDF
            Editor to track immutable versions here.
          </p>
          <Link
            to={
              project ? `/app/projects/${project.id}/documents` : "/app/documents"
            }
            className="br-btn br-btn-haldi mt-5 px-4 py-2.5 text-xs"
          >
            Go to Document Studio
          </Link>
        </div>
      )}

      {/* Safe Restoration Confirmation Modal */}
      {restoreTarget && activeDoc && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="restore-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/75 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border-2 border-ink bg-cream p-5 shadow-card space-y-4">
            <div className="flex items-center gap-2 text-ink">
              <FileText size={18} />
              <h3 className="font-display text-2xl uppercase">
                Restore v{restoreTarget.versionNumber}
              </h3>
            </div>

            <div className="rounded-lg border border-ink/25 bg-white p-3 font-ui text-xs space-y-1">
              <p className="font-bold">
                Target Version:{" "}
                {restoreTarget.versionName || restoreTarget.changeSummary}
              </p>
              <p className="text-ink/75">
                Restoring replaces your current working draft with this version&apos;s
                complete content, layout, assets, and title. A new permanent version
                will be recorded, and all intervening versions remain accessible.
              </p>
            </div>

            {hasUnsnapshottedDraftChanges && (
              <div className="rounded-lg border-2 border-amber-500 bg-[#FFF4C2] p-3 font-ui text-xs space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-ink">
                  <AlertTriangle size={14} />
                  <span>Unsnapshotted Working Draft Changes Detected</span>
                </div>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="restore-checkpoint-checkbox"
                    checked={createCheckpoint}
                    onChange={(e) => setCreateCheckpoint(e.target.checked)}
                  />
                  <span>
                    Preserve current working draft as a permanent recovery
                    checkpoint before restoring
                  </span>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="br-btn bg-white px-3.5 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="restore-confirm-btn"
                disabled={restoring}
                onClick={() => void handleConfirmRestore()}
                className="br-btn br-btn-haldi px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                {restoring ? (
                  <>
                    <Loader2 size={13} className="animate-spin" /> Restoring...
                  </>
                ) : (
                  <>
                    <RotateCcw size={13} /> Confirm Restore to v
                    {restoreTarget.versionNumber}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
