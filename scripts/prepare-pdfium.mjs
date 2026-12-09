import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcWasm = path.join(root, "node_modules", "@embedpdf", "snippet", "dist", "pdfium.wasm");
const destDir = path.join(root, "public");
const destWasm = path.join(destDir, "pdfium.wasm");
const pkgJsonPath = path.join(root, "node_modules", "@embedpdf", "react-pdf-viewer", "package.json");
const snippetPkgPath = path.join(root, "node_modules", "@embedpdf", "snippet", "package.json");

function sha256(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

if (!fs.existsSync(srcWasm)) {
  console.error(`[prepare:wasm] Missing source WASM at ${srcWasm}. Run npm install first.`);
  process.exit(1);
}

const viewerVer = fs.existsSync(pkgJsonPath)
  ? JSON.parse(fs.readFileSync(pkgJsonPath, "utf8")).version
  : "unknown";
const snippetVer = fs.existsSync(snippetPkgPath)
  ? JSON.parse(fs.readFileSync(snippetPkgPath, "utf8")).version
  : "unknown";

const srcStat = fs.statSync(srcWasm);
const srcHash = sha256(srcWasm);

fs.mkdirSync(destDir, { recursive: true });

let action = "up-to-date";
if (!fs.existsSync(destWasm)) {
  fs.copyFileSync(srcWasm, destWasm);
  action = "copied";
} else {
  const destStat = fs.statSync(destWasm);
  if (destStat.size !== srcStat.size || sha256(destWasm) !== srcHash) {
    fs.copyFileSync(srcWasm, destWasm);
    action = "updated";
  }
}

console.log(
  `[prepare:wasm] ${action}: public/pdfium.wasm (${srcStat.size} bytes, sha256:${srcHash.slice(0, 12)}) from @embedpdf/react-pdf-viewer@${viewerVer} / @embedpdf/snippet@${snippetVer}`
);
