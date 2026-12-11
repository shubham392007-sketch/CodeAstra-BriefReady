import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { getDb, STORAGE_DIR } from "../db.js";

export const MARKETPLACE_UPLOAD_DIR = path.resolve(
  path.dirname(STORAGE_DIR),
  "marketplace"
);

function ensureMarketplaceUploadDir(): void {
  if (!fs.existsSync(MARKETPLACE_UPLOAD_DIR)) {
    fs.mkdirSync(MARKETPLACE_UPLOAD_DIR, { recursive: true });
  }
}

export const ALLOWED_MARKETPLACE_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".txt",
  ".png",
  ".jpg",
  ".jpeg",
]);

export const ALLOWED_MARKETPLACE_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
  "image/png",
  "image/jpeg",
]);

export function createMarketplaceUpload() {
  return multer({
    storage: multer.diskStorage({
      destination: (_req, _file, callback) => {
        try {
          ensureMarketplaceUploadDir();
          callback(null, MARKETPLACE_UPLOAD_DIR);
        } catch (err) {
          callback(err instanceof Error ? err : new Error(String(err)), MARKETPLACE_UPLOAD_DIR);
        }
      },
      filename: (_req, file, callback) =>
        callback(
          null,
          `${crypto.randomUUID()}${path.extname(file.originalname).slice(0, 12)}`
        ),
    }),
    limits: { files: 5, fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, callback) => {
      const ext = path.extname(file.originalname || "").toLowerCase();
      const mime = (file.mimetype || "").split(";")[0].trim().toLowerCase();
      const extAllowed = ALLOWED_MARKETPLACE_EXTENSIONS.has(ext);
      const mimeAllowed =
        !mime ||
        mime === "application/octet-stream" ||
        ALLOWED_MARKETPLACE_MIMES.has(mime);
      if (!extAllowed || !mimeAllowed) {
        callback(
          new Error(
            `Unsupported attachment file type (${path.basename(file.originalname || "file")}). Allowed: PDF, DOCX, TXT, PNG, JPG, JPEG.`
          )
        );
        return;
      }
      callback(null, true);
    },
  });
}

export function safeHttpUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : "";
  } catch {
    return "";
  }
}

export function jsonArray(value: unknown, maxItems = 30): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
      return jsonArray(JSON.parse(trimmed), maxItems);
    } catch {
      return trimmed
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, maxItems);
    }
  }
  return [];
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export interface MarketplaceProfileRow {
  user_id: string;
  display_name?: string;
  headline: string;
  role: string;
  experience: string;
  availability: string;
  location: string;
  bio: string;
  skills_json: string;
  github_url: string;
  linkedin_url: string;
  instagram_url: string;
  portfolio_links_json: string;
  show_briefready_projects: number;
  allow_client_view_profile: number;
  account_role?: string;
  updated_at: string;
}

export function profileFor(userId: string) {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM marketplace_profiles WHERE user_id = ?")
    .get(userId) as MarketplaceProfileRow | undefined;
  const profile = row ?? {
    user_id: userId,
    display_name: "",
    headline: "",
    role: "",
    experience: "",
    availability: "",
    location: "",
    bio: "",
    skills_json: "[]",
    github_url: "",
    linkedin_url: "",
    instagram_url: "",
    portfolio_links_json: "[]",
    show_briefready_projects: 0,
    allow_client_view_profile: 0,
    account_role: "freelancer",
    updated_at: "",
  };
  const projects = profile.show_briefready_projects
    ? (db
        .prepare(
          "SELECT id, name, category, description FROM projects WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 12"
        )
        .all(userId) as Array<{
        id: string;
        name: string;
        category: string | null;
        description: string | null;
      }>)
    : [];
  return {
    userId,
    displayName: profile.display_name?.trim() || "BriefReady member",
    headline: profile.headline,
    role: profile.role,
    experience: profile.experience,
    availability: profile.availability,
    location: profile.location,
    bio: profile.bio,
    skills: parseJson<string[]>(profile.skills_json, []),
    githubUrl: profile.github_url,
    linkedinUrl: profile.linkedin_url,
    instagramUrl: profile.instagram_url,
    portfolioLinks: parseJson<Array<{ label: string; url: string }>>(
      profile.portfolio_links_json,
      []
    ),
    allowClientViewProfile: Boolean(profile.allow_client_view_profile),
    showBriefReadyProjects: Boolean(profile.show_briefready_projects),
    briefReadyProjects: projects,
    updatedAt: profile.updated_at || "",
  };
}

export function profileForClient(userId: string) {
  const profile = profileFor(userId);
  if (profile.allowClientViewProfile) return profile;
  return {
    ...profile,
    headline: "",
    role: "",
    experience: "",
    availability: "",
    location: "",
    bio: "",
    skills: [],
    githubUrl: "",
    linkedinUrl: "",
    instagramUrl: "",
    portfolioLinks: [],
  };
}

export interface ListingRow {
  id: string;
  owner_id: string;
  title: string;
  summary: string;
  description: string;
  skills_json: string;
  project_type: string;
  budget: string;
  timeline: string;
  location: string | null;
  status: "open" | "closed";
  lifecycle_status?: "draft" | "open" | "paused" | "closed";
  category?: string;
  budget_type?: string;
  budget_min?: number | null;
  budget_max?: number | null;
  currency?: string;
  deadline?: string | null;
  experience_level?: string;
  work_mode?: string;
  created_at: string;
  updated_at: string;
}

export function listingById(id: string) {
  return getDb()
    .prepare("SELECT * FROM marketplace_listings WHERE id = ?")
    .get(id) as ListingRow | undefined;
}

export function resolveLifecycleStatus(
  row: Pick<ListingRow, "status" | "lifecycle_status">
): "draft" | "open" | "paused" | "closed" {
  const lc = row.lifecycle_status;
  if (lc === "draft" || lc === "open" || lc === "paused" || lc === "closed") {
    return lc;
  }
  return row.status === "open" ? "open" : "closed";
}

export function serializeListing(row: ListingRow) {
  const db = getDb();
  const owner = db
    .prepare("SELECT display_name FROM marketplace_profiles WHERE user_id = ?")
    .get(row.owner_id) as { display_name: string } | undefined;
  const counts = db
    .prepare(
      "SELECT COUNT(*) AS total FROM marketplace_applications WHERE listing_id = ?"
    )
    .get(row.id) as { total: number };
  const pending = db
    .prepare(
      "SELECT COUNT(*) AS total FROM marketplace_applications WHERE listing_id = ? AND status IN ('submitted', 'changes_requested')"
    )
    .get(row.id) as { total: number };
  const attachments = db
    .prepare(
      "SELECT id, original_name, mime_type, file_size FROM marketplace_attachments WHERE listing_id = ? ORDER BY created_at"
    )
    .all(row.id) as Array<{
    id: string;
    original_name: string;
    mime_type: string;
    file_size: number;
  }>;
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: owner?.display_name?.trim() || "BriefReady member",
    title: row.title,
    summary: row.summary,
    description: row.description,
    skills: parseJson<string[]>(row.skills_json, []),
    projectType: row.project_type,
    category: row.category || row.project_type,
    budget: row.budget,
    budgetType: row.budget_type || "fixed",
    budgetMin: row.budget_min ?? null,
    budgetMax: row.budget_max ?? null,
    currency: row.currency || "INR",
    timeline: row.timeline,
    deadline: row.deadline ?? null,
    experienceLevel: row.experience_level || "",
    workMode: row.work_mode || "remote",
    location: row.location,
    status: row.status,
    lifecycleStatus: resolveLifecycleStatus(row),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    applicationCount: counts.total,
    pendingCount: pending.total,
    attachments: attachments.map((item) => ({
      id: item.id,
      name: item.original_name,
      mimeType: item.mime_type,
      size: item.file_size,
    })),
  };
}

export interface ApplicationRow {
  id: string;
  listing_id: string;
  applicant_id: string;
  proposal: string;
  proposed_changes: string;
  status: string;
  is_shortlisted?: number;
  shortlisted_at?: string | null;
  client_feedback?: string;
  client_last_read_at?: string | null;
  applicant_last_read_at?: string | null;
  status_history_json?: string;
  created_at: string;
  updated_at: string;
  display_name?: string;
}

export function isParticipant(applicationId: string, _userId?: string) {
  return getDb()
    .prepare(
      `SELECT a.*, l.owner_id FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id WHERE a.id = ?`
    )
    .get(applicationId) as (ApplicationRow & { owner_id: string }) | undefined;
}

export interface StatusHistoryEntry {
  status: string;
  changedBy: string;
  changedAt: string;
  note?: string;
}

export function serializeApplication(row: ApplicationRow) {
  return {
    id: row.id,
    listingId: row.listing_id,
    applicantId: row.applicant_id,
    applicantName: row.display_name,
    proposal: row.proposal,
    proposedChanges: row.proposed_changes,
    status: row.status,
    isShortlisted: Boolean(row.is_shortlisted),
    shortlistedAt: row.shortlisted_at ?? null,
    clientFeedback: row.client_feedback ?? "",
    statusHistory: parseJson<StatusHistoryEntry[]>(row.status_history_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function appendStatusHistory(
  existingJson: string | undefined,
  entry: StatusHistoryEntry
): string {
  const list = parseJson<StatusHistoryEntry[]>(existingJson, []);
  return JSON.stringify([...list, entry]);
}

export function syncMarketplaceIdentity(
  userId: string,
  displayName: string,
  accountRole: "freelancer" | "client"
): void {
  const cleanDisplayName = (displayName || "").trim();
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO marketplace_profiles (user_id, display_name, account_role, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       display_name = CASE
         WHEN excluded.display_name <> '' THEN excluded.display_name
         ELSE marketplace_profiles.display_name
       END,
       account_role = excluded.account_role`
  ).run(userId, cleanDisplayName, accountRole, now);
}
