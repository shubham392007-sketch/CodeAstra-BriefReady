import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const revision = "57cb0e3173ca6bde52b55d3cc97cf1473fda374e";
const collections = ["lucide", "tabler", "ph", "material-symbols", "bi", "ri", "heroicons"];
const output = "public/design-library";
const optionalCache = process.argv[2];
const hashes = new Map();
const index = [];
const sources = {};

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url + " HTTP " + response.status);
  return response.text();
}

// Validate the allowlisted repository's XML fragments without evaluating them.
// The document service independently sanitizes the complete SVG on persistence.
function safe(body) {
  return !/<(?:script|foreignObject|iframe|embed|object|image|style|animate\w*|set)\b|<!--|<!doctype|\son[\w:-]+\s*=|\b(?:xlink:)?href\s*=\s*["'](?!#)|url\(\s*["']?(?!#)|(?:javascript|vbscript):/i.test(body);
}

function resolveShape(set, icon) {
  const width = icon.width ?? set.width ?? 16;
  const height = icon.height ?? set.height ?? 16;
  const left = icon.left ?? set.left ?? 0;
  const top = icon.top ?? set.top ?? 0;
  const rotation = ((icon.rotate ?? set.rotate ?? 0) % 4 + 4) % 4;
  const flipX = icon.hFlip ?? set.hFlip ?? false;
  const flipY = icon.vFlip ?? set.vFlip ?? false;
  const cx = left + width / 2;
  const cy = top + height / 2;
  const transforms = [];
  if (rotation) transforms.push("rotate(" + 90 * rotation + " " + cx + " " + cy + ")");
  if (flipX || flipY) transforms.push("translate(" + cx + " " + cy + ") scale(" + (flipX ? -1 : 1) + " " + (flipY ? -1 : 1) + ") translate(" + -cx + " " + -cy + ")");
  const box = rotation % 2
    ? [cx - height / 2, cy - width / 2, height, width].join(" ")
    : [left, top, width, height].join(" ");
  return [box, transforms.length ? '<g transform="' + transforms.join(" ") + '">' + icon.body + "</g>" : icon.body];
}

await mkdir(output, { recursive: true });
const sets = await Promise.all(collections.map(async (id) => {
  const json = optionalCache
    ? await readFile(join(optionalCache, id + ".json"), "utf8")
    : await download("https://raw.githubusercontent.com/iconify/icon-sets/" + revision + "/json/" + id + ".json");
  const set = JSON.parse(json);
  if (set.prefix !== id || !["ISC", "MIT", "Apache-2.0"].includes(set.info.license.spdx)) throw new Error("Unapproved collection or license: " + id);
  const licenseURL = id === "bi" ? "https://raw.githubusercontent.com/twbs/icons/main/LICENSE"
    : set.info.license.url.replace("github.com/", "raw.githubusercontent.com/").replace("/blob/", "/");
  const notice = await download(licenseURL);
  if (notice.startsWith("<")) throw new Error("Missing license text: " + id);
  return { id, set, notice };
}));

for (const { id, set, notice } of sets) {
  await writeFile(join(output, id + "-LICENSE.txt"), notice);
  const stats = { unique: 0, duplicates: 0, aliases: 0, hidden: 0, rejected: 0 };
  sources[id] = { name: set.info.name, author: set.info.author.name, license: set.info.license.spdx, url: set.info.license.url, stats };
  const categoryByIcon = new Map();
  for (const [tag, names] of Object.entries(set.category ?? {})) {
    for (const name of names) categoryByIcon.set(name, [...(categoryByIcon.get(name) ?? []), tag]);
  }
  const aliases = new Map();
  for (const [name, alias] of Object.entries(set.aliases ?? {})) {
    aliases.set(alias.parent, [...(aliases.get(alias.parent) ?? []), name]);
  }
  const variants = new Map(Object.entries(set.icons));
  for (const [name, alias] of Object.entries(set.aliases ?? {})) {
    const parent = set.icons[alias.parent];
    if (!parent || !["left", "top", "width", "height", "rotate", "hFlip", "vFlip"].some((k) => alias[k] !== undefined && alias[k] !== parent[k])) {
      stats.aliases++;
      continue;
    }
    variants.set(name, { ...parent, ...alias });
  }
  let shard = {};
  let nth = 0;
  let filename = id + "-0.json";
  for (const [name, icon] of [...variants.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    if (icon.hidden) { stats.hidden++; continue; }
    if (!safe(icon.body)) { stats.rejected++; continue; }
    const [box, body] = resolveShape(set, icon);
    const key = createHash("sha256").update(box + "\0" + body).digest("hex");
    const words = [...(categoryByIcon.get(name) ?? []), ...(aliases.get(name) ?? [])].join(" ").toLowerCase();
    const existing = hashes.get(key);
    if (existing) {
      existing[4].push([id, name]);
      existing[3] += " " + name + " " + words;
      stats.duplicates++;
      continue;
    }
    const uid = id + ":" + name;
    const entry = [uid, filename, name, words, [[id, name]]];
    hashes.set(key, entry);
    index.push(entry);
    shard[uid] = [box, body];
    stats.unique++;
    if (Object.keys(shard).length === 192) {
      await writeFile(join(output, filename), JSON.stringify(shard));
      shard = {};
      filename = id + "-" + ++nth + ".json";
    }
  }
  if (Object.keys(shard).length) await writeFile(join(output, filename), JSON.stringify(shard));
}

await writeFile(join(output, "index.json"), JSON.stringify({ revision, sources, index }));
console.log(JSON.stringify({ unique: index.length, sources }, null, 2));
