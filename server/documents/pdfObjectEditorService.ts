import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { validatePdfBuffer } from "./storage.js";

const execFileAsync = promisify(execFile);
const PYTHON_SCRIPT = path.resolve("server", "python", "pdf_object_editor.py");
const MAX_PDF_OBJECT_EDIT_BYTES = 50 * 1024 * 1024;

export interface PdfTextObjectDto {
  id: string;
  text: string;
  bbox: [number, number, number, number];
  font: string;
  size: number;
  colorHex: string;
}

export interface PdfImageObjectDto {
  id: string;
  xref: number;
  bbox: [number, number, number, number];
  width: number;
  height: number;
}

export interface PdfPageInspectionDto {
  pageCount: number;
  pageIndex: number;
  pageWidth: number;
  pageHeight: number;
  textObjects: PdfTextObjectDto[];
  imageObjects: PdfImageObjectDto[];
}

async function runPythonScript(args: string[]): Promise<string> {
  const candidates = process.env.BRIEFREADY_PYTHON_BIN
    ? [process.env.BRIEFREADY_PYTHON_BIN]
    : ["python", "python3"];

  let lastErr: unknown;
  for (const bin of candidates) {
    try {
      const { stdout } = await execFileAsync(bin, [PYTHON_SCRIPT, ...args], {
        timeout: 30_000,
        maxBuffer: 10 * 1024 * 1024,
      });
      return stdout.trim();
    } catch (err) {
      lastErr = err;
      const code = (err as { code?: string }).code;
      if (code === "ENOENT") continue;
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Python runtime not available.");
}

function assertPdfSizeAndHeader(pdfBuffer: Buffer): void {
  if (pdfBuffer.byteLength > MAX_PDF_OBJECT_EDIT_BYTES) {
    throw new Error("PDF exceeds maximum 50MB editing limit.");
  }
  validatePdfBuffer(pdfBuffer);
}

export async function inspectPdfPageObjects(
  pdfBuffer: Buffer,
  pageIndex: number
): Promise<PdfPageInspectionDto> {
  assertPdfSizeAndHeader(pdfBuffer);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "br-pdf-inspect-"));
  const pdfPath = path.join(tmpDir, "input.pdf");
  try {
    await fs.writeFile(pdfPath, pdfBuffer);
    const out = await runPythonScript(["inspect", pdfPath, String(pageIndex)]);
    return JSON.parse(out) as PdfPageInspectionDto;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function editPdfTextObject(
  pdfBuffer: Buffer,
  payload: {
    pageIndex: number;
    action: "replace" | "delete" | "add";
    bbox: [number, number, number, number];
    newText?: string;
    fontSize?: number;
    colorHex?: string;
    fontName?: string;
    align?: "left" | "center" | "right" | "justify";
    bgColorHex?: string;
  }
): Promise<{ buffer: Buffer; fontSubstituted: boolean; appliedFont: string }> {
  assertPdfSizeAndHeader(pdfBuffer);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "br-pdf-text-"));
  const inPath = path.join(tmpDir, "input.pdf");
  const outPath = path.join(tmpDir, "output.pdf");
  const payloadPath = path.join(tmpDir, "payload.json");
  try {
    await fs.writeFile(inPath, pdfBuffer);
    await fs.writeFile(payloadPath, JSON.stringify(payload), "utf8");
    const raw = await runPythonScript(["edit_text", inPath, outPath, payloadPath]);
    const meta = JSON.parse(raw) as {
      ok: boolean;
      fontSubstituted: boolean;
      appliedFont: string;
    };
    const nextBuf = await fs.readFile(outPath);
    validatePdfBuffer(nextBuf);
    return {
      buffer: nextBuf,
      fontSubstituted: meta.fontSubstituted,
      appliedFont: meta.appliedFont,
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function editPdfImageObject(
  pdfBuffer: Buffer,
  payload: {
    pageIndex: number;
    action: "delete" | "replace" | "move_resize" | "add";
    xref?: number;
    oldBbox?: [number, number, number, number];
    newBbox?: [number, number, number, number];
    rotate?: number;
    imageBuffer?: Buffer;
    imageExt?: string;
  }
): Promise<Buffer> {
  assertPdfSizeAndHeader(pdfBuffer);
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "br-pdf-img-"));
  const inPath = path.join(tmpDir, "input.pdf");
  const outPath = path.join(tmpDir, "output.pdf");
  const payloadPath = path.join(tmpDir, "payload.json");
  let imgPath: string | undefined;
  try {
    await fs.writeFile(inPath, pdfBuffer);
    if (payload.imageBuffer) {
      const ext = (payload.imageExt || "png").replace(/[^a-z0-9]/gi, "");
      imgPath = path.join(tmpDir, `img.${ext || "png"}`);
      await fs.writeFile(imgPath, payload.imageBuffer);
    }
    await fs.writeFile(
      payloadPath,
      JSON.stringify({
        pageIndex: payload.pageIndex,
        action: payload.action,
        xref: payload.xref,
        oldBbox: payload.oldBbox,
        newBbox: payload.newBbox,
        rotate: payload.rotate ?? 0,
        imagePath: imgPath,
      }),
      "utf8"
    );
    await runPythonScript(["edit_image", inPath, outPath, payloadPath]);
    const nextBuf = await fs.readFile(outPath);
    validatePdfBuffer(nextBuf);
    return nextBuf;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}
