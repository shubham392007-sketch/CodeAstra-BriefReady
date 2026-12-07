import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "";
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export const BUCKET_ORIGINALS = "briefready-originals";
export const BUCKET_GENERATED = "briefready-generated";

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
}

/**
 * User-scoped Supabase client (respects Postgres & Storage RLS via user JWT).
 */
export function createSupabaseUserClient(accessToken: string): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error("Supabase URL or publishable key is not configured.");
  }
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Isolated backend-only elevated client (bypasses RLS).
 * Use ONLY for trusted administrative operations such as auth.admin.deleteUser()
 * after explicit backend ownership verification.
 */
export function getSupabaseAdminClient(): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error("Supabase secret/service-role key is not configured.");
  }
  return createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export interface VerifiedSupabaseUser {
  id: string;
  email: string;
  displayName: string;
  accountType: "freelancer";
}

const verifiedTokenCache = new Map<
  string,
  { user: VerifiedSupabaseUser; expiresAtMs: number }
>();

function getJwtExpMs(token: string): number {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1] || "", "base64url").toString("utf8")
    ) as { exp?: number };
    if (typeof payload.exp === "number") {
      return payload.exp * 1000;
    }
  } catch {
    // ignore malformed payload
  }
  return Date.now() + 5 * 60_000;
}

export async function verifySupabaseAccessToken(
  token: string
): Promise<VerifiedSupabaseUser | null> {
  if (!isSupabaseConfigured() || !token) return null;

  const cacheKey = crypto.createHash("sha256").update(token).digest("hex");
  const cached = verifiedTokenCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAtMs) {
    return cached.user;
  }
  if (cached) {
    verifiedTokenCache.delete(cacheKey);
  }

  const client = createSupabaseUserClient(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;

  const fullName =
    typeof data.user.user_metadata?.full_name === "string" &&
    data.user.user_metadata.full_name.trim()
      ? data.user.user_metadata.full_name.trim()
      : data.user.email?.split("@")[0] || "Freelancer";

  const verified: VerifiedSupabaseUser = {
    id: data.user.id,
    email: data.user.email || "",
    displayName: fullName,
    accountType: "freelancer",
  };

  if (verifiedTokenCache.size > 1000) {
    verifiedTokenCache.clear();
  }
  const ttlMs = Math.min(getJwtExpMs(token), Date.now() + 5 * 60_000);
  verifiedTokenCache.set(cacheKey, { user: verified, expiresAtMs: ttlMs });

  return verified;
}

export function sanitizeStorageFilename(filename: string): string {
  const base = path.basename(filename || "document");
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+/, "");
  return cleaned.slice(0, 120) || "document";
}

export function buildOriginalObjectPath(
  userId: string,
  projectId: string,
  sourceId: string,
  filename: string
): string {
  return `${userId}/${projectId}/${sourceId}/${sanitizeStorageFilename(filename)}`;
}

export function buildGeneratedObjectPath(
  userId: string,
  projectId: string,
  documentId: string,
  versionId: string,
  filename: string
): string {
  return `${userId}/${projectId}/${documentId}/${versionId}/${sanitizeStorageFilename(filename)}`;
}

export async function uploadPrivateStorageObject(params: {
  accessToken?: string;
  bucket: string;
  objectPath: string;
  buffer: Buffer;
  contentType: string;
}) {
  const client = params.accessToken
    ? createSupabaseUserClient(params.accessToken)
    : getSupabaseAdminClient();
  const { error } = await client.storage
    .from(params.bucket)
    .upload(params.objectPath, params.buffer, {
      contentType: params.contentType,
      upsert: false,
    });
  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }
}

export async function createPrivateSignedUrl(params: {
  accessToken?: string;
  bucket: string;
  objectPath: string;
  expiresInSeconds?: number;
}): Promise<string> {
  const client = params.accessToken
    ? createSupabaseUserClient(params.accessToken)
    : getSupabaseAdminClient();
  const { data, error } = await client.storage
    .from(params.bucket)
    .createSignedUrl(params.objectPath, params.expiresInSeconds ?? 120);
  if (error || !data?.signedUrl) {
    throw new Error(
      `Failed to generate signed URL: ${error?.message || "unknown error"}`
    );
  }
  return data.signedUrl;
}

export async function deletePrivateStorageObjects(params: {
  accessToken?: string;
  bucket: string;
  paths: string[];
}) {
  if (params.paths.length === 0) return;
  const client = params.accessToken
    ? createSupabaseUserClient(params.accessToken)
    : getSupabaseAdminClient();
  const { error } = await client.storage.from(params.bucket).remove(params.paths);
  if (error) {
    throw new Error(`Supabase Storage delete failed: ${error.message}`);
  }
}
