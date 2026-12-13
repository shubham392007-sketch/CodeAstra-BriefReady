import "dotenv/config";
import crypto from "node:crypto";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim();
const SUPABASE_PUBLISHABLE_KEY = (
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  ""
).trim();
const SUPABASE_SECRET_KEY = (
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  ""
).trim();

export const BUCKET_ORIGINALS = "briefready-originals";
export const BUCKET_GENERATED = "briefready-generated";
export const BUCKET_CATALOG = "briefready-catalog";
export const BUCKET_CHAT = "briefready-chat";

export const BUCKET_LIMITS: Record<
  string,
  { maxBytes: number; allowedMimeTypes: Set<string> }
> = {
  [BUCKET_ORIGINALS]: {
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: new Set([
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "image/png",
      "image/jpeg",
    ]),
  },
  [BUCKET_GENERATED]: {
    maxBytes: 50 * 1024 * 1024,
    allowedMimeTypes: new Set([
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/markdown",
      "text/plain",
      "application/json",
      "application/zip",
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/svg+xml",
    ]),
  },
  [BUCKET_CHAT]: {
    maxBytes: 25 * 1024 * 1024,
    allowedMimeTypes: new Set([
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "image/png",
      "image/jpeg",
      "image/webp",
      "application/zip",
      "application/x-zip-compressed",
      "audio/webm",
      "audio/ogg",
      "audio/mp4",
      "audio/mpeg",
      "audio/wav",
    ]),
  },
};

export interface SupabaseEnvValidation {
  ok: boolean;
  configured: boolean;
  hasAdminKey: boolean;
  missing: string[];
  issues: string[];
}

export function validateSupabaseEnv(): SupabaseEnvValidation {
  const missing: string[] = [];
  const issues: string[] = [];

  if (!SUPABASE_URL) {
    missing.push("SUPABASE_URL");
  } else if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE_URL)) {
    issues.push("SUPABASE_URL does not match expected https://<ref>.supabase.co format.");
  }

  if (!SUPABASE_PUBLISHABLE_KEY) {
    missing.push("SUPABASE_PUBLISHABLE_KEY");
  }

  if (!SUPABASE_SECRET_KEY) {
    missing.push("SUPABASE_SECRET_KEY");
  }

  if (
    SUPABASE_PUBLISHABLE_KEY &&
    SUPABASE_SECRET_KEY &&
    SUPABASE_PUBLISHABLE_KEY === SUPABASE_SECRET_KEY
  ) {
    issues.push("SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY must not be identical.");
  }

  const viteUrl = (process.env.VITE_SUPABASE_URL || "").trim();
  const vitePub = (process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (viteUrl && SUPABASE_URL && viteUrl !== SUPABASE_URL) {
    issues.push("VITE_SUPABASE_URL differs from SUPABASE_URL.");
  }
  if (vitePub && SUPABASE_SECRET_KEY && vitePub === SUPABASE_SECRET_KEY) {
    issues.push("CRITICAL: VITE_SUPABASE_PUBLISHABLE_KEY matches secret key.");
  }

  return {
    ok: missing.length === 0 && issues.length === 0,
    configured: Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY),
    hasAdminKey: Boolean(SUPABASE_URL && SUPABASE_SECRET_KEY),
    missing,
    issues,
  };
}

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

export type AuthProviderName = "email" | "google" | "github";
export type UserRole = "freelancer" | "client";

export interface VerifiedSupabaseUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: UserRole;
  accountType: UserRole;
  authProvider: AuthProviderName;
  onboardingCompleted: boolean;
  accountStatus: "active" | "suspended" | "deleted";
}

function normalizeProvider(raw: unknown): AuthProviderName {
  const val = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (val === "google" || val === "github") return val;
  return "email";
}

function resolveDisplayNameFromMetadata(
  meta: Record<string, unknown> | undefined,
  email: string
): string {
  const candidates = [
    meta?.full_name,
    meta?.name,
    meta?.user_name,
    meta?.preferred_username,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) {
      return c.trim();
    }
  }
  if (email && email.includes("@")) {
    const prefix = email.split("@")[0]?.trim();
    if (prefix) return prefix;
  }
  return "Freelancer";
}

function resolveAvatarFromMetadata(
  meta: Record<string, unknown> | undefined
): string | null {
  for (const c of [meta?.avatar_url, meta?.picture]) {
    if (typeof c === "string" && c.trim()) {
      return c.trim();
    }
  }
  return null;
}

const verifiedTokenCache = new Map<
  string,
  { user: VerifiedSupabaseUser; expiresAtMs: number }
>();
const inflightTokenVerifications = new Map<
  string,
  Promise<VerifiedSupabaseUser | null>
>();

export function clearVerifiedTokenCacheForUser(userId: string): void {
  for (const [key, entry] of verifiedTokenCache.entries()) {
    if (entry.user.id === userId) {
      verifiedTokenCache.delete(key);
    }
  }
}

function getJwtSubAndExpMs(token: string): { sub: string | null; expMs: number } {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split(".")[1] || "", "base64url").toString("utf8")
    ) as { sub?: unknown; exp?: unknown };
    const sub =
      typeof payload.sub === "string" && payload.sub.trim()
        ? payload.sub.trim()
        : null;
    const expMs =
      typeof payload.exp === "number" && Number.isFinite(payload.exp)
        ? payload.exp * 1000
        : 0;
    return { sub, expMs };
  } catch {
    return { sub: null, expMs: 0 };
  }
}

let testTokenVerifierOverride:
  | ((token: string) => Promise<VerifiedSupabaseUser | null>)
  | null = null;

export function setTokenVerifierOverrideForTest(
  fn: ((token: string) => Promise<VerifiedSupabaseUser | null>) | null
): void {
  testTokenVerifierOverride = fn;
}

export async function verifySupabaseAccessToken(
  token: string
): Promise<VerifiedSupabaseUser | null> {
  if (testTokenVerifierOverride) {
    return testTokenVerifierOverride(token);
  }
  if (!isSupabaseConfigured() || !token) return null;

  const { sub: speculativeSub, expMs } = getJwtSubAndExpMs(token);
  if (expMs <= Date.now()) {
    return null;
  }

  const cacheKey = crypto.createHash("sha256").update(token).digest("hex");
  const cached = verifiedTokenCache.get(cacheKey);
  if (
    cached &&
    Date.now() < cached.expiresAtMs &&
    Date.now() < expMs &&
    cached.user.accountStatus === "active" &&
    (cached.user.role === "freelancer" || cached.user.role === "client")
  ) {
    return cached.user;
  }
  if (cached) {
    verifiedTokenCache.delete(cacheKey);
  }

  const inflight = inflightTokenVerifications.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  const verifyPromise = (async (): Promise<VerifiedSupabaseUser | null> => {
    const client = createSupabaseUserClient(token);
    const profileCols =
      "id, email, full_name, avatar_url, role, auth_provider, onboarding_completed, account_status";

    // Run JWT verification and RLS-scoped profile fetch in parallel when sub is present;
    // never trust speculativeSub unless getUser() confirms authUser.id === speculativeSub.
    const [userRes, speculativeProfileRes] = await Promise.all([
      client.auth.getUser(token),
      speculativeSub
        ? client
            .from("profiles")
            .select(profileCols)
            .eq("id", speculativeSub)
            .maybeSingle()
        : Promise.resolve(null),
    ]);

    const { data, error } = userRes;
    if (error || !data.user) return null;

    const authUser = data.user;
    const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
    const appMeta = (authUser.app_metadata ?? {}) as Record<string, unknown>;
    const email = (authUser.email || "").trim().toLowerCase();

    let displayName = resolveDisplayNameFromMetadata(meta, email);
    let avatarUrl = resolveAvatarFromMetadata(meta);
    let authProvider = normalizeProvider(appMeta.provider);
    let onboardingCompleted = false;
    let accountStatus: "active" | "suspended" | "deleted" = "active";

    const profileQueryRes =
      speculativeProfileRes && speculativeSub === authUser.id
        ? speculativeProfileRes
        : await client
            .from("profiles")
            .select(profileCols)
            .eq("id", authUser.id)
            .maybeSingle();

    const { data: profile, error: profileErr } = profileQueryRes;

    if (profileErr || !profile) {
      return null;
    }

    if (
      profile.account_status !== "active" ||
      (profile.role !== "freelancer" && profile.role !== "client")
    ) {
      return null;
    }
    const role: UserRole = profile.role;
    if (typeof profile.full_name === "string" && profile.full_name.trim()) {
      displayName = profile.full_name.trim();
    }
    if (typeof profile.avatar_url === "string" && profile.avatar_url.trim()) {
      avatarUrl = profile.avatar_url.trim();
    }
    authProvider = normalizeProvider(profile.auth_provider);
    onboardingCompleted = Boolean(profile.onboarding_completed);
    accountStatus = profile.account_status;

    const verified: VerifiedSupabaseUser = {
      id: authUser.id,
      email: email || (typeof profile.email === "string" ? profile.email : ""),
      displayName,
      avatarUrl,
      role,
      accountType: role,
      authProvider,
      onboardingCompleted,
      accountStatus,
    };

    if (verifiedTokenCache.size > 1000) {
      verifiedTokenCache.clear();
    }
    const ttlMs = Math.min(expMs, Date.now() + 300_000);
    verifiedTokenCache.set(cacheKey, { user: verified, expiresAtMs: ttlMs });

    return verified;
  })().finally(() => {
    inflightTokenVerifications.delete(cacheKey);
  });

  inflightTokenVerifications.set(cacheKey, verifyPromise);
  return verifyPromise;
}

export function sanitizeStorageFilename(filename: string): string {
  const base = path.basename(filename || "document");
  const cleaned = base.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+/, "");
  if (!cleaned || cleaned === "." || cleaned === "..") {
    return "document";
  }
  return cleaned.slice(0, 120);
}

export function assertSafePathSegment(value: string, label: string): string {
  const trimmed = (value || "").trim();
  if (
    !trimmed ||
    trimmed === "." ||
    trimmed === ".." ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    trimmed.includes("\0")
  ) {
    throw new Error(`Invalid storage ${label}.`);
  }
  return trimmed;
}

export function assertSafeStoragePath(objectPath: string): string {
  const trimmed = (objectPath || "").trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    trimmed.endsWith("/") ||
    trimmed.includes("//") ||
    trimmed.includes("\\") ||
    trimmed.includes("..") ||
    trimmed.includes("\0")
  ) {
    throw new Error("Invalid storage object path.");
  }
  const segments = trimmed.split("/");
  if (segments.length < 4 || segments.some((s) => !s || s === "." || s === "..")) {
    throw new Error("Storage object path must include user/project/item/filename.");
  }
  return trimmed;
}

export function buildOriginalObjectPath(
  userId: string,
  projectId: string,
  fileId: string,
  filename: string
): string {
  return assertSafeStoragePath(
    `${assertSafePathSegment(userId, "userId")}/${assertSafePathSegment(
      projectId,
      "projectId"
    )}/${assertSafePathSegment(fileId, "fileId")}/${sanitizeStorageFilename(
      filename
    )}`
  );
}

export function buildGeneratedObjectPath(
  userId: string,
  projectId: string,
  documentId: string,
  versionOrFilename: string,
  maybeFilename?: string
): string {
  const safeUser = assertSafePathSegment(userId, "userId");
  const safeProj = assertSafePathSegment(projectId, "projectId");
  const safeDoc = assertSafePathSegment(documentId, "documentId");

  if (typeof maybeFilename === "string") {
    const safeVer = assertSafePathSegment(versionOrFilename, "versionId");
    return assertSafeStoragePath(
      `${safeUser}/${safeProj}/${safeDoc}/${safeVer}/${sanitizeStorageFilename(
        maybeFilename
      )}`
    );
  }

  return assertSafeStoragePath(
    `${safeUser}/${safeProj}/${safeDoc}/${sanitizeStorageFilename(
      versionOrFilename
    )}`
  );
}

export function buildChatObjectPath(
  conversationId: string,
  messageId: string,
  attachmentId: string,
  filename: string
): string {
  return assertSafeStoragePath(
    `${assertSafePathSegment(conversationId, "conversationId")}/${assertSafePathSegment(
      messageId,
      "messageId"
    )}/${assertSafePathSegment(attachmentId, "attachmentId")}/${sanitizeStorageFilename(
      filename
    )}`
  );
}

function validateStorageObjectInput(
  bucket: string,
  buffer: Buffer,
  contentType: string
): void {
  const limits = BUCKET_LIMITS[bucket];
  if (!limits) {
    throw new Error(`Unsupported storage bucket: ${bucket}`);
  }
  if (!Buffer.isBuffer(buffer) || buffer.byteLength === 0) {
    throw new Error("Cannot upload an empty file.");
  }
  if (buffer.byteLength > limits.maxBytes) {
    throw new Error(
      `File exceeds ${Math.round(limits.maxBytes / (1024 * 1024))} MB bucket limit.`
    );
  }
  const cleanMime = (contentType || "").split(";")[0].trim().toLowerCase();
  if (!limits.allowedMimeTypes.has(cleanMime)) {
    throw new Error(`Unsupported MIME type (${cleanMime || "unknown"}) for ${bucket}.`);
  }
}

function resolveStorageClient(params: {
  accessToken?: string;
  useAdmin?: boolean;
}): SupabaseClient {
  if (params.accessToken) {
    return createSupabaseUserClient(params.accessToken);
  }
  if (params.useAdmin) {
    return getSupabaseAdminClient();
  }
  throw new Error("User accessToken is required for private Storage operations.");
}

export interface StorageTransportOverride {
  upload?: (params: {
    bucket: string;
    objectPath: string;
    buffer: Buffer;
    contentType: string;
    accessToken?: string;
    useAdmin?: boolean;
  }) => Promise<void>;
  download?: (params: {
    bucket: string;
    objectPath: string;
    accessToken?: string;
    useAdmin?: boolean;
  }) => Promise<Buffer>;
  createSignedUrl?: (params: {
    bucket: string;
    objectPath: string;
    expiresInSeconds: number;
    accessToken?: string;
    useAdmin?: boolean;
  }) => Promise<string>;
  remove?: (params: {
    bucket: string;
    paths: string[];
    accessToken?: string;
    useAdmin?: boolean;
  }) => Promise<void>;
}

let testStorageTransportOverride: StorageTransportOverride | null = null;

/**
 * Allows automated tests to verify Storage upload/download/cleanup behavior
 * without mutating live remote Supabase buckets.
 */
export function setStorageTransportOverrideForTest(
  override: StorageTransportOverride | null
): void {
  testStorageTransportOverride = override;
}

export function resolveProjectStorageAuth(
  projectOwnerId: string,
  user?: { id: string; accessToken?: string }
): { accessToken?: string; useAdmin?: boolean } {
  if (user && user.id === projectOwnerId && user.accessToken) {
    return { accessToken: user.accessToken };
  }
  return { useAdmin: true };
}

export async function uploadPrivateStorageObject(params: {
  accessToken?: string;
  useAdmin?: boolean;
  bucket: string;
  objectPath: string;
  buffer: Buffer;
  contentType: string;
}) {
  const safePath = assertSafeStoragePath(params.objectPath);
  validateStorageObjectInput(params.bucket, params.buffer, params.contentType);
  const cleanType = params.contentType.split(";")[0].trim().toLowerCase();

  if (testStorageTransportOverride?.upload) {
    await testStorageTransportOverride.upload({
      bucket: params.bucket,
      objectPath: safePath,
      buffer: params.buffer,
      contentType: cleanType,
      accessToken: params.accessToken,
      useAdmin: params.useAdmin,
    });
    return;
  }

  const client = resolveStorageClient(params);
  const { error } = await client.storage
    .from(params.bucket)
    .upload(safePath, params.buffer, {
      contentType: cleanType,
      upsert: false,
    });
  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }
}

export async function downloadPrivateStorageObject(params: {
  accessToken?: string;
  useAdmin?: boolean;
  bucket: string;
  objectPath: string;
}): Promise<Buffer> {
  if (!BUCKET_LIMITS[params.bucket]) {
    throw new Error(`Unsupported storage bucket: ${params.bucket}`);
  }
  const safePath = assertSafeStoragePath(params.objectPath);

  if (testStorageTransportOverride?.download) {
    return testStorageTransportOverride.download({
      bucket: params.bucket,
      objectPath: safePath,
      accessToken: params.accessToken,
      useAdmin: params.useAdmin,
    });
  }

  const client = resolveStorageClient(params);
  const { data, error } = await client.storage
    .from(params.bucket)
    .download(safePath);
  if (error || !data) {
    throw new Error(
      `Supabase Storage download failed: ${error?.message || "object not found"}`
    );
  }
  const ab = await data.arrayBuffer();
  return Buffer.from(ab);
}

export async function createPrivateSignedUrl(params: {
  accessToken?: string;
  useAdmin?: boolean;
  bucket: string;
  objectPath: string;
  expiresInSeconds?: number;
}): Promise<string> {
  if (!BUCKET_LIMITS[params.bucket]) {
    throw new Error(`Unsupported storage bucket: ${params.bucket}`);
  }
  const safePath = assertSafeStoragePath(params.objectPath);
  const ttl = Math.min(900, Math.max(30, params.expiresInSeconds ?? 120));

  if (testStorageTransportOverride?.createSignedUrl) {
    return testStorageTransportOverride.createSignedUrl({
      bucket: params.bucket,
      objectPath: safePath,
      expiresInSeconds: ttl,
      accessToken: params.accessToken,
      useAdmin: params.useAdmin,
    });
  }

  const client = resolveStorageClient(params);
  const { data, error } = await client.storage
    .from(params.bucket)
    .createSignedUrl(safePath, ttl);
  if (error || !data?.signedUrl) {
    throw new Error(
      `Failed to generate signed URL: ${error?.message || "unknown error"}`
    );
  }
  return data.signedUrl;
}

export async function deletePrivateStorageObjects(params: {
  accessToken?: string;
  useAdmin?: boolean;
  bucket: string;
  paths: string[];
}) {
  if (params.paths.length === 0) return;
  if (!BUCKET_LIMITS[params.bucket]) {
    throw new Error(`Unsupported storage bucket: ${params.bucket}`);
  }
  const safePaths = params.paths.map((p) => assertSafeStoragePath(p));

  if (testStorageTransportOverride?.remove) {
    await testStorageTransportOverride.remove({
      bucket: params.bucket,
      paths: safePaths,
      accessToken: params.accessToken,
      useAdmin: params.useAdmin,
    });
    return;
  }

  const client = resolveStorageClient(params);
  const { error } = await client.storage.from(params.bucket).remove(safePaths);
  if (error) {
    throw new Error(`Supabase Storage delete failed: ${error.message}`);
  }
}
