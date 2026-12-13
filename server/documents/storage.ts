import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb, STORAGE_DIR } from "../db.js";
import {
  BUCKET_GENERATED,
  deletePrivateStorageObjects,
  downloadPrivateStorageObject,
  isSupabaseConfigured,
  uploadPrivateStorageObject,
} from "../supabase.js";

const ASSETS_ROOT = path.resolve(path.dirname(STORAGE_DIR), "assets");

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

export async function saveFileAsset(input: {
  ownerId: string;
  projectId?: string | null;
  buffer: Buffer;
  contentType: string;
  originalFilename: string;
}): Promise<StoredFileAsset> {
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

  await db.prepare(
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

  // Durable private Supabase storage when configured
  if (isSupabaseConfigured()) {
    const dedupKey = `assets/sha256/${sha256.slice(0, 2)}/${sha256}${ext}`;
    const objectKey = `assets/${sanitizeFilename(input.ownerId)}/${storageKey}`;
    const safeUpload = async (objectPath: string) => {
      try {
        await uploadPrivateStorageObject({
          useAdmin: true,
          bucket: BUCKET_GENERATED,
          objectPath,
          buffer: input.buffer,
          contentType: input.contentType,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/already exists/i.test(msg)) {
          console.warn(
            "[BriefReady:Storage] Failed to upload generated file asset to Supabase Storage:",
            msg
          );
        }
      }
    };
    await Promise.all([safeUpload(dedupKey), safeUpload(objectKey)]);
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

export async function getFileAssetMeta(assetId: string): Promise<StoredFileAsset | null> {
  const db = getDb();
  const row = (await db
    .prepare("SELECT * FROM file_assets WHERE id = ?")
    .get(assetId)) as StoredFileAsset | undefined;
  return row ?? null;
}

export async function readFileAssetBuffer(assetId: string): Promise<{
  meta: StoredFileAsset;
  buffer: Buffer;
}> {
  return readFileAssetBufferAsync(assetId);
}

export async function readFileAssetBufferAsync(assetId: string): Promise<{
  meta: StoredFileAsset;
  buffer: Buffer;
}> {
  const meta = await getFileAssetMeta(assetId);
  if (!meta) {
    throw new Error("File asset not found.");
  }
  const fullPath = resolveAssetPath(meta.storage_key);
  if (fs.existsSync(fullPath)) {
    return { meta, buffer: fs.readFileSync(fullPath) };
  }
  if (isSupabaseConfigured()) {
    const ext = path.extname(meta.original_filename || meta.storage_key) || "";
    const candidates = [
      `assets/${sanitizeFilename(meta.owner_id)}/${meta.storage_key}`,
      `assets/sha256/${meta.sha256.slice(0, 2)}/${meta.sha256}${ext}`,
    ];
    for (const remoteKey of candidates) {
      try {
        const buf = await downloadPrivateStorageObject({
          useAdmin: true,
          bucket: BUCKET_GENERATED,
          objectPath: remoteKey,
        });
        if (buf && buf.length > 0) {
          fs.mkdirSync(path.dirname(fullPath), { recursive: true });
          fs.writeFileSync(fullPath, buf);
          return { meta, buffer: buf };
        }
      } catch {
        // try next candidate
      }
    }
  }
  throw new Error("File asset bytes are missing from storage.");
}

export async function deleteUnreferencedFileAssets(assetIds: string[]): Promise<number> {
  const uniqueIds = [...new Set(assetIds.filter(Boolean))];
  if (uniqueIds.length === 0) return 0;
  const db = getDb();
  let deletedCount = 0;
  const remoteKeysToRemove: string[] = [];

  for (const id of uniqueIds) {
    const row = (await db.prepare("SELECT * FROM file_assets WHERE id = ?").get(id)) as StoredFileAsset | undefined;
    if (!row) continue;

    // Check if any document, draft, version, export, or template version still references this asset
    const stillUsed = await db.prepare(`
      SELECT 1 FROM documents WHERE original_file_asset_id = ?
      UNION ALL SELECT 1 FROM document_drafts WHERE draft_pdf_asset_id = ?
      UNION ALL SELECT 1 FROM document_versions WHERE pdf_asset_id = ?
      UNION ALL SELECT 1 FROM document_exports WHERE file_asset_id = ?
      UNION ALL SELECT 1 FROM template_versions WHERE original_file_asset_id = ?
      LIMIT 1
    `).get(id, id, id, id, id);
    if (stillUsed) continue;

    await db.prepare("DELETE FROM file_assets WHERE id = ?").run(id);
    deletedCount++;

    const localPath = resolveAssetPath(row.storage_key);
    if (fs.existsSync(localPath)) {
      try { fs.unlinkSync(localPath); } catch { /* ignore */ }
    }

    const otherSameSha = await db.prepare("SELECT 1 FROM file_assets WHERE sha256 = ? LIMIT 1").get(row.sha256);
    remoteKeysToRemove.push(`assets/${sanitizeFilename(row.owner_id)}/${row.storage_key}`);
    if (!otherSameSha) {
      const ext = path.extname(row.original_filename || row.storage_key) || "";
      remoteKeysToRemove.push(`assets/sha256/${row.sha256.slice(0, 2)}/${row.sha256}${ext}`);
    }
  }

  if (remoteKeysToRemove.length > 0 && isSupabaseConfigured()) {
    await deletePrivateStorageObjects({
      useAdmin: true,
      bucket: BUCKET_GENERATED,
      paths: remoteKeysToRemove,
    }).catch(() => {});
  }
  return deletedCount;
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
