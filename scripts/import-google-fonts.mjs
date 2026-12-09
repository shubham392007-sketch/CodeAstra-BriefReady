import { mkdir, readFile, writeFile } from "node:fs/promises";

const revision = "1179807583d55291a13604e30b6affd988d08bb4";
const data = "https://raw.githubusercontent.com/google/fonts/" + revision + "/";
const treeURL = "https://api.github.com/repos/google/fonts/git/trees/" + revision + "?recursive=1";
const output = "public/font-catalog";

async function download(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(url + " HTTP " + response.status);
      return await response.text();
    } catch (error) {
      if (attempt === 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
}

const tree = JSON.parse(process.argv[2] ? await readFile(process.argv[2], "utf8") : await download(treeURL));
if (tree.truncated || tree.sha !== revision) throw new Error("Catalog source tree is incomplete or has the wrong revision.");
const byPath = new Map(tree.tree.map((part) => [part.path, part]));
const entries = tree.tree.filter((item) => /^(ofl|apache|ufl|unlicensed)\/[^/]+\/METADATA\.pb$/.test(item.path));
const allowed = { OFL: "OFL-1.1", APACHE2: "Apache-2.0", UFL: "Ubuntu-font-1.0" };
const values = (s, key) => [...s.matchAll(new RegExp("^\\s*" + key + ':\\s*("(?:[^"\\\\]|\\\\.)*")', "gm"))]
  .map((match) => JSON.parse(match[1].replace(/\\'/g, "'")
    .replace(/(?:\\[0-7]{3})+/g, (escaped) =>
      JSON.stringify(Buffer.from(escaped.split("\\").slice(1).map((part) => parseInt(part, 8))).toString("utf8")).slice(1, -1))));
const number = (s, key) => Number(new RegExp("^\\s*" + key + ":\\s*(-?[\\d.]+)", "m").exec(s)?.[1]);
const blocks = (s, key) => [...s.matchAll(new RegExp("^" + key + "\\s*\\{([^{}]*)\\}", "gm"))].map((match) => match[1]);
const families = [];
const excluded = [];
let position = 0;

await Promise.all(Array.from({ length: 36 }, async () => {
  while (position < entries.length) {
    const entry = entries[position++];
    const directory = entry.path.slice(0, -"/METADATA.pb".length);
    const metadata = await download(data + entry.path);
    const rootMetadata = metadata.replace(/^[a-z_]+\s*\{[\s\S]*?^\}/gm, "");
    const name = values(rootMetadata, "name")[0];
    const license = allowed[values(rootMetadata, "license")[0]];
    if (!name) throw new Error("Missing family name: " + entry.path);
    if (!license || directory.startsWith("unlicensed/")) {
      excluded.push({ directory, name, reason: "No supported redistributable license" });
      continue;
    }
    const noticeFiles = ["OFL.txt", "LICENSE.txt", "UFL.txt", "LICENSE", "NOTICE.txt", "NOTICE"]
      .map((name) => byPath.get(directory + "/" + name)).filter(Boolean)
      .map(({ path, sha, size }) => ({ path, sha, size }));
    if (!noticeFiles.length) {
      excluded.push({ directory, name, reason: "No original license notice shipped with this family at the pinned revision" });
      continue;
    }
    const axes = blocks(metadata, "axes").map((block) => ({
      tag: values(block, "tag")[0], min: number(block, "min_value"), max: number(block, "max_value"),
    }));
    const faces = blocks(metadata, "fonts").map((block) => {
      const filename = values(block, "filename")[0];
      const path = directory + "/" + filename;
      const blob = byPath.get(path);
      if (!blob || !/\.(ttf|otf)$/i.test(filename)) throw new Error("Missing font binary reference: " + path);
      const tags = /\[([^\]]+)\]/.exec(filename)?.[1].split(",") ?? [];
      return { path, sha: blob.sha, size: blob.size, weight: number(block, "weight"),
        style: values(block, "style")[0] === "italic" ? "italic" : "normal",
        postscript: values(block, "post_script_name")[0], tags };
    });
    if (!faces.length) throw new Error("Missing font records: " + directory);
    families.push({ id: directory.replace("/", "-"), name, categories: values(rootMetadata, "category"),
      scripts: values(rootMetadata, "subsets"), languages: values(rootMetadata, "languages"),
      designer: values(rootMetadata, "designer")[0], license, notices: noticeFiles, axes, faces,
    });
  }
}));

families.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
excluded.sort((a, b) => a.directory.localeCompare(b.directory));
await mkdir(output, { recursive: true });
const catalog = JSON.stringify({ revision, metadataRecords: entries.length, excluded, families });
await writeFile(output + "/index.json", catalog);
await writeFile(output + "/index-" + revision.slice(0, 12) + ".json", catalog);
console.log(JSON.stringify({ revision, metadataRecords: entries.length, families: families.length, excluded, files: families.reduce((sum, family) => sum + family.faces.length, 0) }));
