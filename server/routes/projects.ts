import crypto from "node:crypto";
import fs from "node:fs";
import { Router, type Request, type Response } from "express";
import { requireUser } from "../auth.js";
import {
  deleteProjectFromCloud,
  hasCompletedFullUserHydration,
  hasLocalProjectsForUser,
  hydrateUserFromCloud,
  hydrateWorkspacesForUser,
  syncProjectToCloud,
  syncWorkspaceToCloud,
  triggerProjectCloudSync,
} from "../cloudSync.js";
import { decryptSecret, encryptSecret } from "../crypto.js";
import { getDb, isPostgresAuthoritative, withTransaction } from "../db.js";
import {
  computeProjectProgressCounts,
  computeProjectProgressCountsBatch,
} from "../reasoning/engine.js";
import {
  DEFAULT_OFFLINE_MODEL,
  DEFAULT_OLLAMA_BASE_URL,
  DEFAULT_ONLINE_MODEL,
  getCentralOllamaApiKey,
  getCentralSarvamApiKey,
  isCloudDeployment,
  isLoopbackUrl,
  testOllamaConnection,
  testSarvamConnection,
  validateOllamaEndpointUrl,
} from "../providers.js";
import { ProjectDocumentDataService } from "../services/projectDocumentDataService.js";
import {
  assertProjectAccess,
  ensureOwnerWorkspace,
  listAccessibleProjectsForUser,
  type ProjectRow,
} from "../services/workspaceService.js";
import { getLocalWorkerAvailability } from "../services/workerOrchestrator.js";
import {
  deletePrivateStorageObjects,
  isSupabaseConfigured,
} from "../supabase.js";
import { paramStr } from "./routeParams.js";

export const projectsRouter = Router();
projectsRouter.use(requireUser);

interface ConfigRow {
  id: string;
  project_id: string;
  processing_mode: "online" | "offline";
  provider: "sarvam" | "ollama";
  model_identifier: string;
  ollama_base_url: string | null;
  encrypted_api_key: string | null;
  key_iv: string | null;
  key_auth_tag: string | null;
  has_api_key: number;
  configuration_status: string;
  last_error: string | null;
  last_tested_at: string | null;
  created_at: string;
  updated_at: string;
}

export function sanitizeConfig(cfg: ConfigRow) {
  return {
    id: cfg.id,
    project_id: cfg.project_id,
    processing_mode: cfg.processing_mode,
    provider: cfg.provider,
    model_identifier: cfg.model_identifier,
    ollama_base_url: cfg.ollama_base_url,
    has_api_key: Boolean(cfg.has_api_key),
    configuration_status: cfg.configuration_status,
    last_error: cfg.last_error,
    last_tested_at: cfg.last_tested_at,
    created_at: cfg.created_at,
    updated_at: cfg.updated_at,
  };
}

export async function assertProjectOwnership(
  projectId: string,
  userId: string,
  res: Response
): Promise<ProjectRow | null> {
  const access = await assertProjectAccess(projectId, userId, res, "read");
  return access ? access.project : null;
}

projectsRouter.get("/", async (req: Request, res: Response) => {
  if (!isPostgresAuthoritative()) {
    await hydrateWorkspacesForUser(req.user!.id).catch(() => undefined);
    if (
      !(await hasLocalProjectsForUser(req.user!.id)) ||
      (process.env.VERCEL && !hasCompletedFullUserHydration(req.user!.id))
    ) {
      await hydrateUserFromCloud(req.user!.id);
    } else {
      void hydrateUserFromCloud(req.user!.id);
    }
    const ownedWs = await ensureOwnerWorkspace(req.user!);
    void syncWorkspaceToCloud(ownedWs.id).catch(() => undefined);
  } else {
    await ensureOwnerWorkspace(req.user!);
  }

  const db = getDb();
  const accessible = await listAccessibleProjectsForUser(req.user!.id);
  const projectIds = accessible.map((a) => a.project.id);

  if (projectIds.length === 0) {
    res.json({ projects: [] });
    return;
  }

  const placeholders = projectIds.map(() => "?").join(", ");
  const [cfgRows, countRows, progressMap] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM project_processing_config WHERE project_id IN (${placeholders})`
      )
      .all<ConfigRow>(...projectIds),
    db
      .prepare(
        `SELECT project_id, COUNT(*) as total
         FROM source_documents
         WHERE project_id IN (${placeholders})
         GROUP BY project_id`
      )
      .all<{ project_id: string; total: number }>(...projectIds),
    computeProjectProgressCountsBatch(projectIds),
  ]);

  const cfgByProject = new Map(cfgRows.map((c) => [c.project_id, c]));
  const countByProject = new Map(
    countRows.map((r) => [r.project_id, Number(r.total ?? 0)])
  );

  const items = accessible.map(({ project: p, access }) => {
    const cfg = cfgByProject.get(p.id);
    return {
      ...p,
      source_count: countByProject.get(p.id) ?? 0,
      processing_config: cfg ? sanitizeConfig(cfg) : null,
      progress_counts: progressMap.get(p.id),
      access_role: access.workspaceRole,
      project_permission: access.projectPermission,
      is_shared: !access.isOwner,
      workspace_name: access.workspaceName,
    };
  });

  res.json({ projects: items });
});

projectsRouter.get("/capabilities", async (_req: Request, res: Response) => {
  const cloud = isCloudDeployment();
  const pgMode = isPostgresAuthoritative();
  const centralSarvamConfigured = Boolean(getCentralSarvamApiKey());
  const workerSummary = await getLocalWorkerAvailability();

  let offlineAvailable = false;
  let offlineStatus = "Unavailable";
  let offlineDetail = workerSummary.detail;

  if (cloud || process.env.BRIEFREADY_USE_REMOTE_LOCAL_WORKER === "true") {
    if (
      (workerSummary.state === "online" || workerSummary.state === "busy") &&
      workerSummary.models_ready
    ) {
      offlineAvailable = true;
      offlineStatus = "Connected";
    } else if (workerSummary.state === "offline") {
      offlineAvailable = false;
      offlineStatus = "Offline";
    } else {
      offlineAvailable = false;
      offlineStatus = "Unavailable";
    }
  } else {
    const offlineCheck = await testOllamaConnection(
      DEFAULT_OLLAMA_BASE_URL,
      DEFAULT_OFFLINE_MODEL,
      getCentralOllamaApiKey()
    );
    offlineAvailable = offlineCheck.status === "Connected";
    offlineStatus = offlineCheck.status;
    offlineDetail = offlineCheck.detail;
  }

  res.json({
    cloud_deployment: cloud,
    authoritative_database: pgMode ? "postgres" : "sqlite",
    vector_backend: pgMode ? "pgvector" : "chromadb",
    online: {
      available: centralSarvamConfigured,
      provider: "sarvam",
      model: DEFAULT_ONLINE_MODEL,
      retrieval_mode: "keyword_only",
      semantic_available: false,
      rag_status: "cloud_embedding_not_configured",
      rag_detail: pgMode
        ? "Online Mode uses Sarvam AI generation with keyword-only PostgreSQL evidence matching; cloud vector embeddings are not configured."
        : "Online Mode uses Sarvam AI generation with keyword-only SQLite evidence matching; cloud vector embeddings are not configured.",
    },
    offline: {
      available: offlineAvailable,
      status: offlineStatus,
      detail: offlineDetail,
      provider: "ollama",
      model: DEFAULT_OFFLINE_MODEL,
      base_url_loopback: isLoopbackUrl(DEFAULT_OLLAMA_BASE_URL),
      retrieval_mode: offlineAvailable ? "hybrid" : "keyword_only",
      semantic_available: offlineAvailable,
    },
    worker: workerSummary,
  });
});

projectsRouter.post("/", async (req: Request, res: Response) => {
  const {
    name,
    client_name,
    category,
    description,
    processing_mode,
    sarvam_api_key,
    ollama_base_url,
    ollama_api_key,
  } = req.body ?? {};

  if (typeof name !== "string" || name.trim().length === 0) {
    res.status(400).json({ error: "Project name is required." });
    return;
  }

  if (processing_mode !== "online" && processing_mode !== "offline") {
    res.status(400).json({
      error: "processing_mode is required and must be 'online' or 'offline'.",
    });
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  const projectId = `prj_${crypto.randomUUID().slice(0, 12)}`;
  const configId = `cfg_${crypto.randomUUID().slice(0, 12)}`;

  const provider = processing_mode === "online" ? "sarvam" : "ollama";
  const modelIdentifier =
    processing_mode === "online" ? DEFAULT_ONLINE_MODEL : DEFAULT_OFFLINE_MODEL;
  const rawOllamaUrl =
    processing_mode === "offline"
      ? typeof ollama_base_url === "string" && ollama_base_url.trim()
        ? ollama_base_url.trim()
        : DEFAULT_OLLAMA_BASE_URL
      : null;

  let cleanOllamaUrl = rawOllamaUrl;
  if (processing_mode === "offline" && typeof ollama_base_url === "string" && ollama_base_url.trim()) {
    const urlCheck = validateOllamaEndpointUrl(ollama_base_url.trim());
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.reason || "Invalid Ollama endpoint URL." });
      return;
    }
    cleanOllamaUrl = urlCheck.normalizedUrl;
  }

  let encryptedKey: string | null = null;
  let keyIv: string | null = null;
  let keyAuthTag: string | null = null;
  let hasApiKey = 0;
  let initialStatus = "Not Configured";

  if (
    processing_mode === "online" &&
    typeof sarvam_api_key === "string" &&
    sarvam_api_key.trim().length > 0
  ) {
    const enc = encryptSecret(sarvam_api_key.trim());
    encryptedKey = enc.encrypted;
    keyIv = enc.iv;
    keyAuthTag = enc.authTag;
    hasApiKey = 1;
    initialStatus = "Saved (Untested)";
  } else if (processing_mode === "online") {
    initialStatus = getCentralSarvamApiKey() ? "Ready" : "Not Configured";
  } else if (processing_mode === "offline") {
    let testKey = getCentralOllamaApiKey();
    if (typeof ollama_api_key === "string" && ollama_api_key.trim().length > 0) {
      const enc = encryptSecret(ollama_api_key.trim());
      encryptedKey = enc.encrypted;
      keyIv = enc.iv;
      keyAuthTag = enc.authTag;
      hasApiKey = 1;
      testKey = ollama_api_key.trim();
    }
    const check = await testOllamaConnection(cleanOllamaUrl, modelIdentifier, testKey);
    initialStatus = check.status;
  }

  const ownerWs = await ensureOwnerWorkspace(req.user!);
  await withTransaction(async (tx) => {
    await tx
      .prepare(
        `INSERT INTO projects (id, owner_id, workspace_id, name, client_name, category, description, status_label, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Needs Input', ?, ?)`
      )
      .run(
        projectId,
        req.user!.id,
        ownerWs.id,
        name.trim(),
        typeof client_name === "string" && client_name.trim()
          ? client_name.trim()
          : null,
        typeof category === "string" && category.trim() ? category.trim() : null,
        typeof description === "string" && description.trim()
          ? description.trim()
          : null,
        now,
        now
      );

    await tx
      .prepare(
        `INSERT INTO project_processing_config (
          id, project_id, processing_mode, provider, model_identifier,
          ollama_base_url, encrypted_api_key, key_iv, key_auth_tag,
          has_api_key, configuration_status, last_error, last_tested_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`
      )
      .run(
        configId,
        projectId,
        processing_mode,
        provider,
        modelIdentifier,
        cleanOllamaUrl,
        encryptedKey,
        keyIv,
        keyAuthTag,
        hasApiKey,
        initialStatus,
        now,
        now
      );
  });

  const created = (await db
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get<ProjectRow>(projectId))!;
  const cfg = (await db
    .prepare("SELECT * FROM project_processing_config WHERE id = ?")
    .get<ConfigRow>(configId))!;

  await syncWorkspaceToCloud(ownerWs.id).catch(() => undefined);
  await syncProjectToCloud(projectId);

  res.status(201).json({
    project: {
      ...created,
      source_count: 0,
      processing_config: sanitizeConfig(cfg),
      access_role: "owner",
      project_permission: "editor",
      is_shared: false,
      workspace_name: ownerWs.name,
    },
  });
});

projectsRouter.get("/:id", async (req: Request, res: Response) => {
  const projectId = paramStr(req.params.id);
  const db = getDb();
  if (!isPostgresAuthoritative()) {
    const localCheck = await db
      .prepare("SELECT id FROM projects WHERE id = ?")
      .get(projectId);
    if (!localCheck) {
      await hydrateWorkspacesForUser(req.user!.id).catch(() => undefined);
      await hydrateUserFromCloud(req.user!.id, true);
    }
  }
  const access = await assertProjectAccess(projectId, req.user!.id, res, "read");
  if (!access) return;
  const project = access.project;
  const [cfg, countRow, progressCounts] = await Promise.all([
    db
      .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
      .get<ConfigRow>(project.id),
    db
      .prepare("SELECT COUNT(*) as total FROM source_documents WHERE project_id = ?")
      .get<{ total: number }>(project.id),
    computeProjectProgressCounts(project.id),
  ]);

  res.json({
    project: {
      ...project,
      source_count: Number(countRow?.total ?? 0),
      processing_config: cfg ? sanitizeConfig(cfg) : null,
      progress_counts: progressCounts,
      access_role: access.workspaceRole,
      project_permission: access.projectPermission,
      is_shared: !access.isOwner,
      workspace_name: access.workspaceName,
    },
  });
});

projectsRouter.get("/:id/document-data", async (req: Request, res: Response) => {
  const project = await assertProjectOwnership(paramStr(req.params.id), req.user!.id, res);
  if (!project) return;

  const data = await ProjectDocumentDataService.getProjectDocumentData(
    project.id,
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
  res.json(data);
});

projectsRouter.patch("/:id", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "edit");
  if (!access) return;
  const project = access.project;

  const { name, client_name, category, description } = req.body ?? {};
  const nextName =
    typeof name === "string" && name.trim() ? name.trim() : project.name;
  const nextClient =
    client_name !== undefined
      ? typeof client_name === "string" && client_name.trim()
        ? client_name.trim()
        : null
      : project.client_name;
  const nextCat =
    category !== undefined
      ? typeof category === "string" && category.trim()
        ? category.trim()
        : null
      : project.category;
  const nextDesc =
    description !== undefined
      ? typeof description === "string" && description.trim()
        ? description.trim()
        : null
      : project.description;

  const now = new Date().toISOString();
  const db = getDb();
  await db
    .prepare(
      `UPDATE projects SET name = ?, client_name = ?, category = ?, description = ?, updated_at = ? WHERE id = ?`
    )
    .run(nextName, nextClient, nextCat, nextDesc, now, project.id);

  const updated = (await db
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get<ProjectRow>(project.id))!;
  await syncProjectToCloud(project.id);
  res.json({ project: updated });
});

projectsRouter.delete("/:id", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "owner");
  if (!access) return;
  const project = access.project;

  const db = getDb();
  const sources = await db
    .prepare(
      "SELECT storage_path, storage_bucket, storage_object_path FROM source_documents WHERE project_id = ?"
    )
    .all<{
      storage_path: string | null;
      storage_bucket: string | null;
      storage_object_path: string | null;
    }>(project.id);
  const exports = await db
    .prepare(
      "SELECT file_path, storage_bucket, storage_object_path FROM brief_exports WHERE project_id = ?"
    )
    .all<{
      file_path: string | null;
      storage_bucket: string | null;
      storage_object_path: string | null;
    }>(project.id);

  await db.prepare("DELETE FROM projects WHERE id = ?").run(project.id);
  await deleteProjectFromCloud(project.id);

  if (isSupabaseConfigured()) {
    const byBucket = new Map<string, string[]>();
    for (const item of [...sources, ...exports]) {
      if (!item.storage_bucket || !item.storage_object_path) continue;
      byBucket.set(item.storage_bucket, [
        ...(byBucket.get(item.storage_bucket) ?? []),
        item.storage_object_path,
      ]);
    }
    for (const [bucket, paths] of byBucket) {
      await deletePrivateStorageObjects({
        accessToken: req.user?.accessToken,
        bucket,
        paths,
      }).catch(() => undefined);
    }
  }

  for (const s of sources) {
    if (s.storage_path && fs.existsSync(s.storage_path)) {
      fs.unlinkSync(s.storage_path);
    }
  }
  for (const exp of exports) {
    if (exp.file_path && fs.existsSync(exp.file_path)) {
      fs.unlinkSync(exp.file_path);
    }
  }

  res.json({ deleted: true, id: project.id });
});

projectsRouter.put("/:id/config", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "config");
  if (!access) return;
  const project = access.project;

  const {
    processing_mode,
    sarvam_api_key,
    ollama_api_key,
    clear_api_key,
    ollama_base_url,
    model_identifier,
  } = req.body ?? {};

  if (processing_mode !== "online" && processing_mode !== "offline") {
    res.status(400).json({
      error: "processing_mode must be 'online' or 'offline'.",
    });
    return;
  }

  const db = getDb();
  const existing = await db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get<ConfigRow>(project.id);

  const now = new Date().toISOString();
  const provider = processing_mode === "online" ? "sarvam" : "ollama";
  const model =
    typeof model_identifier === "string" && model_identifier.trim()
      ? model_identifier.trim()
      : processing_mode === "online"
        ? DEFAULT_ONLINE_MODEL
        : DEFAULT_OFFLINE_MODEL;

  let nextOllamaUrl =
    processing_mode === "offline"
      ? typeof ollama_base_url === "string" && ollama_base_url.trim()
        ? ollama_base_url.trim()
        : existing?.ollama_base_url || DEFAULT_OLLAMA_BASE_URL
      : existing?.ollama_base_url || null;

  if (processing_mode === "offline" && typeof ollama_base_url === "string" && ollama_base_url.trim()) {
    const urlCheck = validateOllamaEndpointUrl(ollama_base_url.trim());
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.reason || "Invalid Ollama endpoint URL." });
      return;
    }
    nextOllamaUrl = urlCheck.normalizedUrl;
  }

  let encryptedKey = existing?.encrypted_api_key ?? null;
  let keyIv = existing?.key_iv ?? null;
  let keyAuthTag = existing?.key_auth_tag ?? null;
  let hasApiKey = existing?.has_api_key ?? 0;
  let nextStatus =
    processing_mode === "online"
      ? hasApiKey || getCentralSarvamApiKey()
        ? "Ready"
        : "Not Configured"
      : "Ready";
  let nextLastError: string | null = null;
  let nextLastTestedAt: string | null = null;

  if (clear_api_key === true) {
    encryptedKey = null;
    keyIv = null;
    keyAuthTag = null;
    hasApiKey = 0;
    if (processing_mode === "online") nextStatus = "Not Configured";
  } else if (
    processing_mode === "online" &&
    typeof sarvam_api_key === "string" &&
    sarvam_api_key.trim().length > 0
  ) {
    const enc = encryptSecret(sarvam_api_key.trim());
    encryptedKey = enc.encrypted;
    keyIv = enc.iv;
    keyAuthTag = enc.authTag;
    hasApiKey = 1;
    nextStatus = "Saved (Untested)";
  } else if (
    processing_mode === "offline" &&
    typeof ollama_api_key === "string" &&
    ollama_api_key.trim().length > 0
  ) {
    const enc = encryptSecret(ollama_api_key.trim());
    encryptedKey = enc.encrypted;
    keyIv = enc.iv;
    keyAuthTag = enc.authTag;
    hasApiKey = 1;
  }

  if (processing_mode === "offline") {
    let keyToTest = getCentralOllamaApiKey();
    if (hasApiKey && encryptedKey && keyIv && keyAuthTag) {
      try {
        keyToTest = decryptSecret(encryptedKey, keyIv, keyAuthTag);
      } catch {
        // ignore decrypt error
      }
    }
    const check = await testOllamaConnection(nextOllamaUrl, model, keyToTest);
    nextStatus = check.status;
    nextLastError = check.status === "Connected" ? null : check.detail;
    nextLastTestedAt = now;
  }

  if (existing) {
    await db
      .prepare(
        `UPDATE project_processing_config
         SET processing_mode = ?, provider = ?, model_identifier = ?,
             ollama_base_url = ?, encrypted_api_key = ?, key_iv = ?, key_auth_tag = ?,
             has_api_key = ?, configuration_status = ?, last_error = ?, last_tested_at = COALESCE(?, last_tested_at), updated_at = ?
         WHERE project_id = ?`
      )
      .run(
        processing_mode,
        provider,
        model,
        nextOllamaUrl,
        encryptedKey,
        keyIv,
        keyAuthTag,
        hasApiKey,
        nextStatus,
        nextLastError,
        nextLastTestedAt,
        now,
        project.id
      );
  } else {
    await db
      .prepare(
        `INSERT INTO project_processing_config (
          id, project_id, processing_mode, provider, model_identifier,
          ollama_base_url, encrypted_api_key, key_iv, key_auth_tag,
          has_api_key, configuration_status, last_error, last_tested_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `cfg_${crypto.randomUUID().slice(0, 12)}`,
        project.id,
        processing_mode,
        provider,
        model,
        nextOllamaUrl,
        encryptedKey,
        keyIv,
        keyAuthTag,
        hasApiKey,
        nextStatus,
        nextLastError,
        nextLastTestedAt,
        now,
        now
      );
  }

  await db
    .prepare("UPDATE projects SET updated_at = ? WHERE id = ?")
    .run(now, project.id);

  const updated = (await db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get<ConfigRow>(project.id))!;
  triggerProjectCloudSync(project.id);
  res.json({ config: sanitizeConfig(updated) });
});

projectsRouter.post("/:id/config/test", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "config");
  if (!access) return;
  const project = access.project;

  const db = getDb();
  const cfg = await db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get<ConfigRow>(project.id);

  if (!cfg) {
    res.status(400).json({ error: "Project processing configuration missing." });
    return;
  }

  const now = new Date().toISOString();
  let result;

  if (cfg.processing_mode === "online") {
    let plaintextKey: string | null = getCentralSarvamApiKey() || null;
    if (
      cfg.has_api_key &&
      cfg.encrypted_api_key &&
      cfg.key_iv &&
      cfg.key_auth_tag
    ) {
      plaintextKey = decryptSecret(
        cfg.encrypted_api_key,
        cfg.key_iv,
        cfg.key_auth_tag
      );
    }
    result = await testSarvamConnection(plaintextKey);
  } else if (
    isCloudDeployment() ||
    process.env.BRIEFREADY_USE_REMOTE_LOCAL_WORKER === "true"
  ) {
    const workerSummary = await getLocalWorkerAvailability();
    result = {
      status:
        (workerSummary.state === "online" || workerSummary.state === "busy") &&
        workerSummary.models_ready
          ? ("Connected" as const)
          : workerSummary.state === "offline"
            ? ("Connection Failed" as const)
            : ("Unavailable" as const),
      detail: workerSummary.detail,
    };
  } else {
    let ollamaKey = getCentralOllamaApiKey() || null;
    if (
      cfg.has_api_key &&
      cfg.encrypted_api_key &&
      cfg.key_iv &&
      cfg.key_auth_tag
    ) {
      try {
        ollamaKey = decryptSecret(
          cfg.encrypted_api_key,
          cfg.key_iv,
          cfg.key_auth_tag
        );
      } catch {
        // fallback
      }
    }
    result = await testOllamaConnection(
      cfg.ollama_base_url,
      cfg.model_identifier,
      ollamaKey
    );
  }

  const lastError = result.status === "Connected" ? null : result.detail;
  await db
    .prepare(
      `UPDATE project_processing_config
       SET configuration_status = ?, last_error = ?, last_tested_at = ?, updated_at = ?
       WHERE project_id = ?`
    )
    .run(result.status, lastError, now, now, project.id);

  const updated = (await db
    .prepare("SELECT * FROM project_processing_config WHERE project_id = ?")
    .get<ConfigRow>(project.id))!;

  res.json({
    test_result: result,
    config: sanitizeConfig(updated),
  });
});
