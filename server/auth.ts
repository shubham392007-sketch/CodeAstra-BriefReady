import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { getDb } from "./db.js";
import {
  isSupabaseConfigured,
  verifySupabaseAccessToken,
} from "./supabase.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  isGuest: boolean;
  accountType?: "freelancer";
  accessToken?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

const SESSION_COOKIE = "br_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function createSessionForUser(res: Response, userId: string): string {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  ).run(tokenHash, userId, expiresAt, now.toISOString());

  const isSecureReq =
    res.req?.secure === true ||
    res.req?.headers["x-forwarded-proto"] === "https";

  res.cookie(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureReq,
    maxAge: SESSION_TTL_MS,
    path: "/",
  });

  return rawToken;
}

function getTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE];
  return typeof cookieToken === "string" && cookieToken.length > 0
    ? cookieToken
    : null;
}

export function resolveUserFromRequest(req: Request): AuthenticatedUser | null {
  const token = getTokenFromRequest(req);
  if (!token) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.display_name, u.is_guest, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(hashToken(token)) as
    | {
        id: string;
        email: string;
        display_name: string;
        is_guest: number;
        expires_at: string;
      }
    | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(
      hashToken(token)
    );
    return null;
  }

  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    isGuest: Boolean(row.is_guest),
  };
}

export function isProductionAuthMisconfigured(): boolean {
  return process.env.NODE_ENV === "production" && !isSupabaseConfigured();
}

export function isLocalGuestModePermitted(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  if (isSupabaseConfigured()) return false;
  return process.env.BRIEFREADY_ALLOW_LOCAL_GUEST !== "false";
}

export function createGuestWorkspaceUser(res: Response): AuthenticatedUser {
  const db = getDb();
  const id = `usr_${crypto.randomUUID()}`;
  const email = `workspace-${id.slice(4, 12)}@local.briefready`;
  const displayName = "Local Workspace";
  const now = new Date().toISOString();

  db.prepare(
    "INSERT INTO users (id, email, display_name, password_hash, is_guest, created_at) VALUES (?, ?, ?, ?, 1, ?)"
  ).run(id, email, displayName, hashPassword(crypto.randomBytes(16).toString("hex")), now);

  createSessionForUser(res, id);
  return { id, email, displayName, isGuest: true };
}

export async function resolveUserFromRequestAsync(
  req: Request
): Promise<AuthenticatedUser | null> {
  const token = getTokenFromRequest(req);
  if (!token) return null;

  // Verify Supabase JWT when a JWT bearer token is supplied
  if (token.split(".").length === 3 && isSupabaseConfigured()) {
    const supaUser = await verifySupabaseAccessToken(token);
    if (!supaUser) return null;

    const db = getDb();
    const now = new Date().toISOString();
    const cleanEmail = supaUser.email.trim().toLowerCase();
    const existing = db
      .prepare("SELECT id FROM users WHERE id = ?")
      .get(supaUser.id) as { id: string } | undefined;

    if (!existing) {
      const legacyByEmail = cleanEmail
        ? (db
            .prepare("SELECT id FROM users WHERE LOWER(email) = ?")
            .get(cleanEmail) as { id: string } | undefined)
        : undefined;

      if (legacyByEmail && legacyByEmail.id !== supaUser.id) {
        db.exec("BEGIN");
        try {
          // Temporarily free the unique email on the legacy row, insert Supabase user, and re-assign ownership
          db.prepare("UPDATE users SET email = ? WHERE id = ?").run(
            `migrated-${legacyByEmail.id}@local.briefready`,
            legacyByEmail.id
          );
          db.prepare(
            `INSERT OR IGNORE INTO users (id, email, display_name, password_hash, is_guest, created_at)
             VALUES (?, ?, ?, ?, 0, ?)`
          ).run(
            supaUser.id,
            cleanEmail,
            supaUser.displayName,
            hashPassword(crypto.randomBytes(16).toString("hex")),
            now
          );
          db.prepare("UPDATE projects SET owner_id = ? WHERE owner_id = ?").run(
            supaUser.id,
            legacyByEmail.id
          );
          db.prepare(
            "UPDATE source_documents SET owner_id = ? WHERE owner_id = ?"
          ).run(supaUser.id, legacyByEmail.id);
          db.prepare("DELETE FROM users WHERE id = ?").run(legacyByEmail.id);
          db.exec("COMMIT");
        } catch (err) {
          db.exec("ROLLBACK");
          throw err;
        }
      } else {
        db.prepare(
          `INSERT OR IGNORE INTO users (id, email, display_name, password_hash, is_guest, created_at)
           VALUES (?, ?, ?, ?, 0, ?)`
        ).run(
          supaUser.id,
          cleanEmail,
          supaUser.displayName,
          hashPassword(crypto.randomBytes(16).toString("hex")),
          now
        );
      }
    }

    return {
      id: supaUser.id,
      email: supaUser.email,
      displayName: supaUser.displayName,
      isGuest: false,
      accountType: "freelancer",
      accessToken: token,
    };
  }

  return resolveUserFromRequest(req);
}

export async function requireUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (isProductionAuthMisconfigured()) {
    res.status(503).json({
      error: "Authentication service is not configured for production.",
    });
    return;
  }
  try {
    const user = await resolveUserFromRequestAsync(req);
    if (!user) {
      res.status(401).json({
        error:
          "Authentication required. Please sign in to your BriefReady freelancer account.",
      });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication token." });
  }
}
