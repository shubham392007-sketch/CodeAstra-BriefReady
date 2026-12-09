import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type Request, type Response } from "express";
import { requireUser } from "../auth.js";
import {
  generateBriefExportFile,
  type ExportFormat,
} from "../briefs/exporter.js";
import {
  computeSectionEvidenceWarning,
  generateOrUpdateProjectBrief,
  getFullBriefState,
  regenerateSingleBriefSection,
  type Phase5BriefSection,
} from "../briefs/generator.js";
import { triggerProjectCloudSync } from "../cloudSync.js";
import { getDb } from "../db.js";
import {
  BUCKET_GENERATED,
  buildGeneratedObjectPath,
  createPrivateSignedUrl,
  downloadPrivateStorageObject,
  isSupabaseConfigured,
  resolveProjectStorageAuth,
  uploadPrivateStorageObject,
} from "../supabase.js";
import { assertProjectAccess } from "../services/workspaceService.js";
import { paramStr } from "./routeParams.js";

export const briefsRouter = Router({ mergeParams: true });
briefsRouter.use(requireUser);
briefsRouter.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const projectId = paramStr(req.params.id);
    res.on("finish", () => {
      if (res.statusCode < 400 && projectId) {
        triggerProjectCloudSync(projectId);
      }
    });
  }
  next();
});

briefsRouter.get("/", (req: Request, res: Response) => {
  const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
  if (!access) return;
  res.json(getFullBriefState(access.project.id));
});

briefsRouter.post("/generate", (req: Request, res: Response) => {
  const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;
  try {
    const preserveManual =
      req.body?.preserve_manual_edits === undefined
        ? true
        : Boolean(req.body.preserve_manual_edits);
    const changeSummary =
      typeof req.body?.change_summary === "string" &&
      req.body.change_summary.trim()
        ? req.body.change_summary.trim()
        : "Generated evidence-backed brief from latest analysis.";

    const state = generateOrUpdateProjectBrief({
      projectId: project.id,
      createdBy: req.user!.displayName || req.user!.email,
      changeSummary,
      preserveManualEdits: preserveManual,
    });
    res.status(201).json(state);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Brief generation failed.",
    });
  }
});

briefsRouter.post(
  "/sections/:sectionId/regenerate",
  (req: Request, res: Response) => {
    const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
    if (!access) return;
    const project = access.project;
    try {
      const state = regenerateSingleBriefSection({
        projectId: project.id,
        sectionId: paramStr(req.params.sectionId),
        createdBy: req.user!.displayName || req.user!.email,
      });
      res.json(state);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error ? err.message : "Section regeneration failed.",
      });
    }
  }
);

briefsRouter.put("/", (req: Request, res: Response) => {
  const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;

  const current = getFullBriefState(project.id);
  if (!current.brief) {
    res.status(404).json({ error: "No brief draft found for this project." });
    return;
  }

  const {
    executive_summary,
    sections,
    autosave = false,
    create_version = false,
    change_summary,
  } = req.body ?? {};

  const now = new Date().toISOString();
  const nextSummary =
    typeof executive_summary === "string"
      ? executive_summary
      : current.brief.executive_summary;

  let nextSections: Phase5BriefSection[] = current.brief.sections;
  let significantEdit = nextSummary !== current.brief.executive_summary;

  if (Array.isArray(sections)) {
    const prevById = new Map(
      current.brief.sections.map((s) => [s.section_id, s] as const)
    );
    nextSections = sections.map((raw) => {
      const s = raw as Phase5BriefSection;
      const prev = prevById.get(s.section_id);
      const contentChanged = prev ? prev.content !== s.content : true;
      const headingChanged = prev ? prev.heading !== s.heading : true;
      if (contentChanged || headingChanged) {
        significantEdit = true;
      }
      const isManual =
        Boolean(s.is_custom) ||
        Boolean(s.manually_edited) ||
        s.content !== s.generated_content ||
        (prev ? s.heading !== prev.heading : false);

      const merged: Phase5BriefSection = {
        section_id: s.section_id || `sec_${crypto.randomUUID().slice(0, 8)}`,
        key: s.key || `custom_${crypto.randomUUID().slice(0, 6)}`,
        heading: String(s.heading || "Untitled Section"),
        content: String(s.content ?? ""),
        generated_content:
          typeof s.generated_content === "string"
            ? s.generated_content
            : prev?.generated_content ?? "",
        requirement_refs: Array.isArray(s.requirement_refs)
          ? s.requirement_refs
          : [],
        evidence_refs: Array.isArray(s.evidence_refs) ? s.evidence_refs : [],
        editable: s.editable ?? true,
        visible: s.visible ?? true,
        is_custom: Boolean(s.is_custom),
        manually_edited: isManual,
        evidence_warning: null,
        status_tag: s.status_tag,
        last_modified:
          contentChanged || headingChanged ? now : s.last_modified || now,
      };
      merged.evidence_warning = computeSectionEvidenceWarning(merged);
      return merged;
    });
  }

  const db = getDb();
  const shouldCreateVersion =
    Boolean(create_version) || (!autosave && significantEdit);

  let nextVersionNum = current.brief.current_version_number;
  db.exec("BEGIN");
  try {
    if (shouldCreateVersion) {
      const maxRow = db
        .prepare(
          "SELECT MAX(version_number) AS max_v FROM brief_versions WHERE project_id = ?"
        )
        .get(project.id) as { max_v: number | null };
      nextVersionNum = (maxRow?.max_v ?? 0) + 1;

      db.prepare(
        `INSERT INTO brief_versions (
          id, brief_id, project_id, version_number, executive_summary,
          sections_json, checklist_json, created_by, change_summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `bver_${crypto.randomUUID().slice(0, 12)}`,
        current.brief.id,
        project.id,
        nextVersionNum,
        nextSummary,
        JSON.stringify(nextSections),
        JSON.stringify(current.checklist),
        req.user!.displayName || req.user!.email,
        typeof change_summary === "string" && change_summary.trim()
          ? change_summary.trim()
          : "Edited brief sections in Brief Studio.",
        now
      );
    }

    db.prepare(
      `UPDATE brief_drafts
       SET executive_summary = ?, sections_json = ?,
           current_version_number = ?,
           last_autosaved_at = CASE WHEN ? THEN ? ELSE last_autosaved_at END,
           updated_at = ?
       WHERE id = ?`
    ).run(
      nextSummary,
      JSON.stringify(nextSections),
      nextVersionNum,
      autosave ? 1 : 0,
      now,
      now,
      current.brief.id
    );

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  res.json(getFullBriefState(project.id));
});

briefsRouter.post("/versions", (req: Request, res: Response) => {
  const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;
  const current = getFullBriefState(project.id);
  if (!current.brief) {
    res.status(404).json({ error: "No brief draft found." });
    return;
  }

  const changeSummary =
    typeof req.body?.change_summary === "string" &&
    req.body.change_summary.trim()
      ? req.body.change_summary.trim()
      : "Manual version snapshot saved by freelancer.";

  const db = getDb();
  const now = new Date().toISOString();
  const maxRow = db
    .prepare(
      "SELECT MAX(version_number) AS max_v FROM brief_versions WHERE project_id = ?"
    )
    .get(project.id) as { max_v: number | null };
  const nextVersionNum = (maxRow?.max_v ?? 0) + 1;

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO brief_versions (
        id, brief_id, project_id, version_number, executive_summary,
        sections_json, checklist_json, created_by, change_summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `bver_${crypto.randomUUID().slice(0, 12)}`,
      current.brief.id,
      project.id,
      nextVersionNum,
      current.brief.executive_summary,
      JSON.stringify(current.brief.sections),
      JSON.stringify(current.checklist),
      req.user!.displayName || req.user!.email,
      changeSummary,
      now
    );

    db.prepare(
      "UPDATE brief_drafts SET current_version_number = ?, updated_at = ? WHERE id = ?"
    ).run(nextVersionNum, now, current.brief.id);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  res.status(201).json(getFullBriefState(project.id));
});

briefsRouter.post(
  "/versions/:versionId/restore",
  (req: Request, res: Response) => {
    const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
    if (!access) return;
    const project = access.project;
    const db = getDb();
    const targetVer = db
      .prepare("SELECT * FROM brief_versions WHERE id = ? AND project_id = ?")
      .get(paramStr(req.params.versionId), project.id) as
      | {
          id: string;
          brief_id: string;
          version_number: number;
          executive_summary: string;
          sections_json: string;
          checklist_json: string;
        }
      | undefined;

    if (!targetVer) {
      res.status(404).json({ error: "Brief version not found." });
      return;
    }

    const now = new Date().toISOString();
    const maxRow = db
      .prepare(
        "SELECT MAX(version_number) AS max_v FROM brief_versions WHERE project_id = ?"
      )
      .get(project.id) as { max_v: number | null };
    const nextVersionNum = (maxRow?.max_v ?? 0) + 1;

    db.exec("BEGIN");
    try {
      db.prepare(
        `UPDATE brief_drafts
         SET executive_summary = ?, sections_json = ?, current_version_number = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        targetVer.executive_summary,
        targetVer.sections_json,
        nextVersionNum,
        now,
        targetVer.brief_id
      );

      db.prepare(
        `INSERT INTO brief_versions (
          id, brief_id, project_id, version_number, executive_summary,
          sections_json, checklist_json, created_by, change_summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `bver_${crypto.randomUUID().slice(0, 12)}`,
        targetVer.brief_id,
        project.id,
        nextVersionNum,
        targetVer.executive_summary,
        targetVer.sections_json,
        targetVer.checklist_json,
        req.user!.displayName || req.user!.email,
        `Restored snapshot from v${targetVer.version_number}.`,
        now
      );

      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    res.json(getFullBriefState(project.id));
  }
);

briefsRouter.post("/checklist", (req: Request, res: Response) => {
  const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;
  const state = getFullBriefState(project.id);
  if (!state.brief) {
    res.status(404).json({ error: "Generate a brief first." });
    return;
  }

  const { description, category = "Manual Task", priority = "medium" } =
    req.body ?? {};
  if (typeof description !== "string" || !description.trim()) {
    res.status(400).json({ error: "Checklist description is required." });
    return;
  }

  const now = new Date().toISOString();
  const db = getDb();
  db.prepare(
    `INSERT INTO brief_checklist_items (
      id, brief_id, project_id, description, category, priority,
      related_requirement_id, related_req_code, evidence_refs_json,
      completed, is_custom, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, '[]', 0, 1, ?, ?)`
  ).run(
    `chk_${crypto.randomUUID().slice(0, 12)}`,
    state.brief.id,
    project.id,
    description.trim(),
    String(category),
    ["high", "medium", "low"].includes(priority) ? priority : "medium",
    now,
    now
  );

  res.status(201).json(getFullBriefState(project.id));
});

briefsRouter.patch("/checklist/:itemId", (req: Request, res: Response) => {
  const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;
  const itemId = paramStr(req.params.itemId);
  const db = getDb();
  const existing = db
    .prepare(
      "SELECT * FROM brief_checklist_items WHERE id = ? AND project_id = ?"
    )
    .get(itemId, project.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Checklist item not found." });
    return;
  }

  const { completed, description, priority, category } = req.body ?? {};
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE brief_checklist_items
     SET completed = ?, description = ?, priority = ?, category = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    typeof completed === "boolean"
      ? completed
        ? 1
        : 0
      : Number(existing.completed),
    typeof description === "string" && description.trim()
      ? description.trim()
      : String(existing.description),
    ["high", "medium", "low"].includes(priority)
      ? priority
      : String(existing.priority),
    typeof category === "string" && category.trim()
      ? category.trim()
      : String(existing.category),
    now,
    itemId
  );

  res.json(getFullBriefState(project.id));
});

briefsRouter.delete("/checklist/:itemId", (req: Request, res: Response) => {
  const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;
  const db = getDb();
  db.prepare(
    "DELETE FROM brief_checklist_items WHERE id = ? AND project_id = ?"
  ).run(paramStr(req.params.itemId), project.id);
  res.json(getFullBriefState(project.id));
});

briefsRouter.post("/exports", async (req: Request, res: Response) => {
  const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;
  const format = String(req.body?.format || "").toLowerCase() as ExportFormat;
  if (!["pdf", "docx", "md", "txt"].includes(format)) {
    res
      .status(400)
      .json({ error: "Unsupported export format. Use pdf, docx, md, or txt." });
    return;
  }

  try {
    const exportRecord = await generateBriefExportFile({
      projectId: project.id,
      format,
    });

    let storageBucket: string | null = null;
    let storageObjectPath: string | null = null;

    if (isSupabaseConfigured()) {
      const db = getDb();
      const row = db
        .prepare("SELECT file_path FROM brief_exports WHERE id = ?")
        .get(exportRecord.id) as { file_path: string } | undefined;
      if (row && fs.existsSync(row.file_path)) {
        const mimeMap: Record<ExportFormat, string> = {
          pdf: "application/pdf",
          docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          md: "text/markdown",
          txt: "text/plain",
        };
        const objectPath = buildGeneratedObjectPath(
          project.owner_id,
          project.id,
          exportRecord.brief_id,
          `v${exportRecord.version_number}`,
          exportRecord.filename
        );
        try {
          await uploadPrivateStorageObject({
            ...resolveProjectStorageAuth(project.owner_id, req.user),
            bucket: BUCKET_GENERATED,
            objectPath,
            buffer: fs.readFileSync(row.file_path),
            contentType: mimeMap[format],
          });
          storageBucket = BUCKET_GENERATED;
          storageObjectPath = objectPath;
          db.prepare(
            "UPDATE brief_exports SET storage_bucket = ?, storage_object_path = ? WHERE id = ?"
          ).run(BUCKET_GENERATED, objectPath, exportRecord.id);
        } finally {
          fs.rmSync(row.file_path, { force: true });
        }
      }
    }

    res.status(201).json({
      exportRecord: {
        ...exportRecord,
        storage_bucket: storageBucket,
        storage_object_path: storageObjectPath,
      },
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Export failed.",
    });
  }
});

briefsRouter.get(
  "/exports/:exportId/signed-url",
  async (req: Request, res: Response) => {
    const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
    if (!access) return;
    const project = access.project;
    const db = getDb();
    const record = db
      .prepare(
        "SELECT storage_bucket, storage_object_path FROM brief_exports WHERE id = ? AND project_id = ?"
      )
      .get(paramStr(req.params.exportId), project.id) as
      | { storage_bucket?: string | null; storage_object_path?: string | null }
      | undefined;

    if (!record?.storage_bucket || !record?.storage_object_path) {
      res.status(404).json({ error: "Private export object not found." });
      return;
    }

    try {
      const signedUrl = await createPrivateSignedUrl({
        ...resolveProjectStorageAuth(project.owner_id, req.user),
        bucket: record.storage_bucket,
        objectPath: record.storage_object_path,
        expiresInSeconds: 120,
      });
      res.json({ signed_url: signedUrl, expires_in: 120 });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed to sign export URL.",
      });
    }
  }
);

briefsRouter.get(
  "/exports/:exportId/download",
  async (req: Request, res: Response) => {
    const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
    if (!access) return;
    const project = access.project;
    const db = getDb();
    const record = db
      .prepare(
        "SELECT * FROM brief_exports WHERE id = ? AND project_id = ?"
      )
      .get(paramStr(req.params.exportId), project.id) as
      | {
          filename: string;
          file_path: string;
          storage_bucket?: string | null;
          storage_object_path?: string | null;
          format: ExportFormat;
        }
      | undefined;

    if (!record) {
      res.status(404).json({ error: "Exported file not found." });
      return;
    }

    const mimeMap: Record<ExportFormat, string> = {
      pdf: "application/pdf",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      md: "text/markdown; charset=utf-8",
      txt: "text/plain; charset=utf-8",
    };

    if (
      record.storage_bucket &&
      record.storage_object_path &&
      isSupabaseConfigured()
    ) {
      try {
        const buffer = await downloadPrivateStorageObject({
          ...resolveProjectStorageAuth(project.owner_id, req.user),
          bucket: record.storage_bucket,
          objectPath: record.storage_object_path,
        });
        res.setHeader("Content-Type", mimeMap[record.format]);
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${path.basename(record.filename)}"`
        );
        res.send(buffer);
        return;
      } catch (err) {
        if (!record.file_path || !fs.existsSync(record.file_path)) {
          res.status(503).json({
            error:
              err instanceof Error
                ? err.message
                : "Could not retrieve exported file from private storage.",
          });
          return;
        }
      }
    }

    if (!record.file_path || !fs.existsSync(record.file_path)) {
      res.status(404).json({ error: "Exported file not found on disk." });
      return;
    }

    res.setHeader("Content-Type", mimeMap[record.format]);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${path.basename(record.filename)}"`
    );
    fs.createReadStream(record.file_path).pipe(res);
  }
);
