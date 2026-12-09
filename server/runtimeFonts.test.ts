import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fontAlias } from "../src/lib/fontCatalogTypes.js";
import { fontReferences, loadFontCatalog, readRuntimeFontAsset, renderingFontCss, validateFontBlob } from "./documents/runtimeFontCatalog.js";

test("the pinned metadata reconciles every upstream record and exposes exact script and face records", () => {
  const index = loadFontCatalog();
  assert.equal(index.families.length + index.excluded.length, index.metadataRecords);
  assert.equal(index.metadataRecords, 2043);
  assert.equal(new Set(index.families.map((item) => item.id)).size, index.families.length);
  assert.deepEqual(loadFontCatalog(index.revision.slice(0, 12)), index);
  assert.ok(index.families.every((item) => item.faces.length && item.notices.length));
  const recursive = index.families.find((item) => item.name === "Recursive")!;
  const alias = fontAlias(recursive, index.revision);
  assert.match(renderingFontCss(alias), /font-weight:300 1000/);
  assert.ok(fontReferences(alias)[0].faces.some((face) => face.tags.includes("CASL")));
  assert.ok(index.families.find((item) => item.name === "Noto Serif Devanagari")?.scripts.includes("devanagari"));
});

test("font downloads are in-flight deduplicated, validated and reopened from disk in offline mode", async () => {
  process.env.BRIEFREADY_FONT_CACHE = await mkdtemp(path.join(tmpdir(), "briefready-font-cache-"));
  const catalog = loadFontCatalog();
  const family = catalog.families.find((item) => item.name === "Recursive")!;
  const face = family.faces[0];
  const first = readRuntimeFontAsset(face.sha);
  assert.equal(readRuntimeFontAsset(face.sha), first);
  const original = await first;
  assert.deepEqual(original, await readFile(path.join(process.env.BRIEFREADY_FONT_CACHE, face.sha)));
  const corrupted = Buffer.from(original);
  corrupted[0] ^= 1;
  assert.throws(() => validateFontBlob(corrupted, face, true), /integrity/);
  process.env.BRIEFREADY_FONT_OFFLINE = "true";
  try {
    assert.deepEqual(await readRuntimeFontAsset(face.sha), original);
    assert.ok((await readRuntimeFontAsset(family.notices[0].sha)).length > 100);
    const unused = catalog.families.find((item) => item.name === "Caveat")!.faces[0];
    await assert.rejects(readRuntimeFontAsset(unused.sha), /offline cache/);
  } finally {
    delete process.env.BRIEFREADY_FONT_OFFLINE;
  }
});
