import "./playwrightEnv.js";
import { runtimeFontRouter } from "./documents/runtimeFontCatalog.js";
import express, { type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { gzip } from "node:zlib";
import { requireFreelancer, requireUser } from "./auth.js";
import {
  closeCloudSyncPool,
  deleteUserFromCloud,
  ensureCloudSchema,
  hasCompletedFullUserHydration,
  hasLocalProjectsForUser,
  hydrateSingleProjectFromCloud,
  hydrateUserFromCloud,
  hydrateWorkspacesForUser,
  isCloudSyncEnabled,
  syncMarketplaceToCloud,
} from "./cloudSync.js";
import { validateEncryptionKeyConfig } from "./crypto.js";
import {
  checkDatabaseHealth,
  closeDb,
  getDb,
  initializeDatabase,
  isPostgresAuthoritative,
  STORAGE_DIR,
  withTransaction,
} from "./db.js";
import { logStructured } from "./logger.js";
import { recoverInterruptedSourceJobs } from "./intelligence/pipeline.js";
import { recoverInterruptedAnalysisJobs } from "./reasoning/engine.js";
import { analysisRouter, globalHistoryRouter } from "./routes/analysis.js";
import { briefsRouter } from "./routes/briefs.js";
import { chatIntelligenceRouter } from "./routes/chatIntelligence.js";
import { clientRouter } from "./routes/client.js";
import { conversationsRouter } from "./routes/conversations.js";
import { documentsRouter } from "./routes/documents.js";
import { guideRouter } from "./routes/guide.js";
import { invitationsRouter } from "./routes/invitations.js";
import { marketplaceRouter } from "./routes/marketplace.js";
import { notificationsRouter } from "./routes/notifications.js";
import { projectsRouter } from "./routes/projects.js";
import { ragRouter } from "./routes/rag.js";
import { sourcesRouter } from "./routes/sources.js";
import { workerRouter } from "./routes/worker.js";
import { workspacesRouter } from "./routes/workspaces.js";
import { getLocalWorkerAvailability } from "./services/workerOrchestrator.js";
import {
  BUCKET_CHAT,
  BUCKET_GENERATED,
  BUCKET_ORIGINALS,
  clearVerifiedTokenCacheForUser,
  deletePrivateStorageObjects,
  getSupabaseAdminClient,
  isSupabaseConfigured,
} from "./supabase.js";

function parseAllowedOrigins(): Set<string> {
  const raw = process.env.BRIEFREADY_ALLOWED_ORIGIN || "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function parseTrustProxyHops(): number {
  const raw = (process.env.BRIEFREADY_TRUST_PROXY_HOPS || "").trim();
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 1;
  return Math.min(3, parsed);
}

let recoverySweepTimer: ReturnType<typeof setInterval> | null = null;

async function runJobRecoveryPass(): Promise<void> {
  try {
    await recoverInterruptedSourceJobs();
    await recoverInterruptedAnalysisJobs();
  } catch (err) {
    logStructured("warn", "JobRecovery", {
      event: "recovery_pass_failed",
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export function createApp(options?: {
  windowMs?: number;
  apiLimit?: number;
  skipBackgroundRecovery?: boolean;
}) {
  validateEncryptionKeyConfig();
  getDb();
  if (!options?.skipBackgroundRecovery) {
    void runJobRecoveryPass();
    if (!recoverySweepTimer) {
      recoverySweepTimer = setInterval(() => {
        void runJobRecoveryPass();
      }, 45_000);
      recoverySweepTimer.unref?.();
    }
  }
  if (!isPostgresAuthoritative()) {
    void ensureCloudSchema().catch(() => undefined);
  }

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", parseTrustProxyHops());

  // Lightweight built-in gzip compression for JSON/SVG/HTML/text payloads >= 1KB
  app.use((req, res, next) => {
    const acceptEncoding = String(req.headers["accept-encoding"] ?? "");
    if (!/\bgzip\b/i.test(acceptEncoding) || req.method === "HEAD") {
      next();
      return;
    }

    const origJson = res.json.bind(res);
    const origSend = res.send.bind(res);

    const sendCompressed = (buf: Buffer, contentType: string) => {
      if (buf.length < 1024 || res.headersSent || res.getHeader("Content-Encoding")) {
        return false;
      }
      if (!/json|svg|text|javascript|xml|css/i.test(contentType)) {
        return false;
      }
      gzip(buf, { level: 6 }, (err, gz) => {
        if (err || res.headersSent) {
          origSend(buf);
          return;
        }
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        res.setHeader("Content-Length", String(gz.length));
        res.end(gz);
      });
      return true;
    };

    res.json = ((body: unknown) => {
      const jsonStr = JSON.stringify(body);
      if (jsonStr && jsonStr.length >= 1024 && !res.getHeader("Content-Encoding")) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        if (sendCompressed(Buffer.from(jsonStr, "utf8"), "application/json")) {
          return res;
        }
      }
      return origJson(body);
    }) as typeof res.json;

    res.send = ((body?: unknown) => {
      if (typeof body === "string" || Buffer.isBuffer(body)) {
        const buf = typeof body === "string" ? Buffer.from(body, "utf8") : body;
        const ct = String(res.getHeader("Content-Type") || (typeof body === "string" ? "text/html" : ""));
        if (sendCompressed(buf, ct)) {
          return res;
        }
      }
      return origSend(body);
    }) as typeof res.send;

    next();
  });

  const configuredOrigins = parseAllowedOrigins();

  // Security headers & CORS / Origin verification
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");

    const origin = req.headers.origin;
    if (origin) {
      let isSameOrigin = false;
      try {
        const originHost = new URL(origin).host.toLowerCase();
        const requestHost = (req.headers["x-forwarded-host"] || req.headers.host || "")
          .toString()
          .split(",")[0]
          .trim()
          .toLowerCase();
        isSameOrigin = Boolean(requestHost && originHost === requestHost);
      } catch {
        isSameOrigin = false;
      }

      const allowed =
        isSameOrigin ||
        /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+\.local)(:\d+)?$/i.test(
          origin
        ) || configuredOrigins.has(origin);
      if (allowed) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader(
          "Access-Control-Allow-Methods",
          "GET,POST,PUT,PATCH,DELETE,OPTIONS"
        );
        res.setHeader(
          "Access-Control-Allow-Headers",
          "Content-Type,Authorization,X-Worker-Admin-Secret"
        );
      } else if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
        res.status(403).json({ error: "Cross-origin request blocked." });
        return;
      }
    }

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  // Keep visual preview traffic out of the ordinary API and session buckets.
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  app.use("/api", (req, res, next) => {
    const isAuthMe = req.path === "/auth/me";
    const isMutatingAuth = req.path.startsWith("/auth/") && !isAuthMe;
    const isVisualPreview = /^(?:GET|POST)$/.test(req.method) &&
      /^\/visual-designs\/[^/]+\/(?:preview\.pdf|project-preview\.pdf|(?:project-preview\/)?pages\/[^/]+\.png)\/?$/i.test(req.path);
    const bucketType = isMutatingAuth ? "auth" : isAuthMe ? "auth_me" : isVisualPreview ? "visual_preview" : "api";
    const localDev = process.env.NODE_ENV !== "production" &&
      /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress ?? "");
    const apiLimit = options?.apiLimit ?? (localDev ? 2400 : 600);
    const limit = isMutatingAuth ? 40 : isAuthMe ? 120 : apiLimit;
    const windowMs = options?.windowMs ?? 60_000;
    const key = `${req.ip || "local"}:${bucketType}`;
    const now = Date.now();
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets) {
        if (now >= v.resetAt) rateBuckets.delete(k);
      }
    }
    const bucket = rateBuckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    } else {
      bucket.count += 1;
      if (bucket.count > limit) {
        res.setHeader("Retry-After", String(Math.ceil((bucket.resetAt - now) / 1000)));
        res.status(429).json({
          error: "Too many requests. Please wait a moment and try again.",
        });
        return;
      }
    }
    next();
  });

  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", async (_req: Request, res: Response) => {
    const dbHealth = await checkDatabaseHealth();
    if (!dbHealth.ok) {
      logStructured("error", "HealthCheck", {
        event: "db_unhealthy",
        dialect: dbHealth.dialect,
        latencyMs: dbHealth.latencyMs,
      });
      res.status(503).json({
        ok: false,
        service: "briefready-api",
        database: {
          ok: false,
          dialect: dbHealth.dialect,
        },
      });
      return;
    }
    const worker = await getLocalWorkerAvailability().catch(() => null);
    res.json({
      ok: true,
      service: "briefready-api",
      database: {
        ok: true,
        dialect: dbHealth.dialect,
        latencyMs: dbHealth.latencyMs,
      },
      worker: worker
        ? {
            state: worker.state,
            active_workers: worker.active_workers,
            queued_jobs: worker.queued_source_jobs + worker.queued_analysis_jobs,
            running_jobs: worker.running_jobs,
          }
        : null,
    });
  });

  // Verified Supabase identity endpoint (never issues guest accounts)
  app.get("/api/auth/me", requireUser, (req: Request, res: Response) => {
    const user = req.user!;
    res.json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        accountType: user.accountType,
        authProvider: user.authProvider,
        onboardingCompleted: user.onboardingCompleted,
        accountStatus: user.accountStatus,
        isGuest: false,
      },
    });
  });

  // Safe post-OAuth initial role completion strictly for brand-new Google/GitHub client signups
  app.post(
    "/api/auth/complete-oauth-role",
    requireUser,
    async (req: Request, res: Response) => {
      const user = req.user!;
      const intendedRole = req.body?.intendedRole;
      if (intendedRole !== "client") {
        res.json({ applied: false, role: user.role });
        return;
      }
      if (
        user.role !== "freelancer" ||
        user.onboardingCompleted ||
        (user.authProvider !== "google" && user.authProvider !== "github")
      ) {
        res.json({ applied: false, role: user.role });
        return;
      }

      const db = getDb();
      const [pRow, mRow, aRow, cRow] = await Promise.all([
        db.prepare("SELECT 1 FROM projects WHERE owner_id = ? LIMIT 1").get(user.id),
        db.prepare("SELECT 1 FROM marketplace_listings WHERE owner_id = ? LIMIT 1").get(user.id),
        db.prepare("SELECT 1 FROM marketplace_applications WHERE applicant_id = ? LIMIT 1").get(user.id),
        db.prepare("SELECT 1 FROM client_profiles WHERE user_id = ? LIMIT 1").get(user.id),
      ]);
      const hasExistingActivity = Boolean(pRow || mRow || aRow || cRow);
      if (hasExistingActivity) {
        res.json({ applied: false, role: user.role });
        return;
      }

      const admin = getSupabaseAdminClient();
      const { data: authData, error: authErr } = await admin.auth.admin.getUserById(user.id);
      if (authErr || !authData?.user?.created_at) {
        res.json({ applied: false, role: user.role });
        return;
      }
      const ageMs = Date.now() - new Date(authData.user.created_at).getTime();
      if (!Number.isFinite(ageMs) || ageMs > 5 * 60 * 1000) {
        res.json({ applied: false, role: user.role });
        return;
      }

      const { error: updErr } = await admin
        .from("profiles")
        .update({ role: "client" })
        .eq("id", user.id)
        .eq("role", "freelancer");
      if (updErr) {
        res.status(500).json({ error: "Could not complete client role setup." });
        return;
      }

      const now = new Date().toISOString();
      await db
        .prepare(
          `INSERT INTO client_profiles (user_id, full_name, created_at, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id) DO NOTHING`
        )
        .run(user.id, user.displayName, now, now);
      await db
        .prepare(
          `INSERT INTO marketplace_profiles (user_id, display_name, account_role, updated_at)
           VALUES (?, ?, 'client', ?)
           ON CONFLICT(user_id) DO UPDATE SET account_role = 'client'`
        )
        .run(user.id, user.displayName, now);
      await syncMarketplaceToCloud().catch(() => undefined);

      clearVerifiedTokenCacheForUser(user.id);
      res.json({ applied: true, role: "client" });
    }
  );

  // Controlled account deletion (Storage objects -> temp/local files -> PostgreSQL/SQLite -> Supabase Auth)
  app.delete(
    "/api/auth/account",
    requireUser,
    async (req: Request, res: Response) => {
      if (req.body?.confirmation !== "DELETE") {
        res.status(400).json({
          error: 'Explicit confirmation ("DELETE") is required.',
        });
        return;
      }

      const user = req.user!;
      const db = getDb();

      const origObjects = await db
        .prepare(
          "SELECT storage_path, storage_object_path FROM source_documents WHERE owner_id = ?"
        )
        .all<{
          storage_path: string | null;
          storage_object_path: string | null;
        }>(user.id);
      const genObjects = await db
        .prepare(
          `SELECT e.file_path, e.storage_object_path
           FROM brief_exports e
           JOIN projects p ON p.id = e.project_id
           WHERE p.owner_id = ?`
        )
        .all<{
          file_path: string | null;
          storage_object_path: string | null;
        }>(user.id);
      const marketplaceObjects = await db
        .prepare(
          `SELECT a.stored_name, a.storage_bucket, a.storage_object_path
           FROM marketplace_attachments a
           JOIN marketplace_listings l ON l.id = a.listing_id
           WHERE l.owner_id = ?`
        )
        .all<{
          stored_name: string;
          storage_bucket: string | null;
          storage_object_path: string | null;
        }>(user.id);

      if (isSupabaseConfigured()) {
        const origPaths = origObjects
          .map((o) => o.storage_object_path)
          .filter((p): p is string => Boolean(p));
        const genPaths = genObjects
          .map((o) => o.storage_object_path)
          .filter((p): p is string => Boolean(p));
        if (origPaths.length > 0) {
          await deletePrivateStorageObjects({
            useAdmin: true,
            bucket: BUCKET_ORIGINALS,
            paths: origPaths,
          }).catch(() => undefined);
        }
        if (genPaths.length > 0) {
          await deletePrivateStorageObjects({
            useAdmin: true,
            bucket: BUCKET_GENERATED,
            paths: genPaths,
          }).catch(() => undefined);
        }
        const marketplaceByBucket = new Map<string, string[]>();
        for (const item of marketplaceObjects) {
          if (!item.storage_bucket || !item.storage_object_path) continue;
          marketplaceByBucket.set(item.storage_bucket, [
            ...(marketplaceByBucket.get(item.storage_bucket) ?? []),
            item.storage_object_path,
          ]);
        }
        for (const [bucket, paths] of marketplaceByBucket) {
          await deletePrivateStorageObjects({
            useAdmin: true,
            bucket,
            paths,
          }).catch(() => undefined);
        }

        if (isPostgresAuthoritative()) {
          const chatObjects = await db
            .prepare(
              `SELECT ma.storage_object_path
               FROM message_attachments ma
               JOIN conversations c ON c.id = ma.conversation_id
               WHERE c.client_id::text = ? OR c.freelancer_id::text = ? OR ma.uploader_id::text = ?`
            )
            .all<{ storage_object_path: string }>(user.id, user.id, user.id);
          const chatPaths = chatObjects
            .map((o) => o.storage_object_path)
            .filter(Boolean);
          if (chatPaths.length > 0) {
            try {
              await deletePrivateStorageObjects({
                useAdmin: true,
                bucket: BUCKET_CHAT,
                paths: chatPaths,
              });
            } catch (chatStorageErr) {
              res.status(500).json({
                error: `Private chat attachment cleanup failed: ${
                  chatStorageErr instanceof Error ? chatStorageErr.message : "storage error"
                }`,
              });
              return;
            }
          }
        }
      }

      for (const o of origObjects) {
        if (o.storage_path && fs.existsSync(o.storage_path)) {
          fs.unlinkSync(o.storage_path);
        }
      }
      for (const g of genObjects) {
        if (g.file_path && fs.existsSync(g.file_path)) {
          fs.unlinkSync(g.file_path);
        }
      }
      if (!isPostgresAuthoritative()) {
        const marketplaceUploadDir = path.resolve(path.dirname(STORAGE_DIR), "marketplace");
        for (const item of marketplaceObjects) {
          const filePath = path.join(marketplaceUploadDir, item.stored_name);
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        }
      }

      await withTransaction(async (tx) => {
        await tx
          .prepare("DELETE FROM client_project_activity WHERE actor_id = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM client_projects WHERE client_id = ?")
          .run(user.id);
        await tx
          .prepare(
            "UPDATE client_projects SET freelancer_id = NULL WHERE freelancer_id = ?"
          )
          .run(user.id);
        await tx
          .prepare(
            "DELETE FROM opportunity_invitations WHERE client_id = ? OR freelancer_id = ?"
          )
          .run(user.id, user.id);
        await tx
          .prepare(
            "DELETE FROM client_shortlisted_freelancers WHERE client_id = ? OR freelancer_id = ?"
          )
          .run(user.id, user.id);
        await tx
          .prepare("DELETE FROM client_profiles WHERE user_id = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM marketplace_messages WHERE sender_id = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM marketplace_applications WHERE applicant_id = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM marketplace_listings WHERE owner_id = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM marketplace_profiles WHERE user_id = ?")
          .run(user.id);
        await tx
          .prepare(
            "DELETE FROM workspace_project_access WHERE user_id = ? OR granted_by = ?"
          )
          .run(user.id, user.id);
        await tx
          .prepare("DELETE FROM workspace_activity WHERE actor_id = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM workspace_invitations WHERE invited_by = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM workspace_members WHERE user_id = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM workspaces WHERE owner_id = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM source_documents WHERE owner_id = ?")
          .run(user.id);
        await tx
          .prepare("DELETE FROM projects WHERE owner_id = ?")
          .run(user.id);
        if (isPostgresAuthoritative()) {
          await tx
            .prepare("DELETE FROM notifications WHERE user_id::text = ?")
            .run(user.id);
          await tx
            .prepare("DELETE FROM message_reactions WHERE user_id::text = ?")
            .run(user.id);
          await tx
            .prepare("DELETE FROM conversations WHERE client_id::text = ? OR freelancer_id::text = ?")
            .run(user.id, user.id);
        }
      });

      if (!isPostgresAuthoritative()) {
        try {
          await deleteUserFromCloud(user.id);
        } catch (cloudErr) {
          const msg =
            cloudErr instanceof Error
              ? cloudErr.message
              : "Cloud domain cleanup failed.";
          res.status(500).json({
            error: `Local data removed, but cloud synchronization cleanup failed: ${msg}`,
          });
          return;
        }
      }

      clearVerifiedTokenCacheForUser(user.id);

      const admin = getSupabaseAdminClient();
      const { error } = await admin.auth.admin.deleteUser(user.id);
      if (error) {
        res.status(500).json({
          error: `Local data removed, but Supabase Auth deletion failed: ${error.message}`,
        });
        return;
      }

      res.json({ deleted: true });
    }
  );

  async function ensureUserCloudHydrated(
    req: Request,
    _res: Response,
    next: express.NextFunction
  ) {
    if (req.params.id === "capabilities") {
      next();
      return;
    }
    try {
      const userId = req.user?.id;
      if (userId && isCloudSyncEnabled()) {
        const projectId =
          typeof req.params.id === "string" && req.params.id !== "capabilities"
            ? req.params.id
            : null;
        const db = getDb();
        const missingProject = projectId
          ? !(await db.prepare("SELECT 1 FROM projects WHERE id = ?").get(projectId))
          : false;
        if (projectId && missingProject) {
          await Promise.all([
            hydrateWorkspacesForUser(userId).catch(() => undefined),
            hydrateSingleProjectFromCloud(projectId, userId).catch(() => undefined),
          ]);
        } else if (
          !projectId &&
          (!(await hasLocalProjectsForUser(userId)) ||
            (process.env.VERCEL && !hasCompletedFullUserHydration(userId)))
        ) {
          await Promise.all([
            hydrateWorkspacesForUser(userId).catch(() => undefined),
            hydrateUserFromCloud(userId).catch(() => undefined),
          ]);
        }
      }
    } catch {
      // Fall through to route handler
    }
    next();
  }

  app.use("/api/worker", workerRouter);
  app.use("/api/workspaces", workspacesRouter);
  app.use("/api/invitations", invitationsRouter);
  app.use("/api/projects/:id", requireUser, requireFreelancer, ensureUserCloudHydrated);
  app.use("/api/conversations", conversationsRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/projects", requireUser, requireFreelancer, projectsRouter);
  app.use("/api/client", clientRouter);
  app.use("/api/guide", guideRouter);
  app.use("/api/marketplace", marketplaceRouter);
  app.use("/api/projects/:id/sources", requireUser, requireFreelancer, sourcesRouter);
  app.use("/api/projects/:id/chat-bridge", chatIntelligenceRouter);
  app.use("/api/projects/:id/rag", requireUser, requireFreelancer, ragRouter);
  app.use("/api/projects/:id/analysis", requireUser, requireFreelancer, analysisRouter);
  app.use("/api/projects/:id/brief", requireUser, requireFreelancer, briefsRouter);
  app.use(
    "/api/analysis/history",
    requireUser,
    requireFreelancer,
    ensureUserCloudHydrated,
    globalHistoryRouter
  );
  app.use("/api", runtimeFontRouter);
  app.use("/api", documentsRouter);

  // Global safe error handler (never leaks stack traces or secrets)
  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      _next: express.NextFunction
    ) => {
      const msg =
        err instanceof Error ? err.message : "Unexpected internal server error.";
      console.error("[BriefReady:Error]", msg);
      if (res.headersSent) return;
      res.status(500).json({ error: "Internal server error." });
    }
  );

  return app;
}

const isMain =
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const port = Number(process.env.PORT || 4000);
  const host = process.env.HOST || "0.0.0.0";

  void (async () => {
    await initializeDatabase();
    const app = createApp({ skipBackgroundRecovery: true });
    await runJobRecoveryPass();
    if (!recoverySweepTimer) {
      recoverySweepTimer = setInterval(() => {
        void runJobRecoveryPass();
      }, 45_000);
      recoverySweepTimer.unref?.();
    }

    const server = app.listen(port, host, () => {
      console.log(`BriefReady API listening on http://${host}:${port}`);
    });

    let shuttingDown = false;
    const gracefulShutdown = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(`[BriefReady] Received ${signal}; starting graceful shutdown...`);
      if (recoverySweepTimer) {
        clearInterval(recoverySweepTimer);
        recoverySweepTimer = null;
      }

      const forceTimer = setTimeout(() => {
        console.warn("[BriefReady] Graceful shutdown timed out; forcing exit.");
        void closeDb().finally(() => process.exit(1));
      }, 8000);
      forceTimer.unref();

      server.close(async () => {
        await closeCloudSyncPool();
        await closeDb();
        clearTimeout(forceTimer);
        console.log("[BriefReady] Shutdown complete.");
        process.exit(0);
      });
    };

    process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
    process.on("SIGINT", () => gracefulShutdown("SIGINT"));
  })().catch((err) => {
    console.error(
      "[BriefReady:Fatal] Server startup failed:",
      err instanceof Error ? err.message : String(err)
    );
    process.exit(1);
  });
}
