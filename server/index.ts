import { runtimeFontRouter } from "./documents/runtimeFontCatalog.js";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express, { type Request, type Response } from "express";
import fs from "node:fs";
import {
  createGuestWorkspaceUser,
  createSessionForUser,
  hashPassword,
  isLocalGuestModePermitted,
  isProductionAuthMisconfigured,
  requireUser,
  resolveUserFromRequestAsync,
  verifyPassword,
} from "./auth.js";
import { deleteUserFromCloud, ensureCloudSchema } from "./cloudSync.js";
import { getDb } from "./db.js";
import { analysisRouter, globalHistoryRouter } from "./routes/analysis.js";
import { briefsRouter } from "./routes/briefs.js";
import { documentsRouter } from "./routes/documents.js";
import { projectsRouter } from "./routes/projects.js";
import { ragRouter } from "./routes/rag.js";
import { sourcesRouter } from "./routes/sources.js";
import {
  BUCKET_GENERATED,
  BUCKET_ORIGINALS,
  deletePrivateStorageObjects,
  getSupabaseAdminClient,
  isSupabaseConfigured,
} from "./supabase.js";

export function createApp(rateLimitTest?: { windowMs: number; apiLimit: number }) {
  getDb();
  void ensureCloudSchema().catch(() => undefined);

  const app = express();
  app.disable("x-powered-by");

  // Security headers & CORS / Origin verification
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");

    const origin = req.headers.origin;
    if (origin) {
      const allowed =
        /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|[a-z0-9-]+\.local)(:\d+)?$/i.test(
          origin
        ) ||
        (process.env.BRIEFREADY_ALLOWED_ORIGIN &&
          origin === process.env.BRIEFREADY_ALLOWED_ORIGIN);
      if (allowed) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader(
          "Access-Control-Allow-Methods",
          "GET,POST,PUT,PATCH,DELETE,OPTIONS"
        );
        res.setHeader(
          "Access-Control-Allow-Headers",
          "Content-Type,Authorization"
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
  let nextBucketCleanup = 0;
  app.use("/api", (req, res, next) => {
    const isAuthMe = req.path === "/auth/me";
    const isMutatingAuth = req.path.startsWith("/auth/") && !isAuthMe;
    const isVisualPreview = /^(?:GET|POST)$/.test(req.method) &&
      /^\/visual-designs\/[^/]+\/(?:preview\.pdf|project-preview\.pdf|(?:project-preview\/)?pages\/[^/]+\.png)\/?$/i.test(req.path);
    const bucketType = isMutatingAuth ? "auth" : isAuthMe ? "auth_me" : isVisualPreview ? "visual_preview" : "api";
    const localDev = process.env.NODE_ENV !== "production" &&
      /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress ?? "");
    const apiLimit = rateLimitTest?.apiLimit ?? (localDev ? 2400 : 600);
    const limit = isMutatingAuth ? 40 : isAuthMe ? 120 : apiLimit;
    const windowMs = rateLimitTest?.windowMs ?? 60_000;
    const key = `${req.ip || "local"}:${bucketType}`;
    const now = Date.now();
    if (now >= nextBucketCleanup) {
      for (const [bucketKey, entry] of rateBuckets) {
        if (entry.resetAt <= now) rateBuckets.delete(bucketKey);
      }
      nextBucketCleanup = now + windowMs;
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
  app.use(cookieParser());

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, service: "briefready-api" });
  });

  // Session & Supabase JWT authentication
  app.get("/api/auth/me", async (req: Request, res: Response) => {
    if (isProductionAuthMisconfigured()) {
      res.status(503).json({
        error: "Authentication service is not configured for production.",
      });
      return;
    }

    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      const verified = await resolveUserFromRequestAsync(req);
      if (!verified) {
        res.status(401).json({ error: "Invalid or expired access token." });
        return;
      }
      res.json({
        user: {
          id: verified.id,
          email: verified.email,
          displayName: verified.displayName,
          isGuest: verified.isGuest,
          accountType: "freelancer",
        },
      });
      return;
    }

    let user = await resolveUserFromRequestAsync(req);
    if (!user) {
      if (!isLocalGuestModePermitted()) {
        res.status(401).json({
          error:
            "Authentication required. Please sign in to your BriefReady freelancer account.",
        });
        return;
      }
      user = createGuestWorkspaceUser(res);
    }
    res.json({ user });
  });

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

      // Collect all private storage objects & local files owned by this user
      const origObjects = db
        .prepare(
          "SELECT storage_path, storage_object_path FROM source_documents WHERE owner_id = ?"
        )
        .all(user.id) as Array<{
        storage_path: string | null;
        storage_object_path: string | null;
      }>;
      const genObjects = db
        .prepare(
          `SELECT e.file_path, e.storage_object_path
           FROM brief_exports e
           JOIN projects p ON p.id = e.project_id
           WHERE p.owner_id = ?`
        )
        .all(user.id) as Array<{
        file_path: string | null;
        storage_object_path: string | null;
      }>;

      if (isSupabaseConfigured()) {
        const origPaths = origObjects
          .map((o) => o.storage_object_path)
          .filter((p): p is string => Boolean(p));
        const genPaths = genObjects
          .map((o) => o.storage_object_path)
          .filter((p): p is string => Boolean(p));
        if (origPaths.length > 0) {
          await deletePrivateStorageObjects({
            bucket: BUCKET_ORIGINALS,
            paths: origPaths,
          }).catch(() => undefined);
        }
        if (genPaths.length > 0) {
          await deletePrivateStorageObjects({
            bucket: BUCKET_GENERATED,
            paths: genPaths,
          }).catch(() => undefined);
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

      db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
      await deleteUserFromCloud(user.id);

      if (user.accessToken && isSupabaseConfigured()) {
        const admin = getSupabaseAdminClient();
        const { error } = await admin.auth.admin.deleteUser(user.id);
        if (error) {
          res.status(500).json({
            error: `Local data removed, but Supabase Auth deletion failed: ${error.message}`,
          });
          return;
        }
      }

      res.clearCookie("br_session", { path: "/" });
      res.json({ deleted: true });
    }
  );

  app.post("/api/auth/register", (req: Request, res: Response) => {
    const { email, password, display_name } = req.body ?? {};
    if (
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    ) {
      res.status(400).json({ error: "Valid email address is required." });
      return;
    }
    if (typeof password !== "string" || password.length < 6) {
      res
        .status(400)
        .json({ error: "Password must be at least 6 characters." });
      return;
    }

    const db = getDb();
    const cleanEmail = email.trim().toLowerCase();
    const existing = db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: "Email is already registered." });
      return;
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const displayName =
      typeof display_name === "string" && display_name.trim()
        ? display_name.trim()
        : cleanEmail.split("@")[0];
    const now = new Date().toISOString();

    db.prepare(
      "INSERT INTO users (id, email, display_name, password_hash, is_guest, created_at) VALUES (?, ?, ?, ?, 0, ?)"
    ).run(userId, cleanEmail, displayName, hashPassword(password), now);

    const token = createSessionForUser(res, userId);
    res.status(201).json({
      user: { id: userId, email: cleanEmail, displayName, isGuest: false },
      token,
    });
  });

  app.post("/api/auth/login", (req: Request, res: Response) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== "string" || typeof password !== "string") {
      res.status(400).json({ error: "Email and password are required." });
      return;
    }

    const db = getDb();
    const row = db
      .prepare(
        "SELECT id, email, display_name, password_hash, is_guest FROM users WHERE email = ?"
      )
      .get(email.trim().toLowerCase()) as
      | {
          id: string;
          email: string;
          display_name: string;
          password_hash: string;
          is_guest: number;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    const token = createSessionForUser(res, row.id);
    res.json({
      user: {
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        isGuest: Boolean(row.is_guest),
      },
      token,
    });
  });

  app.post("/api/auth/logout", (_req: Request, res: Response) => {
    res.clearCookie("br_session", { path: "/" });
    res.json({ ok: true });
  });

  app.use("/api/projects", projectsRouter);
  app.use("/api/projects/:id/sources", sourcesRouter);
  app.use("/api/projects/:id/rag", ragRouter);
  app.use("/api/projects/:id/analysis", analysisRouter);
  app.use("/api/projects/:id/brief", briefsRouter);
  app.use("/api/analysis/history", globalHistoryRouter);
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
  Boolean(process.argv[1]) &&
  path.resolve(fileURLToPath(import.meta.url)).toLowerCase() ===
    path.resolve(process.argv[1]).toLowerCase();

if (isMain) {
  const port = Number(process.env.PORT || 4000);
  const host = process.env.HOST || "0.0.0.0";
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`BriefReady API listening on http://${host}:${port}`);
  });
}
