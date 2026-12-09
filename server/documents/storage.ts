import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb } from "../db.js";
import {
  BUCKET_GENERATED,
  isSupabaseConfigured,
  uploadPrivateStorageObject,
} from "../supabase.js";

const ASSETS_ROOT = path.resolve(process.cwd(), "server", "storage", "assets");

export interface StoredFileAsset {
  id: string;
  owner_id: string;
  project_id: string | null;
  storage_key: string;
  content_type: string;
  original_filename: string;
  byte_size: number;
  sha256: string;
  created_at: string;
}

export function decodeUploadedFilename(rawName: string): string {
  const input = String(rawName || "document");
  // Multer/Busboy decodes Content-Disposition filename bytes as latin1 by default.
  // Recover UTF-8 only when latin1->utf8 produces valid non-replacement Unicode that differs.
  if (/[\x80-\xff]/.test(input)) {
    try {
      const recovered = Buffer.from(input, "latin1").toString("utf8");
      if (recovered && !recovered.includes("\uFFFD") && recovered !== input) {
        return recovered;
      }
    } catch {
      // keep original if decoding fails
    }
  }
  return input;
}

export function sanitizeFilename(filename: string): string {
  const decoded = decodeUploadedFilename(filename);
  const base = path
    .basename(decoded || "file")
    .replace(/[\\/:*?"<>|\x00-\x1f\x7f]+/g, "_")
    .replace(/\.\.+/g, ".")
    .trim();
  return base.slice(0, 140) || "document";
}

export function buildContentDisposition(
  disposition: "inline" | "attachment",
  filename: string
): string {
  const clean = sanitizeFilename(filename);
  const asciiFallback =
    clean.replace(/[^\x20-\x7e]+/g, "_").replace(/"/g, "'") || "document";
  const encoded = encodeURIComponent(clean).replace(
    /['()*!]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export function validatePdfBuffer(buf: Buffer): void {
  if (!buf || buf.length < 8) {
    throw new Error("File is empty or too small to be a valid PDF.");
  }
  if (buf.length > 50 * 1024 * 1024) {
    throw new Error("PDF exceeds maximum allowed size (50 MB).");
  }
  const header = buf.subarray(0, 1024).toString("latin1");
  if (!header.includes("%PDF-")) {
    throw new Error("Invalid PDF file: missing %PDF- magic header.");
  }
}

export function validateDocxBuffer(buf: Buffer): void {
  if (!buf || buf.length < 4) {
    throw new Error("File is empty or too small to be a valid DOCX.");
  }
  if (buf.length > 15 * 1024 * 1024) {
    throw new Error("DOCX exceeds maximum allowed size (15 MB).");
  }
  // ZIP magic bytes PK\x03\x04
  if (buf[0] !== 0x50 || buf[1] !== 0x4b || buf[2] !== 0x03 || buf[3] !== 0x04) {
    throw new Error("Invalid DOCX file: missing ZIP/OOXML magic header.");
  }
}

function resolveAssetPath(storageKey: string): string {
  const normalized = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, "");
  const resolved = path.resolve(ASSETS_ROOT, normalized);
  if (!resolved.startsWith(ASSETS_ROOT + path.sep) && resolved !== ASSETS_ROOT) {
    throw new Error("Invalid storage key path.");
  }
  return resolved;
}

export function saveFileAsset(input: {
  ownerId: string;
  projectId?: string | null;
  buffer: Buffer;
  contentType: string;
  originalFilename: string;
}): StoredFileAsset {
  const db = getDb();
  fs.mkdirSync(ASSETS_ROOT, { recursive: true });

  const id = `ast_${crypto.randomUUID().slice(0, 12)}`;
  const safeName = sanitizeFilename(input.originalFilename);
  const ext = path.extname(safeName) || "";
  const subDir = input.projectId ? sanitizeFilename(input.projectId) : "global";
  const storageKey = path.posix.join(subDir, `${id}${ext}`);
  const fullPath = resolveAssetPath(storageKey);

  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, input.buffer);

  const sha256 = crypto.createHash("sha256").update(input.buffer).digest("hex");
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO file_assets (
      id, owner_id, project_id, storage_key, content_type,
      original_filename, byte_size, sha256, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.ownerId,
    input.projectId ?? null,
    storageKey,
    input.contentType,
    safeName,
    input.buffer.length,
    sha256,
    now
  );

  // Best-effort private Supabase mirror when configured
  if (isSupabaseConfigured()) {
    void uploadPrivateStorageObject({
      useAdmin: true,
      bucket: BUCKET_GENERATED,
      objectPath: `assets/${storageKey}`,
      buffer: input.buffer,
      contentType: input.contentType,
    }).catch(() => {});
  }

  return {
    id,
    owner_id: input.ownerId,
    project_id: input.projectId ?? null,
    storage_key: storageKey,
    content_type: input.contentType,
    original_filename: safeName,
    byte_size: input.buffer.length,
    sha256,
    created_at: now,
  };
}

export function getFileAssetMeta(assetId: string): StoredFileAsset | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM file_assets WHERE id = ?")
    .get(assetId) as StoredFileAsset | undefined;
  return row ?? null;
}

export function readFileAssetBuffer(assetId: string): {
  meta: StoredFileAsset;
  buffer: Buffer;
} {
  const meta = getFileAssetMeta(assetId);
  if (!meta) {
    throw new Error("File asset not found.");
  }
  const fullPath = resolveAssetPath(meta.storage_key);
  if (!fs.existsSync(fullPath)) {
    throw new Error("File asset bytes are missing from storage.");
  }
  return {
    meta,
    buffer: fs.readFileSync(fullPath),
  };
}

export function toPublicAssetInfo(asset: StoredFileAsset) {
  return {
    id: asset.id,
    contentType: asset.content_type,
    originalFilename: asset.original_filename,
    byteSize: asset.byte_size,
    sha256: asset.sha256,
    createdAt: asset.created_at,
  };
}
