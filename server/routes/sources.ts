import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import multer from "multer";
import { Router, type Request, type Response } from "express";
import { requireUser } from "../auth.js";
import {
  deleteSourceFromCloud,
  hydrateSingleProjectFromCloud,
  isCloudSyncEnabled,
  syncProjectToCloud,
  triggerProjectCloudSync,
} from "../cloudSync.js";
import {
  getDb,
  isPostgresAuthoritative,
  STORAGE_DIR,
  withTransaction,
} from "../db.js";
import { countProjectIndexedChunks } from "../intelligence/embeddings.js";
import {
  deleteSourceFromVectorIndex,
  enqueueSourcePipeline,
  reindexSourceVectors,
  shouldUseRemoteLocalWorker,
} from "../intelligence/pipeline.js";
import {
  BUCKET_ORIGINALS,
  buildOriginalObjectPath,
  createPrivateSignedUrl,
  deletePrivateStorageObjects,
  downloadPrivateStorageObject,
  isSupabaseConfigured,
  resolveProjectStorageAuth,
  uploadPrivateStorageObject,
} from "../supabase.js";
import { assertProjectAccess } from "../services/workspaceService.js";
import { paramStr } from "./routeParams.js";

export const sourcesRouter = Router({ mergeParams: true });
sourcesRouter.use(requireUser);

const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".txt",
  ".png",
  ".jpg",
  ".jpeg",
]);

const ALLOWED_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "image/png",
  "image/jpeg",
]);

function classifyFileType(
  ext: string
): "pdf" | "docx" | "txt" | "image" | null {
  if (ext === ".pdf") return "pdf";
  if (ext === ".docx") return "docx";
  if (ext === ".txt") return "txt";
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg") return "image";
  return null;
}

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const baseDir = isPostgresAuthoritative()
      ? path.join(os.tmpdir(), "briefready-upload-staging")
      : STORAGE_DIR;
    const projectDir = path.join(baseDir, paramStr(req.params.id));
    fs.mkdirSync(projectDir, { recursive: true });
    cb(null, projectDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB per file
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_MIMES.has(file.mimetype)) {
      cb(
        new Error(
          `Unsupported file type (${file.originalname}). Allowed: PDF, DOCX, TXT, PNG, JPG, JPEG.`
        )
      );
      return;
    }
    cb(null, true);
  },
});

interface SourceRow {
  id: string;
  project_id: string;
  owner_id: string;
  source_label: string;
  original_filename: string | null;
  sender_name: string | null;
  source_type: string;
  mime_type: string;
  storage_path: string | null;
  storage_bucket?: string | null;
  storage_object_path?: string | null;
  raw_text: string | null;
  file_size: number;
  processing_status: string;
  extraction_status: string;
  error_status: string | null;
  warnings_json?: string | null;
  processing_mode_used: "online" | "offline";
  uploaded_at: string;
  updated_at: string;
}

function sanitizeSource(row: SourceRow) {
  let warnings: string[] = [];
  if (row.warnings_json) {
    try {
      warnings = JSON.parse(row.warnings_json) as string[];
    } catch {
      warnings = [];
    }
  }
  return {
    id: row.id,
    project_id: row.project_id,
    source_label: row.source_label,
    original_filename: row.original_filename,
    sender_name: row.sender_name,
    source_type: row.source_type,
    mime_type: row.mime_type,
    has_file: Boolean(
      row.storage_path || (row.storage_bucket && row.storage_object_path)
    ),
    storage_bucket: row.storage_bucket ?? null,
    storage_object_path: row.storage_object_path ?? null,
    raw_text: row.raw_text,
    file_size: row.file_size,
    processing_status: row.processing_status,
    extraction_status: row.extraction_status,
    error_status: row.error_status,
    warnings,
    processing_mode_used: row.processing_mode_used,
    uploaded_at: row.uploaded_at,
    updated_at: row.updated_at,
  };
}

async function getProjectMode(projectId: string): Promise<{
  mode: "online" | "offline";
  provider: "sarvam" | "ollama";
  model: string;
}> {
  const db = getDb();
  const cfg = await db
    .prepare(
      "SELECT processing_mode, provider, model_identifier FROM project_processing_config WHERE project_id = ?"
    )
    .get<{
      processing_mode: "online" | "offline";
      provider: "sarvam" | "ollama";
      model_identifier: string;
    }>(projectId);

  return {
    mode: cfg?.processing_mode ?? "offline",
    provider: cfg?.provider ?? "ollama",
    model: cfg?.model_identifier ?? "qwen3:8b",
  };
}

sourcesRouter.get("/", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
  if (!access) return;
  const project = access.project;

  const db = getDb();
  let rows = (await db
    .prepare(
      "SELECT * FROM source_documents WHERE project_id = ? ORDER BY uploaded_at DESC"
    )
    .all(project.id)) as unknown as SourceRow[];

  const hasPendingRemoteSource =
    shouldUseRemoteLocalWorker("offline") &&
    rows.some(
      (r) =>
        r.processing_mode_used === "offline" &&
        ["Queued", "Extracting", "Normalizing", "Indexing"].includes(
          r.processing_status
        )
    );
  if (isCloudSyncEnabled() && hasPendingRemoteSource) {
    await hydrateSingleProjectFromCloud(project.id, req.user!.id).catch(
      () => undefined
    );
    rows = (await db
      .prepare(
        "SELECT * FROM source_documents WHERE project_id = ? ORDER BY uploaded_at DESC"
      )
      .all(project.id)) as unknown as SourceRow[];
  }

  res.json({ sources: rows.map(sanitizeSource) });
});

sourcesRouter.post("/message", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;

  const { content, source_label, sender_name } = req.body ?? {};
  if (typeof content !== "string" || content.trim().length === 0) {
    res.status(400).json({ error: "Client message text is required." });
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  const sourceId = `src_${crypto.randomUUID().slice(0, 12)}`;
  const jobId = `job_${crypto.randomUUID().slice(0, 12)}`;
  const cfg = await getProjectMode(project.id);
  const label =
    typeof source_label === "string" && source_label.trim()
      ? source_label.trim()
      : "Pasted Client Message";
  const sender =
    typeof sender_name === "string" && sender_name.trim()
      ? sender_name.trim()
      : null;

  await withTransaction(async (tx) => {
    await tx
      .prepare(
        `INSERT INTO source_documents (
          id, project_id, owner_id, source_label, original_filename, sender_name,
          source_type, mime_type, storage_path, raw_text, file_size,
          processing_status, extraction_status, error_status, processing_mode_used,
          uploaded_at, updated_at
        ) VALUES (?, ?, ?, ?, NULL, ?, 'message', 'text/plain', NULL, ?, ?, 'Queued', 'Queued', NULL, ?, ?, ?)`
      )
      .run(
        sourceId,
        project.id,
        req.user!.id,
        label,
        sender,
        content.trim(),
        Buffer.byteLength(content.trim(), "utf8"),
        cfg.mode,
        now,
        now
      );

    await tx
      .prepare(
        `INSERT INTO source_extractions (id, source_id, project_id, extracted_text, extraction_method, status, error_message, created_at, updated_at)
         VALUES (?, ?, ?, NULL, 'direct_message_preserve', 'Queued', NULL, ?, ?)`
      )
      .run(`ext_${crypto.randomUUID().slice(0, 12)}`, sourceId, project.id, now, now);

    await tx
      .prepare(
        `INSERT INTO processing_jobs (id, project_id, source_id, owner_id, processing_mode, provider, model_identifier, status, progress_pct, current_stage, attempt_count, max_attempts, error_message, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Queued', 0, 'Queued', 0, 3, NULL, ?, ?)`
      )
      .run(
        jobId,
        project.id,
        sourceId,
        req.user!.id,
        cfg.mode,
        cfg.provider,
        cfg.model,
        now,
        now
      );

    await tx
      .prepare("UPDATE projects SET updated_at = ? WHERE id = ?")
      .run(now, project.id);
  });

  enqueueSourcePipeline(sourceId, jobId);
  if (shouldUseRemoteLocalWorker(cfg.mode) && isCloudSyncEnabled()) {
    await syncProjectToCloud(project.id).catch(() => undefined);
  } else {
    triggerProjectCloudSync(project.id);
  }

  const created = (await db
    .prepare("SELECT * FROM source_documents WHERE id = ?")
    .get(sourceId)) as unknown as SourceRow;

  res.status(201).json({ source: sanitizeSource(created) });
});

sourcesRouter.post("/upload", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;

  upload.array("files", 10)(req, res, async (err) => {
    if (err) {
      res.status(400).json({ error: err.message || "File upload failed." });
      return;
    }

    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      res.status(400).json({ error: "Select at least one supported file." });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();
    const cfg = await getProjectMode(project.id);
    const createdJobs: Array<{ sourceId: string; jobId: string }> = [];
    const uploadedStoragePaths: string[] = [];
    const useSupabaseStorage = isSupabaseConfigured();
    const pgAuth = isPostgresAuthoritative();
    const storageAuth = resolveProjectStorageAuth(project.owner_id, req.user);

    if (pgAuth && !useSupabaseStorage) {
      for (const file of files) {
        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      }
      res.status(503).json({
        error: "Supabase Storage is required in production to persist uploaded files.",
      });
      return;
    }

    try {
      const prepared = await Promise.all(
        files.map(async (file) => {
          const ext = path.extname(file.originalname).toLowerCase();
          const sourceType = classifyFileType(ext) ?? "txt";
          const sourceId = `src_${crypto.randomUUID().slice(0, 12)}`;
          const jobId = `job_${crypto.randomUUID().slice(0, 12)}`;
          let storageBucket: string | null = null;
          let storageObjectPath: string | null = null;

          if (useSupabaseStorage) {
            storageBucket = BUCKET_ORIGINALS;
            storageObjectPath = buildOriginalObjectPath(
              project.owner_id,
              project.id,
              sourceId,
              file.originalname
            );
            await uploadPrivateStorageObject({
              ...storageAuth,
              bucket: BUCKET_ORIGINALS,
              objectPath: storageObjectPath,
              buffer: fs.readFileSync(file.path),
              contentType: file.mimetype || "application/octet-stream",
            });
            uploadedStoragePaths.push(storageObjectPath);
          }

          return {
            file,
            sourceType,
            sourceId,
            jobId,
            storageBucket,
            storageObjectPath,
          };
        })
      );

      try {
        await withTransaction(async (tx) => {
          for (const item of prepared) {
            const { file, sourceType, sourceId, jobId, storageBucket, storageObjectPath } = item;
            let rawText: string | null = null;
            if (sourceType === "txt") {
              rawText = fs.readFileSync(file.path, "utf8");
            }

            await tx
              .prepare(
                `INSERT INTO source_documents (
                  id, project_id, owner_id, source_label, original_filename, sender_name,
                  source_type, mime_type, storage_path, storage_bucket, storage_object_path, raw_text, file_size,
                  processing_status, extraction_status, error_status, processing_mode_used,
                  uploaded_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'Queued', 'Queued', NULL, ?, ?, ?)`
              )
              .run(
                sourceId,
                project.id,
                req.user!.id,
                file.originalname,
                file.originalname,
                sourceType,
                file.mimetype || "application/octet-stream",
                pgAuth ? null : file.path,
                storageBucket,
                storageObjectPath,
                rawText,
                file.size,
                cfg.mode,
                now,
                now
              );

            await tx
              .prepare(
                `INSERT INTO source_extractions (id, source_id, project_id, extracted_text, extraction_method, status, error_message, created_at, updated_at)
                 VALUES (?, ?, ?, NULL, 'queued', 'Queued', NULL, ?, ?)`
              )
              .run(
                `ext_${crypto.randomUUID().slice(0, 12)}`,
                sourceId,
                project.id,
                now,
                now
              );

            await tx
              .prepare(
                `INSERT INTO processing_jobs (id, project_id, source_id, owner_id, processing_mode, provider, model_identifier, status, progress_pct, current_stage, attempt_count, max_attempts, error_message, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'Queued', 0, 'Queued', 0, 3, NULL, ?, ?)`
              )
              .run(
                jobId,
                project.id,
                sourceId,
                req.user!.id,
                cfg.mode,
                cfg.provider,
                cfg.model,
                now,
                now
              );

            createdJobs.push({ sourceId, jobId });
          }
          await tx
            .prepare("UPDATE projects SET updated_at = ? WHERE id = ?")
            .run(now, project.id);
        });
      } catch (dbErr) {
        if (uploadedStoragePaths.length > 0) {
          await deletePrivateStorageObjects({
            ...storageAuth,
            bucket: BUCKET_ORIGINALS,
            paths: uploadedStoragePaths,
          }).catch(() => undefined);
        }
        for (const file of files) {
          if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
        }
        throw dbErr;
      }
    } catch (uploadErr) {
      if (uploadedStoragePaths.length > 0) {
        await deletePrivateStorageObjects({
          ...storageAuth,
          bucket: BUCKET_ORIGINALS,
          paths: uploadedStoragePaths,
        }).catch(() => undefined);
      }
      for (const file of files) {
        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      }
      res.status(400).json({
        error:
          uploadErr instanceof Error
            ? uploadErr.message
            : "Failed to store uploaded file.",
      });
      return;
    }

    if (pgAuth && useSupabaseStorage) {
      for (const file of files) {
        if (fs.existsSync(file.path)) {
          fs.unlinkSync(file.path);
        }
      }
    }

    for (const item of createdJobs) {
      enqueueSourcePipeline(item.sourceId, item.jobId);
    }
    if (shouldUseRemoteLocalWorker(cfg.mode) && isCloudSyncEnabled()) {
      await syncProjectToCloud(project.id).catch(() => undefined);
    } else {
      triggerProjectCloudSync(project.id);
    }

    const createdRows = await Promise.all(
      createdJobs.map(async ({ sourceId }) =>
        sanitizeSource(
          (await db
            .prepare("SELECT * FROM source_documents WHERE id = ?")
            .get(sourceId)) as unknown as SourceRow
        )
      )
    );

    res.status(201).json({ sources: createdRows });
  });
});

sourcesRouter.get("/:sourceId/file", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
  if (!access) return;
  const project = access.project;

  const db = getDb();
  const row = (await db
    .prepare(
      "SELECT * FROM source_documents WHERE id = ? AND project_id = ?"
    )
    .get(paramStr(req.params.sourceId), project.id)) as SourceRow | undefined;

  if (!row) {
    res.status(404).json({ error: "Source not found." });
    return;
  }

  if (row.storage_path && fs.existsSync(row.storage_path)) {
    res.setHeader("Content-Type", row.mime_type);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(row.original_filename || row.source_label)}"`
    );
    fs.createReadStream(row.storage_path).pipe(res);
    return;
  }

  if (row.storage_bucket && row.storage_object_path && isSupabaseConfigured()) {
    try {
      const buf = await downloadPrivateStorageObject({
        ...resolveProjectStorageAuth(project.owner_id, req.user),
        bucket: row.storage_bucket,
        objectPath: row.storage_object_path,
      });
      res.setHeader("Content-Type", row.mime_type);
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${encodeURIComponent(row.original_filename || row.source_label)}"`
      );
      res.send(buf);
      return;
    } catch (err) {
      res.status(503).json({
        error:
          err instanceof Error
            ? err.message
            : "Could not retrieve source file from private storage.",
      });
      return;
    }
  }

  res.status(404).json({ error: "No stored binary file for this source." });
});

sourcesRouter.post("/:sourceId/retry", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;

  const db = getDb();
  const row = (await db
    .prepare(
      "SELECT * FROM source_documents WHERE id = ? AND project_id = ?"
    )
    .get(paramStr(req.params.sourceId), project.id)) as SourceRow | undefined;

  if (!row) {
    res.status(404).json({ error: "Source not found." });
    return;
  }

  const now = new Date().toISOString();
  const cfg = await getProjectMode(project.id);
  const jobId = `job_${crypto.randomUUID().slice(0, 12)}`;

  await withTransaction(async (tx) => {
    await tx
      .prepare(
        `UPDATE source_documents
         SET processing_status = 'Queued', extraction_status = 'Queued', error_status = NULL, processing_mode_used = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(cfg.mode, now, row.id);

    await tx
      .prepare(
        `INSERT INTO processing_jobs (id, project_id, source_id, owner_id, processing_mode, provider, model_identifier, status, progress_pct, current_stage, attempt_count, max_attempts, error_message, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Queued', 0, 'Queued', 0, 3, NULL, ?, ?)`
      )
      .run(
        jobId,
        project.id,
        row.id,
        req.user!.id,
        cfg.mode,
        cfg.provider,
        cfg.model,
        now,
        now
      );
  });

  enqueueSourcePipeline(row.id, jobId);
  if (shouldUseRemoteLocalWorker(cfg.mode) && isCloudSyncEnabled()) {
    await syncProjectToCloud(project.id).catch(() => undefined);
  } else {
    triggerProjectCloudSync(project.id);
  }

  const updated = (await db
    .prepare("SELECT * FROM source_documents WHERE id = ?")
    .get(row.id)) as unknown as SourceRow;

  res.json({ source: sanitizeSource(updated) });
});

sourcesRouter.post("/:sourceId/reindex", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;
  const sourceId = paramStr(req.params.sourceId);

  const db = getDb();
  const row = (await db
    .prepare(
      "SELECT * FROM source_documents WHERE id = ? AND project_id = ?"
    )
    .get(sourceId, project.id)) as SourceRow | undefined;

  if (!row) {
    res.status(404).json({ error: "Source not found." });
    return;
  }

  try {
    const result = await reindexSourceVectors(project.id, sourceId);
    res.json({
      project_id: project.id,
      ...result,
      indexed_vectors_total: await countProjectIndexedChunks(project.id),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Vector re-indexing failed.",
    });
  }
});

sourcesRouter.get("/:sourceId/details", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
  if (!access) return;
  const project = access.project;

  const db = getDb();
  const row = (await db
    .prepare(
      "SELECT * FROM source_documents WHERE id = ? AND project_id = ?"
    )
    .get(paramStr(req.params.sourceId), project.id)) as SourceRow | undefined;

  if (!row) {
    res.status(404).json({ error: "Source not found." });
    return;
  }

  const blocks = await db
    .prepare(
      "SELECT * FROM content_blocks WHERE source_id = ? ORDER BY sequence_number ASC"
    )
    .all(row.id);

  const evidence = await db
    .prepare(
      "SELECT * FROM evidence_units WHERE source_id = ? ORDER BY created_at ASC"
    )
    .all(row.id);

  const jobs = await db
    .prepare(
      "SELECT * FROM processing_jobs WHERE source_id = ? ORDER BY created_at DESC"
    )
    .all(row.id);

  res.json({
    source: sanitizeSource(row),
    blocks,
    evidence,
    jobs,
  });
});

sourcesRouter.get(
  "/:sourceId/signed-url",
  async (req: Request, res: Response) => {
    const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
    if (!access) return;
    const project = access.project;
    const db = getDb();
    const row = await db
      .prepare(
        "SELECT storage_bucket, storage_object_path FROM source_documents WHERE id = ? AND project_id = ?"
      )
      .get<{ storage_bucket?: string | null; storage_object_path?: string | null }>(
        paramStr(req.params.sourceId),
        project.id
      );

    if (!row || !row.storage_bucket || !row.storage_object_path) {
      res.status(404).json({ error: "Private storage object not found." });
      return;
    }

    try {
      const signedUrl = await createPrivateSignedUrl({
        ...resolveProjectStorageAuth(project.owner_id, req.user),
        bucket: row.storage_bucket,
        objectPath: row.storage_object_path,
        expiresInSeconds: 120,
      });
      res.json({ signed_url: signedUrl, expires_in: 120 });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Failed to sign URL.",
      });
    }
  }
);

sourcesRouter.delete("/:sourceId", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;

  const db = getDb();
  const row = (await db
    .prepare(
      "SELECT * FROM source_documents WHERE id = ? AND project_id = ?"
    )
    .get(paramStr(req.params.sourceId), project.id)) as
    | (SourceRow & {
        storage_bucket?: string | null;
        storage_object_path?: string | null;
      })
    | undefined;

  if (!row) {
    res.status(404).json({ error: "Source not found." });
    return;
  }

  await db.prepare("DELETE FROM source_documents WHERE id = ?").run(row.id);
  await deleteSourceFromVectorIndex(project.id, row.id);

  if (row.storage_bucket && row.storage_object_path) {
    await deletePrivateStorageObjects({
      ...resolveProjectStorageAuth(project.owner_id, req.user),
      bucket: row.storage_bucket,
      paths: [row.storage_object_path],
    }).catch(() => undefined);
  }

  if (row.storage_path && fs.existsSync(row.storage_path)) {
    fs.unlinkSync(row.storage_path);
  }

  await deleteSourceFromCloud(project.id, row.id);
  triggerProjectCloudSync(project.id);
  res.json({ deleted: true, id: row.id });
});
