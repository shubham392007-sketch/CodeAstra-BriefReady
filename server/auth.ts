import type { NextFunction, Request, Response } from "express";
import {
  type AuthProviderName,
  type UserRole,
  isSupabaseConfigured,
  verifySupabaseAccessToken,
} from "./supabase.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: UserRole;
  accountType: UserRole;
  authProvider: AuthProviderName;
  onboardingCompleted: boolean;
  accountStatus: "active" | "suspended" | "deleted";
  accessToken: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

export async function resolveUserFromRequestAsync(
  req: Request
): Promise<AuthenticatedUser | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const token = extractBearerToken(req);
  if (!token) {
    return null;
  }

  const verified = await verifySupabaseAccessToken(token);
  if (!verified) {
    return null;
  }

  return {
    id: verified.id,
    email: verified.email,
    displayName: verified.displayName,
    avatarUrl: verified.avatarUrl,
    role: verified.role,
    accountType: verified.accountType,
    authProvider: verified.authProvider,
    onboardingCompleted: verified.onboardingCompleted,
    accountStatus: verified.accountStatus,
    accessToken: token,
  };
}

export async function requireUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isSupabaseConfigured()) {
    res.status(503).json({
      error: "Supabase authentication is not configured on the server.",
    });
    return;
  }

  try {
    const user = await resolveUserFromRequestAsync(req);
    if (!user) {
      res.status(401).json({
        error:
          "Authentication required. Please sign in to your BriefReady account.",
      });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired authentication token." });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({
        error: `Forbidden: this endpoint requires a ${allowedRoles.join(" or ")} account.`,
      });
      return;
    }
    next();
  };
}

export const requireClient = requireRole("client");
export const requireFreelancer = requireRole("freelancer");
