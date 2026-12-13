import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  PDFViewer,
  type DocumentManagerPlugin,
  type ExportPlugin,
  type PluginRegistry,
  type ScrollPlugin,
  type ZoomPlugin,
} from "@embedpdf/react-pdf-viewer";
import { PDFDocument, degrees } from "pdf-lib";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  Download,
  EyeOff,
  FilePlus2,
  FileUp,
  GitBranch,
  Image as ImageIcon,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  RotateCw,
  Save,
  Scissors,
  Shield,
  Sparkles,
  Trash2,
  Type,
} from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { VisualDocumentStudioView } from "@/components/documents/VisualDocumentStudioView";
import { ExportDialog } from "@/components/documents/ExportDialog";
import { useProjects } from "@/context/ProjectContext";
import type { RealProject, SourceDocument } from "@/data/appTypes";
import { getProject, listProjectSources } from "@/lib/api";
import {
  deleteDocumentApi,
  editPdfImageApi,
  editPdfTextApi,
  extractPdfPagesApi,
  fetchAuthorizedBinary,
  getDocumentApi,
  getPdfCapabilitiesApi,
  importPdfToProjectApi,
  inspectPdfObjectsApi,
  listProjectDocumentsApi,
  reconstructPdfDocumentApi,
  saveAsNewPdfApi,
  savePdfBytesApi,
  splitPdfApi,
  type DocumentDto,
  type PdfCapabilitiesDto,
  type PdfImageObjectDto,
  type PdfPageInspectionDto,
  type PdfTextObjectDto,
} from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

type PdfLifecycleState =
  | "idle"
  | "loading_engine"
  | "fetching_document"
  | "opening_document"
  | "ready"
  | "password_required"
  | "error";

type PdfDrawerTab = "pages" | "text" | "images" | "redact" | "security" | "ai";

export const PdfEditorPage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { activeProject, setActiveProjectDirect } = useProjects();

  const [project, setProject] = useState<RealProject | null>(activeProject);
  const [pdfDocs, setPdfDocs] = useState<DocumentDto[]>([]);
  const [visualDocs, setVisualDocs] = useState<DocumentDto[]>([]);
  const [pdfSources, setPdfSources] = useState<SourceDocument[]>([]);
  const [activeDoc, setActiveDoc] = useState<DocumentDto | null>(null);
  const [capabilities, setCapabilities] = useState<PdfCapabilitiesDto | null>(null);

  const [lifecycle, setLifecycle] = useState<PdfLifecycleState>("idle");
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [selectedPageIdx, setSelectedPageIdx] = useState<number>(0);
  const [pdfMeta, setPdfMeta] = useState<{
    title?: string;
    author?: string;
    producer?: string;
  }>({});

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<PdfDrawerTab>("pages");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [retryCounter, setRetryCounter] = useState(0);

  const [reconstructInstruction, setReconstructInstruction] = useState("");
  const [reconstructing, setReconstructing] = useState(false);

  // PDF Object Inspection & Text/Image Editing state
  const [pageObjects, setPageObjects] = useState<PdfPageInspectionDto | null>(null);
  const [inspectingObjects, setInspectingObjects] = useState(false);
  const [selectedTextObj, setSelectedTextObj] = useState<PdfTextObjectDto | null>(null);
  const [editTextValue, setEditTextValue] = useState("");
  const [editTextSize, setEditTextSize] = useState(11);
  const [editTextColor, setEditTextColor] = useState("#000000");
  const [editTextFont, setEditTextFont] = useState("Helvetica");
  const [newTextX, setNewTextX] = useState(72);
  const [newTextY, setNewTextY] = useState(120);
  const [selectedImageObj, setSelectedImageObj] = useState<PdfImageObjectDto | null>(null);
  const [imgBox, setImgBox] = useState<[number, number, number, number]>([72, 120, 272, 260]);
  const [imgRotate, setImgRotate] = useState(0);
  const [extractRangeInput, setExtractRangeInput] = useState("1");
  const [applyingObjectEdit, setApplyingObjectEdit] = useState(false);

  const registryRef = useRef<PluginRegistry | null>(null);
  const currentPdfBufferRef = useRef<ArrayBuffer | null>(null);
  const activeRequestIdRef = useRef<number>(0);

  const openBufferInEngine = useCallback(
    async (
      registry: PluginRegistry,
      buffer: ArrayBuffer,
      name: string,
      requestId: number
    ) => {
      if (activeRequestIdRef.current !== requestId) return;
      setLifecycle("opening_document");
      const docMgr = registry
        .getPlugin<DocumentManagerPlugin>("document-manager")
        ?.provides();
      if (!docMgr) {
        setLifecycle("error");
        setLifecycleError("PDF document manager plugin failed to initialize.");
        return;
      }

      try {
        await docMgr.closeAllDocuments().toPromise();
      } catch {
        // ignore if none open
      }

      const task = docMgr.openDocumentBuffer({
        buffer: buffer.slice(0),
        name,
      });

      const res = await task.toPromise();
      if (activeRequestIdRef.current !== requestId) return;

      const active = docMgr.getActiveDocument();
      const count = active?.pageCount ?? (res as { pageCount?: number })?.pageCount ?? null;
      setPageCount(count);
      setCurrentPage(1);
      setSelectedPageIdx(0);
      registry.getPlugin<ZoomPlugin>("zoom")?.provides()?.requestZoom(1);
      setLifecycle("ready");

      try {
        const parsed = await PDFDocument.load(buffer.slice(0), {
          ignoreEncryption: true,
        });
        if (activeRequestIdRef.current !== requestId) return;
        setPdfMeta({
          title: parsed.getTitle(),
          author: parsed.getAuthor(),
          producer: parsed.getProducer(),
        });
        if (!count) {
          setPageCount(parsed.getPageCount());
        }
      } catch {
        // ignore metadata extraction errors
      }
    },
    []
  );

  const editorProjectId = id?.startsWith("doc_") ? undefined : id || activeProject?.id;

  useEffect(() => {
    const reqId = ++activeRequestIdRef.current;
    const abortCtrl = new AbortController();

    const load = async () => {
      setLifecycleError(null);
      setNotice(null);

      if (!id || !id.startsWith("doc_")) {
        setActiveDoc(null);
        setLifecycle("idle");
        setPageCount(null);
        const pid = editorProjectId;
        if (pid) {
          try {
            const [proj, docs, srcs] = await Promise.all([
              getProject(pid),
              listProjectDocumentsApi(pid),
              listProjectSources(pid),
            ]);
            if (activeRequestIdRef.current !== reqId) return;
            setProject(proj);
            setActiveProjectDirect(proj);
            setPdfDocs(docs.filter((d) => d.editorType === "pdf"));
            setVisualDocs(
              docs.filter(
                (d) =>
                  d.draft?.nativeJson?.format === "briefready_visual_document"
              )
            );
            setPdfSources(
              srcs.filter(
                (s) =>
                  s.mime_type?.includes("pdf") ||
                  (s.original_filename || s.source_label)
                    .toLowerCase()
                    .endsWith(".pdf")
              )
            );
          } catch (err) {
            if (activeRequestIdRef.current !== reqId) return;
            setLifecycleError(
              err instanceof Error ? err.message : "Failed to load project PDFs."
            );
          }
        }
        return;
      }

      setActiveDoc(null);
      setLifecycle("fetching_document");
      setPageCount(null);
      setDirty(false);

      const timeoutId = window.setTimeout(() => {
        if (activeRequestIdRef.current === reqId) {
          setLifecycle((cur) => {
            if (cur === "ready" || cur === "error") return cur;
            setLifecycleError(
              "PDF initialization timed out after 20 seconds. Click Retry to reload."
            );
            return "error";
          });
        }
      }, 20_000);

      try {
        const doc = await getDocumentApi(id, abortCtrl.signal);
        if (activeRequestIdRef.current !== reqId) return;

        if (doc.draft?.nativeJson?.format === "briefready_visual_document") {
          setActiveDoc(doc);
          setLifecycle("ready");
          const proj = await getProject(doc.projectId).catch(() => null);
          if (activeRequestIdRef.current !== reqId) return;
          if (proj) {
            setProject(proj);
            setActiveProjectDirect(proj);
          }
          return;
        }

        if (doc.editorType === "native") {
          navigate(`/app/documents/${doc.id}`, { replace: true });
          return;
        }

        setActiveDoc(doc);

        const [proj, caps, docs, srcs, bin] = await Promise.all([
          getProject(doc.projectId),
          getPdfCapabilitiesApi(doc.id),
          listProjectDocumentsApi(doc.projectId),
          listProjectSources(doc.projectId),
          fetchAuthorizedBinary(`/api/documents/${doc.id}/pdf`, {
            signal: abortCtrl.signal,
            expectPdf: true,
          }),
        ]);
        if (activeRequestIdRef.current !== reqId) return;

        setProject(proj);
        setActiveProjectDirect(proj);
        setCapabilities(caps);
        setPdfDocs(docs.filter((d) => d.editorType === "pdf"));
        setPdfSources(
          srcs.filter(
            (s) =>
              s.mime_type?.includes("pdf") ||
              (s.original_filename || s.source_label)
                .toLowerCase()
                .endsWith(".pdf")
          )
        );

        currentPdfBufferRef.current = bin.buffer;
        if (registryRef.current) {
          await openBufferInEngine(
            registryRef.current,
            bin.buffer,
            doc.title,
            reqId
          );
        } else {
          setLifecycle("loading_engine");
        }
      } catch (err) {
        if (abortCtrl.signal.aborted || activeRequestIdRef.current !== reqId) {
          return;
        }
        const msg =
          err instanceof Error ? err.message : "Unable to retrieve this document.";
        if (/password|encrypted/i.test(msg)) {
          setLifecycle("password_required");
        } else {
          setLifecycle("error");
        }
        setLifecycleError(msg);
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    void load();
    return () => {
      abortCtrl.abort();
    };
  }, [
    id,
    retryCounter,
    editorProjectId,
    openBufferInEngine,
    setActiveProjectDirect,
  ]);

  const handleEngineReady = useCallback(
    (registry: PluginRegistry) => {
      registryRef.current = registry;

      const scrollMgr = registry.getPlugin<ScrollPlugin>("scroll")?.provides();
      scrollMgr?.onPageChange((ev) => {
        setCurrentPage(ev.pageNumber);
        setSelectedPageIdx(Math.max(0, ev.pageNumber - 1));
      });

      const docMgr = registry
        .getPlugin<DocumentManagerPlugin>("document-manager")
        ?.provides();
      docMgr?.onDocumentError((ev) => {
        setLifecycle("error");
        setLifecycleError(
          ev.message || "PDF engine failed to open this document."
        );
      });

      if (currentPdfBufferRef.current && activeDoc) {
        void openBufferInEngine(
          registry,
          currentPdfBufferRef.current,
          activeDoc.title,
          activeRequestIdRef.current
        );
      }
    },
    [activeDoc, openBufferInEngine]
  );

  const exportCurrentEngineBytes = useCallback(async (): Promise<ArrayBuffer> => {
    const registry = registryRef.current;
    if (registry) {
      const exp = registry.getPlugin<ExportPlugin>("export")?.provides();
      if (exp) {
        const buf = await exp.saveAsCopy().toPromise();
        if (buf && buf.byteLength > 0) {
          return buf;
        }
      }
    }
    if (currentPdfBufferRef.current) {
      return currentPdfBufferRef.current;
    }
    throw new Error("No loaded PDF bytes available to save.");
  }, []);

  const handleUploadPdf = async (file: File) => {
    const pid =
      project?.id ||
      (id && !id.startsWith("doc_") ? id : undefined) ||
      activeProject?.id;
    if (!pid) {
      setLifecycleError("Select or create a project first before uploading a PDF.");
      return;
    }
    setLifecycleError(null);
    try {
      const created = await importPdfToProjectApi(pid, file);
      navigate(`/app/pdf-editor/${created.id}`);
    } catch (err) {
      setLifecycleError(err instanceof Error ? err.message : "PDF upload failed.");
    }
  };

  const applyPdfLibMutation = async (
    mutator: (doc: PDFDocument) => Promise<void> | void,
    message: string
  ) => {
    if (lifecycle !== "ready" || !activeDoc) return;
    setLifecycleError(null);
    try {
      const latestBytes = await exportCurrentEngineBytes();
      const pdfDoc = await PDFDocument.load(latestBytes);
      await mutator(pdfDoc);
      const nextUint8 = await pdfDoc.save();
      const nextBuffer = nextUint8.slice().buffer;
      currentPdfBufferRef.current = nextBuffer;
      if (registryRef.current) {
        await openBufferInEngine(
          registryRef.current,
          nextBuffer,
          activeDoc.title,
          activeRequestIdRef.current
        );
      }
      setDirty(true);
      setNotice(message);
    } catch (err) {
      setLifecycleError(
        err instanceof Error ? err.message : "PDF page operation failed."
      );
    }
  };

  const handleSave = async () => {
    if (!activeDoc || lifecycle !== "ready") return;
    setSaving(true);
    setLifecycleError(null);
    try {
      const buf = await exportCurrentEngineBytes();
      currentPdfBufferRef.current = buf;
      const blob = new Blob([buf], { type: "application/pdf" });
      const updated = await savePdfBytesApi(
        activeDoc.id,
        blob,
        `${activeDoc.title}.pdf`,
        notice || "Edited PDF document"
      );
      setActiveDoc(updated);
      setDirty(false);
      setNotice(
        `Saved immutable PDF v${updated.currentVersion?.versionNumber ?? 1}.`
      );
    } catch (err) {
      setLifecycleError(err instanceof Error ? err.message : "Failed to save PDF.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAsNew = async () => {
    if (!activeDoc || lifecycle !== "ready") return;
    const nextTitle = window.prompt(
      "New PDF document title:",
      `${activeDoc.title} (Copy)`
    );
    if (!nextTitle || !nextTitle.trim()) return;
    setSaving(true);
    try {
      const buf = await exportCurrentEngineBytes();
      const blob = new Blob([buf], { type: "application/pdf" });
      const created = await saveAsNewPdfApi(
        activeDoc.id,
        blob,
        nextTitle.trim()
      );
      navigate(`/app/pdf-editor/${created.id}`);
    } catch (err) {
      setLifecycleError(err instanceof Error ? err.message : "Save As failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleReconstruct = async () => {
    if (!activeDoc || reconstructing) return;
    setReconstructing(true);
    setLifecycleError(null);
    try {
      const res = await reconstructPdfDocumentApi(
        activeDoc.id,
        reconstructInstruction.trim() || undefined
      );
      navigate(`/app/documents/${res.document.id}`);
    } catch (err) {
      setLifecycleError(
        err instanceof Error ? err.message : "PDF reconstruction failed."
      );
    } finally {
      setReconstructing(false);
    }
  };

  const isReady = lifecycle === "ready" && (pageCount ?? 0) > 0;

  const refreshPageObjects = useCallback(
    async (docId: string, pageIdx: number) => {
      setInspectingObjects(true);
      try {
        const res = await inspectPdfObjectsApi(docId, pageIdx);
        setPageObjects(res);
      } catch (err) {
        setLifecycleError(
          err instanceof Error ? err.message : "Failed to inspect PDF page objects."
        );
      } finally {
        setInspectingObjects(false);
      }
    },
    []
  );

  useEffect(() => {
    if (
      activeDoc &&
      isReady &&
      drawerOpen &&
      (drawerTab === "text" || drawerTab === "images")
    ) {
      void refreshPageObjects(activeDoc.id, selectedPageIdx);
    }
  }, [activeDoc, isReady, drawerOpen, drawerTab, selectedPageIdx, refreshPageObjects]);

  const reloadDocFromServer = useCallback(
    async (updatedDoc: DocumentDto, message: string) => {
      setActiveDoc(updatedDoc);
      const bin = await fetchAuthorizedBinary(`/api/documents/${updatedDoc.id}/pdf`, {
        expectPdf: true,
      });
      currentPdfBufferRef.current = bin.buffer;
      if (registryRef.current) {
        await openBufferInEngine(
          registryRef.current,
          bin.buffer,
          updatedDoc.title,
          activeRequestIdRef.current
        );
      }
      setDirty(false);
      setNotice(message);
      await refreshPageObjects(updatedDoc.id, selectedPageIdx);
    },
    [openBufferInEngine, refreshPageObjects, selectedPageIdx]
  );

  const ensureLatestBytesSavedBeforeObjectEdit = async () => {
    if (!activeDoc || !dirty) return;
    const buf = await exportCurrentEngineBytes();
    const blob = new Blob([buf], { type: "application/pdf" });
    await savePdfBytesApi(
      activeDoc.id,
      blob,
      `${activeDoc.title}.pdf`,
      "Flushed pending PDF changes"
    );
    setDirty(false);
  };

  const handleApplyTextEdit = async (action: "replace" | "delete" | "add") => {
    if (!activeDoc || applyingObjectEdit) return;
    if (action !== "add" && !selectedTextObj) return;
    setApplyingObjectEdit(true);
    setLifecycleError(null);
    try {
      await ensureLatestBytesSavedBeforeObjectEdit();
      const bbox: [number, number, number, number] =
        action === "add"
          ? [newTextX, newTextY, newTextX + 260, newTextY + editTextSize * 2]
          : selectedTextObj!.bbox;
      const res = await editPdfTextApi(activeDoc.id, {
        pageIndex: selectedPageIdx,
        action,
        bbox,
        newText: editTextValue,
        fontSize: editTextSize,
        colorHex: editTextColor,
        fontName: editTextFont,
      });
      setSelectedTextObj(null);
      await reloadDocFromServer(
        res.document,
        action === "delete"
          ? `Deleted text on page ${selectedPageIdx + 1}.${res.fontSubstituted ? ` (Font mapped to ${res.appliedFont})` : ""}`
          : `${action === "add" ? "Added" : "Updated"} text on page ${selectedPageIdx + 1}.${res.fontSubstituted ? ` (Font mapped to ${res.appliedFont})` : ""}`
      );
    } catch (err) {
      setLifecycleError(err instanceof Error ? err.message : "PDF text edit failed.");
    } finally {
      setApplyingObjectEdit(false);
    }
  };

  const handleApplyImageEdit = async (
    action: "delete" | "replace" | "move_resize" | "add",
    file?: File
  ) => {
    if (!activeDoc || applyingObjectEdit) return;
    if (action !== "add" && !selectedImageObj) return;
    setApplyingObjectEdit(true);
    setLifecycleError(null);
    try {
      await ensureLatestBytesSavedBeforeObjectEdit();
      const updated = await editPdfImageApi(activeDoc.id, {
        pageIndex: selectedPageIdx,
        action,
        xref: selectedImageObj?.xref,
        oldBbox: selectedImageObj?.bbox,
        newBbox: imgBox,
        rotate: imgRotate,
        imageFile: file,
      });
      setSelectedImageObj(null);
      await reloadDocFromServer(
        updated,
        `Applied image ${action.replace("_", "/")} on page ${selectedPageIdx + 1}.`
      );
    } catch (err) {
      setLifecycleError(err instanceof Error ? err.message : "PDF image edit failed.");
    } finally {
      setApplyingObjectEdit(false);
    }
  };

  const handleMovePage = async (direction: -1 | 1) => {
    const targetIdx = selectedPageIdx + direction;
    if (!pageCount || targetIdx < 0 || targetIdx >= pageCount) return;
    await applyPdfLibMutation(async (doc) => {
      const indices = doc.getPageIndices();
      const [moved] = indices.splice(selectedPageIdx, 1);
      indices.splice(targetIdx, 0, moved);
      const out = await PDFDocument.create();
      const copied = await out.copyPages(doc, indices);
      copied.forEach((p) => out.addPage(p));
      // Replace pages in place
      while (doc.getPageCount() > 0) doc.removePage(0);
      const finalPages = await doc.copyPages(out, out.getPageIndices());
      finalPages.forEach((p) => doc.addPage(p));
    }, `Moved page ${selectedPageIdx + 1} to position ${targetIdx + 1}.`);
    setSelectedPageIdx(targetIdx);
  };

  const handleExtractPages = async () => {
    if (!activeDoc || !pageCount) return;
    const indices = extractRangeInput
      .split(",")
      .map((s) => Number(s.trim()) - 1)
      .filter((n) => Number.isInteger(n) && n >= 0 && n < pageCount);
    const unique = Array.from(new Set(indices));
    if (unique.length === 0) {
      setLifecycleError(`Enter 1-based page numbers between 1 and ${pageCount}.`);
      return;
    }
    try {
      await ensureLatestBytesSavedBeforeObjectEdit();
      const extracted = await extractPdfPagesApi(activeDoc.id, unique);
      setPdfDocs((prev) => [extracted, ...prev]);
      setNotice(`Extracted ${unique.length} page(s) into "${extracted.title}".`);
    } catch (err) {
      setLifecycleError(err instanceof Error ? err.message : "Page extraction failed.");
    }
  };

  const handleSplitPdf = async () => {
    if (!activeDoc || !pageCount || pageCount < 2) return;
    const splitAfter = Math.min(Math.max(1, selectedPageIdx + 1), pageCount - 1);
    try {
      await ensureLatestBytesSavedBeforeObjectEdit();
      const parts = await splitPdfApi(activeDoc.id, splitAfter);
      setPdfDocs((prev) => [...parts, ...prev]);
      setNotice(`Split PDF into "${parts[0].title}" and "${parts[1].title}".`);
    } catch (err) {
      setLifecycleError(err instanceof Error ? err.message : "PDF split failed.");
    }
  };

  return (
    <AppShell
      activeSection="pdf-editor"
      project={project}
      pageTitle="ADVANCED PDF EDITOR"
      pageDescription="View, annotate, fill forms, sign visually, organize pages, and persist versioned PDFs."
      breadcrumbLabel={activeDoc ? activeDoc.title : "PDF Editor"}
      hidePageHeader={Boolean(activeDoc)}
      primaryAction={
        !activeDoc ? (
          <label className="br-btn br-btn-haldi cursor-pointer px-4 py-2 text-xs">
            <FileUp size={14} />
            <span>Upload PDF</span>
            <input
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadPdf(f);
              }}
            />
          </label>
        ) : undefined
      }
    >
      {lifecycleError && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-[#FFD9C2] p-3 font-ui text-xs font-bold text-ink"
        >
          <span>{lifecycleError}</span>
          {activeDoc && (
            <button
              type="button"
              onClick={() => setRetryCounter((c) => c + 1)}
              className="br-btn br-btn-haldi px-3 py-1 text-[11px]"
            >
              <RefreshCw size={12} /> Retry
            </button>
          )}
        </div>
      )}

      {notice && (
        <div className="mb-3 rounded-lg border-2 border-ink bg-[#D7F7E3] p-2.5 font-ui text-xs font-semibold text-ink">
          {notice}
        </div>
      )}

      {!activeDoc && lifecycle === "idle" ? (
        <div className="space-y-6">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f && f.name.toLowerCase().endsWith(".pdf")) {
                void handleUploadPdf(f);
              }
            }}
            className="rounded-lg border-2 border-dashed border-ink/45 bg-cream-2 p-10 text-center shadow-sticker"
          >
            <FileUp size={36} className="mx-auto text-ink/70" />
            <h2 className="mt-3 font-display text-3xl uppercase text-ink">
              Drop a PDF here or open a project PDF
            </h2>
            <p className="mx-auto mt-1.5 max-w-md font-ui text-xs text-ink/75">
              Original client evidence sources remain untouched; editing creates
              a versioned working PDF copy.
            </p>
          </div>

          {visualDocs.length > 0 && (
            <div>
              <h3 className="font-display text-2xl uppercase text-ink mb-2">
                BRIEFREADY VISUAL DOCUMENTS ({visualDocs.length})
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visualDocs.map((d) => {
                  const meta = (d.draft?.nativeJson ?? {}) as {
                    visualDesign?: { name?: string };
                    editablePages?: Array<{ pageIndex: number }>;
                  };
                  return (
                    <div
                      key={d.id}
                      className="flex flex-col justify-between rounded-lg border-2 border-ink bg-white p-4 text-left shadow-card hover:bg-haldi/15"
                    >
                      <button
                        type="button"
                        onClick={() => navigate(`/app/pdf-editor/${d.id}`)}
                        className="text-left"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p
                            title={d.title}
                            className="font-display text-xl uppercase text-ink truncate"
                          >
                            {d.title}
                          </p>
                          <span className="shrink-0 rounded border border-ink/30 bg-cream-2 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-ink">
                            Visual
                          </span>
                        </div>
                        <p className="font-mono text-[10px] text-ink/65 mt-1">
                          {meta.visualDesign?.name || "Visual Template"} ·{" "}
                          {meta.editablePages?.length ?? 1} pages · v
                          {d.currentVersion?.versionNumber ?? 1}
                        </p>
                      </button>
                      <div className="mt-3 flex justify-end border-t border-ink/10 pt-2">
                        <button
                          type="button"
                          data-testid={`pdf-lib-delete-${d.id}`}
                          onClick={() => {
                            if (!window.confirm(`Delete "${d.title}"?`)) return;
                            void deleteDocumentApi(d.id)
                              .then(() => setVisualDocs((prev) => prev.filter((item) => item.id !== d.id)))
                              .catch((err) => setNotice(err instanceof Error ? err.message : "Delete failed."));
                          }}
                          className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-ui text-[11px] font-semibold text-kesari hover:bg-[#FFD9C2]/60"
                        >
                          <Trash2 size={11} /> Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {pdfDocs.length > 0 && (
            <div>
              <h3 className="font-display text-2xl uppercase text-ink mb-2">
                PROJECT PDF DOCUMENTS ({pdfDocs.length})
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pdfDocs.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => navigate(`/app/pdf-editor/${d.id}`)}
                    className="rounded-lg border-2 border-ink bg-white p-4 text-left shadow-card hover:bg-haldi/30"
                  >
                    <p
                      title={d.title}
                      className="font-display text-xl uppercase text-ink truncate"
                    >
                      {d.title}
                    </p>
                    <p className="font-mono text-[10px] text-ink/65 mt-1">
                      v{d.currentVersion?.versionNumber ?? 1} · Updated{" "}
                      {new Date(d.updatedAt).toLocaleDateString()}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {pdfSources.length > 0 && (
            <div>
              <h3 className="font-display text-2xl uppercase text-ink mb-2">
                UPLOADED SOURCE PDFs ({pdfSources.length})
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pdfSources.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-lg border-2 border-ink bg-white p-3.5"
                  >
                    <p
                      title={s.original_filename || s.source_label}
                      className="font-ui text-xs font-bold text-ink truncate"
                    >
                      {s.original_filename || s.source_label}
                    </p>
                    <p className="font-mono text-[10px] text-ink/65 mt-1">
                      Original source · Preserved read-only
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : !activeDoc && lifecycle === "fetching_document" ? (
        <div className="flex min-h-[420px] items-center justify-center rounded-xl border-2 border-ink bg-cream-2">
          <div className="flex items-center gap-2 font-mono text-xs font-bold text-ink">
            <RefreshCw size={14} className="animate-spin" />
            <span>Loading document in Advanced Editor...</span>
          </div>
        </div>
      ) : !activeDoc && lifecycle === "error" ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-xl border-2 border-ink bg-cream-2 p-6 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            Unable to Open Document
          </p>
          <p className="max-w-md font-ui text-xs text-ink/75">
            {lifecycleError || "The requested document could not be loaded."}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate("/app/pdf-editor")}
              className="br-btn br-btn-ghost px-3.5 py-2 text-xs"
            >
              Back to Library
            </button>
            <button
              type="button"
              onClick={() => setRetryCounter((c) => c + 1)}
              className="br-btn br-btn-haldi px-3.5 py-2 text-xs"
            >
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        </div>
      ) : activeDoc?.draft?.nativeJson?.format === "briefready_visual_document" ? (
        <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden p-2 sm:p-3">
          <VisualDocumentStudioView
            document={activeDoc}
            onBack={() => navigate("/app/pdf-editor")}
          />
        </div>
      ) : (
        <div className="flex flex-1 min-h-0 min-w-0 flex-col gap-2 overflow-hidden bg-cream p-2">
          {/* Compact Document Header */}
          <div className="flex h-11 shrink-0 items-center justify-between gap-2 rounded-md border border-ink/20 bg-cream-2 px-3">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate("/app/pdf-editor")}
                title="Back to PDF library"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-ink bg-white hover:bg-haldi"
              >
                <ArrowLeft size={14} />
              </button>
              <span
                title={activeDoc?.title || ""}
                className="font-display text-lg uppercase text-ink truncate max-w-[280px] sm:max-w-[420px]"
              >
                {activeDoc?.title || "Loading..."}
              </span>
              <span className="shrink-0 rounded border border-ink bg-white px-2 py-0.5 font-mono text-[10px] font-bold">
                v{activeDoc?.currentVersion?.versionNumber ?? 1} ·{" "}
                {isReady
                  ? `Page ${currentPage} of ${pageCount}`
                  : "— page(s)"}
              </span>
              <span
                className={cn(
                  "shrink-0 rounded border border-ink px-2 py-0.5 font-mono text-[10px] font-bold uppercase",
                  dirty ? "bg-haldi" : "bg-neem"
                )}
              >
                {dirty ? "Unsaved changes" : "Saved"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!isReady || saving}
                onClick={handleSave}
                className="br-btn br-btn-haldi px-3 py-1.5 text-[11px] disabled:opacity-40"
              >
                <Save size={12} /> {saving ? "Saving..." : "Save PDF Version"}
              </button>
              <button
                type="button"
                disabled={!isReady || saving}
                onClick={handleSaveAsNew}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px] disabled:opacity-40"
              >
                Save As New
              </button>
              <button
                type="button"
                disabled={!isReady}
                onClick={() => setExportOpen(true)}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px] disabled:opacity-40"
              >
                <Download size={12} /> Export
              </button>
              {activeDoc && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/app/documents/${activeDoc.id}/versions`)
                  }
                  className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
                >
                  <GitBranch size={12} /> Versions
                </button>
              )}
              <button
                type="button"
                data-testid="pdf-edit-text-btn"
                disabled={!isReady}
                onClick={() => {
                  setDrawerTab("text");
                  setDrawerOpen(true);
                }}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px] disabled:opacity-40"
              >
                <Type size={12} /> Edit Text
              </button>
              <button
                type="button"
                data-testid="pdf-edit-images-btn"
                disabled={!isReady}
                onClick={() => {
                  setDrawerTab("images");
                  setDrawerOpen(true);
                }}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px] disabled:opacity-40"
              >
                <ImageIcon size={12} /> Edit Images
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                className="br-btn br-btn-ghost px-2.5 py-1.5 text-[11px]"
              >
                {drawerOpen ? (
                  <PanelRightClose size={13} />
                ) : activeDoc?.draft?.nativeJson?.format === "briefready_visual_document" ? (
        <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden p-2 sm:p-3">
          <VisualDocumentStudioView
            document={activeDoc}
            onBack={() => navigate("/app/pdf-editor")}
          />
        </div>
      ) : (
                  <PanelRightOpen size={13} />
                )}
                <span>Tools & AI</span>
              </button>
            </div>
          </div>

          {/* Main Editor Surface */}
          <div className="flex gap-3 min-h-0 min-w-0 h-[calc(100vh-230px)] min-h-[600px]">
            <div
              data-precision-surface="true"
              className="relative flex-1 min-w-0 min-h-0 overflow-hidden rounded-lg border-2 border-ink bg-[#E5E2DC] cursor-auto"
            >
              {lifecycle !== "ready" && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-cream/90 p-6 text-center">
                  <p className="font-display text-2xl uppercase text-ink">
                    {lifecycle === "fetching_document" &&
                      "Retrieving authenticated PDF..."}
                    {lifecycle === "loading_engine" &&
                      "Initializing PDFium engine..."}
                    {lifecycle === "opening_document" && "Opening PDF pages..."}
                    {lifecycle === "password_required" &&
                      "This document is password protected."}
                    {lifecycle === "error" && "Unable to open PDF"}
                  </p>
                  {lifecycleError && (
                    <p className="mt-1 max-w-md font-ui text-xs text-ink/75">
                      {lifecycleError}
                    </p>
                  )}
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
                  zoom: { defaultZoomLevel: 1 },
                }}
                style={{ width: "100%", height: "100%" }}
                onReady={handleEngineReady}
              />
            </div>

            {/* Collapsible Right Drawer (Closed by default so PDF viewer gets full space) */}
            {drawerOpen && (
              <aside className="w-[300px] shrink-0 rounded-lg border-2 border-ink bg-cream-2 p-3 flex flex-col gap-3 overflow-y-auto">
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ["pages", "Pages", Layers],
                      ["text", "Text", Type],
                      ["images", "Images", ImageIcon],
                      ["redact", "Redact", EyeOff],
                      ["security", "Info", Shield],
                      ["ai", "AI", Sparkles],
                    ] as const
                  ).map(([k, lbl, Icon]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setDrawerTab(k)}
                      className={cn(
                        "flex items-center justify-center gap-1 rounded border border-ink py-1.5 font-mono text-[10px] font-bold uppercase",
                        drawerTab === k ? "bg-haldi" : "bg-white"
                      )}
                    >
                      <Icon size={11} />
                      <span>{lbl}</span>
                    </button>
                  ))}
                </div>

                {drawerTab === "pages" && (
                  <div className="space-y-2.5">
                    <label className="block font-mono text-[10px] font-bold uppercase text-ink/70">
                      TARGET PAGE ({isReady ? `1 – ${pageCount}` : "—"})
                    </label>
                    <select
                      disabled={!isReady}
                      value={selectedPageIdx}
                      onChange={(e) =>
                        setSelectedPageIdx(Number(e.target.value))
                      }
                      className="w-full rounded border border-ink bg-white px-2.5 py-1.5 font-ui text-xs disabled:opacity-50"
                    >
                      {isReady &&
                        Array.from({ length: pageCount || 0 }, (_, i) => (
                          <option key={i} value={i}>
                            Page {i + 1}
                          </option>
                        ))}
                    </select>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={!isReady}
                        onClick={() =>
                          void applyPdfLibMutation((doc) => {
                            const page = doc.getPage(selectedPageIdx);
                            page.setRotation(
                              degrees((page.getRotation().angle + 90) % 360)
                            );
                          }, `Rotated page ${selectedPageIdx + 1} by 90°.`)
                        }
                        className="br-btn br-btn-ghost py-1.5 text-[11px] disabled:opacity-40"
                      >
                        <RotateCw size={12} /> Rotate 90°
                      </button>
                      <button
                        type="button"
                        disabled={!isReady}
                        onClick={() =>
                          void applyPdfLibMutation((doc) => {
                            doc.insertPage(selectedPageIdx + 1);
                          }, `Inserted blank page after page ${selectedPageIdx + 1}.`)
                        }
                        className="br-btn br-btn-ghost py-1.5 text-[11px] disabled:opacity-40"
                      >
                        <FilePlus2 size={12} /> + Blank Page
                      </button>
                      <button
                        type="button"
                        disabled={!isReady}
                        onClick={() =>
                          void applyPdfLibMutation(async (doc) => {
                            const [copied] = await doc.copyPages(doc, [
                              selectedPageIdx,
                            ]);
                            doc.insertPage(selectedPageIdx + 1, copied);
                          }, `Duplicated page ${selectedPageIdx + 1}.`)
                        }
                        className="br-btn br-btn-ghost py-1.5 text-[11px] disabled:opacity-40"
                      >
                        <Copy size={12} /> Duplicate
                      </button>
                      <button
                        type="button"
                        disabled={!isReady || (pageCount ?? 0) <= 1}
                        onClick={() => {
                          if (
                            !window.confirm(
                              `Delete page ${selectedPageIdx + 1}?`
                            )
                          )
                            return;
                          void applyPdfLibMutation((doc) => {
                            doc.removePage(selectedPageIdx);
                          }, `Deleted page ${selectedPageIdx + 1}.`);
                        }}
                        className="br-btn br-btn-ghost py-1.5 text-[11px] text-kesari disabled:opacity-40"
                      >
                        <Trash2 size={12} /> Delete
                      </button>
                      <button
                        type="button"
                        data-testid="pdf-move-page-up-btn"
                        disabled={!isReady || selectedPageIdx <= 0}
                        onClick={() => void handleMovePage(-1)}
                        className="br-btn br-btn-ghost py-1.5 text-[11px] disabled:opacity-40"
                      >
                        <ArrowUp size={12} /> Move Up
                      </button>
                      <button
                        type="button"
                        data-testid="pdf-move-page-down-btn"
                        disabled={!isReady || !pageCount || selectedPageIdx >= pageCount - 1}
                        onClick={() => void handleMovePage(1)}
                        className="br-btn br-btn-ghost py-1.5 text-[11px] disabled:opacity-40"
                      >
                        <ArrowDown size={12} /> Move Down
                      </button>
                    </div>
                    <div className="rounded border border-ink/25 bg-white p-2 space-y-1.5">
                      <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                        Extract / Split
                      </p>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={extractRangeInput}
                          onChange={(e) => setExtractRangeInput(e.target.value)}
                          placeholder="e.g. 1,3"
                          className="w-24 rounded border border-ink/30 px-2 py-1 font-mono text-[11px]"
                        />
                        <button
                          type="button"
                          data-testid="pdf-extract-pages-btn"
                          disabled={!isReady}
                          onClick={() => void handleExtractPages()}
                          className="br-btn br-btn-ghost flex-1 py-1 text-[11px] disabled:opacity-40"
                        >
                          Extract Pages
                        </button>
                      </div>
                      <button
                        type="button"
                        data-testid="pdf-split-btn"
                        disabled={!isReady || (pageCount ?? 0) < 2}
                        onClick={() => void handleSplitPdf()}
                        className="br-btn br-btn-ghost w-full py-1.5 text-[11px] disabled:opacity-40"
                      >
                        <Scissors size={12} /> Split After Page {Math.min(selectedPageIdx + 1, Math.max(1, (pageCount ?? 2) - 1))}
                      </button>
                    </div>
                    <label className="block rounded border border-dashed border-ink bg-white p-2 text-center font-ui text-xs cursor-pointer hover:bg-haldi/40">
                      Merge / Append another PDF...
                      <input
                        type="file"
                        accept=".pdf"
                        disabled={!isReady}
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const otherBytes = new Uint8Array(
                            await f.arrayBuffer()
                          );
                          await applyPdfLibMutation(async (doc) => {
                            const other = await PDFDocument.load(otherBytes);
                            const copied = await doc.copyPages(
                              other,
                              other.getPageIndices()
                            );
                            copied.forEach((p) => doc.addPage(p));
                          }, `Merged ${f.name} into current PDF.`);
                        }}
                      />
                    </label>
                  </div>
                )}

                {drawerTab === "text" && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold uppercase text-ink/70">
                        PAGE {selectedPageIdx + 1} TEXT ({pageObjects?.textObjects.length ?? 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => activeDoc && void refreshPageObjects(activeDoc.id, selectedPageIdx)}
                        className="rounded border border-ink/30 bg-white px-2 py-0.5 font-mono text-[10px] hover:bg-haldi"
                      >
                        {inspectingObjects ? "..." : "Refresh"}
                      </button>
                    </div>

                    <div className="max-h-40 overflow-y-auto space-y-1 rounded border border-ink/20 bg-white p-1.5">
                      {(pageObjects?.textObjects ?? []).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setSelectedTextObj(t);
                            setEditTextValue(t.text);
                            setEditTextSize(Math.round(t.size) || 11);
                            setEditTextColor(t.colorHex || "#000000");
                            setEditTextFont(t.font || "Helvetica");
                          }}
                          className={cn(
                            "block w-full truncate rounded px-2 py-1 text-left font-ui text-[11px] hover:bg-haldi/40",
                            selectedTextObj?.id === t.id && "bg-haldi font-bold"
                          )}
                        >
                          {t.text}
                        </button>
                      ))}
                      {(!pageObjects || pageObjects.textObjects.length === 0) && (
                        <p className="p-2 font-ui text-[11px] text-ink/60">
                          No selectable text lines detected on this page (may be scanned/image-only).
                        </p>
                      )}
                    </div>

                    <textarea
                      rows={3}
                      data-testid="pdf-text-edit-input"
                      value={editTextValue}
                      onChange={(e) => setEditTextValue(e.target.value)}
                      placeholder="Select a text line above or enter new text to add..."
                      className="w-full rounded border border-ink bg-white p-2 font-ui text-xs"
                    />

                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="number"
                        min={6}
                        max={72}
                        value={editTextSize}
                        onChange={(e) => setEditTextSize(Number(e.target.value) || 11)}
                        title="Font size (pt)"
                        className="rounded border border-ink/30 bg-white px-2 py-1 font-mono text-[11px]"
                      />
                      <select
                        value={editTextFont}
                        onChange={(e) => setEditTextFont(e.target.value)}
                        className="rounded border border-ink/30 bg-white px-1 py-1 font-ui text-[11px]"
                      >
                        <option value="Helvetica">Helvetica</option>
                        <option value="Times">Times</option>
                        <option value="Courier">Courier</option>
                      </select>
                      <input
                        type="color"
                        value={editTextColor}
                        onChange={(e) => setEditTextColor(e.target.value)}
                        title="Text color"
                        className="h-7 w-full rounded border border-ink/30 bg-white p-0.5 cursor-pointer"
                      />
                    </div>

                    {selectedTextObj ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          data-testid="pdf-apply-text-edit-btn"
                          disabled={applyingObjectEdit}
                          onClick={() => void handleApplyTextEdit("replace")}
                          className="br-btn br-btn-haldi py-1.5 text-[11px] disabled:opacity-40"
                        >
                          Replace Text
                        </button>
                        <button
                          type="button"
                          data-testid="pdf-delete-text-btn"
                          disabled={applyingObjectEdit}
                          onClick={() => void handleApplyTextEdit("delete")}
                          className="br-btn br-btn-ghost py-1.5 text-[11px] text-kesari disabled:opacity-40"
                        >
                          Delete Text
                        </button>
                      </div>
                    ) : activeDoc?.draft?.nativeJson?.format === "briefready_visual_document" ? (
        <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden p-2 sm:p-3">
          <VisualDocumentStudioView
            document={activeDoc}
            onBack={() => navigate("/app/pdf-editor")}
          />
        </div>
      ) : (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            value={newTextX}
                            onChange={(e) => setNewTextX(Number(e.target.value) || 72)}
                            placeholder="X (pt)"
                            className="rounded border border-ink/30 bg-white px-2 py-1 font-mono text-[11px]"
                          />
                          <input
                            type="number"
                            value={newTextY}
                            onChange={(e) => setNewTextY(Number(e.target.value) || 120)}
                            placeholder="Y (pt)"
                            className="rounded border border-ink/30 bg-white px-2 py-1 font-mono text-[11px]"
                          />
                        </div>
                        <button
                          type="button"
                          data-testid="pdf-add-text-btn"
                          disabled={applyingObjectEdit || !editTextValue.trim()}
                          onClick={() => void handleApplyTextEdit("add")}
                          className="br-btn br-btn-haldi w-full py-1.5 text-[11px] disabled:opacity-40"
                        >
                          Add Text at ({newTextX}, {newTextY})
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {drawerTab === "images" && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-bold uppercase text-ink/70">
                        PAGE {selectedPageIdx + 1} IMAGES ({pageObjects?.imageObjects.length ?? 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => activeDoc && void refreshPageObjects(activeDoc.id, selectedPageIdx)}
                        className="rounded border border-ink/30 bg-white px-2 py-0.5 font-mono text-[10px] hover:bg-haldi"
                      >
                        {inspectingObjects ? "..." : "Refresh"}
                      </button>
                    </div>

                    <div className="max-h-36 overflow-y-auto space-y-1 rounded border border-ink/20 bg-white p-1.5">
                      {(pageObjects?.imageObjects ?? []).map((im) => (
                        <button
                          key={im.id}
                          type="button"
                          onClick={() => {
                            setSelectedImageObj(im);
                            setImgBox(im.bbox);
                          }}
                          className={cn(
                            "block w-full truncate rounded px-2 py-1 text-left font-mono text-[10px] hover:bg-haldi/40",
                            selectedImageObj?.id === im.id && "bg-haldi font-bold"
                          )}
                        >
                          xref #{im.xref} · {im.width}×{im.height}px
                        </button>
                      ))}
                      {(!pageObjects || pageObjects.imageObjects.length === 0) && (
                        <p className="p-2 font-ui text-[11px] text-ink/60">
                          No embedded images detected on this page.
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(["X0", "Y0", "X1", "Y1"] as const).map((lbl, idx) => (
                        <label key={lbl} className="font-mono text-[10px] text-ink/70">
                          {lbl}
                          <input
                            type="number"
                            value={Math.round(imgBox[idx])}
                            onChange={(e) => {
                              const next: [number, number, number, number] = [...imgBox] as [number, number, number, number];
                              next[idx] = Number(e.target.value) || 0;
                              setImgBox(next);
                            }}
                            className="mt-0.5 w-full rounded border border-ink/30 bg-white px-2 py-1 font-mono text-[11px]"
                          />
                        </label>
                      ))}
                    </div>

                    <label className="block font-mono text-[10px] text-ink/70">
                      Rotate (degrees)
                      <select
                        value={imgRotate}
                        onChange={(e) => setImgRotate(Number(e.target.value) || 0)}
                        className="mt-0.5 w-full rounded border border-ink/30 bg-white px-2 py-1 font-mono text-[11px]"
                      >
                        <option value={0}>0°</option>
                        <option value={90}>90°</option>
                        <option value={180}>180°</option>
                        <option value={270}>270°</option>
                      </select>
                    </label>

                    {selectedImageObj && (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            data-testid="pdf-move-image-btn"
                            disabled={applyingObjectEdit}
                            onClick={() => void handleApplyImageEdit("move_resize")}
                            className="br-btn br-btn-haldi py-1.5 text-[11px] disabled:opacity-40"
                          >
                            Move / Resize
                          </button>
                          <button
                            type="button"
                            data-testid="pdf-delete-image-btn"
                            disabled={applyingObjectEdit}
                            onClick={() => void handleApplyImageEdit("delete")}
                            className="br-btn br-btn-ghost py-1.5 text-[11px] text-kesari disabled:opacity-40"
                          >
                            Delete Image
                          </button>
                        </div>
                        <label className="block rounded border border-dashed border-ink bg-white p-1.5 text-center font-ui text-[11px] cursor-pointer hover:bg-haldi/40">
                          Replace Selected Image...
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleApplyImageEdit("replace", f);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      </div>
                    )}

                    <label className="block rounded border border-dashed border-ink bg-white p-2 text-center font-ui text-xs cursor-pointer hover:bg-haldi/40">
                      + Add New Image to Page {selectedPageIdx + 1}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleApplyImageEdit("add", f);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                )}

                {drawerTab === "redact" && (
                  <div className="space-y-2.5">
                    <div className="flex items-start gap-2 rounded border border-amber-500 bg-amber-50 p-2 font-ui text-[10px] text-amber-950">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                      <span>
                        Permanent secure redaction is disabled: independent
                        verification found underlying text and raster image
                        objects remained recoverable in exported PDFs. Previous
                        document versions and original source files also retain
                        prior unredacted bytes.
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled
                      title="Disabled until permanent text and image removal is independently verified"
                      className="br-btn br-btn-ghost w-full py-2 text-xs opacity-50 cursor-not-allowed"
                    >
                      <EyeOff size={13} /> Permanent Redaction Disabled
                    </button>
                  </div>
                )}

                {drawerTab === "security" && (
                  <div className="space-y-2 text-xs">
                    <div className="rounded border border-ink bg-white p-2.5 space-y-1">
                      <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                        METADATA
                      </p>
                      <p>Title: {pdfMeta.title || "—"}</p>
                      <p>Author: {pdfMeta.author || "—"}</p>
                      <p>Producer: {pdfMeta.producer || "—"}</p>
                    </div>
                    {capabilities && (
                      <div className="rounded border border-ink bg-white p-2.5 space-y-1.5">
                        <p className="font-mono text-[10px] font-bold uppercase text-ink/65">
                          CAPABILITIES
                        </p>
                        <p>
                          In-place text reflow:{" "}
                          <strong>
                            {capabilities.canEditExistingTextInPlace
                              ? "Enabled"
                              : "Disabled (ONLYOFFICE off)"}
                          </strong>
                        </p>
                        <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-ink/80">
                          {capabilities.honestAlternatives.map((alt, i) => (
                            <li key={i}>{alt}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {drawerTab === "ai" && (
                  <div className="space-y-2.5">
                    <p className="font-mono text-[10px] font-bold uppercase text-ink/70">
                      RECONSTRUCT & REVISE WITH AI
                    </p>
                    <p className="font-ui text-[11px] text-ink/80">
                      Extracts text from this PDF and creates a linked editable
                      native document in Document Studio. Original PDF bytes are
                      preserved.
                    </p>
                    <textarea
                      rows={3}
                      value={reconstructInstruction}
                      onChange={(e) =>
                        setReconstructInstruction(e.target.value)
                      }
                      placeholder="Optional revision instruction..."
                      className="w-full rounded border border-ink bg-white p-2 font-ui text-xs"
                    />
                    <button
                      type="button"
                      disabled={!isReady || reconstructing}
                      onClick={handleReconstruct}
                      className="br-btn br-btn-haldi w-full py-2 text-xs disabled:opacity-40"
                    >
                      <Sparkles size={13} />
                      <span>
                        {reconstructing
                          ? "Reconstructing..."
                          : "Reconstruct & Open in Studio"}
                      </span>
                    </button>
                  </div>
                )}
              </aside>
            )}
          </div>
        </div>
      )}

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        document={activeDoc}
      />
    </AppShell>
  );
};
