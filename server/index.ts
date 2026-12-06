import crypto from "node:crypto";
import cookieParser from "cookie-parser";
import express, { type Request, type Response } from "express";
import {
  createGuestWorkspaceUser,
  createSessionForUser,
  hashPassword,
  resolveUserFromRequest,
  verifyPassword,
} from "./auth.js";
import { getDb } from "./db.js";
import { analysisRouter, globalHistoryRouter } from "./routes/analysis.js";
import { projectsRouter } from "./routes/projects.js";
import { ragRouter } from "./routes/rag.js";
import { sourcesRouter } from "./routes/sources.js";

export function createApp() {
  getDb();

  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true, service: "briefready-api" });
  });

  // Session & lightweight ownership authentication
  app.get("/api/auth/me", (req: Request, res: Response) => {
    let user = resolveUserFromRequest(req);
    if (!user) {
      user = createGuestWorkspaceUser(res);
    }
    res.json({ user });
  });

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
  app.use("/api/analysis/history", globalHistoryRouter);

  return app;
}

const isMain =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isMain) {
  const port = Number(process.env.PORT || 4000);
  const app = createApp();
  app.listen(port, "127.0.0.1", () => {
    console.log(`BriefReady API listening on http://127.0.0.1:${port}`);
  });
}
