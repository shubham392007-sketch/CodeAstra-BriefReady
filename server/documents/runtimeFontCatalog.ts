import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import {
  BUCKET_CATALOG,
  downloadPrivateStorageObject,
  isSupabaseConfigured,
  uploadPrivateStorageObject,
} from "../supabase.js";
import type { Page, Route } from "playwright";
import { collectFontAliases, fontAlias, fontFacesCss, type FontBlob, type FontCatalog, type FontFamilyRecord } from "./fontCatalogTypes.js";

export const fontRenderOrigin = "https://briefready-fonts.invalid/";
const prefix = "public/font-catalog";
const families = new Map<string, { family: FontFamilyRecord; revision: string }>();
const assets = new Map<string, { blob: FontBlob; revision: string; notices: FontBlob[]; font: boolean }>();
const catalogs = new Map<string, FontCatalog>();
const inflight = new Map<string, Promise<Buffer>>();
const confirmed = new Set<string>();
let current: FontCatalog | undefined;
let active = 0;
const waiting: Array<() => void> = [];

export function loadFontCatalog(revision?: string): FontCatalog {
  if (!revision && current) return current;
  const loaded = revision && catalogs.get(revision);
  if (loaded) return loaded;
  if (revision && !/^[0-9a-f]{12}$/.test(revision)) throw new Error("Unknown font catalog version.");
  const file = path.resolve(prefix, revision ? "index-" + revision + ".json" : "index.json");
  if (!existsSync(file)) throw new Error("This document's font catalog version is unavailable. Restore its catalog file to continue.");
  const record = JSON.parse(readFileSync(file, "utf8")) as FontCatalog;
  if (!/^[0-9a-f]{40}$/.test(record.revision) || (revision && !record.revision.startsWith(revision))) {
    throw new Error("Invalid font catalog revision.");
  }
  if (!catalogs.has(record.revision.slice(0, 12))) {
    for (const family of record.families) {
      families.set(fontAlias(family, record.revision), { family, revision: record.revision });
      for (const file of family.faces) {
        assets.set(file.sha, { blob: file, revision: record.revision, notices: family.notices, font: true });
      }
      for (const notice of family.notices) {
        assets.set(notice.sha, { blob: notice, revision: record.revision, notices: [], font: false });
      }
    }
    catalogs.set(record.revision.slice(0, 12), record);
  }
  if (!revision) current = record;
  return record;
}

function resolveFamily(alias: string) {
  if (!current) loadFontCatalog();
  if (!families.has(alias)) loadFontCatalog(alias.slice(6, 18));
  const result = families.get(alias);
  if (!result) throw new Error("The selected font is no longer available in its saved catalog version.");
  return result;
}

export function fontReferences(...contents: (string | undefined)[]) {
  return collectFontAliases(...contents).map((alias) => {
    const { family, revision } = resolveFamily(alias);
    return { alias, family: family.name, revision, license: family.license,
      faces: family.faces, notices: family.notices };
  });
}

export function renderingFontCss(...contents: (string | undefined)[]) {
  return collectFontAliases(...contents).map((alias) =>
    fontFacesCss(resolveFamily(alias).family, alias, (file) => fontRenderOrigin + file.sha)).join("\n");
}

export async function standaloneFontAssets(html: string) {
  const refs = fontReferences(html);
  const binaries = new Map<string, string>();
  const notices = new Map<string, string>();
  await Promise.all(refs.flatMap((item) => [
    ...item.faces.map(async (file) => {
      const kind = file.path.endsWith(".otf") ? "otf" : "ttf";
      const bytes = await readRuntimeFontAsset(file.sha, item.revision.slice(0, 12));
      binaries.set(file.sha, "data:font/" + kind + ";base64," + bytes.toString("base64"));
    }),
    ...item.notices.map(async (file) => {
      const bytes = await readRuntimeFontAsset(file.sha, item.revision.slice(0, 12));
      notices.set(item.family + " — " + item.license, bytes.toString("utf8"));
    }),
  ]));
  return {
    css: refs.map(({ alias }) => fontFacesCss(resolveFamily(alias).family, alias, (file) => binaries.get(file.sha)!)).join("\n"),
    notices,
  };
}

export function validateFontBlob(bytes: Buffer, blob: FontBlob, isFont: boolean) {
  const gitHash = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
  if (bytes.length !== blob.size || gitHash !== blob.sha) throw new Error("Font asset integrity check failed.");
  if (isFont) {
    const signature = bytes.subarray(0, 4).toString("hex");
    if (bytes.length < 12 || !["00010000", "4f54544f", "74727565"].includes(signature)) {
      throw new Error("Unsupported or damaged font binary.");
    }
    const tables = bytes.readUInt16BE(4);
    if (!tables || 12 + tables * 16 > bytes.length) throw new Error("Invalid font table directory.");
    for (let i = 0; i < tables; i++) {
      const at = 12 + i * 16;
      if (bytes.readUInt32BE(at + 8) + bytes.readUInt32BE(at + 12) > bytes.length) {
        throw new Error("Font table exceeds the binary length.");
      }
    }
  }
}

async function withDownloadSlot<T>(get: () => Promise<T>): Promise<T> {
  if (active >= 5) await new Promise<void>((resolve) => waiting.push(resolve));
  else active++;
  try {
    return await get();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

async function cacheAsset(file: FontBlob, revision: string, isFont: boolean) {
  const cache = path.resolve(process.env.BRIEFREADY_FONT_CACHE || "server/storage/google-fonts");
  const target = path.join(cache, file.sha);
  const validatedKey = cache + ":" + file.sha;
  const cached = await readFile(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (cached) {
    if (!confirmed.has(validatedKey)) {
      validateFontBlob(cached, file, isFont);
      confirmed.add(validatedKey);
    }
    return cached;
  }
  if (isSupabaseConfigured()) {
    try {
      const remoteBuf = await downloadPrivateStorageObject({
        useAdmin: true,
        bucket: BUCKET_CATALOG,
        objectPath: `fonts/${file.sha}`,
      });
      if (remoteBuf && remoteBuf.length > 0) {
        validateFontBlob(remoteBuf, file, isFont);
        await mkdir(cache, { recursive: true });
        await writeFile(target, remoteBuf).catch(() => {});
        confirmed.add(validatedKey);
        return remoteBuf;
      }
    } catch {
      // Not cached in Supabase yet; fall through to pinned upstream fetch
    }
  }
  if (process.env.BRIEFREADY_FONT_OFFLINE === "true") throw new Error("This font is not in the local offline cache.");
  if (!/^(ofl|ufl|apache)\/[a-z0-9-]+\/[^/]+$/i.test(file.path)) throw new Error("Invalid source font path.");
  const source = "https://raw.githubusercontent.com/google/fonts/" + revision + "/" + file.path.split("/").map(encodeURIComponent).join("/");
  const buffer = await withDownloadSlot(async () => {
    const response = await fetch(source, { redirect: "error", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error("Google Fonts returned HTTP " + response.status + ".");
    const expected = response.headers.get("content-length");
    if (expected && Number(expected) > file.size) throw new Error("Font download exceeds its registered size.");
    return Buffer.from(await response.arrayBuffer());
  });
  validateFontBlob(buffer, file, isFont);
  await mkdir(cache, { recursive: true });
  const temporary = target + "." + process.pid + ".tmp";
  try {
    await writeFile(temporary, buffer);
    try { await rename(temporary, target); }
    catch (error) { if (!existsSync(target)) throw error; }
  } finally {
    await unlink(temporary).catch(() => {});
  }
  confirmed.add(validatedKey);
  if (isSupabaseConfigured()) {
    const ct = isFont ? (file.path.endsWith(".otf") ? "font/otf" : "font/ttf") : "text/plain";
    void uploadPrivateStorageObject({
      useAdmin: true,
      bucket: BUCKET_CATALOG,
      objectPath: `fonts/${file.sha}`,
      buffer,
      contentType: ct,
    }).catch(() => {});
  }
  return buffer;
}

export function readRuntimeFontAsset(sha: string, revision?: string): Promise<Buffer> {
  if (!assets.has(sha)) loadFontCatalog(revision);
  const record = /^[a-f0-9]{40}$/.test(sha) && assets.get(sha);
  if (!record) return Promise.reject(new Error("Unknown Google Fonts asset."));
  const cacheKey = (process.env.BRIEFREADY_FONT_CACHE || "") + ":" + sha;
  const currentRequest = inflight.get(cacheKey);
  if (currentRequest) return currentRequest;
  const request = Promise.all([cacheAsset(record.blob, record.revision, record.font),
    ...record.notices.map((notice) => readRuntimeFontAsset(notice.sha, record.revision.slice(0, 12)))])
    .then(([bytes]) => bytes).finally(() => inflight.delete(cacheKey));
  inflight.set(cacheKey, request);
  return request;
}

export async function fulfillRenderingFont(route: Route, errors: string[]) {
  const url = route.request().url();
  if (!url.startsWith(fontRenderOrigin)) return false;
  const sha = url.slice(fontRenderOrigin.length);
  try {
    await route.fulfill({ body: await readRuntimeFontAsset(sha), contentType: "font/ttf",
      headers: { "Access-Control-Allow-Origin": "*" } });
  } catch (error) {
    errors.push("Unable to load the selected Google font. Reconnect to download it or choose a cached font. " + (error instanceof Error ? error.message : ""));
    await route.abort();
  }
  return true;
}

export async function checkRenderingFonts(page: Page, errors: string[]) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  if (errors.length) throw new Error(errors[0]);
}

export const runtimeFontRouter = Router();
runtimeFontRouter.get("/visual-fonts/:revision/:sha", async (req, res) => {
  const revision = String(req.params.revision);
  const sha = String(req.params.sha);
  try {
    if (!/^[a-f0-9]{12}$/.test(revision) || !/^[a-f0-9]{40}$/.test(sha)) {
      res.status(404).json({ error: "Unknown Google Fonts asset." });
      return;
    }
    loadFontCatalog(revision);
    const asset = assets.get(sha);
    if (!asset) { res.status(404).json({ error: "Unknown Google Fonts asset." }); return; }
    const bytes = await readRuntimeFontAsset(sha, revision);
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.type(asset.font ? (asset.blob.path.endsWith(".otf") ? "font/otf" : "font/ttf") : "text/plain");
    res.send(bytes);
  } catch {
    res.status(503).json({ error: "This font could not be downloaded. Reconnect and retry, or select a cached font." });
  }
});

export function documentFontName(value?: string) {
  const alias = collectFontAliases(value)[0];
  return alias ? resolveFamily(alias).family.name : value;
}

function allowsEditableEmbedding(bytes: Buffer) {
  for (let i = 0; i < bytes.readUInt16BE(4); i++) {
    const offset = 12 + 16 * i;
    if (bytes.toString("ascii", offset, offset + 4) !== "OS/2") continue;
    const table = bytes.readUInt32BE(offset + 8);
    if (table + 10 > bytes.length) return false;
    const permission = bytes.readUInt16BE(table + 8);
    return (permission & 0x206) === 0;
  }
  return false;
}

export async function documentWordFonts(html: string) {
  const warnings: string[] = [];
  const notices: Array<{ family: string; text: string }> = [];
  const refs = fontReferences(html);
  const fonts = await Promise.all(refs.map(async (item) => {
    const revision = item.revision.slice(0, 12);
    const byStyle = (style: "normal" | "italic", weight: number) => item.faces.find((face) =>
      face.style === style && face.weight === weight && face.tags.length === 0);
    if (item.faces.some((file) => file.tags.length)) warnings.push(item.family + " uses variable font settings in the PDF. Word uses its own font rendering.");
    const embed = async (file: FontBlob | undefined) => {
      if (!file) return;
      const bytes = await readRuntimeFontAsset(file.sha, revision);
      if (allowsEditableEmbedding(bytes)) return bytes;
      warnings.push(item.family + " has embedding restrictions in its font binary.");
    };
    for (const file of item.notices) notices.push({ family: item.family,
      text: (await readRuntimeFontAsset(file.sha, revision)).toString("utf8") });
    const data = await embed(byStyle("normal", 400));
    if (!data) return null;
    const [bold, italic, boldItalic] = await Promise.all([
      embed(byStyle("normal", 700)), embed(byStyle("italic", 400)), embed(byStyle("italic", 700)),
    ]);
    return { name: item.family, data, bold, italic, boldItalic };
  }));
  return { fonts: fonts.filter((font): font is NonNullable<typeof font> => Boolean(font)), notices, warnings };
}
