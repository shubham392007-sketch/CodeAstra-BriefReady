import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Code2,
  Database,
  Download,
  FileCode,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { ExportFormatCard } from "@/components/app/phase2/ExportFormatCard";
import { useProjects } from "@/context/ProjectContext";
import type { BriefExportRecord, RealBriefDraft } from "@/data/appTypes";
import {
  createBriefExportApi,
  downloadBriefExportApi,
  getFullBriefApi,
} from "@/lib/api";
import {
  downloadAuthorizedExport,
  downloadExportCentreAsset,
  exportBundleApi,
  exportDocumentApi,
  exportDocumentCentreApi,
  exportProjectDataApi,
  listDocumentExportsApi,
  listDocumentVersionsApi,
  listProjectDocumentsApi,
  reconstructPdfDocumentApi,
  type CsvCollectionKey,
  type DocumentDto,
  type DocumentVersionDto,
  type ExportCentreDataFormat,
  type ExportCentreDocFormat,
  type ExportCentreResultDto,
  type ExportFormatType,
  type ExportRecordDto,
  type ProjectWorksheetKey,
} from "@/lib/documentsApi";
import { resolveDocumentExportCapabilities } from "@/lib/exportCapabilities";

type ExportModeTab = "document" | "data" | "bundle";

const DOC_FORMAT_CARDS: Array<{
  id: ExportCentreDocFormat;
  name: string;
  extension: string;
  fidelity: string;
  description: string;
  icon: React.ReactNode;
}> = [
  {
    id: "pdf",
    name: "PDF Document",
    extension: ".pdf",
    fidelity: "Exact Visual Fidelity",
    description:
      "Print-ready PDF from the latest saved draft revision with selectable text and custom page range.",
    icon: <FileText size={16} />,
  },
  {
    id: "docx",
    name: "Word (DOCX)",
    extension: ".docx",
    fidelity: "Editable Word Flow",
    description:
      "Editable Word document preserving headings, paragraphs, rich formatting, lists, tables, links, and images.",
    icon: <FileText size={16} />,
  },
  {
    id: "html",
    name: "Portable HTML",
    extension: ".html",
    fidelity: "Standalone Web View",
    description:
      "Self-contained sanitized HTML/CSS with embedded assets, zero scripts, and template attribution.",
    icon: <Code2 size={16} />,
  },
  {
    id: "markdown",
    name: "Markdown",
    extension: ".md",
    fidelity: "Clean Text Hierarchy",
    description:
      "Structured Markdown with headings, bold/italic, lists, quotes, links, and GFM tables.",
    icon: <FileCode size={16} />,
  },
  {
    id: "png",
    name: "PNG Page Images",
    extension: ".png / .zip",
    fidelity: "Pixel-Exact Raster",
    description:
      "High-resolution page renders (single PNG or ZIP archive for multiple pages).",
    icon: <ImageIcon size={16} />,
  },
];

const DATA_FORMAT_CARDS: Array<{
  id: ExportCentreDataFormat;
  name: string;
  extension: string;
  description: string;
  icon: React.ReactNode;
}> = [
  {
    id: "xlsx",
    name: "Excel Workbook (XLSX)",
    extension: ".xlsx",
    description:
      "Multi-sheet structured workbook with frozen headers, filters, wrapped text, and formula-injection protection.",
    icon: <FileSpreadsheet size={16} />,
  },
  {
    id: "csv",
    name: "CSV Tables",
    extension: ".csv / .zip",
    description:
      "UTF-8 RFC 4180 CSV exports for selected project collections (bundled as ZIP when multiple selected).",
    icon: <Database size={16} />,
  },
  {
    id: "json",
    name: "Structured JSON",
    extension: ".json",
    description:
      "Versioned machine-readable project data export excluding internal storage paths and credentials.",
    icon: <Code2 size={16} />,
  },
];

const WORKSHEET_OPTIONS: Array<{ key: ProjectWorksheetKey; label: string }> = [
  { key: "overview", label: "Project Overview" },
  { key: "requirements", label: "Requirements" },
  { key: "clarifications", label: "Clarifications" },
  { key: "checklist", label: "Action Checklist" },
  { key: "evidence", label: "Evidence" },
  { key: "brief", label: "Brief Sections" },
  { key: "statistics", label: "Statistics" },
  { key: "sources", label: "Source Index" },
];

const CSV_COLLECTION_OPTIONS: Array<{ key: CsvCollectionKey; label: string }> = [
  { key: "requirements", label: "Requirements" },
  { key: "clarifications", label: "Clarifications" },
  { key: "checklist", label: "Action Checklist" },
  { key: "evidence", label: "Evidence" },
];

export const ExportCentrePage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const paramProjectId = searchParams.get("projectId") || "";
  const paramDocumentId = searchParams.get("documentId") || "";
  const paramVersionId = searchParams.get("versionId") || "";

  const { projects, activeProject, activeProjectId, setActiveProjectId } =
    useProjects();

  const [modeTab, setModeTab] = useState<ExportModeTab>("document");
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    paramProjectId || activeProjectId || projects[0]?.id || ""
  );
  const [documents, setDocuments] = useState<DocumentDto[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>(paramDocumentId);
  const [docVersions, setDocVersions] = useState<DocumentVersionDto[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<string>("");
  const [selectedHistoricalVersionId, setSelectedHistoricalVersionId] =
    useState<string>(paramVersionId);
  const [docExports, setDocExports] = useState<ExportRecordDto[]>([]);

  const [legacyBrief, setLegacyBrief] = useState<RealBriefDraft | null>(null);
  const [legacyExports, setLegacyExports] = useState<BriefExportRecord[]>([]);

  // Document Export state
  const [docFormat, setDocFormat] = useState<ExportCentreDocFormat>("pdf");
  const [legacyFormat, setLegacyFormat] = useState<ExportFormatType>("pdf");
  const [filename, setFilename] = useState("briefready-export");
  const [pageRange, setPageRange] = useState("");
  const [imageDpi, setImageDpi] = useState<96 | 150 | 200>(150);
  const [flattenAnnotations, setFlattenAnnotations] = useState(false);

  // Project Data Export state
  const [dataFormat, setDataFormat] = useState<ExportCentreDataFormat>("xlsx");
  const [dataFilename, setDataFilename] = useState("project-data");
  const [selectedWorksheets, setSelectedWorksheets] = useState<ProjectWorksheetKey[]>(
    WORKSHEET_OPTIONS.map((w) => w.key)
  );
  const [selectedCsvCollections, setSelectedCsvCollections] = useState<
    CsvCollectionKey[]
  >(["requirements", "clarifications", "checklist", "evidence"]);

  // ZIP Bundle state
  const [bundleDocFormats, setBundleDocFormats] = useState<
    ExportCentreDocFormat[]
  >(["pdf", "docx"]);
  const [bundleDataFormats, setBundleDataFormats] = useState<
    ExportCentreDataFormat[]
  >(["xlsx", "json"]);
  const [bundleFilename, setBundleFilename] = useState("briefready-bundle");

  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [reconstructing, setReconstructing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ExportCentreResultDto | null>(null);
  const [recentResults, setRecentResults] = useState<ExportCentreResultDto[]>([]);

  useEffect(() => {
    if (paramProjectId && paramProjectId !== selectedProjectId) {
      setSelectedProjectId(paramProjectId);
      setActiveProjectId(paramProjectId);
    } else if (activeProjectId && !selectedProjectId) {
      setSelectedProjectId(activeProjectId);
    } else if (!selectedProjectId && projects[0]) {
      setSelectedProjectId(projects[0].id);
    }
  }, [paramProjectId, activeProjectId, projects, selectedProjectId, setActiveProjectId]);

  const loadProjectDocs = useCallback(async () => {
    if (!selectedProjectId) return;
    setLoading(true);
    setError(null);
    try {
      const [docs, briefState] = await Promise.all([
        listProjectDocumentsApi(selectedProjectId),
        getFullBriefApi(selectedProjectId).catch(() => ({
          brief: null,
          exports: [],
        })),
      ]);
      setDocuments(docs);
      setLegacyBrief(briefState.brief);
      setLegacyExports(briefState.exports);

      const proj = projects.find((p) => p.id === selectedProjectId);
      if (proj) {
        setDataFilename(`${proj.name}-data`);
        setBundleFilename(`${proj.name}-bundle`);
      }

      const preferred =
        (paramDocumentId && docs.find((d) => d.id === paramDocumentId)) || docs[0];
      if (preferred) {
        setSelectedDocId(preferred.id);
        setFilename(preferred.title);
      } else {
        setSelectedDocId("");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load project documents."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedProjectId, paramDocumentId, projects]);

  useEffect(() => {
    void loadProjectDocs();
  }, [loadProjectDocs]);

  const selectedDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) ?? null,
    [documents, selectedDocId]
  );

  const isVisualNativeDoc = useMemo(() => {
    const nj = selectedDoc?.draft?.nativeJson as { format?: string } | undefined;
    return (
      selectedDoc?.editorType === "native" &&
      nj?.format === "briefready_visual_document"
    );
  }, [selectedDoc]);

  const visualMeta = useMemo(() => {
    const nj = selectedDoc?.draft?.nativeJson as
      | {
          pdfNeedsSync?: boolean;
          editablePages?: unknown[];
          visualDesign?: { name?: string };
        }
      | undefined;
    return {
      draftRevision: selectedDoc?.draft?.revisionCounter ?? 1,
      pdfNeedsSync: Boolean(nj?.pdfNeedsSync),
      pageCount: Array.isArray(nj?.editablePages) ? nj.editablePages.length : 1,
      designName: nj?.visualDesign?.name || "Visual Document",
    };
  }, [selectedDoc]);

  useEffect(() => {
    if (!selectedDocId) {
      setDocVersions([]);
      setSelectedVersionId("");
      setSelectedHistoricalVersionId("");
      setDocExports([]);
      return;
    }
    Promise.all([
      listDocumentVersionsApi(selectedDocId),
      listDocumentExportsApi(selectedDocId),
    ])
      .then(([vers, exps]) => {
        setDocVersions(vers);
        setSelectedVersionId(vers[0]?.id ?? "");
        if (paramVersionId && vers.some((v) => v.id === paramVersionId)) {
          setSelectedHistoricalVersionId(paramVersionId);
        } else {
          setSelectedHistoricalVersionId("");
        }
        setDocExports(exps);
      })
      .catch(() => {});
  }, [selectedDocId, paramVersionId]);

  const selectedHistoricalVersion = useMemo(
    () => docVersions.find((v) => v.id === selectedHistoricalVersionId) ?? null,
    [docVersions, selectedHistoricalVersionId]
  );

  const legacyFormatCapabilities = useMemo(
    () => resolveDocumentExportCapabilities(selectedDoc, true),
    [selectedDoc]
  );

  const handleReconstructSelectedPdf = async () => {
    if (!selectedDoc || reconstructing) return;
    setReconstructing(true);
    setError(null);
    try {
      const res = await reconstructPdfDocumentApi(selectedDoc.id);
      setNotice(
        `Created editable native document "${res.document.title}". Opening in Document Studio...`
      );
      navigate(`/app/documents/${res.document.id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reconstruct PDF."
      );
    } finally {
      setReconstructing(false);
    }
  };

  const handleExportDocument = async () => {
    if (!selectedDoc || exporting) return;
    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      if (isVisualNativeDoc || (selectedDoc.editorType === "pdf" && legacyFormat === "pdf")) {
        const res = await exportDocumentCentreApi(selectedDoc.id, {
          format: isVisualNativeDoc ? docFormat : "pdf",
          documentVersionId: selectedHistoricalVersionId || undefined,
          expectedDraftRevision:
            isVisualNativeDoc && !selectedHistoricalVersionId
              ? visualMeta.draftRevision
              : undefined,
          filename: filename.trim() || selectedDoc.title,
          pageRange: pageRange.trim() || undefined,
          imageDpi,
          flattenAnnotations,
        });
        setLastResult(res);
        setRecentResults((prev) => [res, ...prev.slice(0, 7)]);
        await downloadExportCentreAsset(res.assetId, res.filename);
        setNotice(`Generated and downloaded ${res.filename}.`);
      } else {
        const rec = await exportDocumentApi(selectedDoc.id, {
          documentVersionId: selectedVersionId || undefined,
          format: legacyFormat,
          settings: {
            filename,
            pageRange: pageRange.trim() || undefined,
            flattenAnnotations,
            imageDpi,
          },
        });
        setDocExports((prev) => [rec, ...prev.filter((e) => e.id !== rec.id)]);
        await downloadAuthorizedExport(rec.id, rec.filename);
        setNotice(`Downloaded ${rec.filename} (${rec.format.toUpperCase()}).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Document export failed.");
    } finally {
      setExporting(false);
    }
  };

  const handleExportProjectData = async () => {
    if (!selectedProjectId || exporting) return;
    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await exportProjectDataApi(selectedProjectId, {
        format: dataFormat,
        filename: dataFilename.trim() || "project-data",
        worksheets: dataFormat === "xlsx" ? selectedWorksheets : undefined,
        csvCollections: dataFormat === "csv" ? selectedCsvCollections : undefined,
      });
      setLastResult(res);
      setRecentResults((prev) => [res, ...prev.slice(0, 7)]);
      await downloadExportCentreAsset(res.assetId, res.filename);
      setNotice(`Generated and downloaded ${res.filename}.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Project data export failed."
      );
    } finally {
      setExporting(false);
    }
  };

  const handleExportBundle = async () => {
    if (!selectedProjectId || exporting) return;
    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await exportBundleApi({
        projectId: selectedProjectId,
        documentId:
          bundleDocFormats.length > 0 && selectedDocId ? selectedDocId : undefined,
        documentVersionId:
          bundleDocFormats.length > 0 && selectedHistoricalVersionId
            ? selectedHistoricalVersionId
            : undefined,
        expectedDraftRevision:
          bundleDocFormats.length > 0 && isVisualNativeDoc && !selectedHistoricalVersionId
            ? visualMeta.draftRevision
            : undefined,
        filename: bundleFilename.trim() || "briefready-bundle",
        documentFormats: selectedDocId ? bundleDocFormats : [],
        projectDataFormats: bundleDataFormats,
        pageRange: pageRange.trim() || undefined,
        imageDpi,
        worksheets: selectedWorksheets,
        csvCollections: selectedCsvCollections,
      });
      setLastResult(res);
      setRecentResults((prev) => [res, ...prev.slice(0, 7)]);
      await downloadExportCentreAsset(res.assetId, res.filename);
      setNotice(`Generated and downloaded ZIP bundle ${res.filename}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bundle export failed.");
    } finally {
      setExporting(false);
    }
  };

  const handleLegacyBriefExport = async (fmt: "pdf" | "docx" | "md" | "txt") => {
    if (!selectedProjectId) return;
    setExporting(true);
    setError(null);
    try {
      const rec = await createBriefExportApi(selectedProjectId, fmt);
      setLegacyExports((prev) => [rec, ...prev]);
      await downloadBriefExportApi(selectedProjectId, rec.id, rec.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Brief export failed.");
    } finally {
      setExporting(false);
    }
  };

  const toggleWorksheet = (key: ProjectWorksheetKey) => {
    setSelectedWorksheets((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleCsvCollection = (key: CsvCollectionKey) => {
    setSelectedCsvCollections((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleBundleDocFormat = (fmt: ExportCentreDocFormat) => {
    setBundleDocFormats((prev) =>
      prev.includes(fmt) ? prev.filter((f) => f !== fmt) : [...prev, fmt]
    );
  };

  const toggleBundleDataFormat = (fmt: ExportCentreDataFormat) => {
    setBundleDataFormats((prev) =>
      prev.includes(fmt) ? prev.filter((f) => f !== fmt) : [...prev, fmt]
    );
  };

  return (
    <AppShell
      activeSection="exports"
      project={activeProject}
      pageTitle="EXPORT CENTRE"
      pageDescription="Download finished BriefReady documents, structured project datasets, and verified multi-format ZIP bundles."
      breadcrumbLabel="Export Centre"
    >
      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-3 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="inline-flex items-center gap-1 rounded border border-ink bg-white px-2 py-1 text-[11px]"
          >
            <RefreshCw size={11} /> Dismiss
          </button>
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border-2 border-ink bg-[#D7F7E3] p-3 font-ui text-xs font-semibold text-ink">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{notice}</span>
          </div>
          {lastResult && (
            <button
              type="button"
              onClick={() =>
                void downloadExportCentreAsset(
                  lastResult.assetId,
                  lastResult.filename
                )
              }
              className="inline-flex items-center gap-1 rounded border border-ink bg-white px-2.5 py-1 font-mono text-[10px] font-bold hover:bg-haldi"
            >
              <Download size={11} /> Download Again
            </button>
          )}
        </div>
      )}

      {lastResult && lastResult.warnings.length > 0 && (
        <div
          data-testid="export-warnings-banner"
          className="mb-4 rounded-lg border-2 border-ink bg-[#FFF4C2] p-3 font-ui text-xs text-ink"
        >
          <div className="mb-1 flex items-center gap-1.5 font-bold">
            <AlertTriangle size={14} />
            <span>Format Conversion Notes ({lastResult.format.toUpperCase()})</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
            {lastResult.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Mode Switcher */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border-2 border-ink bg-white p-1 shadow-sticker">
          <button
            type="button"
            data-testid="export-tab-document"
            onClick={() => setModeTab("document")}
            className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 font-mono text-xs font-bold uppercase transition-colors ${
              modeTab === "document"
                ? "bg-ink text-cream"
                : "text-ink/75 hover:bg-cream-2"
            }`}
          >
            <FileText size={14} /> Document Export
          </button>
          <button
            type="button"
            data-testid="export-tab-data"
            onClick={() => setModeTab("data")}
            className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 font-mono text-xs font-bold uppercase transition-colors ${
              modeTab === "data"
                ? "bg-ink text-cream"
                : "text-ink/75 hover:bg-cream-2"
            }`}
          >
            <Database size={14} /> Project Data Export
          </button>
          <button
            type="button"
            data-testid="export-tab-bundle"
            onClick={() => setModeTab("bundle")}
            className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 font-mono text-xs font-bold uppercase transition-colors ${
              modeTab === "bundle"
                ? "bg-ink text-cream"
                : "text-ink/75 hover:bg-cream-2"
            }`}
          >
            <Archive size={14} /> ZIP Bundle
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="font-mono text-[10px] font-bold uppercase text-ink/70">
            PROJECT:
          </label>
          <select
            aria-label="Project"
            data-testid="export-project-select"
            value={selectedProjectId}
            onChange={(e) => {
              setSelectedProjectId(e.target.value);
              setActiveProjectId(e.target.value);
            }}
            className="rounded border-[1.5px] border-ink bg-white px-2.5 py-1.5 font-ui text-xs font-semibold"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* MODE 1: DOCUMENT EXPORT */}
      {modeTab === "document" && (
        <div className="space-y-6">
          <section className="rounded-lg border-2 border-ink bg-white p-5 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl uppercase text-ink">
                1. SELECT SAVED DOCUMENT
              </h2>
              {selectedDoc && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-ink bg-cream-2 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                    {isVisualNativeDoc
                      ? `${visualMeta.designName} · ${visualMeta.pageCount} page(s)`
                      : selectedDoc.editorType === "pdf"
                      ? "External Fixed-Layout PDF"
                      : "Native Document"}
                  </span>
                  {isVisualNativeDoc && (
                    selectedHistoricalVersion ? (
                      <span
                        data-testid="export-historical-version-badge"
                        className="rounded border border-ink bg-haldi px-2.5 py-0.5 font-mono text-[10px] font-bold"
                      >
                        Historical Version v{selectedHistoricalVersion.versionNumber}
                        {selectedHistoricalVersion.versionName
                          ? ` · ${selectedHistoricalVersion.versionName}`
                          : ""}
                      </span>
                    ) : (
                      <span
                        data-testid="export-draft-revision-badge"
                        className="rounded border border-ink bg-[#D7F7E3] px-2.5 py-0.5 font-mono text-[10px] font-bold"
                      >
                        Saved Draft Rev #{visualMeta.draftRevision}
                        {visualMeta.pdfNeedsSync ? " · PDF auto-syncs on export" : ""}
                      </span>
                    )
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                  DOCUMENT
                </label>
                <select
                  aria-label="Document"
                  data-testid="export-document-select"
                  value={selectedDocId}
                  onChange={(e) => {
                    setSelectedDocId(e.target.value);
                    const found = documents.find((d) => d.id === e.target.value);
                    if (found) setFilename(found.title);
                  }}
                  className="w-full rounded border-[1.5px] border-ink bg-cream px-2.5 py-2 font-ui text-xs font-semibold"
                >
                  {documents.length === 0 ? (
                    <option value="">No documents in this project yet</option>
                  ) : (
                    documents.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} ({d.editorType.toUpperCase()})
                      </option>
                    ))
                  )}
                </select>
              </div>
              {isVisualNativeDoc && docVersions.length > 0 && (
                <div>
                  <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                    SOURCE (WORKING DRAFT OR HISTORICAL VERSION)
                  </label>
                  <select
                    aria-label="Export Source Version"
                    data-testid="export-source-version-select"
                    value={selectedHistoricalVersionId}
                    onChange={(e) => setSelectedHistoricalVersionId(e.target.value)}
                    className="w-full rounded border-[1.5px] border-ink bg-cream px-2.5 py-2 font-ui text-xs font-semibold"
                  >
                    <option value="">
                      Current Saved Draft (Rev #{visualMeta.draftRevision})
                    </option>
                    {docVersions.map((v) => (
                      <option key={v.id} value={v.id}>
                        v{v.versionNumber} · {v.versionName || v.changeSummary}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {selectedDoc && (
                <div className="flex items-end gap-2">
                  <Link
                    to={`/app/pdf-editor/${selectedDoc.id}`}
                    className="br-btn bg-cream px-3 py-2 text-xs font-bold"
                  >
                    Open in Advanced Editor
                  </Link>
                  <Link
                    to={`/app/projects/${selectedDoc.projectId}/documents`}
                    className="br-btn bg-white px-3 py-2 text-xs font-bold"
                  >
                    Open in Document Studio
                  </Link>
                </div>
              )}
            </div>
          </section>

          {selectedDoc ? (
            <>
              {isVisualNativeDoc ? (
                <section className="space-y-3">
                  <h2 className="font-display text-2xl uppercase text-ink">
                    2. CHOOSE EXPORT FORMAT
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
                    {DOC_FORMAT_CARDS.map((card) => {
                      const active = docFormat === card.id;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          data-testid={`doc-format-card-${card.id}`}
                          onClick={() => setDocFormat(card.id)}
                          className={`flex flex-col justify-between rounded-lg border-2 border-ink p-4 text-left transition-all ${
                            active
                              ? "bg-haldi shadow-card -translate-y-0.5"
                              : "bg-white hover:bg-cream-2"
                          }`}
                        >
                          <div>
                            <div className="mb-2 flex items-center justify-between gap-2">
                              <span className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink bg-white">
                                {card.icon}
                              </span>
                              <span className="rounded border border-ink/40 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold">
                                {card.extension}
                              </span>
                            </div>
                            <h3 className="font-display text-lg uppercase text-ink">
                              {card.name}
                            </h3>
                            <p className="mt-1 font-ui text-[11px] leading-snug text-ink/80">
                              {card.description}
                            </p>
                          </div>
                          <span className="mt-3 inline-block font-mono text-[10px] font-bold uppercase text-ink/70">
                            {card.fidelity}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : (
                <section className="space-y-3">
                  <h2 className="font-display text-2xl uppercase text-ink">
                    2. CHOOSE EXTERNAL PDF / LEGACY FORMAT
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {legacyFormatCapabilities.map((fmt) => (
                      <ExportFormatCard
                        key={fmt.id}
                        format={fmt}
                        isSelected={legacyFormat === fmt.id}
                        onSelect={setLegacyFormat}
                        onReconstruct={
                          fmt.reconstructRecommended
                            ? handleReconstructSelectedPdf
                            : undefined
                        }
                      />
                    ))}
                  </div>
                </section>
              )}

              <section className="rounded-lg border-2 border-ink bg-white p-5 shadow-card space-y-4">
                <h2 className="font-display text-2xl uppercase text-ink">
                  3. CONFIGURE & EXPORT (
                  {(isVisualNativeDoc ? docFormat : legacyFormat).toUpperCase()})
                </h2>

                <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-ink/25 bg-cream-2 p-4">
                  <div className="flex flex-wrap items-end gap-4">
                    <div>
                      <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                        FILE NAME
                      </label>
                      <input
                        type="text"
                        data-testid="export-filename-input"
                        value={filename}
                        onChange={(e) => setFilename(e.target.value)}
                        className="w-56 rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs"
                      />
                    </div>

                    {((isVisualNativeDoc &&
                      (docFormat === "pdf" || docFormat === "png")) ||
                      (!isVisualNativeDoc &&
                        (legacyFormat === "pdf" ||
                          legacyFormat === "png" ||
                          legacyFormat === "jpeg"))) && (
                      <div>
                        <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                          PAGE RANGE (OPTIONAL)
                        </label>
                        <input
                          type="text"
                          data-testid="export-page-range-input"
                          value={pageRange}
                          onChange={(e) => setPageRange(e.target.value)}
                          placeholder={`e.g. 1-${Math.max(1, visualMeta.pageCount)}`}
                          className="w-32 rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs"
                        />
                      </div>
                    )}

                    {((isVisualNativeDoc && docFormat === "png") ||
                      (!isVisualNativeDoc &&
                        (legacyFormat === "png" || legacyFormat === "jpeg"))) && (
                      <div>
                        <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                          IMAGE DPI
                        </label>
                        <select
                          aria-label="Image DPI"
                          data-testid="export-image-dpi-select"
                          value={imageDpi}
                          onChange={(e) =>
                            setImageDpi(Number(e.target.value) as 96 | 150 | 200)
                          }
                          className="rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs"
                        >
                          <option value={96}>96 DPI (Standard)</option>
                          <option value={150}>150 DPI (High)</option>
                          <option value={200}>200 DPI (Print)</option>
                        </select>
                      </div>
                    )}

                    {selectedDoc.editorType === "pdf" &&
                      legacyFormat === "pdf" && (
                        <label className="flex items-center gap-1.5 font-ui text-xs pb-1.5">
                          <input
                            type="checkbox"
                            checked={flattenAnnotations}
                            onChange={(e) =>
                              setFlattenAnnotations(e.target.checked)
                            }
                          />
                          Flatten Form Fields
                        </label>
                      )}
                  </div>

                  <button
                    type="button"
                    data-testid="export-document-btn"
                    disabled={exporting || loading}
                    onClick={handleExportDocument}
                    className="br-btn br-btn-haldi px-5 py-2.5 text-xs disabled:opacity-50"
                  >
                    {exporting ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Download size={14} />
                    )}
                    <span>
                      {exporting
                        ? "Generating Export..."
                        : `Export ${(isVisualNativeDoc ? docFormat : legacyFormat).toUpperCase()}`}
                    </span>
                  </button>
                </div>

                {docExports.length > 0 && !isVisualNativeDoc && (
                  <div className="pt-2">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/65 mb-2">
                      PERSISTED EXPORT HISTORY ({docExports.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {docExports.map((exp) => (
                        <button
                          key={exp.id}
                          type="button"
                          onClick={() =>
                            void downloadAuthorizedExport(exp.id, exp.filename)
                          }
                          className="inline-flex items-center gap-1.5 rounded border border-ink bg-cream-2 px-3 py-1.5 font-mono text-[10px] font-bold hover:bg-haldi"
                        >
                          <Download size={11} />
                          <span>{exp.filename}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </>
          ) : (
            !loading && (
              <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-8 text-center">
                <p className="font-display text-2xl uppercase text-ink">
                  No documents in this project yet
                </p>
                <Link
                  to={
                    selectedProjectId
                      ? `/app/projects/${selectedProjectId}/documents`
                      : "/app/documents"
                  }
                  className="br-btn br-btn-haldi mt-4 inline-flex px-4 py-2 text-xs"
                >
                  Open Document Studio
                </Link>
              </div>
            )
          )}
        </div>
      )}

      {/* MODE 2: PROJECT DATA EXPORT */}
      {modeTab === "data" && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="font-display text-2xl uppercase text-ink">
              1. CHOOSE STRUCTURED DATA FORMAT
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {DATA_FORMAT_CARDS.map((card) => {
                const active = dataFormat === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    data-testid={`data-format-card-${card.id}`}
                    onClick={() => setDataFormat(card.id)}
                    className={`flex flex-col justify-between rounded-lg border-2 border-ink p-4 text-left transition-all ${
                      active
                        ? "bg-haldi shadow-card -translate-y-0.5"
                        : "bg-white hover:bg-cream-2"
                    }`}
                  >
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink bg-white">
                          {card.icon}
                        </span>
                        <span className="rounded border border-ink/40 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold">
                          {card.extension}
                        </span>
                      </div>
                      <h3 className="font-display text-lg uppercase text-ink">
                        {card.name}
                      </h3>
                      <p className="mt-1 font-ui text-[11px] leading-snug text-ink/80">
                        {card.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-lg border-2 border-ink bg-white p-5 shadow-card space-y-4">
            <h2 className="font-display text-2xl uppercase text-ink">
              2. CONFIGURE {dataFormat.toUpperCase()} EXPORT
            </h2>

            {dataFormat === "xlsx" && (
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-ink/70 mb-2">
                  INCLUDE WORKSHEETS
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {WORKSHEET_OPTIONS.map((w) => (
                    <label
                      key={w.key}
                      className="flex items-center gap-2 rounded border border-ink/25 bg-cream-2 px-3 py-2 font-ui text-xs font-semibold cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedWorksheets.includes(w.key)}
                        onChange={() => toggleWorksheet(w.key)}
                      />
                      <span>{w.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {dataFormat === "csv" && (
              <div>
                <p className="font-mono text-[10px] font-bold uppercase text-ink/70 mb-2">
                  INCLUDE CSV COLLECTIONS (MULTI-SELECT CREATES ZIP)
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {CSV_COLLECTION_OPTIONS.map((c) => (
                    <label
                      key={c.key}
                      className="flex items-center gap-2 rounded border border-ink/25 bg-cream-2 px-3 py-2 font-ui text-xs font-semibold cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedCsvCollections.includes(c.key)}
                        onChange={() => toggleCsvCollection(c.key)}
                      />
                      <span>{c.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-ink/25 bg-cream-2 p-4">
              <div>
                <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                  FILE NAME
                </label>
                <input
                  type="text"
                  data-testid="export-data-filename-input"
                  value={dataFilename}
                  onChange={(e) => setDataFilename(e.target.value)}
                  className="w-60 rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs"
                />
              </div>

              <button
                type="button"
                data-testid="export-data-btn"
                disabled={
                  exporting ||
                  !selectedProjectId ||
                  (dataFormat === "xlsx" && selectedWorksheets.length === 0) ||
                  (dataFormat === "csv" && selectedCsvCollections.length === 0)
                }
                onClick={handleExportProjectData}
                className="br-btn br-btn-haldi px-5 py-2.5 text-xs disabled:opacity-50"
              >
                {exporting ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Download size={14} />
                )}
                <span>
                  {exporting
                    ? "Generating..."
                    : `Export Project ${dataFormat.toUpperCase()}`}
                </span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* MODE 3: ZIP BUNDLE */}
      {modeTab === "bundle" && (
        <section className="rounded-lg border-2 border-ink bg-white p-5 shadow-card space-y-5">
          <div>
            <h2 className="font-display text-2xl uppercase text-ink">
              MULTI-FORMAT ZIP EXPORT BUNDLE
            </h2>
            <p className="font-ui text-xs text-ink/75">
              Combine document exports and structured project data into one ZIP
              archive with a concise export manifest.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-lg border border-ink/25 bg-cream-2 p-4 space-y-2">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/75">
                DOCUMENT EXPORTS ({selectedDoc ? selectedDoc.title : "None selected"})
              </p>
              {selectedDoc && isVisualNativeDoc ? (
                <div className="grid grid-cols-2 gap-2">
                  {DOC_FORMAT_CARDS.map((card) => (
                    <label
                      key={card.id}
                      className="flex items-center gap-2 rounded border border-ink/25 bg-white px-2.5 py-1.5 font-ui text-xs font-semibold cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={bundleDocFormats.includes(card.id)}
                        onChange={() => toggleBundleDocFormat(card.id)}
                      />
                      <span>{card.name}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="font-ui text-xs text-ink/65">
                  Select a visual BriefReady document in Document Export to include
                  document formats.
                </p>
              )}
            </div>

            <div className="rounded-lg border border-ink/25 bg-cream-2 p-4 space-y-2">
              <p className="font-mono text-[10px] font-bold uppercase text-ink/75">
                PROJECT DATA EXPORTS
              </p>
              <div className="grid grid-cols-1 gap-2">
                {DATA_FORMAT_CARDS.map((card) => (
                  <label
                    key={card.id}
                    className="flex items-center gap-2 rounded border border-ink/25 bg-white px-2.5 py-1.5 font-ui text-xs font-semibold cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={bundleDataFormats.includes(card.id)}
                      onChange={() => toggleBundleDataFormat(card.id)}
                    />
                    <span>{card.name}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-ink/25 bg-cream-2 p-4">
            <div>
              <label className="block font-mono text-[10px] font-bold uppercase text-ink/65 mb-1">
                ARCHIVE NAME (.ZIP)
              </label>
              <input
                type="text"
                data-testid="export-bundle-filename-input"
                value={bundleFilename}
                onChange={(e) => setBundleFilename(e.target.value)}
                className="w-60 rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs"
              />
            </div>

            <button
              type="button"
              data-testid="export-bundle-btn"
              disabled={
                exporting ||
                !selectedProjectId ||
                ((!selectedDoc || !isVisualNativeDoc || bundleDocFormats.length === 0) &&
                  bundleDataFormats.length === 0)
              }
              onClick={handleExportBundle}
              className="br-btn br-btn-haldi px-5 py-2.5 text-xs disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Archive size={14} />
              )}
              <span>
                {exporting ? "Building ZIP..." : "Generate & Download ZIP Bundle"}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* Session Export Downloads */}
      {recentResults.length > 0 && (
        <section className="mt-6 rounded-lg border-2 border-ink bg-white p-4 shadow-sticker">
          <p className="mb-2 font-mono text-[10px] font-bold uppercase text-ink/70">
            RECENT EXPORTS THIS SESSION ({recentResults.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {recentResults.map((r) => (
              <button
                key={r.assetId}
                type="button"
                onClick={() => void downloadExportCentreAsset(r.assetId, r.filename)}
                className="inline-flex items-center gap-1.5 rounded border border-ink bg-cream-2 px-3 py-1.5 font-mono text-[10px] font-bold hover:bg-haldi"
              >
                <Download size={11} />
                <span>{r.filename}</span>
                <span className="text-ink/55">
                  ({Math.max(1, Math.round(r.byteSize / 1024))} KB)
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {legacyBrief && (
        <section className="mt-6 rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-sticker">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-xl uppercase text-ink">
                LEGACY BRIEF STUDIO EXPORT (v{legacyBrief.current_version_number})
              </h3>
              <p className="font-ui text-xs text-ink/75">
                Quick export for the project&apos;s 13-section Brief Studio draft.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(["pdf", "docx", "md", "txt"] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  disabled={exporting}
                  onClick={() => handleLegacyBriefExport(fmt)}
                  className="br-btn br-btn-ghost px-3 py-1.5 text-xs"
                >
                  <Download size={12} /> {fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          {legacyExports.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {legacyExports.slice(0, 6).map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => {
                    void downloadBriefExportApi(
                      selectedProjectId,
                      e.id,
                      e.filename
                    ).catch((err) =>
                      setError(
                        err instanceof Error
                          ? err.message
                          : "Export download failed."
                      )
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded border border-ink bg-white px-2.5 py-1 font-mono text-[10px] hover:bg-haldi"
                >
                  <FileText size={11} /> {e.filename}
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </AppShell>
  );
};
