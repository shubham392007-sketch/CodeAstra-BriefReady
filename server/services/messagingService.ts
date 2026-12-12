import crypto from "node:crypto";
import path from "node:path";
import { isDemoId } from "../data/marketplaceDemoCatalog.js";
import { getDb, withTransaction } from "../db.js";
import { logStructured } from "../logger.js";
import {
  BUCKET_CHAT,
  buildChatObjectPath,
  createPrivateSignedUrl,
  deletePrivateStorageObjects,
  isSupabaseConfigured,
  uploadPrivateStorageObject,
} from "../supabase.js";
import { sendChatNotificationEmail } from "./emailService.js";

export type ConversationContextType =
  | "application"
  | "direct_inquiry"
  | "invitation"
  | "client_project";

export type MessageType =
  | "text"
  | "system"
  | "attachment"
  | "voice"
  | "clarification_request"
  | "clarification_reply"
  | "brief_share";

export type AttachmentKind = "image" | "document" | "voice" | "archive";

export class MessagingError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "MessagingError";
    this.status = status;
  }
}

export interface StagedAttachmentInput {
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  durationMs?: number | null;
}

export interface SerializedAttachment {
  id: string;
  messageId: string;
  conversationId: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  attachmentKind: AttachmentKind;
  durationMs: number | null;
  createdAt: string;
}

export interface SerializedReaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  userIds: string[];
}

export interface SerializedReplyPreview {
  id: string;
  seq: number;
  senderId: string;
  senderName: string;
  messageType: MessageType;
  body: string;
  isDeleted: boolean;
}

export interface SerializedMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  clientMessageId: string | null;
  seq: number;
  conversationRevision: number;
  messageType: MessageType;
  body: string;
  isDeleted: boolean;
  isPinned: boolean;
  pinnedAt: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  replyToMessageId: string | null;
  replyTo: SerializedReplyPreview | null;
  metadata: Record<string, unknown>;
  attachments: SerializedAttachment[];
  reactions: SerializedReaction[];
  createdAt: string;
  updatedAt: string;
}

export interface SerializedConversationSummary {
  id: string;
  contextType: ConversationContextType;
  listingId: string | null;
  applicationId: string | null;
  invitationId: string | null;
  clientProjectId: string | null;
  linkedWorkspaceProjectId: string | null;
  title: string;
  otherParticipant: {
    userId: string;
    displayName: string;
    avatarUrl: string | null;
    role: "client" | "freelancer";
  };
  lastMessageId: string | null;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  lastSenderId: string | null;
  unreadCount: number;
  isMuted: boolean;
  mutedUntil: string | null;
  archivedAt: string | null;
  emailNotificationsEnabled: boolean;
  lastDeliveredSeq: number;
  lastReadSeq: number;
  otherLastDeliveredSeq: number;
  otherLastReadSeq: number;
  revision: number;
  applicationStatus: string | null;
  clientProjectStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedNotification {
  id: string;
  userId: string;
  type: "new_message" | "application_status" | "invitation" | "clarification" | "brief_share";
  title: string;
  preview: string;
  conversationId: string | null;
  messageId: string | null;
  linkPath: string;
  readAt: string | null;
  createdAt: string;
}

const ALLOWED_CHAT_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".txt",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".zip",
  ".webm",
  ".ogg",
  ".m4a",
  ".mp4",
  ".mp3",
  ".wav",
]);

const ALLOWED_CHAT_MIMES = new Set([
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
]);

const ALLOWED_REACTIONS = new Set([
  "👍",
  "❤️",
  "🎉",
  "👀",
  "🙏",
  "✅",
  "🔥",
  "💡",
  "❓",
]);

const MAX_MESSAGE_BODY_LEN = 5000;
const MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024;
const MAX_CHAT_FILES_PER_MSG = 5;
const EMAIL_DEBOUNCE_MS = 5 * 60 * 1000;

// Sliding-window per-user + per-conversation message rate limiter
const msgRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkMessageRateLimit(userId: string, conversationId: string): void {
  const now = Date.now();
  if (msgRateBuckets.size > 10_000) {
    for (const [k, v] of msgRateBuckets) {
      if (now >= v.resetAt) msgRateBuckets.delete(k);
    }
  }
  const userKey = `u:${userId}`;
  const convKey = `c:${userId}:${conversationId}`;
  for (const [key, limit] of [
    [userKey, 60] as const,
    [convKey, 30] as const,
  ]) {
    const bucket = msgRateBuckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      msgRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    } else {
      bucket.count += 1;
      if (bucket.count > limit) {
        throw new MessagingError(
          429,
          "You are sending messages too quickly. Please wait a moment and try again."
        );
      }
    }
  }
}

function classifyAttachmentKind(ext: string, mime: string): AttachmentKind {
  if (ext === ".png" || ext === ".jpg" || ext === ".jpeg" || ext === ".webp" || mime.startsWith("image/")) {
    return "image";
  }
  if (
    ext === ".webm" ||
    ext === ".ogg" ||
    ext === ".m4a" ||
    ext === ".mp3" ||
    ext === ".wav" ||
    mime.startsWith("audio/") ||
    mime === "audio/mp4"
  ) {
    return "voice";
  }
  if (ext === ".zip" || mime === "application/zip" || mime === "application/x-zip-compressed") {
    return "archive";
  }
  return "document";
}

function validateZipContainerSafety(buffer: Buffer, ext: string): void {
  if (buffer.length < 22) {
    throw new MessagingError(400, "Invalid or truncated ZIP/DOCX archive.");
  }
  if (!(buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05))) {
    throw new MessagingError(400, "File signature does not match a valid ZIP/DOCX container.");
  }
  // Locate End of Central Directory (EOCD) within last 65KB
  const searchStart = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= searchStart; i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new MessagingError(400, "Malformed ZIP/DOCX container (missing central directory).");
  }
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  if (totalEntries > 2000) {
    throw new MessagingError(400, "Archive contains too many entries (max 2000).");
  }
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  if (cdOffset + cdSize > eocdOffset || cdOffset >= buffer.length) {
    throw new MessagingError(400, "Malformed ZIP/DOCX central directory.");
  }
  let pos = cdOffset;
  let totalUncompressed = 0;
  let hasContentTypes = false;
  for (let i = 0; i < totalEntries && pos + 46 <= eocdOffset; i++) {
    if (buffer.readUInt32LE(pos) !== 0x02014b50) {
      throw new MessagingError(400, "Malformed ZIP/DOCX central directory entry.");
    }
    const uncompressedSize = buffer.readUInt32LE(pos + 24);
    const nameLen = buffer.readUInt16LE(pos + 28);
    const extraLen = buffer.readUInt16LE(pos + 30);
    const commentLen = buffer.readUInt16LE(pos + 32);
    if (pos + 46 + nameLen > eocdOffset) break;
    const entryName = buffer.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    if (
      entryName.startsWith("/") ||
      entryName.startsWith("\\") ||
      entryName.includes("..")
    ) {
      throw new MessagingError(400, "Archive contains unsafe path traversal entries.");
    }
    if (entryName === "[Content_Types].xml") {
      hasContentTypes = true;
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > 150 * 1024 * 1024) {
      throw new MessagingError(400, "Archive uncompressed size exceeds safety limit.");
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
  if (ext === ".docx" && !hasContentTypes) {
    throw new MessagingError(400, "DOCX file is missing required [Content_Types].xml structure.");
  }
}

export function validateChatAttachmentFile(file: StagedAttachmentInput): {
  cleanName: string;
  cleanMime: string;
  kind: AttachmentKind;
} {
  const cleanName = path.basename(file.originalName || "attachment").slice(0, 180);
  const ext = path.extname(cleanName).toLowerCase();
  const cleanMime = (file.mimeType || "").split(";")[0].trim().toLowerCase();

  if (!ALLOWED_CHAT_EXTENSIONS.has(ext)) {
    throw new MessagingError(
      400,
      `Unsupported file extension (${ext || "none"}). Allowed: PDF, DOCX, TXT, PNG, JPG, JPEG, WebP, ZIP, WebM, OGG, MP4, MP3, WAV.`
    );
  }
  if (!ALLOWED_CHAT_MIMES.has(cleanMime)) {
    throw new MessagingError(
      400,
      `Unsupported MIME type (${cleanMime || "unknown"}).`
    );
  }
  if (!Buffer.isBuffer(file.buffer) || file.buffer.byteLength === 0) {
    throw new MessagingError(400, "Empty attachments are not allowed.");
  }
  if (file.buffer.byteLength > MAX_CHAT_FILE_BYTES) {
    throw new MessagingError(400, "Each attachment must be 25 MB or smaller.");
  }

  const b = file.buffer;
  // Magic byte verification
  if (ext === ".pdf" && !b.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    throw new MessagingError(400, "PDF file signature check failed.");
  }
  if (ext === ".png" && !(b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)) {
    throw new MessagingError(400, "PNG file signature check failed.");
  }
  if ((ext === ".jpg" || ext === ".jpeg") && !(b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) {
    throw new MessagingError(400, "JPEG file signature check failed.");
  }
  if (
    ext === ".webp" &&
    !(b.length >= 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP")
  ) {
    throw new MessagingError(400, "WebP file signature check failed.");
  }
  if (ext === ".docx" || ext === ".zip") {
    validateZipContainerSafety(b, ext);
  }
  if (ext === ".txt") {
    if (b.includes(0x00)) {
      throw new MessagingError(400, "Text attachments cannot contain binary null bytes.");
    }
    const sample = b.subarray(0, 1024).toString("utf8").toLowerCase();
    if (/<script\b|<html\b|<!doctype\s+html/i.test(sample)) {
      throw new MessagingError(400, "Active HTML/script content is not permitted.");
    }
  }
  if (ext === ".ogg" && !b.subarray(0, 4).equals(Buffer.from("OggS"))) {
    throw new MessagingError(400, "OGG audio signature check failed.");
  }
  if (
    ext === ".wav" &&
    !(b.length >= 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WAVE")
  ) {
    throw new MessagingError(400, "WAV audio signature check failed.");
  }
  if (ext === ".webm" && !(b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3)) {
    throw new MessagingError(400, "WebM audio signature check failed.");
  }

  return {
    cleanName,
    cleanMime,
    kind: classifyAttachmentKind(ext, cleanMime),
  };
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string" && val.trim()) return val;
  return new Date().toISOString();
}

function toNullableIso(val: unknown): string | null {
  if (val === null || val === undefined || val === "") return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "string") return val;
  return null;
}

function parseMetadata(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

export async function assertActiveProfile(userId: string): Promise<{
  id: string;
  role: "freelancer" | "client";
  fullName: string;
  avatarUrl: string | null;
  email: string;
}> {
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT id, role, full_name, avatar_url, email, account_status
       FROM profiles
       WHERE id::text = ?`
    )
    .get<{
      id: string;
      role: string;
      full_name: string;
      avatar_url: string | null;
      email: string | null;
      account_status: string;
    }>(userId);

  if (!row || row.account_status !== "active") {
    throw new MessagingError(403, "Your account is not active.");
  }
  if (row.role !== "client" && row.role !== "freelancer") {
    throw new MessagingError(403, "Unsupported account role.");
  }
  return {
    id: row.id,
    role: row.role,
    fullName: (row.full_name || "").trim() || (row.role === "client" ? "Client" : "Freelancer"),
    avatarUrl: row.avatar_url ?? null,
    email: (row.email || "").trim().toLowerCase(),
  };
}

export async function assertConversationParticipant(
  conversationId: string,
  userId: string
): Promise<{
  conversation: Record<string, unknown>;
  participant: Record<string, unknown>;
}> {
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT cp.*, pr.account_status
       FROM conversation_participants cp
       JOIN profiles pr ON pr.id = cp.user_id
       WHERE cp.conversation_id = ?
         AND cp.user_id::text = ?
         AND cp.status = 'active'`
    )
    .get<Record<string, unknown>>(conversationId, userId);

  if (!row || row.account_status !== "active") {
    throw new MessagingError(404, "Conversation not found.");
  }

  const conv = await db
    .prepare("SELECT * FROM conversations WHERE id = ?")
    .get<Record<string, unknown>>(conversationId);

  if (!conv) {
    throw new MessagingError(404, "Conversation not found.");
  }
  return { conversation: conv, participant: row };
}

export async function resolveConversation(params: {
  actorId: string;
  contextType: ConversationContextType;
  applicationId?: string;
  invitationId?: string;
  clientProjectId?: string;
  freelancerId?: string;
}): Promise<{ conversationId: string; created: boolean }> {
  const actor = await assertActiveProfile(params.actorId);
  const db = getDb();

  let clientId = "";
  let freelancerId = "";
  let listingId: string | null = null;
  let applicationId: string | null = null;
  let invitationId: string | null = null;
  let clientProjectId: string | null = null;
  let title = "Conversation";
  let resolvedContext: ConversationContextType = params.contextType;

  if (params.contextType === "application") {
    const appId = (params.applicationId || "").trim();
    if (!appId) throw new MessagingError(400, "applicationId is required.");
    const appRow = await db
      .prepare(
        `SELECT a.id, a.listing_id, a.applicant_id, l.owner_id, l.title, cp.id AS client_project_id
         FROM marketplace_applications a
         JOIN marketplace_listings l ON l.id = a.listing_id
         LEFT JOIN client_projects cp ON cp.application_id = a.id
         WHERE a.id = ?`
      )
      .get<{
        id: string;
        listing_id: string;
        applicant_id: string;
        owner_id: string;
        title: string;
        client_project_id: string | null;
      }>(appId);

    if (!appRow || (appRow.applicant_id !== actor.id && appRow.owner_id !== actor.id)) {
      throw new MessagingError(404, "Application conversation not found.");
    }
    clientId = appRow.owner_id;
    freelancerId = appRow.applicant_id;
    listingId = appRow.listing_id;
    applicationId = appRow.id;
    clientProjectId = appRow.client_project_id;
    resolvedContext = appRow.client_project_id ? "client_project" : "application";
    title = appRow.title || "Application Conversation";

    // Check if an existing invitation conversation for this (listing_id, freelancer_id) exists and upgrade it
    const existingByApp = await db
      .prepare("SELECT id FROM conversations WHERE application_id = ?")
      .get<{ id: string }>(applicationId);
    if (existingByApp) {
      return { conversationId: existingByApp.id, created: false };
    }
    const existingInviteConv = await db
      .prepare(
        `SELECT c.id FROM conversations c
         JOIN opportunity_invitations oi ON oi.id = c.invitation_id
         WHERE oi.listing_id = ? AND oi.freelancer_id::text = ?`
      )
      .get<{ id: string }>(listingId, freelancerId);
    if (existingInviteConv) {
      await db
        .prepare(
          `UPDATE conversations
           SET context_type = ?, application_id = ?, client_project_id = COALESCE(client_project_id, ?), updated_at = NOW()
           WHERE id = ?`
        )
        .run(resolvedContext, applicationId, clientProjectId, existingInviteConv.id);
      return { conversationId: existingInviteConv.id, created: false };
    }
  } else if (params.contextType === "client_project") {
    const projId = (params.clientProjectId || "").trim();
    if (!projId) throw new MessagingError(400, "clientProjectId is required.");
    const proj = await db
      .prepare(
        `SELECT id, client_id, freelancer_id, listing_id, application_id, title
         FROM client_projects WHERE id = ?`
      )
      .get<{
        id: string;
        client_id: string;
        freelancer_id: string | null;
        listing_id: string | null;
        application_id: string | null;
        title: string;
      }>(projId);

    if (!proj || !proj.freelancer_id || (proj.client_id !== actor.id && proj.freelancer_id !== actor.id)) {
      throw new MessagingError(404, "Project conversation not available.");
    }
    clientId = proj.client_id;
    freelancerId = proj.freelancer_id;
    listingId = proj.listing_id;
    applicationId = proj.application_id;
    clientProjectId = proj.id;
    title = proj.title || "Project Conversation";

    const existing = await db
      .prepare(
        `SELECT id FROM conversations
         WHERE client_project_id = ? OR (? IS NOT NULL AND application_id = ?)`
      )
      .get<{ id: string }>(proj.id, applicationId, applicationId);
    if (existing) {
      await db
        .prepare(
          `UPDATE conversations
           SET context_type = 'client_project', client_project_id = ?, updated_at = NOW()
           WHERE id = ? AND client_project_id IS NULL`
        )
        .run(proj.id, existing.id);
      return { conversationId: existing.id, created: false };
    }
  } else if (params.contextType === "invitation") {
    const invId = (params.invitationId || "").trim();
    if (!invId) throw new MessagingError(400, "invitationId is required.");
    const inv = await db
      .prepare(
        `SELECT oi.id, oi.listing_id, oi.client_id, oi.freelancer_id, ml.title
         FROM opportunity_invitations oi
         JOIN marketplace_listings ml ON ml.id = oi.listing_id
         WHERE oi.id = ?`
      )
      .get<{
        id: string;
        listing_id: string;
        client_id: string;
        freelancer_id: string;
        title: string;
      }>(invId);
    if (!inv || (inv.client_id !== actor.id && inv.freelancer_id !== actor.id)) {
      throw new MessagingError(404, "Invitation conversation not found.");
    }
    const existing = await db
      .prepare("SELECT id FROM conversations WHERE invitation_id = ?")
      .get<{ id: string }>(inv.id);
    if (existing) return { conversationId: existing.id, created: false };
    clientId = inv.client_id;
    freelancerId = inv.freelancer_id;
    listingId = inv.listing_id;
    invitationId = inv.id;
    title = inv.title || "Opportunity Invitation";
  } else if (params.contextType === "direct_inquiry") {
    const targetFreelancerId = (params.freelancerId || "").trim();
    if (!targetFreelancerId) {
      throw new MessagingError(400, "freelancerId is required for direct inquiry.");
    }
    if (actor.role !== "client") {
      // Freelancer can only open an existing direct_inquiry thread
      const existing = await db
        .prepare(
          `SELECT id FROM conversations
           WHERE context_type = 'direct_inquiry' AND freelancer_id::text = ? AND client_id::text = ?`
        )
        .get<{ id: string }>(actor.id, targetFreelancerId);
      if (!existing) {
        throw new MessagingError(403, "Direct inquiries can only be initiated by clients.");
      }
      return { conversationId: existing.id, created: false };
    }

    if (targetFreelancerId === actor.id) {
      throw new MessagingError(400, "Cannot start a conversation with yourself.");
    }
    if (isDemoId(targetFreelancerId)) {
      throw new MessagingError(
        400,
        "This is a demo freelancer profile. Messaging is available only for live accounts."
      );
    }

    const existing = await db
      .prepare(
        `SELECT id FROM conversations
         WHERE context_type = 'direct_inquiry' AND client_id::text = ? AND freelancer_id::text = ?`
      )
      .get<{ id: string }>(actor.id, targetFreelancerId);
    if (existing) return { conversationId: existing.id, created: false };

    const targetProfile = await db
      .prepare(
        `SELECT pr.id, pr.role, pr.account_status, mp.allow_client_view_profile
         FROM profiles pr
         LEFT JOIN marketplace_profiles mp ON mp.user_id = pr.id
         WHERE pr.id::text = ?`
      )
      .get<{
        id: string;
        role: string;
        account_status: string;
        allow_client_view_profile: number | null;
      }>(targetFreelancerId);

    if (!targetProfile || targetProfile.account_status !== "active" || targetProfile.role !== "freelancer") {
      throw new MessagingError(404, "Freelancer not found.");
    }

    const hasPriorRelationship = Boolean(
      await db
        .prepare(
          `SELECT 1 FROM marketplace_applications a
           JOIN marketplace_listings l ON l.id = a.listing_id
           WHERE a.applicant_id::text = ? AND l.owner_id::text = ?
           UNION ALL
           SELECT 1 FROM opportunity_invitations oi
           WHERE oi.freelancer_id::text = ? AND oi.client_id::text = ?
           UNION ALL
           SELECT 1 FROM client_projects cp
           WHERE cp.freelancer_id::text = ? AND cp.client_id::text = ?
           LIMIT 1`
        )
        .get(
          targetFreelancerId,
          actor.id,
          targetFreelancerId,
          actor.id,
          targetFreelancerId,
          actor.id
        )
    );

    if (targetProfile.allow_client_view_profile !== 1 && !hasPriorRelationship) {
      throw new MessagingError(
        403,
        "This freelancer has not opted into client discovery or direct inquiries."
      );
    }

    clientId = actor.id;
    freelancerId = targetFreelancerId;
    title = "Direct Inquiry";
  } else {
    throw new MessagingError(400, "Unsupported conversation context.");
  }

  const convId = applicationId
    ? `conv_${applicationId}`
    : `conv_${crypto.randomUUID()}`;

  return withTransaction(async (tx) => {
    // Re-check inside transaction for concurrency safety
    if (resolvedContext === "direct_inquiry") {
      const raceCheck = await tx
        .prepare(
          `SELECT id FROM conversations
           WHERE context_type = 'direct_inquiry' AND client_id::text = ? AND freelancer_id::text = ?`
        )
        .get<{ id: string }>(clientId, freelancerId);
      if (raceCheck) return { conversationId: raceCheck.id, created: false };
    } else if (applicationId) {
      const raceCheck = await tx
        .prepare("SELECT id FROM conversations WHERE application_id = ?")
        .get<{ id: string }>(applicationId);
      if (raceCheck) return { conversationId: raceCheck.id, created: false };
    } else if (clientProjectId) {
      const raceCheck = await tx
        .prepare("SELECT id FROM conversations WHERE client_project_id = ?")
        .get<{ id: string }>(clientProjectId);
      if (raceCheck) return { conversationId: raceCheck.id, created: false };
    }

    await tx
      .prepare(
        `INSERT INTO conversations (
           id, context_type, listing_id, application_id, invitation_id, client_project_id,
           client_id, freelancer_id, title
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO NOTHING`
      )
      .run(
        convId,
        resolvedContext,
        listingId,
        applicationId,
        invitationId,
        clientProjectId,
        clientId,
        freelancerId,
        title
      );

    await tx
      .prepare(
        `INSERT INTO conversation_participants (id, conversation_id, user_id, role, status)
         VALUES (?, ?, ?, 'client', 'active')
         ON CONFLICT (conversation_id, user_id) DO NOTHING`
      )
      .run(`cpart_${convId}_client`, convId, clientId);

    await tx
      .prepare(
        `INSERT INTO conversation_participants (id, conversation_id, user_id, role, status)
         VALUES (?, ?, ?, 'freelancer', 'active')
         ON CONFLICT (conversation_id, user_id) DO NOTHING`
      )
      .run(`cpart_${convId}_freelancer`, convId, freelancerId);

    return { conversationId: convId, created: true };
  });
}

export async function listConversations(params: {
  userId: string;
  search?: string;
  filter?: "all" | "unread" | "archived";
  contextType?: string;
  limit?: number;
}): Promise<SerializedConversationSummary[]> {
  await assertActiveProfile(params.userId);
  const db = getDb();
  const limit = Math.min(100, Math.max(1, params.limit ?? 50));
  const filter = params.filter ?? "all";
  const search = (params.search || "").trim().toLowerCase();
  const contextFilter = (params.contextType || "").trim();

  const rows = await db
    .prepare(
      `SELECT
         c.*,
         me.unread_count AS my_unread_count,
         me.is_muted AS my_is_muted,
         me.muted_until AS my_muted_until,
         me.archived_at AS my_archived_at,
         me.email_notifications_enabled AS my_email_enabled,
         me.last_delivered_seq AS my_last_delivered_seq,
         me.last_read_seq AS my_last_read_seq,
         other.user_id AS other_user_id,
         other.role AS other_role,
         other.last_delivered_seq AS other_last_delivered_seq,
         other.last_read_seq AS other_last_read_seq,
         COALESCE(
           NULLIF(CASE WHEN other.role = 'client' THEN cprof.organization_name ELSE '' END, ''),
           NULLIF(CASE WHEN other.role = 'client' THEN cprof.full_name ELSE '' END, ''),
           NULLIF(mp.display_name, ''),
           NULLIF(pr.full_name, ''),
           CASE WHEN other.role = 'client' THEN 'Client' ELSE 'Freelancer' END
         ) AS other_display_name,
         pr.avatar_url AS other_avatar_url,
         ma.status AS application_status,
         cp.status AS client_project_status
       FROM conversation_participants me
       JOIN conversations c ON c.id = me.conversation_id
       JOIN conversation_participants other
         ON other.conversation_id = c.id AND other.user_id <> me.user_id
       LEFT JOIN profiles pr ON pr.id = other.user_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = other.user_id
       LEFT JOIN client_profiles cprof ON cprof.user_id = other.user_id
       LEFT JOIN marketplace_applications ma ON ma.id = c.application_id
       LEFT JOIN client_projects cp ON cp.id = c.client_project_id
       WHERE me.user_id::text = ?
         AND me.status = 'active'
         AND (? = 'archived' AND me.archived_at IS NOT NULL OR ? <> 'archived' AND me.archived_at IS NULL)
         AND (? <> 'unread' OR me.unread_count > 0)
         AND (? = '' OR c.context_type = ?)
       ORDER BY COALESCE(c.last_message_at, c.updated_at) DESC
       LIMIT ?`
    )
    .all<Record<string, unknown>>(
      params.userId,
      filter,
      filter,
      filter,
      contextFilter,
      contextFilter,
      limit
    );

  const mapped: SerializedConversationSummary[] = rows.map((r) => ({
    id: String(r.id),
    contextType: r.context_type as ConversationContextType,
    listingId: r.listing_id ? String(r.listing_id) : null,
    applicationId: r.application_id ? String(r.application_id) : null,
    invitationId: r.invitation_id ? String(r.invitation_id) : null,
    clientProjectId: r.client_project_id ? String(r.client_project_id) : null,
    linkedWorkspaceProjectId: r.linked_workspace_project_id
      ? String(r.linked_workspace_project_id)
      : null,
    title: String(r.title || "Conversation"),
    otherParticipant: {
      userId: String(r.other_user_id),
      displayName: String(r.other_display_name || "BriefReady member"),
      avatarUrl: r.other_avatar_url ? String(r.other_avatar_url) : null,
      role: (r.other_role === "client" ? "client" : "freelancer") as "client" | "freelancer",
    },
    lastMessageId: r.last_message_id ? String(r.last_message_id) : null,
    lastMessagePreview: r.last_message_preview ? String(r.last_message_preview) : null,
    lastMessageAt: toNullableIso(r.last_message_at),
    lastSenderId: r.last_sender_id ? String(r.last_sender_id) : null,
    unreadCount: Number(r.my_unread_count ?? 0),
    isMuted: Boolean(r.my_is_muted),
    mutedUntil: toNullableIso(r.my_muted_until),
    archivedAt: toNullableIso(r.my_archived_at),
    emailNotificationsEnabled: r.my_email_enabled !== false,
    lastDeliveredSeq: Number(r.my_last_delivered_seq ?? 0),
    lastReadSeq: Number(r.my_last_read_seq ?? 0),
    otherLastDeliveredSeq: Number(r.other_last_delivered_seq ?? 0),
    otherLastReadSeq: Number(r.other_last_read_seq ?? 0),
    revision: Number(r.revision ?? 0),
    applicationStatus: r.application_status ? String(r.application_status) : null,
    clientProjectStatus: r.client_project_status ? String(r.client_project_status) : null,
    createdAt: toIso(r.created_at),
    updatedAt: toIso(r.updated_at),
  }));

  if (!search) return mapped;
  return mapped.filter((c) =>
    [c.title, c.otherParticipant.displayName, c.lastMessagePreview ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(search)
  );
}

async function hydrateMessages(
  rows: Array<Record<string, unknown>>,
  viewerId: string
): Promise<SerializedMessage[]> {
  if (rows.length === 0) return [];
  const db = getDb();
  const msgIds = rows.map((r) => String(r.id));
  const replyIds = Array.from(
    new Set(
      rows
        .map((r) => (r.reply_to_message_id ? String(r.reply_to_message_id) : null))
        .filter((v): v is string => Boolean(v))
    )
  );

  const [attachments, reactions, replyParents] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM message_attachments
         WHERE message_id = ANY(?::text[])
         ORDER BY created_at ASC`
      )
      .all<Record<string, unknown>>(msgIds),
    db
      .prepare(
        `SELECT * FROM message_reactions
         WHERE message_id = ANY(?::text[])
         ORDER BY created_at ASC`
      )
      .all<Record<string, unknown>>(msgIds),
    replyIds.length > 0
      ? db
          .prepare(
            `SELECT m.id, m.seq, m.sender_id, m.message_type, m.body, m.deleted_at,
                    COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS sender_name
             FROM messages m
             LEFT JOIN profiles pr ON pr.id = m.sender_id
             LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
             WHERE m.id = ANY(?::text[])`
          )
          .all<Record<string, unknown>>(replyIds)
      : Promise.resolve([]),
  ]);

  const attByMsg = new Map<string, SerializedAttachment[]>();
  for (const a of attachments) {
    const mid = String(a.message_id);
    const list = attByMsg.get(mid) ?? [];
    list.push({
      id: String(a.id),
      messageId: mid,
      conversationId: String(a.conversation_id),
      originalName: String(a.original_name),
      mimeType: String(a.mime_type),
      fileSize: Number(a.file_size),
      attachmentKind: a.attachment_kind as AttachmentKind,
      durationMs: a.duration_ms != null ? Number(a.duration_ms) : null,
      createdAt: toIso(a.created_at),
    });
    attByMsg.set(mid, list);
  }

  const reactByMsg = new Map<string, Map<string, { count: number; reactedByMe: boolean; userIds: string[] }>>();
  for (const rx of reactions) {
    const mid = String(rx.message_id);
    const emoji = String(rx.emoji);
    const uid = String(rx.user_id);
    let emojiMap = reactByMsg.get(mid);
    if (!emojiMap) {
      emojiMap = new Map();
      reactByMsg.set(mid, emojiMap);
    }
    const cur = emojiMap.get(emoji) ?? { count: 0, reactedByMe: false, userIds: [] };
    cur.count += 1;
    if (uid === viewerId) cur.reactedByMe = true;
    cur.userIds.push(uid);
    emojiMap.set(emoji, cur);
  }

  const replyMap = new Map<string, SerializedReplyPreview>();
  for (const rp of replyParents) {
    const isDel = Boolean(rp.deleted_at);
    replyMap.set(String(rp.id), {
      id: String(rp.id),
      seq: Number(rp.seq),
      senderId: String(rp.sender_id),
      senderName: String(rp.sender_name || "BriefReady member"),
      messageType: rp.message_type as MessageType,
      body: isDel ? "" : String(rp.body || ""),
      isDeleted: isDel,
    });
  }

  return rows.map((r) => {
    const id = String(r.id);
    const isDeleted = Boolean(r.deleted_at);
    const emojiMap = reactByMsg.get(id);
    const rxList: SerializedReaction[] = emojiMap
      ? Array.from(emojiMap.entries()).map(([emoji, info]) => ({
          emoji,
          count: info.count,
          reactedByMe: info.reactedByMe,
          userIds: info.userIds,
        }))
      : [];

    const replyId = r.reply_to_message_id ? String(r.reply_to_message_id) : null;
    return {
      id,
      conversationId: String(r.conversation_id),
      senderId: String(r.sender_id),
      senderName: String(r.sender_name || "BriefReady member"),
      clientMessageId: r.client_message_id ? String(r.client_message_id) : null,
      seq: Number(r.seq),
      conversationRevision: Number(r.conversation_revision ?? r.seq),
      messageType: r.message_type as MessageType,
      body: isDeleted ? "" : String(r.body || ""),
      isDeleted,
      isPinned: isDeleted ? false : Boolean(r.is_pinned),
      pinnedAt: isDeleted ? null : toNullableIso(r.pinned_at),
      editedAt: toNullableIso(r.edited_at),
      deletedAt: toNullableIso(r.deleted_at),
      replyToMessageId: replyId,
      replyTo: replyId ? replyMap.get(replyId) ?? null : null,
      metadata: isDeleted ? {} : parseMetadata(r.metadata_json),
      attachments: isDeleted ? [] : attByMsg.get(id) ?? [],
      reactions: isDeleted ? [] : rxList,
      createdAt: toIso(r.created_at),
      updatedAt: toIso(r.updated_at),
    };
  });
}

export async function getConversationMessages(params: {
  conversationId: string;
  userId: string;
  beforeSeq?: number;
  afterSeq?: number;
  sinceRevision?: number;
  search?: string;
  pinnedOnly?: boolean;
  limit?: number;
}): Promise<{
  messages: SerializedMessage[];
  hasMoreOlder: boolean;
  conversationRevision: number;
  otherLastDeliveredSeq: number;
  otherLastReadSeq: number;
}> {
  const { conversation } = await assertConversationParticipant(params.conversationId, params.userId);
  const db = getDb();
  const limit = Math.min(100, Math.max(1, params.limit ?? 50));
  const search = (params.search || "").trim();

  const otherParticipant = await db
    .prepare(
      `SELECT last_delivered_seq, last_read_seq
       FROM conversation_participants
       WHERE conversation_id = ? AND user_id::text <> ?
       LIMIT 1`
    )
    .get<{ last_delivered_seq: number; last_read_seq: number }>(
      params.conversationId,
      params.userId
    );

  let rows: Array<Record<string, unknown>> = [];
  let hasMoreOlder = false;

  const baseSelect = `
    SELECT m.*,
           COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS sender_name
    FROM messages m
    LEFT JOIN profiles pr ON pr.id = m.sender_id
    LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
  `;

  if (typeof params.sinceRevision === "number" && params.sinceRevision > 0) {
    rows = await db
      .prepare(
        `${baseSelect}
         WHERE m.conversation_id = ? AND m.conversation_revision > ?
         ORDER BY m.seq ASC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(params.conversationId, params.sinceRevision, limit);
  } else if (typeof params.afterSeq === "number" && params.afterSeq > 0) {
    rows = await db
      .prepare(
        `${baseSelect}
         WHERE m.conversation_id = ? AND m.seq > ?
         ORDER BY m.seq ASC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(params.conversationId, params.afterSeq, limit);
  } else if (params.pinnedOnly) {
    rows = await db
      .prepare(
        `${baseSelect}
         WHERE m.conversation_id = ? AND m.is_pinned = TRUE AND m.deleted_at IS NULL
         ORDER BY m.seq DESC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(params.conversationId, limit);
    rows.reverse();
  } else if (search) {
    rows = await db
      .prepare(
        `${baseSelect}
         WHERE m.conversation_id = ?
           AND m.deleted_at IS NULL
           AND LOWER(m.body) LIKE ?
         ORDER BY m.seq DESC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(
        params.conversationId,
        `%${search.toLowerCase()}%`,
        limit
      );
    rows.reverse();
  } else if (typeof params.beforeSeq === "number" && params.beforeSeq > 0) {
    const fetched = await db
      .prepare(
        `${baseSelect}
         WHERE m.conversation_id = ? AND m.seq < ?
         ORDER BY m.seq DESC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(params.conversationId, params.beforeSeq, limit + 1);
    hasMoreOlder = fetched.length > limit;
    rows = fetched.slice(0, limit).reverse();
  } else {
    const fetched = await db
      .prepare(
        `${baseSelect}
         WHERE m.conversation_id = ?
         ORDER BY m.seq DESC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(params.conversationId, limit + 1);
    hasMoreOlder = fetched.length > limit;
    rows = fetched.slice(0, limit).reverse();
  }

  return {
    messages: await hydrateMessages(rows, params.userId),
    hasMoreOlder,
    conversationRevision: Number(conversation.revision ?? 0),
    otherLastDeliveredSeq: Number(otherParticipant?.last_delivered_seq ?? 0),
    otherLastReadSeq: Number(otherParticipant?.last_read_seq ?? 0),
  };
}

export async function sendMessage(params: {
  conversationId: string;
  senderId: string;
  clientMessageId?: string | null;
  messageType?: MessageType;
  body?: string;
  replyToMessageId?: string | null;
  metadata?: Record<string, unknown>;
  attachments?: StagedAttachmentInput[];
  allowPrivilegedType?: boolean;
}): Promise<{ message: SerializedMessage; deduplicated: boolean }> {
  const { conversation } = await assertConversationParticipant(
    params.conversationId,
    params.senderId
  );

  checkMessageRateLimit(params.senderId, params.conversationId);

  const requestedType: MessageType = params.messageType ?? "text";
  if (!params.allowPrivilegedType) {
    if (
      requestedType === "system" ||
      requestedType === "clarification_request" ||
      requestedType === "brief_share"
    ) {
      throw new MessagingError(403, "Privileged message type cannot be forged directly.");
    }
  }

  const cleanBody = typeof params.body === "string" ? params.body.trim() : "";
  if (cleanBody.length > MAX_MESSAGE_BODY_LEN) {
    throw new MessagingError(400, "Messages must be 5,000 characters or fewer.");
  }

  const files = params.attachments ?? [];
  if (files.length > MAX_CHAT_FILES_PER_MSG) {
    throw new MessagingError(400, `At most ${MAX_CHAT_FILES_PER_MSG} attachments per message.`);
  }
  if (!cleanBody && files.length === 0) {
    throw new MessagingError(400, "Message text or an attachment is required.");
  }

  const validatedFiles = files.map((f) => ({
    raw: f,
    meta: validateChatAttachmentFile(f),
    attachmentId: `matt_${crypto.randomUUID()}`,
  }));

  let finalType: MessageType = requestedType;
  if (finalType === "text" && files.length > 0 && !cleanBody) {
    finalType = validatedFiles.every((f) => f.meta.kind === "voice") ? "voice" : "attachment";
  }

  const clientMsgId =
    typeof params.clientMessageId === "string" && params.clientMessageId.trim()
      ? params.clientMessageId.trim().slice(0, 100)
      : null;

  const db = getDb();
  if (clientMsgId) {
    const existing = await db
      .prepare(
        `SELECT m.*,
                COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS sender_name
         FROM messages m
         LEFT JOIN profiles pr ON pr.id = m.sender_id
         LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
         WHERE m.conversation_id = ? AND m.sender_id::text = ? AND m.client_message_id = ?`
      )
      .get<Record<string, unknown>>(params.conversationId, params.senderId, clientMsgId);
    if (existing) {
      const hydrated = await hydrateMessages([existing], params.senderId);
      return { message: hydrated[0]!, deduplicated: true };
    }
  }

  const messageId = `msg_${crypto.randomUUID()}`;
  const uploadedPaths: string[] = [];

  if (validatedFiles.length > 0) {
    if (!isSupabaseConfigured()) {
      throw new MessagingError(503, "Supabase Storage must be configured to upload chat attachments.");
    }
    try {
      for (const item of validatedFiles) {
        const objectPath = buildChatObjectPath(
          params.conversationId,
          messageId,
          item.attachmentId,
          item.meta.cleanName
        );
        await uploadPrivateStorageObject({
          useAdmin: true,
          bucket: BUCKET_CHAT,
          objectPath,
          buffer: item.raw.buffer,
          contentType: item.meta.cleanMime,
        });
        uploadedPaths.push(objectPath);
      }
    } catch (err) {
      if (uploadedPaths.length > 0) {
        await deletePrivateStorageObjects({
          useAdmin: true,
          bucket: BUCKET_CHAT,
          paths: uploadedPaths,
        }).catch(() => undefined);
      }
      throw new MessagingError(
        503,
        err instanceof Error ? err.message : "Failed to store chat attachment."
      );
    }
  }

  const previewText =
    cleanBody.slice(0, 160) ||
    (finalType === "voice"
      ? "Voice message"
      : validatedFiles.length === 1
        ? `Attachment: ${validatedFiles[0]!.meta.cleanName}`
        : `${validatedFiles.length} attachments`);

  let createdNotificationId: string | null = null;
  let resultMsg: SerializedMessage | null = null;

  try {
    resultMsg = await withTransaction(async (tx) => {
      // Lock conversation row for deterministic seq & revision assignment
      const convLock = await tx
        .prepare("SELECT revision FROM conversations WHERE id = ? FOR UPDATE")
        .get<{ revision: number }>(params.conversationId);

      if (clientMsgId) {
        const dup = await tx
          .prepare(
            `SELECT m.*,
                    COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS sender_name
             FROM messages m
             LEFT JOIN profiles pr ON pr.id = m.sender_id
             LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
             WHERE m.conversation_id = ? AND m.sender_id::text = ? AND m.client_message_id = ?`
          )
          .get<Record<string, unknown>>(params.conversationId, params.senderId, clientMsgId);
        if (dup) {
          const hydrated = await hydrateMessages([dup], params.senderId);
          return hydrated[0]!;
        }
      }

      if (params.replyToMessageId) {
        const parent = await tx
          .prepare("SELECT id FROM messages WHERE id = ? AND conversation_id = ?")
          .get(params.replyToMessageId, params.conversationId);
        if (!parent) {
          throw new MessagingError(400, "Referenced reply message does not exist in this conversation.");
        }
      }

      const maxRow = await tx
        .prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM messages WHERE conversation_id = ?")
        .get<{ max_seq: number }>(params.conversationId);
      const nextSeq = Number(maxRow?.max_seq ?? 0) + 1;
      const nextRevision = Number(convLock?.revision ?? 0) + 1;
      const nowIso = new Date().toISOString();

      await tx
        .prepare(
          `INSERT INTO messages (
             id, conversation_id, sender_id, client_message_id, seq, conversation_revision,
             message_type, body, reply_to_message_id, metadata_json, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?)`
        )
        .run(
          messageId,
          params.conversationId,
          params.senderId,
          clientMsgId,
          nextSeq,
          nextRevision,
          finalType,
          cleanBody,
          params.replyToMessageId ?? null,
          JSON.stringify(params.metadata ?? {}),
          nowIso,
          nowIso
        );

      for (let i = 0; i < validatedFiles.length; i++) {
        const item = validatedFiles[i]!;
        const objPath = uploadedPaths[i]!;
        await tx
          .prepare(
            `INSERT INTO message_attachments (
               id, message_id, conversation_id, uploader_id, original_name, mime_type,
               file_size, attachment_kind, storage_bucket, storage_object_path, duration_ms, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            item.attachmentId,
            messageId,
            params.conversationId,
            params.senderId,
            item.meta.cleanName,
            item.meta.cleanMime,
            item.raw.buffer.byteLength,
            item.meta.kind,
            BUCKET_CHAT,
            objPath,
            item.raw.durationMs ?? null,
            nowIso
          );
      }

      await tx
        .prepare(
          `UPDATE conversations
           SET last_message_id = ?,
               last_message_preview = ?,
               last_message_at = ?,
               last_sender_id = ?,
               revision = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          messageId,
          previewText,
          nowIso,
          params.senderId,
          nextRevision,
          nowIso,
          params.conversationId
        );

      // Update sender's own delivered/read cursor ONLY for messages <= nextSeq if they are caught up;
      // never mark unseen incoming messages as read automatically.
      await tx
        .prepare(
          `UPDATE conversation_participants
           SET last_delivered_seq = GREATEST(last_delivered_seq, ?),
               last_delivered_at = COALESCE(last_delivered_at, ?)
           WHERE conversation_id = ? AND user_id::text = ?`
        )
        .run(nextSeq, nowIso, params.conversationId, params.senderId);

      // Increment unread count for recipient & unarchive if archived
      const recipientRow = await tx
        .prepare(
          `UPDATE conversation_participants
           SET unread_count = unread_count + 1,
               archived_at = NULL,
               updated_at = ?
           WHERE conversation_id = ? AND user_id::text <> ? AND status = 'active'
           RETURNING user_id, role, is_muted, email_notifications_enabled, last_notified_at`
        )
        .get<{
          user_id: string;
          role: "client" | "freelancer";
          is_muted: boolean;
          email_notifications_enabled: boolean;
          last_notified_at: string | null;
        }>(nowIso, params.conversationId, params.senderId);

      if (recipientRow && finalType !== "system") {
        const senderRow = await tx
          .prepare(
            `SELECT COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS name
             FROM profiles pr
             LEFT JOIN marketplace_profiles mp ON mp.user_id = pr.id
             WHERE pr.id::text = ?`
          )
          .get<{ name: string }>(params.senderId);

        const notifId = `ntf_${crypto.randomUUID()}`;
        const notifType =
          finalType === "clarification_request"
            ? "clarification"
            : finalType === "brief_share"
              ? "brief_share"
              : "new_message";
        const linkPath =
          recipientRow.role === "client"
            ? `/client/conversations/${params.conversationId}`
            : `/app/messages/${params.conversationId}`;

        const shouldQueueEmail =
          !recipientRow.is_muted && recipientRow.email_notifications_enabled;

        await tx
          .prepare(
            `INSERT INTO notifications (
               id, user_id, type, title, preview, conversation_id, message_id, link_path, dedupe_key, email_status, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`
          )
          .run(
            notifId,
            recipientRow.user_id,
            notifType,
            `New message from ${senderRow?.name || "BriefReady member"}`,
            String(conversation.title || "Project Conversation"),
            params.conversationId,
            messageId,
            linkPath,
            `msg:${messageId}:${recipientRow.user_id}`,
            shouldQueueEmail ? "pending" : "skipped",
            nowIso
          );
        if (shouldQueueEmail) {
          createdNotificationId = notifId;
        }
      }

      const inserted = await tx
        .prepare(
          `SELECT m.*,
                  COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS sender_name
           FROM messages m
           LEFT JOIN profiles pr ON pr.id = m.sender_id
           LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
           WHERE m.id = ?`
        )
        .get<Record<string, unknown>>(messageId);

      const hydrated = await hydrateMessages([inserted!], params.senderId);
      return hydrated[0]!;
    });
  } catch (err) {
    if (uploadedPaths.length > 0) {
      await deletePrivateStorageObjects({
        useAdmin: true,
        bucket: BUCKET_CHAT,
        paths: uploadedPaths,
      }).catch(() => undefined);
    }
    throw err;
  }

  // Trigger debounced Resend email asynchronously (never blocks or fails message send)
  if (createdNotificationId) {
    void processPendingChatEmailNotification(createdNotificationId).catch((err) => {
      logStructured("warn", "ChatEmailNotification", {
        notificationId: createdNotificationId,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  return { message: resultMsg!, deduplicated: false };
}

export async function editMessage(params: {
  conversationId: string;
  messageId: string;
  userId: string;
  body: string;
}): Promise<SerializedMessage> {
  await assertConversationParticipant(params.conversationId, params.userId);
  const cleanBody = (params.body || "").trim();
  if (!cleanBody || cleanBody.length > MAX_MESSAGE_BODY_LEN) {
    throw new MessagingError(400, "Edited message must be between 1 and 5,000 characters.");
  }

  return withTransaction(async (tx) => {
    const conv = await tx
      .prepare("SELECT revision, last_message_id FROM conversations WHERE id = ? FOR UPDATE")
      .get<{ revision: number; last_message_id: string | null }>(params.conversationId);

    const existing = await tx
      .prepare("SELECT * FROM messages WHERE id = ? AND conversation_id = ?")
      .get<Record<string, unknown>>(params.messageId, params.conversationId);

    if (!existing) throw new MessagingError(404, "Message not found.");
    if (String(existing.sender_id) !== params.userId) {
      throw new MessagingError(403, "You can only edit your own messages.");
    }
    if (existing.deleted_at) {
      throw new MessagingError(400, "Deleted messages cannot be edited.");
    }
    if (existing.message_type === "system") {
      throw new MessagingError(403, "System messages cannot be edited.");
    }

    const nextRev = Number(conv?.revision ?? 0) + 1;
    const nowIso = new Date().toISOString();
    await tx
      .prepare(
        `UPDATE messages
         SET body = ?, edited_at = ?, updated_at = ?, conversation_revision = ?
         WHERE id = ?`
      )
      .run(cleanBody, nowIso, nowIso, nextRev, params.messageId);

    if (conv?.last_message_id === params.messageId) {
      await tx
        .prepare(
          `UPDATE conversations
           SET last_message_preview = ?, revision = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(cleanBody.slice(0, 160), nextRev, nowIso, params.conversationId);
    } else {
      await tx
        .prepare("UPDATE conversations SET revision = ?, updated_at = ? WHERE id = ?")
        .run(nextRev, nowIso, params.conversationId);
    }

    const updated = await tx
      .prepare(
        `SELECT m.*,
                COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS sender_name
         FROM messages m
         LEFT JOIN profiles pr ON pr.id = m.sender_id
         LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
         WHERE m.id = ?`
      )
      .get<Record<string, unknown>>(params.messageId);

    return (await hydrateMessages([updated!], params.userId))[0]!;
  });
}

export async function deleteMessage(params: {
  conversationId: string;
  messageId: string;
  userId: string;
}): Promise<SerializedMessage> {
  await assertConversationParticipant(params.conversationId, params.userId);

  const storagePathsToRemove: string[] = [];

  const deleted = await withTransaction(async (tx) => {
    const conv = await tx
      .prepare("SELECT revision, last_message_id FROM conversations WHERE id = ? FOR UPDATE")
      .get<{ revision: number; last_message_id: string | null }>(params.conversationId);

    const existing = await tx
      .prepare("SELECT * FROM messages WHERE id = ? AND conversation_id = ?")
      .get<Record<string, unknown>>(params.messageId, params.conversationId);

    if (!existing) throw new MessagingError(404, "Message not found.");
    if (String(existing.sender_id) !== params.userId) {
      throw new MessagingError(403, "You can only delete your own messages.");
    }
    if (existing.message_type === "system") {
      throw new MessagingError(403, "System messages cannot be deleted.");
    }

    const atts = await tx
      .prepare("SELECT storage_object_path FROM message_attachments WHERE message_id = ?")
      .all<{ storage_object_path: string }>(params.messageId);
    for (const a of atts) {
      if (a.storage_object_path) storagePathsToRemove.push(a.storage_object_path);
    }

    const nextRev = Number(conv?.revision ?? 0) + 1;
    const nowIso = new Date().toISOString();

    await tx
      .prepare(
        `UPDATE messages
         SET body = '',
             metadata_json = '{}'::jsonb,
             is_pinned = FALSE,
             pinned_by = NULL,
             pinned_at = NULL,
             deleted_at = ?,
             deleted_by = ?,
             updated_at = ?,
             conversation_revision = ?
         WHERE id = ?`
      )
      .run(nowIso, params.userId, nowIso, nextRev, params.messageId);

    await tx
      .prepare("DELETE FROM message_attachments WHERE message_id = ?")
      .run(params.messageId);
    await tx
      .prepare("DELETE FROM message_reactions WHERE message_id = ?")
      .run(params.messageId);

    if (conv?.last_message_id === params.messageId) {
      await tx
        .prepare(
          `UPDATE conversations
           SET last_message_preview = 'Message deleted',
               revision = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(nextRev, nowIso, params.conversationId);
    } else {
      await tx
        .prepare("UPDATE conversations SET revision = ?, updated_at = ? WHERE id = ?")
        .run(nextRev, nowIso, params.conversationId);
    }

    const updated = await tx
      .prepare(
        `SELECT m.*,
                COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS sender_name
         FROM messages m
         LEFT JOIN profiles pr ON pr.id = m.sender_id
         LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
         WHERE m.id = ?`
      )
      .get<Record<string, unknown>>(params.messageId);

    return (await hydrateMessages([updated!], params.userId))[0]!;
  });

  if (storagePathsToRemove.length > 0 && isSupabaseConfigured()) {
    await deletePrivateStorageObjects({
      useAdmin: true,
      bucket: BUCKET_CHAT,
      paths: storagePathsToRemove,
    }).catch(() => undefined);
  }

  return deleted;
}

export async function togglePinMessage(params: {
  conversationId: string;
  messageId: string;
  userId: string;
  pinned: boolean;
}): Promise<SerializedMessage> {
  await assertConversationParticipant(params.conversationId, params.userId);
  return withTransaction(async (tx) => {
    const conv = await tx
      .prepare("SELECT revision FROM conversations WHERE id = ? FOR UPDATE")
      .get<{ revision: number }>(params.conversationId);

    const existing = await tx
      .prepare("SELECT id, deleted_at FROM messages WHERE id = ? AND conversation_id = ?")
      .get<{ id: string; deleted_at: string | null }>(params.messageId, params.conversationId);
    if (!existing) throw new MessagingError(404, "Message not found.");
    if (existing.deleted_at) throw new MessagingError(400, "Deleted messages cannot be pinned.");

    const nextRev = Number(conv?.revision ?? 0) + 1;
    const nowIso = new Date().toISOString();
    await tx
      .prepare(
        `UPDATE messages
         SET is_pinned = ?,
             pinned_by = ?,
             pinned_at = ?,
             conversation_revision = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        params.pinned,
        params.pinned ? params.userId : null,
        params.pinned ? nowIso : null,
        nextRev,
        nowIso,
        params.messageId
      );

    await tx
      .prepare("UPDATE conversations SET revision = ?, updated_at = ? WHERE id = ?")
      .run(nextRev, nowIso, params.conversationId);

    const updated = await tx
      .prepare(
        `SELECT m.*,
                COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS sender_name
         FROM messages m
         LEFT JOIN profiles pr ON pr.id = m.sender_id
         LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
         WHERE m.id = ?`
      )
      .get<Record<string, unknown>>(params.messageId);
    return (await hydrateMessages([updated!], params.userId))[0]!;
  });
}

export async function toggleReaction(params: {
  conversationId: string;
  messageId: string;
  userId: string;
  emoji: string;
}): Promise<SerializedMessage> {
  await assertConversationParticipant(params.conversationId, params.userId);
  const emoji = (params.emoji || "").trim();
  if (!ALLOWED_REACTIONS.has(emoji)) {
    throw new MessagingError(400, "Unsupported reaction emoji.");
  }

  return withTransaction(async (tx) => {
    const conv = await tx
      .prepare("SELECT revision FROM conversations WHERE id = ? FOR UPDATE")
      .get<{ revision: number }>(params.conversationId);

    const msg = await tx
      .prepare("SELECT id, deleted_at FROM messages WHERE id = ? AND conversation_id = ?")
      .get<{ id: string; deleted_at: string | null }>(params.messageId, params.conversationId);
    if (!msg) throw new MessagingError(404, "Message not found.");
    if (msg.deleted_at) throw new MessagingError(400, "Cannot react to deleted messages.");

    const existing = await tx
      .prepare(
        "SELECT id FROM message_reactions WHERE message_id = ? AND user_id::text = ? AND emoji = ?"
      )
      .get<{ id: string }>(params.messageId, params.userId, emoji);

    const nowIso = new Date().toISOString();
    if (existing) {
      await tx.prepare("DELETE FROM message_reactions WHERE id = ?").run(existing.id);
    } else {
      await tx
        .prepare(
          `INSERT INTO message_reactions (id, message_id, conversation_id, user_id, emoji, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(`mrx_${crypto.randomUUID()}`, params.messageId, params.conversationId, params.userId, emoji, nowIso);
    }

    const nextRev = Number(conv?.revision ?? 0) + 1;
    await tx
      .prepare("UPDATE messages SET conversation_revision = ?, updated_at = ? WHERE id = ?")
      .run(nextRev, nowIso, params.messageId);
    await tx
      .prepare("UPDATE conversations SET revision = ?, updated_at = ? WHERE id = ?")
      .run(nextRev, nowIso, params.conversationId);

    const updated = await tx
      .prepare(
        `SELECT m.*,
                COALESCE(NULLIF(mp.display_name, ''), NULLIF(pr.full_name, ''), 'BriefReady member') AS sender_name
         FROM messages m
         LEFT JOIN profiles pr ON pr.id = m.sender_id
         LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
         WHERE m.id = ?`
      )
      .get<Record<string, unknown>>(params.messageId);
    return (await hydrateMessages([updated!], params.userId))[0]!;
  });
}

export async function markDelivered(params: {
  conversationId: string;
  userId: string;
  upToSeq: number;
}): Promise<{ lastDeliveredSeq: number }> {
  await assertConversationParticipant(params.conversationId, params.userId);
  const db = getDb();
  const safeSeq = Math.max(0, Math.floor(params.upToSeq));
  const nowIso = new Date().toISOString();
  const row = await db
    .prepare(
      `UPDATE conversation_participants
       SET last_delivered_seq = GREATEST(last_delivered_seq, ?),
           last_delivered_at = CASE
             WHEN ? > last_delivered_seq THEN ?
             ELSE last_delivered_at
           END,
           updated_at = ?
       WHERE conversation_id = ? AND user_id::text = ?
       RETURNING last_delivered_seq`
    )
    .get<{ last_delivered_seq: number }>(
      safeSeq,
      safeSeq,
      nowIso,
      nowIso,
      params.conversationId,
      params.userId
    );
  return { lastDeliveredSeq: Number(row?.last_delivered_seq ?? 0) };
}

export async function markRead(params: {
  conversationId: string;
  userId: string;
  upToSeq?: number;
}): Promise<{ lastReadSeq: number; unreadCount: number }> {
  await assertConversationParticipant(params.conversationId, params.userId);
  return withTransaction(async (tx) => {
    const maxRow = await tx
      .prepare("SELECT COALESCE(MAX(seq), 0) AS max_seq FROM messages WHERE conversation_id = ?")
      .get<{ max_seq: number }>(params.conversationId);
    const maxSeq = Number(maxRow?.max_seq ?? 0);
    const targetSeq =
      typeof params.upToSeq === "number" && Number.isFinite(params.upToSeq)
        ? Math.min(maxSeq, Math.max(0, Math.floor(params.upToSeq)))
        : maxSeq;
    const nowIso = new Date().toISOString();

    const part = await tx
      .prepare(
        `UPDATE conversation_participants
         SET last_delivered_seq = GREATEST(last_delivered_seq, ?),
             last_delivered_at = COALESCE(last_delivered_at, ?),
             last_read_seq = GREATEST(last_read_seq, ?),
             last_read_at = CASE
               WHEN ? > last_read_seq THEN ?
               ELSE COALESCE(last_read_at, ?)
             END,
             updated_at = ?
         WHERE conversation_id = ? AND user_id::text = ?
         RETURNING last_read_seq`
      )
      .get<{ last_read_seq: number }>(
        targetSeq,
        nowIso,
        targetSeq,
        targetSeq,
        nowIso,
        nowIso,
        nowIso,
        params.conversationId,
        params.userId
      );

    const effectiveReadSeq = Number(part?.last_read_seq ?? 0);
    const unreadRow = await tx
      .prepare(
        `SELECT COUNT(*)::integer AS unread
         FROM messages
         WHERE conversation_id = ?
           AND seq > ?
           AND sender_id::text <> ?
           AND deleted_at IS NULL`
      )
      .get<{ unread: number }>(params.conversationId, effectiveReadSeq, params.userId);
    const unreadCount = Number(unreadRow?.unread ?? 0);

    await tx
      .prepare(
        `UPDATE conversation_participants
         SET unread_count = ?, updated_at = ?
         WHERE conversation_id = ? AND user_id::text = ?`
      )
      .run(unreadCount, nowIso, params.conversationId, params.userId);

    // Mark conversation-scoped new_message notifications as read for this user
    await tx
      .prepare(
        `UPDATE notifications
         SET read_at = COALESCE(read_at, ?)
         WHERE user_id::text = ? AND conversation_id = ? AND read_at IS NULL`
      )
      .run(nowIso, params.userId, params.conversationId);

    return { lastReadSeq: effectiveReadSeq, unreadCount };
  });
}

export async function updateParticipantPreferences(params: {
  conversationId: string;
  userId: string;
  archived?: boolean;
  isMuted?: boolean;
  emailNotificationsEnabled?: boolean;
}): Promise<{
  archivedAt: string | null;
  isMuted: boolean;
  emailNotificationsEnabled: boolean;
}> {
  await assertConversationParticipant(params.conversationId, params.userId);
  const db = getDb();
  const nowIso = new Date().toISOString();

  const cur = await db
    .prepare(
      `SELECT archived_at, is_muted, email_notifications_enabled
       FROM conversation_participants
       WHERE conversation_id = ? AND user_id::text = ?`
    )
    .get<{
      archived_at: string | null;
      is_muted: boolean;
      email_notifications_enabled: boolean;
    }>(params.conversationId, params.userId);

  const nextArchived =
    params.archived === true
      ? nowIso
      : params.archived === false
        ? null
        : cur?.archived_at ?? null;
  const nextMuted =
    typeof params.isMuted === "boolean" ? params.isMuted : Boolean(cur?.is_muted);
  const nextEmail =
    typeof params.emailNotificationsEnabled === "boolean"
      ? params.emailNotificationsEnabled
      : cur?.email_notifications_enabled !== false;

  await db
    .prepare(
      `UPDATE conversation_participants
       SET archived_at = ?, is_muted = ?, email_notifications_enabled = ?, updated_at = ?
       WHERE conversation_id = ? AND user_id::text = ?`
    )
    .run(nextArchived, nextMuted, nextEmail, nowIso, params.conversationId, params.userId);

  return {
    archivedAt: toNullableIso(nextArchived),
    isMuted: nextMuted,
    emailNotificationsEnabled: nextEmail,
  };
}

export async function getAttachmentSignedUrl(params: {
  conversationId: string;
  attachmentId: string;
  userId: string;
}): Promise<{ signedUrl: string; expiresIn: number; attachment: SerializedAttachment }> {
  await assertConversationParticipant(params.conversationId, params.userId);
  const db = getDb();
  const att = await db
    .prepare(
      `SELECT a.*, m.deleted_at
       FROM message_attachments a
       JOIN messages m ON m.id = a.message_id AND m.conversation_id = a.conversation_id
       WHERE a.id = ? AND a.conversation_id = ?`
    )
    .get<Record<string, unknown>>(params.attachmentId, params.conversationId);

  if (!att || att.deleted_at) {
    throw new MessagingError(404, "Attachment not found.");
  }
  if (!isSupabaseConfigured()) {
    throw new MessagingError(503, "Supabase Storage is not configured.");
  }

  const expiresIn = 120;
  const signedUrl = await createPrivateSignedUrl({
    useAdmin: true,
    bucket: String(att.storage_bucket || BUCKET_CHAT),
    objectPath: String(att.storage_object_path),
    expiresInSeconds: expiresIn,
  });

  return {
    signedUrl,
    expiresIn,
    attachment: {
      id: String(att.id),
      messageId: String(att.message_id),
      conversationId: String(att.conversation_id),
      originalName: String(att.original_name),
      mimeType: String(att.mime_type),
      fileSize: Number(att.file_size),
      attachmentKind: att.attachment_kind as AttachmentKind,
      durationMs: att.duration_ms != null ? Number(att.duration_ms) : null,
      createdAt: toIso(att.created_at),
    },
  };
}

export async function listNotifications(params: {
  userId: string;
  limit?: number;
}): Promise<{ notifications: SerializedNotification[]; unreadCount: number }> {
  await assertActiveProfile(params.userId);
  const db = getDb();
  const limit = Math.min(50, Math.max(1, params.limit ?? 25));

  const [rows, countRow] = await Promise.all([
    db
      .prepare(
        `SELECT * FROM notifications
         WHERE user_id::text = ?
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all<Record<string, unknown>>(params.userId, limit),
    db
      .prepare(
        `SELECT COUNT(*)::integer AS total
         FROM notifications
         WHERE user_id::text = ? AND read_at IS NULL`
      )
      .get<{ total: number }>(params.userId),
  ]);

  return {
    notifications: rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      type: r.type as SerializedNotification["type"],
      title: String(r.title),
      preview: String(r.preview || ""),
      conversationId: r.conversation_id ? String(r.conversation_id) : null,
      messageId: r.message_id ? String(r.message_id) : null,
      linkPath: String(r.link_path || ""),
      readAt: toNullableIso(r.read_at),
      createdAt: toIso(r.created_at),
    })),
    unreadCount: Number(countRow?.total ?? 0),
  };
}

export async function markNotificationRead(params: {
  notificationId: string;
  userId: string;
}): Promise<void> {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const res = await db
    .prepare(
      `UPDATE notifications
       SET read_at = COALESCE(read_at, ?)
       WHERE id = ? AND user_id::text = ?`
    )
    .run(nowIso, params.notificationId, params.userId);
  if (res.changes === 0) {
    throw new MessagingError(404, "Notification not found.");
  }
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const db = getDb();
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `UPDATE notifications
       SET read_at = COALESCE(read_at, ?)
       WHERE user_id::text = ? AND read_at IS NULL`
    )
    .run(nowIso, userId);
}

export async function processPendingChatEmailNotification(
  notificationId: string
): Promise<void> {
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT n.*,
              pr.email, pr.full_name, pr.role, pr.account_status,
              cp.is_muted, cp.email_notifications_enabled, cp.last_notified_at,
              c.title AS conversation_title,
              m.sender_id,
              COALESCE(NULLIF(mp.display_name, ''), NULLIF(spr.full_name, ''), 'BriefReady member') AS sender_name,
              cprof.contact_preferences_json
       FROM notifications n
       JOIN profiles pr ON pr.id = n.user_id
       JOIN conversations c ON c.id = n.conversation_id
       JOIN conversation_participants cp ON cp.conversation_id = c.id AND cp.user_id = n.user_id
       LEFT JOIN messages m ON m.id = n.message_id
       LEFT JOIN profiles spr ON spr.id = m.sender_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
       LEFT JOIN client_profiles cprof ON cprof.user_id = n.user_id
       WHERE n.id = ? AND n.email_status = 'pending'`
    )
    .get<Record<string, unknown>>(notificationId);

  if (!row) return;
  if (row.read_at || row.account_status !== "active" || row.is_muted || row.email_notifications_enabled === false) {
    await db
      .prepare("UPDATE notifications SET email_status = 'skipped' WHERE id = ?")
      .run(notificationId);
    return;
  }

  // Respect client contact preferences when role === 'client'
  if (row.role === "client" && typeof row.contact_preferences_json === "string") {
    try {
      const prefs = JSON.parse(row.contact_preferences_json) as { preferredChannel?: string; contactEmail?: string };
      if (prefs.preferredChannel && prefs.preferredChannel !== "email" && prefs.preferredChannel !== "in_app") {
        await db
          .prepare("UPDATE notifications SET email_status = 'skipped' WHERE id = ?")
          .run(notificationId);
        return;
      }
    } catch {
      // ignore malformed json
    }
  }

  // Debounce: skip if recipient was emailed for this conversation within the last 5 minutes
  if (row.last_notified_at) {
    const lastMs = new Date(String(row.last_notified_at)).getTime();
    if (Number.isFinite(lastMs) && Date.now() - lastMs < EMAIL_DEBOUNCE_MS) {
      await db
        .prepare("UPDATE notifications SET email_status = 'skipped' WHERE id = ?")
        .run(notificationId);
      return;
    }
  }

  const recipientEmail = typeof row.email === "string" ? row.email.trim() : "";
  if (!recipientEmail) {
    await db
      .prepare("UPDATE notifications SET email_status = 'skipped' WHERE id = ?")
      .run(notificationId);
    return;
  }

  const delivery = await sendChatNotificationEmail({
    notificationId,
    conversationId: String(row.conversation_id),
    recipientEmail,
    recipientName: String(row.full_name || "there"),
    senderName: String(row.sender_name || "BriefReady member"),
    conversationTitle: String(row.conversation_title || "Project Conversation"),
    relativePath: String(row.link_path || "/"),
  });

  const nowIso = new Date().toISOString();
  if (delivery.ok) {
    await withTransaction(async (tx) => {
      await tx
        .prepare(
          `UPDATE notifications
           SET email_status = 'sent', email_attempts = email_attempts + 1, emailed_at = ?
           WHERE id = ?`
        )
        .run(nowIso, notificationId);
      await tx
        .prepare(
          `UPDATE conversation_participants
           SET last_notified_at = ?
           WHERE conversation_id = ? AND user_id::text = ?`
        )
        .run(nowIso, String(row.conversation_id), String(row.user_id));
    });
  } else {
    await db
      .prepare(
        `UPDATE notifications
         SET email_status = 'failed', email_attempts = email_attempts + 1, last_email_error = ?
         WHERE id = ?`
      )
      .run(delivery.userMessage || delivery.errorCode || "Email failed", notificationId);
  }
}

export async function postSystemEventMessage(params: {
  conversationId: string;
  actorId: string;
  body: string;
  metadata?: Record<string, unknown>;
  clientMessageId?: string;
}): Promise<SerializedMessage> {
  const { message } = await sendMessage({
    conversationId: params.conversationId,
    senderId: params.actorId,
    clientMessageId: params.clientMessageId ?? null,
    messageType: "system",
    body: params.body,
    metadata: params.metadata ?? {},
    allowPrivilegedType: true,
  });
  return message;
}
