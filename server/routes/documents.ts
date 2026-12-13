import { randomUUID } from "node:crypto";
import { enqueuePreviewRender, PreviewQueueFullError } from "../documents/previewRenderQueue.js";
import { Router, type Request, type Response } from "express";
import multer from "multer";
import { requireUser } from "../auth.js";
import { paramStr } from "./routeParams.js";
import {
  compareDocumentVersions,
  createDocumentVersionFromDraft,
  createDocumentWithInitialVersion,
  deleteDocumentForOwner,
  duplicateDocumentForOwner,
  getAuthorizedDocument,
  getDocumentVersion,
  importPdfIntoProject,
  listAllOwnerDocuments,
  listDocumentVersions,
  listProjectDocuments,
  restoreDocumentVersion,
  saveAsNewPdfDocument,
  saveDocumentDraft,
  savePdfBytesVersion,
  updateDocumentMetadata,
} from "../documents/documentService.js";
import { syncDocumentEcosystemToCloud } from "../cloudSync.js";
import { getDb } from "../db.js";
import { readFileAssetBufferAsync } from "../documents/storage.js";
import {
  exportDocumentVersion,
  getAuthorizedExportDownload,
  listDocumentExports,
  renderHtmlToPdfBuffer,
} from "../documents/exportService.js";
import {
  ExportCentreError,
  exportCentreBundle,
  exportProjectStructuredData,
  exportVisualOrPdfDocument,
  getAuthorizedExportAsset,
  type CsvCollectionKey,
  type ExportCentreDataFormat,
  type ExportCentreDocFormat,
  type ProjectWorksheetKey,
} from "../documents/exportCentreService.js";
import {
  VisualVersionError,
  compareVisualDocumentVersions,
  createVisualDocumentVersion,
  getHistoricalVersionPdf,
  restoreVisualDocumentVersion,
} from "../documents/visualVersionService.js";
import {
  cancelDocumentJob,
  DocumentGenerationError,
  generateProjectDocument,
  getDocumentJob,
} from "../documents/generationService.js";
import {
  deleteVisualDesignPreset,
  listVisualDesignPresets,
  renderProjectVisualDesignPagePng,
  renderProjectVisualDesignPreviewPdf,
  renderVisualDesignPagePng,
  renderVisualDesignPreviewPdf,
  saveVisualDesignPreset,
} from "../documents/visualTemplateRenderer.js";
import {
  buildFullHtmlFromSnapshot,
  createVisualDocument,
  getSavedVisualDocumentPdf,
  isVisualDesignCreationSupported,
  updateVisualDocumentDraftText,
  type VisualDraftTextEdit,
  type VisualElementOperation,
  type VisualPageOperation,
  type VisualDocumentRepresentationV1,
} from "../documents/visualDocumentService.js";
import { renderVisualDesignPdfBuffer } from "../documents/visualTemplateRenderer.js";
import { saveFileAsset } from "../documents/storage.js";
import {
  createCustomTemplate as createCustomVisualTemplate,
  deleteCustomTemplate,
  duplicateCustomTemplate,
  extractSelectorsFromProjectArrangement,
  getAuthorizedCustomTemplate,
  getDefaultSelectors,
  listCustomTemplates,
  resolveCustomTemplateToArrangement,
  updateCustomTemplate,
} from "../documents/customTemplateService.js";
import { ProjectDocumentDataService } from "../services/projectDocumentDataService.js";
import { getAllVisualDesignTemplates } from "../documents/visualTemplatesRegistry.js";
import { renderDocumentToHtml } from "../documents/htmlRenderer.js";
import { getPdfEditingCapabilities } from "../documents/pdfCapabilities.js";
import {
  editPdfImageObject,
  editPdfTextObject,
  inspectPdfPageObjects,
} from "../documents/pdfObjectEditorService.js";
import { PDFDocument } from "pdf-lib";
import {
  acceptRevisionJob,
  reconstructPdfAsNativeDocument,
  rejectRevisionJob,
  reviseNativeDocument,
} from "../documents/revisionService.js";
import {
  buildContentDisposition,
  decodeUploadedFilename,
  getFileAssetMeta,
  readFileAssetBuffer,
} from "../documents/storage.js";
import {
  importDocxTemplate,
  importPdfTemplate,
  sanitizedHtmlToTiptap,
} from "../documents/templateImportService.js";
import mammoth from "mammoth";
import { getThemeConfig } from "../documents/themes.js";
import {
  createCustomTemplate,
  duplicateTemplate,
  getAuthorizedTemplate,
  listTemplates,
  publishTemplateVersion,
  renderTemplateVersionPreviewHtml,
  renderTemplateVersionPreviewPdf,
  renderTemplateVersionThumbnailPng,
  updateCustomTemplateMeta,
} from "../documents/templateService.js";
import { listThemes } from "../documents/themes.js";
import type { ExportFormatType } from "../documents/types.js";
import { assertProjectOwnership } from "./projects.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

export const documentsRouter = Router();
documentsRouter.use(requireUser);
documentsRouter.use((req: Request, res: Response, next) => {
  if (req.method !== "GET" && req.method !== "HEAD" && !req.path.endsWith("/delete")) {
    res.on("finish", () => {
      if (res.statusCode >= 200 && res.statusCode < 400 && req.user?.id) {
        const pid =
          (typeof req.params?.projectId === "string" && req.params.projectId) ||
          (typeof req.body?.projectId === "string" && req.body.projectId) ||
          null;
        void syncDocumentEcosystemToCloud(pid, req.user.id);
      }
    });
  }
  next();
});

function actorName(req: Request): string {
  return req.user!.displayName || req.user!.email;
}

// ---------- Themes ----------
documentsRouter.get("/themes", (_req: Request, res: Response) => {
  res.json({ themes: listThemes() });
});

// ---------- Authorized File Asset Download (for EmbedPDF / Template PDF Designer) ----------
documentsRouter.get("/assets/:assetId", async (req: Request, res: Response) => {
  const meta = await getFileAssetMeta(paramStr(req.params.assetId));
  if (!meta) {
    res.status(404).json({ error: "Asset not found." });
    return;
  }
  if (meta.owner_id !== req.user!.id) {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  const { buffer } = await readFileAssetBufferAsync(meta.id);
  res.setHeader("Content-Type", meta.content_type);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Disposition",
    buildContentDisposition("inline", meta.original_filename)
  );
  res.send(buffer);
});

// ---------- Templates ----------
documentsRouter.get("/templates", async (req: Request, res: Response) => {
  const kind = (req.query.kind as "standard" | "custom" | "all" | undefined) ?? "all";
  const category = req.query.category as string | undefined;
  const search = req.query.search as string | undefined;
  const includeArchived = req.query.includeArchived === "true";

  const templates = await listTemplates({
    ownerId: req.user!.id,
    kind,
    category,
    search,
    includeArchived,
  });
  res.json({ templates });
});

// ---------- Level 2: Sourced Visual Document Designs & Appearance Presets ----------
documentsRouter.get("/visual-designs", async (req: Request, res: Response) => {
  const presets = await listVisualDesignPresets(req.user!.id);
  const designs = getAllVisualDesignTemplates().map((design) => ({
    ...design,
    creationSupported: isVisualDesignCreationSupported(design.id),
  }));
  res.json({ designs, presets });
});

function handlePreviewInterruption(res: Response, error: unknown) {
  if (res.destroyed) return true;
  if (!(error instanceof PreviewQueueFullError)) return false;
  res.setHeader("Retry-After", "2");
  res.status(503).json({ error: error.message });
  return true;
}

documentsRouter.use(["/visual-designs/:designId", "/visual-documents"], (_req, res, next) => {
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) controller.abort();
  });
  res.locals.previewSignal = controller.signal;
  next();
});

documentsRouter.get("/visual-designs/:designId/preview.pdf", async (req: Request, res: Response) => {
  try {
    const out = await renderVisualDesignPreviewPdf(paramStr(req.params.designId), null, res.locals.previewSignal);
    if (!out) {
      res.status(404).json({ error: "Visual design template not found." });
      return;
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", buildContentDisposition("inline", out.filename));
    res.setHeader("X-Visual-Page-Count", String(out.pageCount));
    res.setHeader("X-Preview-Cache", out.cacheHit ? "HIT" : "MISS");
    res.send(out.buffer);
  } catch (err) {
    if (handlePreviewInterruption(res, err)) return;
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to render visual design preview.",
    });
  }
});

documentsRouter.post("/visual-designs/:designId/preview.pdf", async (req: Request, res: Response) => {
  try {
    const out = await renderVisualDesignPreviewPdf(
      paramStr(req.params.designId),
      req.body?.customization ?? null,
      res.locals.previewSignal
    );
    if (!out) {
      res.status(404).json({ error: "Visual design template not found." });
      return;
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", buildContentDisposition("inline", out.filename));
    res.setHeader("X-Visual-Page-Count", String(out.pageCount));
    res.setHeader("X-Preview-Cache", out.cacheHit ? "HIT" : "MISS");
    res.send(out.buffer);
  } catch (err) {
    if (handlePreviewInterruption(res, err)) return;
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to render customized preview.",
    });
  }
});

documentsRouter.get("/visual-designs/:designId/pages/:pageNum.png", async (req: Request, res: Response) => {
  try {
    const pageNum = Math.max(1, Number.parseInt(paramStr(req.params.pageNum), 10) || 1);
    const out = await renderVisualDesignPagePng(paramStr(req.params.designId), pageNum, null, res.locals.previewSignal);
    if (!out) {
      res.status(404).json({ error: "Visual design template not found." });
      return;
    }
    res.setHeader("Content-Type", "image/png");
    res.setHeader("X-Visual-Page-Count", String(out.pageCount));
    res.send(out.buffer);
  } catch (err) {
    if (handlePreviewInterruption(res, err)) return;
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to render visual design thumbnail.",
    });
  }
});

documentsRouter.post("/visual-designs/:designId/pages/:pageNum.png", async (req: Request, res: Response) => {
  try {
    const pageNum = Math.max(1, Number.parseInt(paramStr(req.params.pageNum), 10) || 1);
    const out = await renderVisualDesignPagePng(
      paramStr(req.params.designId),
      pageNum,
      req.body?.customization ?? null,
      res.locals.previewSignal
    );
    if (!out) {
      res.status(404).json({ error: "Visual design template not found." });
      return;
    }
    res.setHeader("Content-Type", "image/png");
    res.setHeader("X-Visual-Page-Count", String(out.pageCount));
    res.send(out.buffer);
  } catch (err) {
    if (handlePreviewInterruption(res, err)) return;
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to render customized thumbnail.",
    });
  }
});

documentsRouter.post("/visual-designs/:designId/project-preview.pdf", async (req: Request, res: Response) => {
  try {
    const projectId = req.body?.projectId;
    if (typeof projectId !== "string" || !projectId.trim()) {
      res.status(422).json({ error: "projectId is required." });
      return;
    }
    const out = await renderProjectVisualDesignPreviewPdf(
      paramStr(req.params.designId),
      req.user!.id,
      projectId.trim(),
      req.body?.arrangement ?? null,
      req.body?.customization ?? null,
      res.locals.previewSignal
    );
    if (out.status === "not_found") {
      res.status(404).json({ error: "Project or visual design template not found." });
      return;
    }
    if (out.status === "forbidden") {
      res.status(403).json({ error: "Forbidden: you do not own this project." });
      return;
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", buildContentDisposition("inline", out.filename));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Visual-Page-Count", String(out.pageCount));
    res.setHeader("X-Preview-Cache", out.cacheHit ? "HIT" : "MISS");
    res.setHeader("X-Content-Hash", out.contentHash);
    res.setHeader("X-Preview-Config-Hash", out.configHash);
    res.send(out.buffer);
  } catch (err) {
    if (handlePreviewInterruption(res, err)) return;
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to render project visual preview.",
    });
  }
});

documentsRouter.post("/visual-designs/:designId/project-preview/pages/:pageNum.png", async (req: Request, res: Response) => {
  try {
    const projectId = req.body?.projectId;
    if (typeof projectId !== "string" || !projectId.trim()) {
      res.status(422).json({ error: "projectId is required." });
      return;
    }
    const pageNum = Math.max(1, Number.parseInt(paramStr(req.params.pageNum), 10) || 1);
    const out = await renderProjectVisualDesignPagePng(
      paramStr(req.params.designId),
      req.user!.id,
      projectId.trim(),
      pageNum,
      req.body?.arrangement ?? null,
      req.body?.customization ?? null,
      res.locals.previewSignal
    );
    if (out.status === "not_found") {
      res.status(404).json({ error: "Project or visual design template not found." });
      return;
    }
    if (out.status === "forbidden") {
      res.status(403).json({ error: "Forbidden: you do not own this project." });
      return;
    }
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Visual-Page-Count", String(out.pageCount));
    res.send(out.buffer);
  } catch (err) {
    if (handlePreviewInterruption(res, err)) return;
    res.status(500).json({
      error: err instanceof Error ? err.message : "Failed to render project visual page.",
    });
  }
});

// ---------- Level 4: Deterministic Visual Document Creation & Persistence ----------
documentsRouter.post("/visual-documents", async (req: Request, res: Response) => {
  try {
    const {
      projectId,
      designId,
      title,
      arrangement,
      customization,
      expectedContentHash,
      expectedConfigHash,
      idempotencyKey,
    } = req.body ?? {};

    if (typeof projectId !== "string" || !projectId.trim()) {
      res.status(422).json({ error: "projectId is required." });
      return;
    }
    if (typeof designId !== "string" || !designId.trim()) {
      res.status(422).json({ error: "designId is required." });
      return;
    }

    const result = await enqueuePreviewRender(`create:${randomUUID()}`, () => createVisualDocument({
      ownerId: req.user!.id,
      projectId: projectId.trim(),
      designId: designId.trim(),
      title: typeof title === "string" ? title : undefined,
      arrangement: arrangement ?? null,
      customization: customization ?? null,
      expectedContentHash:
        typeof expectedContentHash === "string" ? expectedContentHash : null,
      expectedConfigHash:
        typeof expectedConfigHash === "string" ? expectedConfigHash : null,
      idempotencyKey:
        typeof idempotencyKey === "string" ? idempotencyKey : null,
    }), false, res.locals.previewSignal);

    if (result.status === "unsupported_design") {
      res.status(422).json({
        error: `Visual design '${result.designId}' is not yet enabled for deterministic document creation.`,
        code: "UNSUPPORTED_DESIGN",
      });
      return;
    }
    if (result.status === "not_found") {
      res.status(404).json({ error: "Project or visual design template not found." });
      return;
    }
    if (result.status === "forbidden") {
      res.status(403).json({ error: "Forbidden: you do not own this project." });
      return;
    }
    if (result.status === "stale") {
      res.status(409).json({
        error:
          "Project information or document configuration has changed since the live preview was rendered. Please refresh the preview before creating the document.",
        code: "PREVIEW_STALE",
        currentContentHash: result.currentContentHash,
        currentConfigHash: result.currentConfigHash,
      });
      return;
    }

    void syncDocumentEcosystemToCloud(projectId.trim(), req.user!.id).catch(() => undefined);

    res.status(result.deduplicated ? 200 : 201).json({
      document: result.document,
      deduplicated: result.deduplicated,
    });
  } catch (err) {
    if (handlePreviewInterruption(res, err)) return;
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to create visual document.",
    });
  }
});

documentsRouter.get("/documents/:id/visual-preview.pdf", async (req: Request, res: Response) => {
  try {
    const out = await getSavedVisualDocumentPdf(paramStr(req.params.id), req.user!.id);
    if (out.status === "not_found") {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    if (out.status === "forbidden") {
      res.status(403).json({ error: "Forbidden: you do not own this document." });
      return;
    }
    if (out.status === "invalid_type") {
      res.status(422).json({ error: "Document is not a saved visual layout document." });
      return;
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", buildContentDisposition("inline", out.filename));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Visual-Page-Count", String(out.pageCount));
    res.send(out.buffer);
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to load saved visual document PDF.",
    });
  }
});

documentsRouter.put("/documents/:id/visual-draft", async (req: Request, res: Response) => {
  try {
    const baseDraftRevision = Number(req.body?.baseDraftRevision);
    if (!Number.isInteger(baseDraftRevision) || baseDraftRevision < 1) {
      res.status(422).json({ error: "Valid baseDraftRevision is required." });
      return;
    }

    const rawEdits = Array.isArray(req.body?.edits) ? req.body.edits : [];
    const edits: VisualDraftTextEdit[] = [];
    for (const item of rawEdits) {
      if (
        item &&
        typeof item === "object" &&
        Number.isInteger((item as VisualDraftTextEdit).pageIndex) &&
        typeof (item as VisualDraftTextEdit).nodeId === "string" &&
        typeof (item as VisualDraftTextEdit).text === "string"
      ) {
        edits.push({
          pageIndex: (item as VisualDraftTextEdit).pageIndex,
          nodeId: (item as VisualDraftTextEdit).nodeId,
          ...(typeof (item as VisualDraftTextEdit).instanceId === "string"
            ? { instanceId: (item as VisualDraftTextEdit).instanceId }
            : {}),
          text: (item as VisualDraftTextEdit).text,
          ...(typeof (item as VisualDraftTextEdit).html === "string"
            ? { html: (item as VisualDraftTextEdit).html }
            : {}),
        });
      }
    }

    const rawOps = Array.isArray(req.body?.operations) ? req.body.operations : [];
    const operations: VisualElementOperation[] = [];
    for (const item of rawOps) {
      if (
        item &&
        typeof item === "object" &&
        (item.op === "insert" || item.op === "update" || item.op === "delete" || (item.op === "canvas" && typeof item.html === "string")) &&
        Number.isInteger(item.pageIndex) &&
        typeof item.instanceId === "string" &&
        item.instanceId.trim().length > 0
      ) {
        operations.push(item as VisualElementOperation);
      }
    }

    const rawPageOps = Array.isArray(req.body?.pageOperations)
      ? req.body.pageOperations
      : [];
    const pageOperations: VisualPageOperation[] = [];
    for (const item of rawPageOps) {
      if (
        item &&
        typeof item === "object" &&
        (item.op === "add" ||
          item.op === "duplicate" ||
          item.op === "delete" ||
          item.op === "reorder" ||
          item.op === "update_page_meta" ||
          item.op === "restore_state")
      ) {
        pageOperations.push(item as VisualPageOperation);
      }
    }

    const title =
      typeof req.body?.title === "string" ? req.body.title : undefined;
    const skipPdfRender = Boolean(req.body?.skipPdfRender);

    const result = await updateVisualDocumentDraftText({
      documentId: paramStr(req.params.id),
      ownerId: req.user!.id,
      title,
      edits,
      operations,
      pageOperations,
      baseDraftRevision,
      skipPdfRender,
    });

    if (result.status === "not_found") {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    if (result.status === "forbidden") {
      res.status(403).json({ error: "Forbidden: you do not own this document." });
      return;
    }
    if (result.status === "invalid_type") {
      res.status(422).json({ error: "Document is not a visual layout document." });
      return;
    }
    if (result.status === "invalid_canvas") {
      res.status(422).json({ error: "Could not save the object layout for this page." });
      return;
    }
    if (result.status === "conflict") {
      res.status(409).json({
        error: "Draft has been modified by another session or revision.",
        code: "DRAFT_CONFLICT",
        currentRevision: result.currentRevision,
      });
      return;
    }

    res.json({
      document: result.document,
      pageCount: result.pageCount,
      pdfSynced: result.pdfSynced,
    });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to save visual draft.",
    });
  }
});

function detectSafeImageMime(buf: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

documentsRouter.post(
  "/documents/:id/visual-assets",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      const found = await getAuthorizedDocument(paramStr(req.params.id), req.user!.id);
      if (!found) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      if (found === "forbidden") {
        res.status(403).json({ error: "Forbidden: you do not own this document." });
        return;
      }
      const file = req.file;
      if (!file || !file.buffer) {
        res.status(400).json({ error: "Image file is required." });
        return;
      }
      if (file.buffer.length > 5 * 1024 * 1024) {
        res.status(413).json({ error: "Image exceeds 5 MB limit." });
        return;
      }
      const detectedMime = detectSafeImageMime(file.buffer);
      if (!detectedMime) {
        res.status(422).json({
          error: "Unsupported image format. Only PNG, JPEG, and WebP are allowed.",
        });
        return;
      }
      const asset = await saveFileAsset({
        ownerId: req.user!.id,
        projectId: found.row.project_id,
        buffer: file.buffer,
        contentType: detectedMime,
        originalFilename: file.originalname || "inserted-image",
      });
      res.status(201).json({
        assetId: asset.id,
        assetKey: `visual_${asset.id}`,
        contentType: detectedMime,
        dataUri: `data:${detectedMime};base64,${file.buffer.toString("base64")}`,
      });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to upload visual asset.",
      });
    }
  }
);

documentsRouter.post("/visual-design-presets", async (req: Request, res: Response) => {
  const { designId, name, customization } = req.body ?? {};
  if (typeof designId !== "string" || !designId) {
    res.status(422).json({ error: "designId is required." });
    return;
  }
  try {
    const preset = await saveVisualDesignPreset({
      ownerId: req.user!.id,
      designId,
      name: typeof name === "string" ? name : "",
      customization: customization ?? {},
    });
    res.status(201).json({ preset });
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : "Failed to save preset.",
    });
  }
});

documentsRouter.delete("/visual-design-presets/:presetId", async (req: Request, res: Response) => {
  const ok = await deleteVisualDesignPreset(paramStr(req.params.presetId), req.user!.id);
  if (!ok) {
    res.status(404).json({ error: "Preset not found." });
    return;
  }
  res.json({ ok: true });
});

// ---------- Level 6: Custom Visual Templates ----------

documentsRouter.get("/custom-templates", async (req: Request, res: Response) => {
  const templates = await listCustomTemplates(req.user!.id);
  res.json({ templates, defaultSelectors: getDefaultSelectors() });
});

documentsRouter.get("/custom-templates/:id", async (req: Request, res: Response) => {
  const found = await getAuthorizedCustomTemplate(paramStr(req.params.id), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Custom template not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Forbidden: you do not own this custom template." });
    return;
  }
  res.json({ template: found });
});

documentsRouter.post("/custom-templates", async (req: Request, res: Response) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const baseDesignId =
      typeof req.body?.baseDesignId === "string" ? req.body.baseDesignId.trim() : "";
    if (!name || !baseDesignId) {
      res.status(400).json({ error: "name and baseDesignId are required." });
      return;
    }

    let informationSelectors = req.body?.informationSelectors;
    let sectionOrder = req.body?.sectionOrder;
    let layoutConfiguration = req.body?.layoutConfiguration;

    if (
      req.body?.extractFromProject &&
      typeof req.body.extractFromProject.projectId === "string" &&
      req.body.extractFromProject.arrangement
    ) {
      const projData = await ProjectDocumentDataService.getProjectDocumentData(
        req.body.extractFromProject.projectId,
        req.user!.id
      );
      if (!projData) {
        res.status(404).json({ error: "Source project not found." });
        return;
      }
      if (projData === "forbidden") {
        res.status(403).json({ error: "Forbidden: you do not own this project." });
        return;
      }
      const extracted = extractSelectorsFromProjectArrangement(
        req.body.extractFromProject.arrangement,
        projData
      );
      informationSelectors = extracted.informationSelectors;
      sectionOrder = extracted.sectionOrder;
      layoutConfiguration = extracted.layoutConfiguration;
    }

    const result = await createCustomVisualTemplate(req.user!.id, {
      name,
      description:
        typeof req.body?.description === "string" ? req.body.description : undefined,
      baseDesignId,
      informationSelectors,
      sectionOrder,
      appearance: req.body?.appearance,
      layoutConfiguration,
      reusableAssetRefs: req.body?.reusableAssetRefs,
    });
    if (result.status === "invalid_design") {
      res.status(422).json({ error: result.error });
      return;
    }
    res.status(201).json({ template: result.template });
  } catch (err) {
    console.error("[custom-templates POST]", err);
    res.status(500).json({
      error:
        err instanceof Error ? err.message : "Failed to create custom template.",
    });
  }
});

documentsRouter.put("/custom-templates/:id", async (req: Request, res: Response) => {
  const updated = await updateCustomTemplate(paramStr(req.params.id), req.user!.id, {
    name: typeof req.body?.name === "string" ? req.body.name : undefined,
    description:
      typeof req.body?.description === "string" ? req.body.description : undefined,
    informationSelectors: req.body?.informationSelectors,
    sectionOrder: req.body?.sectionOrder,
    appearance: req.body?.appearance,
    layoutConfiguration: req.body?.layoutConfiguration,
  });
  if (!updated) {
    res.status(404).json({ error: "Custom template not found." });
    return;
  }
  if (updated === "forbidden") {
    res.status(403).json({ error: "Forbidden: you do not own this custom template." });
    return;
  }
  res.json({ template: updated });
});

documentsRouter.post(
  "/custom-templates/:id/duplicate",
  async (req: Request, res: Response) => {
    const cloned = await duplicateCustomTemplate(paramStr(req.params.id), req.user!.id);
    if (!cloned) {
      res.status(404).json({ error: "Custom template not found." });
      return;
    }
    if (cloned === "forbidden") {
      res.status(403).json({ error: "Forbidden: you do not own this custom template." });
      return;
    }
    res.status(201).json({ template: cloned });
  }
);

documentsRouter.delete("/custom-templates/:id", async (req: Request, res: Response) => {
  const status = await deleteCustomTemplate(paramStr(req.params.id), req.user!.id);
  if (status === "not_found") {
    res.status(404).json({ error: "Custom template not found." });
    return;
  }
  if (status === "forbidden") {
    res.status(403).json({ error: "Forbidden: you do not own this custom template." });
    return;
  }
  res.json({ ok: true });
});

documentsRouter.post(
  "/custom-templates/:id/resolve-project",
  async (req: Request, res: Response) => {
    const template = await getAuthorizedCustomTemplate(paramStr(req.params.id), req.user!.id);
    if (!template) {
      res.status(404).json({ error: "Custom template not found." });
      return;
    }
    if (template === "forbidden") {
      res.status(403).json({ error: "Forbidden: you do not own this custom template." });
      return;
    }
    const projectId =
      typeof req.body?.projectId === "string" ? req.body.projectId.trim() : "";
    if (!projectId) {
      res.status(400).json({ error: "projectId is required." });
      return;
    }
    const data = await ProjectDocumentDataService.getProjectDocumentData(
      projectId,
      req.user!.id
    );
    if (!data) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    if (data === "forbidden") {
      res.status(403).json({ error: "Forbidden: you do not own this project." });
      return;
    }
    const resolved = resolveCustomTemplateToArrangement(template, data);
    res.json({
      template,
      arrangement: resolved.arrangement,
      appearance: template.appearance,
      warnings: resolved.warnings,
    });
  }
);

documentsRouter.get("/templates/:templateId", async (req: Request, res: Response) => {
  const found = await getAuthorizedTemplate(paramStr(req.params.templateId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Template not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.json({ template: found.template, versions: found.versions });
});

documentsRouter.post("/templates", async (req: Request, res: Response) => {
  const {
    name,
    description,
    category,
    representation,
    semanticSections,
    nativeTemplateJson,
    fieldDefinitions,
    themeId,
    pageConfiguration,
  } = req.body ?? {};
  if (typeof name !== "string" || !name.trim()) {
    res.status(422).json({ error: "Template name is required." });
    return;
  }
  const template = await createCustomTemplate({
    ownerId: req.user!.id,
    createdBy: actorName(req),
    name,
    description,
    category,
    representation,
    semanticSections,
    nativeTemplateJson,
    fieldDefinitions,
    themeId,
    pageConfiguration,
  });
  res.status(201).json({ template });
});

documentsRouter.patch("/templates/:templateId", async (req: Request, res: Response) => {
  const result = await updateCustomTemplateMeta({
    templateId: paramStr(req.params.templateId),
    ownerId: req.user!.id,
    name: req.body?.name,
    description: req.body?.description,
    category: req.body?.category,
    archived: req.body?.archived,
  });
  if (!result) {
    res.status(404).json({ error: "Template not found." });
    return;
  }
  if (result === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  if (result === "readonly_standard") {
    res.status(403).json({
      error: "Standard templates are read-only. Duplicate it into a custom template first.",
    });
    return;
  }
  res.json({ template: result });
});

documentsRouter.post("/templates/:templateId/duplicate", async (req: Request, res: Response) => {
  const result = await duplicateTemplate({
    sourceTemplateId: paramStr(req.params.templateId),
    ownerId: req.user!.id,
    createdBy: actorName(req),
    newName: req.body?.name,
  });
  if (!result) {
    res.status(404).json({ error: "Template not found." });
    return;
  }
  if (result === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.status(201).json({ template: result });
});

documentsRouter.get("/templates/:templateId/versions", async (req: Request, res: Response) => {
  const found = await getAuthorizedTemplate(paramStr(req.params.templateId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Template not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.json({ versions: found.versions });
});

documentsRouter.post("/templates/:templateId/versions", async (req: Request, res: Response) => {
  const result = await publishTemplateVersion({
    templateId: paramStr(req.params.templateId),
    ownerId: req.user!.id,
    createdBy: actorName(req),
    semanticSections: req.body?.semanticSections,
    nativeTemplateJson: req.body?.nativeTemplateJson,
    fieldDefinitions: req.body?.fieldDefinitions,
    themeId: req.body?.themeId,
    pageConfiguration: req.body?.pageConfiguration,
    fixedPdfFieldMappings: req.body?.fixedPdfFieldMappings,
  });
  if (!result) {
    res.status(404).json({ error: "Template not found." });
    return;
  }
  if (result === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  if (result === "readonly_standard") {
    res.status(403).json({ error: "Standard templates are read-only." });
    return;
  }
  res.status(201).json({ template: result });
});

documentsRouter.post(
  "/templates/import",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        res.status(422).json({ error: "No file uploaded." });
        return;
      }
      const origName = decodeUploadedFilename(req.file.originalname);
      const ext = (origName.split(".").pop() || "").toLowerCase();
      if (ext === "docx") {
        const out = await importDocxTemplate({
          ownerId: req.user!.id,
          createdBy: actorName(req),
          filename: origName,
          buffer: req.file.buffer,
          name: req.body?.name,
          category: req.body?.category,
        });
        res.status(201).json(out);
        return;
      }
      if (ext === "pdf") {
        const mode = req.body?.mode === "fixed_pdf" ? "fixed_pdf" : "reconstruct";
        const out = await importPdfTemplate({
          ownerId: req.user!.id,
          createdBy: actorName(req),
          filename: origName,
          buffer: req.file.buffer,
          mode,
          name: req.body?.name,
          category: req.body?.category,
        });
        res.status(201).json(out);
        return;
      }
      res.status(422).json({ error: "Only .docx and .pdf template imports are supported." });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "Template import failed.",
      });
    }
  }
);

documentsRouter.get(
  "/templates/versions/:versionId/preview",
  async (req: Request, res: Response) => {
    const themeId = req.query.themeId as string | undefined;
    const preview = await renderTemplateVersionPreviewHtml({
      versionId: paramStr(req.params.versionId),
      ownerId: req.user!.id,
      themeId,
    });
    if (!preview) {
      res.status(404).json({ error: "Template version not found." });
      return;
    }
    if (preview === "forbidden") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    res.json(preview);
  }
);

documentsRouter.get(
  "/templates/versions/:versionId/preview.pdf",
  async (req: Request, res: Response) => {
    try {
      const themeId = req.query.themeId as string | undefined;
      const out = await renderTemplateVersionPreviewPdf({
        versionId: paramStr(req.params.versionId),
        ownerId: req.user!.id,
        themeId,
      });
      if (!out) {
        res.status(404).json({ error: "Template version not found." });
        return;
      }
      if (out === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        buildContentDisposition("inline", `${out.templateName}-sample.pdf`)
      );
      res.send(out.buffer);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to render template PDF preview.",
      });
    }
  }
);

documentsRouter.get(
  "/templates/versions/:versionId/thumbnail.png",
  async (req: Request, res: Response) => {
    try {
      const themeId = req.query.themeId as string | undefined;
      const png = await renderTemplateVersionThumbnailPng({
        versionId: paramStr(req.params.versionId),
        ownerId: req.user!.id,
        themeId,
      });
      if (!png) {
        res.status(404).json({ error: "Template version not found." });
        return;
      }
      if (png === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.setHeader("Content-Type", "image/png");
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.send(png);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to render template thumbnail.",
      });
    }
  }
);

// ---------- Project Documents ----------
documentsRouter.get("/documents", async (req: Request, res: Response) => {
  const documents = await listAllOwnerDocuments(req.user!.id);
  res.json({ documents });
});

documentsRouter.get("/projects/:projectId/documents", async (req: Request, res: Response) => {
  const project = await assertProjectOwnership(paramStr(req.params.projectId), req.user!.id, res);
  if (!project) return;
  const documents = await listProjectDocuments(project.id, req.user!.id);
  res.json({ documents });
});

documentsRouter.post(
  "/projects/:projectId/documents/generate",
  async (req: Request, res: Response) => {
    const project = await assertProjectOwnership(paramStr(req.params.projectId), req.user!.id, res);
    if (!project) return;

    const {
      templateId,
      themeId,
      pageConfiguration,
      writingPreference,
      userFields,
      idempotencyKey,
    } = req.body ?? {};
    if (typeof templateId !== "string" || !templateId) {
      res.status(422).json({ error: "templateId is required." });
      return;
    }
    try {
      const result = await generateProjectDocument({
        projectId: project.id,
        ownerId: req.user!.id,
        createdBy: actorName(req),
        templateId,
        themeId,
        pageConfiguration,
        writingPreference,
        userFields,
        idempotencyKey,
      });
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof DocumentGenerationError) {
        res.status(422).json({
          code: err.code,
          error: err.message,
          message: err.message,
          retryable: err.retryable,
          requestId: err.requestId,
        });
        return;
      }
      const msg =
        err instanceof Error ? err.message : "Document generation failed.";
      const isRawJsonArray = msg.trim().startsWith("[");
      res.status(422).json({
        code: isRawJsonArray ? "DOCUMENT_GENERATION_INVALID_OUTPUT" : "DOCUMENT_GENERATION_FAILED",
        error: isRawJsonArray ? "The generated document could not be validated." : msg,
        message: isRawJsonArray ? "The generated document could not be validated." : msg,
        retryable: true,
      });
    }
  }
);

documentsRouter.post(
  "/projects/:projectId/documents/blank",
  async (req: Request, res: Response) => {
    const project = await assertProjectOwnership(paramStr(req.params.projectId), req.user!.id, res);
    if (!project) return;
    const rawTitle = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const title = rawTitle || "Untitled Document";
    const pageSize = ["A4", "Letter", "Legal"].includes(req.body?.pageSize)
      ? (req.body.pageSize as "A4" | "Letter" | "Legal")
      : "A4";
    const orientation =
      req.body?.orientation === "landscape" ? "landscape" : "portrait";
    const themeId = typeof req.body?.themeId === "string" ? req.body.themeId : "corporate";

    try {
      const document = await createDocumentWithInitialVersion({
        projectId: project.id,
        ownerId: req.user!.id,
        title,
        documentType: "blank_document",
        editorType: "native",
        nativeJson: {
          type: "doc",
          content: [
            {
              type: "heading",
              attrs: { level: 1, blockId: "blk_1", sectionId: "sec_1" },
              content: [{ type: "text", text: title }],
            },
            {
              type: "paragraph",
              attrs: { blockId: "blk_2", sectionId: "sec_1" },
              content: [],
            },
          ],
        },
        themeConfiguration: getThemeConfig(themeId),
        pageConfiguration: {
          pageSize,
          orientation,
          marginTopMm: 20,
          marginRightMm: 20,
          marginBottomMm: 20,
          marginLeftMm: 20,
          includeCoverPage: false,
          includeHeader: true,
          includeFooter: true,
          includePageNumbers: true,
        },
        createdBy: actorName(req),
        changeType: "manual_save",
        changeSummary: "Created blank native document",
      });
      res.status(201).json({ document });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "Failed to create blank document.",
      });
    }
  }
);

documentsRouter.post(
  "/projects/:projectId/documents/import-native",
  upload.single("file"),
  async (req: Request, res: Response) => {
    const project = await assertProjectOwnership(paramStr(req.params.projectId), req.user!.id, res);
    if (!project) return;
    if (!req.file) {
      res.status(422).json({ error: "No document file uploaded." });
      return;
    }
    try {
      const origName = decodeUploadedFilename(req.file.originalname);
      const lower = origName.toLowerCase();
      const baseTitle =
        typeof req.body?.title === "string" && req.body.title.trim()
          ? req.body.title.trim()
          : origName.replace(/\.(docx|md|markdown|txt)$/i, "") || "Imported Document";

      let tiptapJson: Record<string, unknown>;
      let warnings: string[] = [];

      if (lower.endsWith(".docx")) {
        const resDocx = await mammoth.convertToHtml({ buffer: req.file.buffer });
        warnings = resDocx.messages
          .filter((m) => m.type === "warning")
          .map((m) => m.message)
          .slice(0, 8);
        const parsed = sanitizedHtmlToTiptap(resDocx.value || "<p></p>");
        tiptapJson = parsed.tiptapJson;
      } else if (lower.endsWith(".md") || lower.endsWith(".markdown")) {
        const mdText = req.file.buffer.toString("utf8");
        const lines = mdText.replace(/\r\n/g, "\n").split("\n");
        const blocks: Array<Record<string, unknown>> = [];
        let listItems: Array<Record<string, unknown>> = [];
        const flushList = () => {
          if (listItems.length > 0) {
            blocks.push({ type: "bulletList", content: listItems });
            listItems = [];
          }
        };
        for (const line of lines) {
          const trimmed = line.trim();
          const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
          if (hMatch) {
            flushList();
            blocks.push({
              type: "heading",
              attrs: { level: hMatch[1].length },
              content: [{ type: "text", text: hMatch[2] }],
            });
          } else if (/^[-*]\s+(.+)$/.test(trimmed)) {
            const itemText = trimmed.replace(/^[-*]\s+/, "");
            listItems.push({
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: itemText }] }],
            });
          } else if (trimmed === "---" || trimmed === "***") {
            flushList();
            blocks.push({ type: "horizontalRule" });
          } else if (trimmed.length > 0) {
            flushList();
            blocks.push({
              type: "paragraph",
              content: [{ type: "text", text: trimmed }],
            });
          }
        }
        flushList();
        tiptapJson = {
          type: "doc",
          content: blocks.length > 0 ? blocks : [{ type: "paragraph" }],
        };
      } else if (lower.endsWith(".txt")) {
        const txt = req.file.buffer.toString("utf8").replace(/\r\n/g, "\n");
        const paras = txt
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) => ({
            type: "paragraph",
            content: [{ type: "text", text: p }],
          }));
        tiptapJson = {
          type: "doc",
          content: paras.length > 0 ? paras : [{ type: "paragraph" }],
        };
      } else {
        res.status(422).json({
          error: "Only .docx, .md, and .txt files are supported for native document import.",
        });
        return;
      }

      const document = await createDocumentWithInitialVersion({
        projectId: project.id,
        ownerId: req.user!.id,
        title: baseTitle,
        documentType: "imported_native",
        editorType: "native",
        nativeJson: tiptapJson,
        themeConfiguration: getThemeConfig("corporate"),
        pageConfiguration: {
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
        },
        createdBy: actorName(req),
        changeType: "manual_save",
        changeSummary: `Imported from ${origName}`,
      });
      res.status(201).json({ document, warnings });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "Native document import failed.",
      });
    }
  }
);

documentsRouter.post(
  "/documents/:documentId/duplicate",
  async (req: Request, res: Response) => {
    try {
      const cloned = await duplicateDocumentForOwner({
        documentId: paramStr(req.params.documentId),
        ownerId: req.user!.id,
        createdBy: actorName(req),
        title: typeof req.body?.title === "string" ? req.body.title : undefined,
      });
      if (!cloned) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      if (cloned === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.status(201).json({ document: cloned });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "Document duplication failed.",
      });
    }
  }
);

documentsRouter.post(
  "/projects/:projectId/documents/import-pdf",
  upload.single("file"),
  async (req: Request, res: Response) => {
    const project = await assertProjectOwnership(paramStr(req.params.projectId), req.user!.id, res);
    if (!project) return;
    if (!req.file) {
      res.status(422).json({ error: "No PDF file uploaded." });
      return;
    }
    try {
      const origName = decodeUploadedFilename(req.file.originalname);
      const document = await importPdfIntoProject({
        projectId: project.id,
        ownerId: req.user!.id,
        createdBy: actorName(req),
        filename: origName,
        buffer: req.file.buffer,
        title: req.body?.title,
      });
      res.status(201).json({ document });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "PDF import failed.",
      });
    }
  }
);

// ---------- Individual Documents & Drafts ----------
documentsRouter.get("/documents/:documentId", async (req: Request, res: Response) => {
  const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.json({ document: found.document });
});

documentsRouter.patch("/documents/:documentId", async (req: Request, res: Response) => {
  const updated = await updateDocumentMetadata({
    documentId: paramStr(req.params.documentId),
    ownerId: req.user!.id,
    title: req.body?.title,
    status: req.body?.status,
  });
  if (!updated) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (updated === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.json({ document: updated });
});

documentsRouter.get("/documents/:documentId/draft", async (req: Request, res: Response) => {
  const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.json({ draft: found.document.draft });
});

documentsRouter.put("/documents/:documentId/draft", async (req: Request, res: Response) => {
  const baseDraftRevision = Number(req.body?.baseDraftRevision);
  if (!Number.isInteger(baseDraftRevision) || baseDraftRevision < 1) {
    res.status(422).json({ error: "Valid baseDraftRevision is required." });
    return;
  }
  const result = await saveDocumentDraft({
    documentId: paramStr(req.params.documentId),
    ownerId: req.user!.id,
    updatedBy: actorName(req),
    baseDraftRevision,
    nativeJson: req.body?.nativeJson,
    themeId: req.body?.themeId,
    themeConfiguration: req.body?.themeConfiguration,
    pageConfiguration: req.body?.pageConfiguration,
    evidenceMappings: req.body?.evidenceMappings,
  });
  if (!result) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (result === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  if (result.conflict) {
    res.status(409).json({
      error: "Draft has been modified by another session or revision.",
      currentRevision: result.currentRevision,
      document: result.document,
    });
    return;
  }
  res.json({ document: result.document });
});

documentsRouter.post("/documents/:documentId/save-version", async (req: Request, res: Response) => {
  const doc = await createDocumentVersionFromDraft({
    documentId: paramStr(req.params.documentId),
    ownerId: req.user!.id,
    createdBy: actorName(req),
    changeType: req.body?.changeType || "manual_save",
    changeSummary:
      typeof req.body?.changeSummary === "string" && req.body.changeSummary.trim()
        ? req.body.changeSummary.trim()
        : "Saved new document version.",
  });
  if (!doc) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (doc === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.status(201).json({ document: doc });
});

// ---------- AI Jobs & Revisions ----------
documentsRouter.get("/document-jobs/:jobId", async (req: Request, res: Response) => {
  const job = await getDocumentJob(paramStr(req.params.jobId), req.user!.id);
  if (!job) {
    res.status(404).json({ error: "Job not found." });
    return;
  }
  res.json({ job });
});

documentsRouter.post("/document-jobs/:jobId/cancel", async (req: Request, res: Response) => {
  const ok = await cancelDocumentJob(paramStr(req.params.jobId), req.user!.id);
  if (!ok) {
    res.status(404).json({ error: "Job not found." });
    return;
  }
  res.json({ ok: true });
});

documentsRouter.post("/documents/:documentId/revise", async (req: Request, res: Response) => {
  const instruction = req.body?.instruction;
  if (typeof instruction !== "string" || !instruction.trim()) {
    res.status(422).json({ error: "Revision instruction is required." });
    return;
  }
  try {
    const out = await reviseNativeDocument({
      documentId: paramStr(req.params.documentId),
      ownerId: req.user!.id,
      instruction,
      scope: req.body?.scope || "whole_document",
      sectionId: req.body?.sectionId,
      selectedText: req.body?.selectedText,
    });
    if (!out) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    if (out === "forbidden") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    res.json(out);
  } catch (err) {
    if (err instanceof DocumentGenerationError) {
      res.status(422).json({
        code: err.code,
        error: err.message,
        message: err.message,
        retryable: err.retryable,
        requestId: err.requestId,
      });
      return;
    }
    const msg = err instanceof Error ? err.message : "AI revision failed.";
    const isRawJsonArray = msg.trim().startsWith("[");
    res.status(422).json({
      code: isRawJsonArray ? "DOCUMENT_REVISION_INVALID_OUTPUT" : "DOCUMENT_REVISION_FAILED",
      error: isRawJsonArray ? "The revised document could not be validated." : msg,
      message: isRawJsonArray ? "The revised document could not be validated." : msg,
      retryable: true,
    });
  }
});

documentsRouter.post(
  "/documents/:documentId/reconstruct",
  async (req: Request, res: Response) => {
    try {
      const out = await reconstructPdfAsNativeDocument({
        documentId: paramStr(req.params.documentId),
        ownerId: req.user!.id,
        createdBy: actorName(req),
        instruction: req.body?.instruction,
      });
      if (!out) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      if (out === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.status(201).json(out);
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "PDF reconstruction failed.",
      });
    }
  }
);

documentsRouter.post("/document-jobs/:jobId/accept", async (req: Request, res: Response) => {
  try {
    const out = await acceptRevisionJob({
      jobId: paramStr(req.params.jobId),
      ownerId: req.user!.id,
      acceptedBy: actorName(req),
    });
    if (!out) {
      res.status(404).json({ error: "Revision job not found." });
      return;
    }
    if (out.conflict) {
      res.status(409).json({
        error:
          "Document was manually edited while AI revision was running. Please regenerate against the latest draft.",
        currentRevision: out.currentRevision,
      });
      return;
    }
    res.json({ document: out.document });
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : "Failed to accept revision.",
    });
  }
});

documentsRouter.post("/document-jobs/:jobId/reject", async (req: Request, res: Response) => {
  const ok = await rejectRevisionJob(paramStr(req.params.jobId), req.user!.id);
  if (!ok) {
    res.status(404).json({ error: "Revision job not found or not pending." });
    return;
  }
  res.json({ ok: true });
});

// ---------- PDF Bytes, Save, Capabilities & Native-to-PDF Derivative ----------
documentsRouter.get("/documents/:documentId/pdf", async (req: Request, res: Response) => {
  const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  const assetId =
    found.draftRow?.draft_pdf_asset_id || found.currentVersionRow?.pdf_asset_id;
  if (!assetId) {
    res.status(404).json({ error: "No PDF bytes stored for this document." });
    return;
  }
  const { meta, buffer } = await readFileAssetBuffer(assetId);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    buildContentDisposition("inline", meta.original_filename)
  );
  res.send(buffer);
});

documentsRouter.post(
  "/documents/:documentId/pdf/save",
  upload.single("file"),
  async (req: Request, res: Response) => {
    if (!req.file) {
      res.status(422).json({ error: "PDF file payload is required." });
      return;
    }
    try {
      const doc = await savePdfBytesVersion({
        documentId: paramStr(req.params.documentId),
        ownerId: req.user!.id,
        createdBy: actorName(req),
        buffer: req.file.buffer,
        filename: req.file.originalname,
        changeSummary: req.body?.changeSummary,
      });
      if (!doc) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      if (doc === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.json({ document: doc });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "Failed to save PDF.",
      });
    }
  }
);

documentsRouter.post(
  "/documents/:documentId/pdf/save-as",
  upload.single("file"),
  async (req: Request, res: Response) => {
    if (!req.file) {
      res.status(422).json({ error: "PDF file payload is required." });
      return;
    }
    try {
      const doc = await saveAsNewPdfDocument({
        sourceDocumentId: paramStr(req.params.documentId),
        ownerId: req.user!.id,
        createdBy: actorName(req),
        buffer: req.file.buffer,
        title: req.body?.title,
      });
      if (!doc) {
        res.status(404).json({ error: "Source document not found." });
        return;
      }
      if (doc === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.status(201).json({ document: doc });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "Save As New PDF failed.",
      });
    }
  }
);

documentsRouter.post(
  "/documents/:documentId/open-as-pdf",
  async (req: Request, res: Response) => {
    const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
    if (!found) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    if (found === "forbidden") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    if (found.row.editor_type === "pdf") {
      res.json({ document: found.document });
      return;
    }
    try {
      const nativeJson = found.document.draft?.nativeJson as
        | (Record<string, unknown> & Partial<VisualDocumentRepresentationV1>)
        | undefined;
      const isVisualDoc = nativeJson?.format === "briefready_visual_document";
      const pdfNeedsSync = Boolean(isVisualDoc && nativeJson?.pdfNeedsSync);

      // Reuse existing PDF derivative for the same source document + version when up-to-date
      if (found.row.current_version_id && !pdfNeedsSync) {
        const db = getDb();
        const existingPdfRow = (await db
          .prepare(
            `SELECT id FROM documents
             WHERE owner_id = ? AND editor_type = 'pdf'
               AND origin_document_id = ? AND origin_version_id = ?
             ORDER BY updated_at DESC LIMIT 1`
          )
          .get(req.user!.id, found.row.id, found.row.current_version_id)) as
          | { id: string }
          | undefined;
        if (existingPdfRow) {
          const existingAuth = await getAuthorizedDocument(existingPdfRow.id, req.user!.id);
          if (existingAuth && existingAuth !== "forbidden") {
            res.json({ document: existingAuth.document, reused: true });
            return;
          }
        }
      }

      let pdfBuffer: Buffer;
      if (isVisualDoc && nativeJson) {
        if (pdfNeedsSync) {
          const fullHtml = buildFullHtmlFromSnapshot(
            nativeJson as VisualDocumentRepresentationV1
          );
          pdfBuffer = await renderVisualDesignPdfBuffer(
            fullHtml,
            (nativeJson as VisualDocumentRepresentationV1).appearance
          );
        } else {
          const saved = await getSavedVisualDocumentPdf(found.row.id, req.user!.id);
          if (saved.status !== "ok") {
            throw new Error("Failed to render visual document PDF.");
          }
          pdfBuffer = saved.buffer;
        }
      } else {
        const tiptapJson = nativeJson || { type: "doc", content: [] };
        const pageCfg = found.document.draft!.pageConfiguration;
        const html = renderDocumentToHtml({
          title: found.row.title,
          tiptapJson,
          themeConfig: found.document.draft!.themeConfiguration,
          pageConfig: pageCfg,
          versionNumber: found.document.currentVersion?.versionNumber,
        });
        pdfBuffer = await renderHtmlToPdfBuffer({
          html,
          pageConfig: pageCfg,
          title: found.row.title,
        });
      }

      const pdfDoc = await importPdfIntoProject({
        projectId: found.row.project_id,
        ownerId: req.user!.id,
        createdBy: actorName(req),
        filename: `${found.row.title}.pdf`,
        buffer: pdfBuffer,
        title: `${found.row.title} (PDF Derivative)`,
        originDocumentId: found.row.id,
        originVersionId: found.row.current_version_id,
      });
      res.status(201).json({ document: pdfDoc });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "Failed to create PDF derivative.",
      });
    }
  }
);

documentsRouter.get("/documents/:documentId/capabilities", async (req: Request, res: Response) => {
  const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.json({ capabilities: getPdfEditingCapabilities() });
});

documentsRouter.get("/documents/:documentId/pdf/objects", async (req: Request, res: Response) => {
  const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  const assetId = found.draftRow?.draft_pdf_asset_id || found.currentVersionRow?.pdf_asset_id;
  if (!assetId) {
    res.status(404).json({ error: "No PDF bytes stored for this document." });
    return;
  }
  const pageIndex = Math.max(0, Number(req.query.pageIndex ?? 0) || 0);
  try {
    const { buffer } = await readFileAssetBuffer(assetId);
    const inspection = await inspectPdfPageObjects(buffer, pageIndex);
    res.json(inspection);
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : "Failed to inspect PDF page objects.",
    });
  }
});

documentsRouter.post("/documents/:documentId/pdf/edit-text", async (req: Request, res: Response) => {
  const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  const assetId = found.draftRow?.draft_pdf_asset_id || found.currentVersionRow?.pdf_asset_id;
  if (!assetId) {
    res.status(404).json({ error: "No PDF bytes stored for this document." });
    return;
  }
  const { pageIndex, action, bbox, newText, fontSize, colorHex, fontName, align, bgColorHex } =
    req.body ?? {};
  if (
    typeof pageIndex !== "number" ||
    !Array.isArray(bbox) ||
    bbox.length !== 4 ||
    !["replace", "delete", "add"].includes(action)
  ) {
    res.status(422).json({ error: "pageIndex, valid action, and 4-element bbox are required." });
    return;
  }
  try {
    const { buffer } = await readFileAssetBuffer(assetId);
    const edited = await editPdfTextObject(buffer, {
      pageIndex,
      action,
      bbox: bbox as [number, number, number, number],
      newText,
      fontSize: typeof fontSize === "number" ? fontSize : undefined,
      colorHex,
      fontName,
      align,
      bgColorHex,
    });
    const updated = await savePdfBytesVersion({
      documentId: found.row.id,
      ownerId: req.user!.id,
      createdBy: actorName(req),
      buffer: edited.buffer,
      filename: `${found.row.title}.pdf`,
      changeSummary:
        action === "delete"
          ? `Deleted PDF text on page ${pageIndex + 1}`
          : action === "add"
          ? `Added PDF text on page ${pageIndex + 1}`
          : `Edited PDF text on page ${pageIndex + 1}`,
    });
    res.json({
      document: updated,
      fontSubstituted: edited.fontSubstituted,
      appliedFont: edited.appliedFont,
    });
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : "Failed to edit PDF text.",
    });
  }
});

documentsRouter.post(
  "/documents/:documentId/pdf/edit-image",
  upload.single("image"),
  async (req: Request, res: Response) => {
    const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
    if (!found) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    if (found === "forbidden") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    const assetId = found.draftRow?.draft_pdf_asset_id || found.currentVersionRow?.pdf_asset_id;
    if (!assetId) {
      res.status(404).json({ error: "No PDF bytes stored for this document." });
      return;
    }
    try {
      const pageIndex = Number(req.body?.pageIndex ?? 0);
      const action = req.body?.action as "delete" | "replace" | "move_resize" | "add";
      const xref = req.body?.xref ? Number(req.body.xref) : undefined;
      const oldBbox = req.body?.oldBbox
        ? (typeof req.body.oldBbox === "string" ? JSON.parse(req.body.oldBbox) : req.body.oldBbox)
        : undefined;
      const newBbox = req.body?.newBbox
        ? (typeof req.body.newBbox === "string" ? JSON.parse(req.body.newBbox) : req.body.newBbox)
        : undefined;
      const rotate = req.body?.rotate ? Number(req.body.rotate) : 0;
      if (!["delete", "replace", "move_resize", "add"].includes(action)) {
        res.status(422).json({ error: "Invalid image action." });
        return;
      }
      const { buffer } = await readFileAssetBuffer(assetId);
      const ext = req.file?.originalname.split(".").pop() || "png";
      const nextBuf = await editPdfImageObject(buffer, {
        pageIndex,
        action,
        xref,
        oldBbox,
        newBbox,
        rotate,
        imageBuffer: req.file?.buffer,
        imageExt: ext,
      });
      const updated = await savePdfBytesVersion({
        documentId: found.row.id,
        ownerId: req.user!.id,
        createdBy: actorName(req),
        buffer: nextBuf,
        filename: `${found.row.title}.pdf`,
        changeSummary: `PDF image ${action} on page ${pageIndex + 1}`,
      });
      res.json({ document: updated });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "Failed to edit PDF image.",
      });
    }
  }
);

documentsRouter.post("/documents/:documentId/pdf/extract-pages", async (req: Request, res: Response) => {
  const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  const assetId = found.draftRow?.draft_pdf_asset_id || found.currentVersionRow?.pdf_asset_id;
  if (!assetId) {
    res.status(404).json({ error: "No PDF bytes stored for this document." });
    return;
  }
  const pageIndices = Array.isArray(req.body?.pageIndices)
    ? (req.body.pageIndices as number[]).filter((n) => Number.isInteger(n) && n >= 0)
    : [];
  if (pageIndices.length === 0) {
    res.status(422).json({ error: "At least one valid 0-based page index is required." });
    return;
  }
  try {
    const { buffer } = await readFileAssetBuffer(assetId);
    const srcPdf = await PDFDocument.load(buffer);
    const total = srcPdf.getPageCount();
    const valid = pageIndices.filter((i) => i < total);
    if (valid.length === 0) {
      res.status(422).json({ error: "Selected page indices are out of range." });
      return;
    }
    const outPdf = await PDFDocument.create();
    const copied = await outPdf.copyPages(srcPdf, valid);
    copied.forEach((p) => outPdf.addPage(p));
    const outBytes = Buffer.from(await outPdf.save());
    const title =
      typeof req.body?.title === "string" && req.body.title.trim()
        ? req.body.title.trim()
        : `${found.row.title} (Extracted Pages)`;
    const created = await saveAsNewPdfDocument({
      sourceDocumentId: found.row.id,
      ownerId: req.user!.id,
      createdBy: actorName(req),
      buffer: outBytes,
      title,
    });
    res.status(201).json({ document: created });
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : "Failed to extract PDF pages.",
    });
  }
});

documentsRouter.post("/documents/:documentId/pdf/split", async (req: Request, res: Response) => {
  const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  const assetId = found.draftRow?.draft_pdf_asset_id || found.currentVersionRow?.pdf_asset_id;
  if (!assetId) {
    res.status(404).json({ error: "No PDF bytes stored for this document." });
    return;
  }
  const splitAfterPage = Number(req.body?.splitAfterPage ?? 1);
  try {
    const { buffer } = await readFileAssetBuffer(assetId);
    const srcPdf = await PDFDocument.load(buffer);
    const total = srcPdf.getPageCount();
    if (total < 2 || !Number.isInteger(splitAfterPage) || splitAfterPage < 1 || splitAfterPage >= total) {
      res.status(422).json({
        error: `splitAfterPage must be between 1 and ${Math.max(1, total - 1)} for a ${total}-page PDF.`,
      });
      return;
    }
    const part1Indices = Array.from({ length: splitAfterPage }, (_, i) => i);
    const part2Indices = Array.from({ length: total - splitAfterPage }, (_, i) => i + splitAfterPage);

    const buildPart = async (indices: number[], suffix: string) => {
      const partPdf = await PDFDocument.create();
      const copied = await partPdf.copyPages(srcPdf, indices);
      copied.forEach((p) => partPdf.addPage(p));
      const bytes = Buffer.from(await partPdf.save());
      return saveAsNewPdfDocument({
        sourceDocumentId: found.row.id,
        ownerId: req.user!.id,
        createdBy: actorName(req),
        buffer: bytes,
        title: `${found.row.title} (${suffix})`,
      });
    };

    const part1 = await buildPart(part1Indices, `Pages 1-${splitAfterPage}`);
    const part2 = await buildPart(part2Indices, `Pages ${splitAfterPage + 1}-${total}`);
    res.status(201).json({ documents: [part1, part2] });
  } catch (err) {
    res.status(422).json({
      error: err instanceof Error ? err.message : "Failed to split PDF.",
    });
  }
});

// ---------- Versions ----------
documentsRouter.get("/documents/:documentId/versions", async (req: Request, res: Response) => {
  const versions = await listDocumentVersions(paramStr(req.params.documentId), req.user!.id);
  if (!versions) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (versions === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.json({ versions });
});

documentsRouter.post(
  "/documents/:documentId/versions",
  async (req: Request, res: Response) => {
    try {
      const result = await createVisualDocumentVersion({
        documentId: paramStr(req.params.documentId),
        ownerId: req.user!.id,
        createdBy: actorName(req),
        versionName:
          typeof req.body?.versionName === "string" ? req.body.versionName : "",
        versionDescription:
          typeof req.body?.versionDescription === "string"
            ? req.body.versionDescription
            : undefined,
        expectedDraftRevision:
          typeof req.body?.expectedDraftRevision === "number"
            ? req.body.expectedDraftRevision
            : undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      if (err instanceof VisualVersionError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to create version.",
      });
    }
  }
);

documentsRouter.get(
  "/documents/:documentId/versions/:versionId/pdf",
  async (req: Request, res: Response) => {
    try {
      const out = await getHistoricalVersionPdf(
        paramStr(req.params.documentId),
        paramStr(req.params.versionId),
        req.user!.id
      );
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        buildContentDisposition("inline", out.filename)
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.send(out.buffer);
    } catch (err) {
      if (err instanceof VisualVersionError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to load historical PDF.",
      });
    }
  }
);

documentsRouter.get(
  "/documents/:documentId/versions/:versionId",
  async (req: Request, res: Response) => {
    const ver = await getDocumentVersion(
      paramStr(req.params.documentId),
      paramStr(req.params.versionId),
      req.user!.id
    );
    if (!ver) {
      res.status(404).json({ error: "Version not found." });
      return;
    }
    if (ver === "forbidden") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    res.json({ version: ver });
  }
);

documentsRouter.get(
  "/documents/:documentId/versions/:versionId/preview",
  async (req: Request, res: Response) => {
    const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
    if (!found) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    if (found === "forbidden") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    const ver = await getDocumentVersion(
      paramStr(req.params.documentId),
      paramStr(req.params.versionId),
      req.user!.id
    );
    if (!ver || ver === "forbidden") {
      res.status(404).json({ error: "Version not found." });
      return;
    }
    if (found.row.editor_type === "pdf") {
      if (!ver.pdfAssetId) {
        res.status(404).json({ error: "PDF bytes missing." });
        return;
      }
      res.json({
        editorType: "pdf",
        assetUrl: `/api/assets/${ver.pdfAssetId}`,
        versionNumber: ver.versionNumber,
      });
      return;
    }
    const html = renderDocumentToHtml({
      title: found.row.title,
      tiptapJson: ver.nativeJson || { type: "doc", content: [] },
      themeConfig: ver.themeSnapshot,
      pageConfig: ver.pageConfigurationSnapshot,
      versionNumber: ver.versionNumber,
    });
    res.json({ editorType: "native", html, versionNumber: ver.versionNumber });
  }
);

documentsRouter.post(
  "/documents/:documentId/versions/compare",
  async (req: Request, res: Response) => {
    const { leftVersionId, rightVersionId } = req.body ?? {};
    if (!leftVersionId || !rightVersionId) {
      res.status(422).json({ error: "leftVersionId and rightVersionId are required." });
      return;
    }
    try {
      const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
      if (!found) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      if (found === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      const nj = found.document.draft?.nativeJson as { format?: string } | undefined;
      if (found.row.editor_type === "native" && nj?.format === "briefready_visual_document") {
        const diff = await compareVisualDocumentVersions({
          documentId: paramStr(req.params.documentId),
          ownerId: req.user!.id,
          leftVersionId,
          rightVersionId,
        });
        res.json({ comparison: diff });
        return;
      }

      const diff = await compareDocumentVersions({
        documentId: paramStr(req.params.documentId),
        ownerId: req.user!.id,
        leftVersionId,
        rightVersionId,
      });
      if (!diff) {
        res.status(404).json({ error: "Document or version not found." });
        return;
      }
      if (diff === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.json({ comparison: diff });
    } catch (err) {
      if (err instanceof VisualVersionError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(422).json({
        error: err instanceof Error ? err.message : "Comparison failed.",
      });
    }
  }
);

documentsRouter.post(
  "/documents/:documentId/versions/:versionId/restore",
  async (req: Request, res: Response) => {
    try {
      const found = await getAuthorizedDocument(paramStr(req.params.documentId), req.user!.id);
      if (!found) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      if (found === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      const nj = found.document.draft?.nativeJson as { format?: string } | undefined;
      if (found.row.editor_type === "native" && nj?.format === "briefready_visual_document") {
        const result = await restoreVisualDocumentVersion({
          documentId: paramStr(req.params.documentId),
          versionId: paramStr(req.params.versionId),
          ownerId: req.user!.id,
          restoredBy: actorName(req),
          expectedDraftRevision:
            typeof req.body?.expectedDraftRevision === "number"
              ? req.body.expectedDraftRevision
              : undefined,
          createRecoveryCheckpoint:
            typeof req.body?.createRecoveryCheckpoint === "boolean"
              ? req.body.createRecoveryCheckpoint
              : true,
        });
        res.json(result);
        return;
      }

      const doc = await restoreDocumentVersion({
        documentId: paramStr(req.params.documentId),
        versionId: paramStr(req.params.versionId),
        ownerId: req.user!.id,
        createdBy: actorName(req),
      });
      if (!doc) {
        res.status(404).json({ error: "Document or version not found." });
        return;
      }
      if (doc === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.json({ document: doc });
    } catch (err) {
      if (err instanceof VisualVersionError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : "Restore failed.",
      });
    }
  }
);

// ---------- Exports ----------
documentsRouter.post(
  "/documents/:documentId/exports",
  async (req: Request, res: Response) => {
    const format = req.body?.format as ExportFormatType | undefined;
    const allowedFormats: ExportFormatType[] = [
      "pdf",
      "docx",
      "md",
      "txt",
      "png",
      "jpeg",
      "csv",
      "xlsx",
    ];
    if (!format || !allowedFormats.includes(format)) {
      res.status(422).json({ error: "Unsupported export format." });
      return;
    }
    try {
      const out = await exportDocumentVersion({
        documentId: paramStr(req.params.documentId),
        documentVersionId: req.body?.documentVersionId,
        ownerId: req.user!.id,
        createdBy: actorName(req),
        format,
        settings: req.body?.settings,
      });
      if (!out) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      if (out === "forbidden") {
        res.status(403).json({ error: "Access denied." });
        return;
      }
      res.status(201).json({ exportRecord: out });
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : "Export failed.",
      });
    }
  }
);

documentsRouter.get("/documents/:documentId/exports", async (req: Request, res: Response) => {
  const exportsList = await listDocumentExports(paramStr(req.params.documentId), req.user!.id);
  if (!exportsList) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  if (exportsList === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.json({ exports: exportsList });
});

documentsRouter.get("/exports/:exportId/download", async (req: Request, res: Response) => {
  const found = await getAuthorizedExportDownload(paramStr(req.params.exportId), req.user!.id);
  if (!found) {
    res.status(404).json({ error: "Export not found." });
    return;
  }
  if (found === "forbidden") {
    res.status(403).json({ error: "Access denied." });
    return;
  }
  res.setHeader("Content-Type", found.meta.content_type);
  res.setHeader(
    "Content-Disposition",
    buildContentDisposition("attachment", found.meta.original_filename)
  );
  res.send(found.buffer);
});

// ---------- Level 7: Export Centre ----------
documentsRouter.post(
  "/documents/:documentId/export-centre",
  async (req: Request, res: Response) => {
    const format = req.body?.format as ExportCentreDocFormat | undefined;
    const allowed: ExportCentreDocFormat[] = ["pdf", "docx", "html", "markdown", "png"];
    if (!format || !allowed.includes(format)) {
      res.status(400).json({ error: "Invalid document export format." });
      return;
    }
    try {
      const result = await exportVisualOrPdfDocument({
        documentId: paramStr(req.params.documentId),
        ownerId: req.user!.id,
        format,
        documentVersionId:
          typeof req.body?.documentVersionId === "string"
            ? req.body.documentVersionId
            : undefined,
        expectedDraftRevision:
          typeof req.body?.expectedDraftRevision === "number"
            ? req.body.expectedDraftRevision
            : undefined,
        filename:
          typeof req.body?.filename === "string" ? req.body.filename : undefined,
        pageRange:
          typeof req.body?.pageRange === "string" ? req.body.pageRange : undefined,
        imageDpi:
          req.body?.imageDpi === 96 || req.body?.imageDpi === 150 || req.body?.imageDpi === 200
            ? req.body.imageDpi
            : undefined,
        flattenAnnotations: Boolean(req.body?.flattenAnnotations),
      });
      res.status(201).json({ exportResult: result });
    } catch (err) {
      if (err instanceof ExportCentreError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : "Document export failed.",
      });
    }
  }
);

documentsRouter.post(
  "/projects/:projectId/export-data",
  async (req: Request, res: Response) => {
    const format = req.body?.format as ExportCentreDataFormat | undefined;
    const allowed: ExportCentreDataFormat[] = ["xlsx", "csv", "json"];
    if (!format || !allowed.includes(format)) {
      res.status(400).json({ error: "Invalid project data export format." });
      return;
    }
    try {
      const result = await exportProjectStructuredData({
        projectId: paramStr(req.params.projectId),
        ownerId: req.user!.id,
        format,
        filename:
          typeof req.body?.filename === "string" ? req.body.filename : undefined,
        worksheets: Array.isArray(req.body?.worksheets)
          ? (req.body.worksheets as ProjectWorksheetKey[])
          : undefined,
        csvCollections: Array.isArray(req.body?.csvCollections)
          ? (req.body.csvCollections as CsvCollectionKey[])
          : undefined,
      });
      res.status(201).json({ exportResult: result });
    } catch (err) {
      if (err instanceof ExportCentreError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : "Project data export failed.",
      });
    }
  }
);

documentsRouter.post(
  "/export-centre/bundle",
  async (req: Request, res: Response) => {
    const projectId = req.body?.projectId;
    if (typeof projectId !== "string" || !projectId.trim()) {
      res.status(400).json({ error: "projectId is required." });
      return;
    }
    try {
      const result = await exportCentreBundle({
        ownerId: req.user!.id,
        projectId,
        documentId:
          typeof req.body?.documentId === "string" ? req.body.documentId : undefined,
        documentVersionId:
          typeof req.body?.documentVersionId === "string"
            ? req.body.documentVersionId
            : undefined,
        expectedDraftRevision:
          typeof req.body?.expectedDraftRevision === "number"
            ? req.body.expectedDraftRevision
            : undefined,
        filename:
          typeof req.body?.filename === "string" ? req.body.filename : undefined,
        documentFormats: Array.isArray(req.body?.documentFormats)
          ? (req.body.documentFormats as ExportCentreDocFormat[])
          : [],
        projectDataFormats: Array.isArray(req.body?.projectDataFormats)
          ? (req.body.projectDataFormats as ExportCentreDataFormat[])
          : [],
        pageRange:
          typeof req.body?.pageRange === "string" ? req.body.pageRange : undefined,
        imageDpi:
          req.body?.imageDpi === 96 || req.body?.imageDpi === 150 || req.body?.imageDpi === 200
            ? req.body.imageDpi
            : undefined,
        worksheets: Array.isArray(req.body?.worksheets)
          ? (req.body.worksheets as ProjectWorksheetKey[])
          : undefined,
        csvCollections: Array.isArray(req.body?.csvCollections)
          ? (req.body.csvCollections as CsvCollectionKey[])
          : undefined,
      });
      res.status(201).json({ exportResult: result });
    } catch (err) {
      if (err instanceof ExportCentreError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : "Export bundle failed.",
      });
    }
  }
);

documentsRouter.get(
  "/export-centre/downloads/:assetId",
  async (req: Request, res: Response) => {
    const found = await getAuthorizedExportAsset(paramStr(req.params.assetId), req.user!.id);
    if (!found) {
      res.status(404).json({ error: "Export file not found." });
      return;
    }
    if (found === "forbidden") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    res.setHeader("Content-Type", found.meta.content_type);
    res.setHeader(
      "Content-Disposition",
      buildContentDisposition("attachment", found.meta.original_filename)
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.send(found.buffer);
  }
);

// ---------- Document Deletion ----------
documentsRouter.delete("/documents/:id", async (req: Request, res: Response) => {
  try {
    const result = await deleteDocumentForOwner(String(req.params.id), req.user!.id);
    if (result.status === "not_found") {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    if (result.status === "forbidden") {
      res.status(403).json({ error: "Access denied." });
      return;
    }
    res.json({ ok: true, deletedAssets: result.deletedAssets });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to delete document." });
  }
});

// ---------- User Editor Preferences ----------
documentsRouter.get("/editor-preferences", async (req: Request, res: Response) => {
  const db = getDb();
  const row = (await db
    .prepare("SELECT * FROM user_editor_preferences WHERE user_id = ?")
    .get(req.user!.id)) as {
    favourites_json: string;
    recent_assets_json: string;
    font_preferences_json: string;
    editor_preferences_json: string;
    updated_at: string;
  } | undefined;
  res.json({
    favourites: row ? JSON.parse(row.favourites_json) : [],
    recentAssets: row ? JSON.parse(row.recent_assets_json) : [],
    fontPreferences: row ? JSON.parse(row.font_preferences_json) : {},
    editorPreferences: row ? JSON.parse(row.editor_preferences_json) : {},
    updatedAt: row?.updated_at ?? null,
  });
});

documentsRouter.put("/editor-preferences", async (req: Request, res: Response) => {
  const db = getDb();
  const now = new Date().toISOString();
  const existing = (await db
    .prepare("SELECT * FROM user_editor_preferences WHERE user_id = ?")
    .get(req.user!.id)) as Record<string, string> | undefined;
  const fav = req.body?.favourites !== undefined ? JSON.stringify(req.body.favourites) : (existing?.favourites_json ?? "[]");
  const rec = req.body?.recentAssets !== undefined ? JSON.stringify(req.body.recentAssets) : (existing?.recent_assets_json ?? "[]");
  const fnt = req.body?.fontPreferences !== undefined ? JSON.stringify(req.body.fontPreferences) : (existing?.font_preferences_json ?? "{}");
  const edp = req.body?.editorPreferences !== undefined ? JSON.stringify(req.body.editorPreferences) : (existing?.editor_preferences_json ?? "{}");

  await db.prepare(
    `INSERT INTO user_editor_preferences (user_id, favourites_json, recent_assets_json, font_preferences_json, editor_preferences_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       favourites_json = excluded.favourites_json,
       recent_assets_json = excluded.recent_assets_json,
       font_preferences_json = excluded.font_preferences_json,
       editor_preferences_json = excluded.editor_preferences_json,
       updated_at = excluded.updated_at`
  ).run(req.user!.id, fav, rec, fnt, edp, now);

  void syncDocumentEcosystemToCloud(null, req.user!.id);
  res.json({ ok: true, updatedAt: now });
});

// ---------- Storage Usage Monitoring ----------
documentsRouter.get("/storage/usage", async (req: Request, res: Response) => {
  const db = getDb();
  const row = (await db
    .prepare("SELECT COUNT(*) AS count, COALESCE(SUM(byte_size), 0) AS bytes FROM file_assets WHERE owner_id = ?")
    .get(req.user!.id)) as { count?: number; bytes?: number } | undefined;
  res.json({
    userAssetCount: Number(row?.count ?? 0),
    userAssetBytes: Number(row?.bytes ?? 0),
    freeTierLimits: { databaseMb: 500, storageMb: 1024 },
  });
});
