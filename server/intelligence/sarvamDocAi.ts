import fs from "node:fs";
import path from "node:path";
import type { ExtractionOutput, NormalizedBlock } from "./types.js";

function getSarvamDocAiBase(): string {
  return `${(process.env.SARVAM_API_BASE_URL || "https://api.sarvam.ai").replace(/\/+$/, "")}/doc-ai/v1`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 2
): Promise<Response> {
  let attempt = 0;
  let lastErr: unknown;
  while (attempt <= maxRetries) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timeout);
      if (res.status >= 500 && attempt < maxRetries) {
        await sleep(800 * Math.pow(2, attempt));
        attempt += 1;
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timeout);
      lastErr = err;
      if (attempt < maxRetries) {
        await sleep(800 * Math.pow(2, attempt));
        attempt += 1;
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr;
}

export async function parseWithSarvamDocAi(params: {
  filePath: string;
  filename: string;
  mimeType: string;
  apiKey: string;
  onJobCreated?: (jobId: string) => void;
}): Promise<ExtractionOutput> {
  const { filePath, filename, mimeType, apiKey, onJobCreated } = params;

  try {
    const fileBuffer = fs.readFileSync(filePath);
    const form = new FormData();
    const blob = new Blob([fileBuffer], {
      type: mimeType || "application/octet-stream",
    });
    form.append("file", blob, filename || path.basename(filePath));
    form.append("language", "en-IN");
    form.append("output_format", "json");

    const submitRes = await fetchWithRetry(`${getSarvamDocAiBase()}/job/parse`, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey.trim(),
      },
      body: form,
    });

    if (submitRes.status === 401 || submitRes.status === 403) {
      return {
        status: "Failed",
        blocks: [],
        warnings: [],
        error: "Sarvam Document AI rejected the project API subscription key.",
      };
    }

    if (!submitRes.ok) {
      const errText = await submitRes.text().catch(() => "");
      return {
        status: "Failed",
        blocks: [],
        warnings: [],
        error: `Sarvam Document AI submit failed (HTTP ${submitRes.status}): ${errText}`,
      };
    }

    const submitJson = (await submitRes.json()) as {
      job_id?: string;
      status?: string;
    };
    const jobId = submitJson.job_id;
    if (!jobId) {
      return {
        status: "Failed",
        blocks: [],
        warnings: [],
        error: "Sarvam Document AI did not return a job_id.",
      };
    }

    onJobCreated?.(jobId);

    // Poll job status with bounded backoff
    let terminalStatus = submitJson.status || "pending";
    const maxPolls = 20;
    for (let i = 0; i < maxPolls; i++) {
      if (
        terminalStatus === "completed" ||
        terminalStatus === "partially_completed" ||
        terminalStatus === "failed" ||
        terminalStatus === "rejected"
      ) {
        break;
      }

      await sleep(Math.min(4000, 1200 + i * 400));
      const statusRes = await fetchWithRetry(
        `${getSarvamDocAiBase()}/job/${encodeURIComponent(jobId)}/status`,
        {
          method: "GET",
          headers: { "api-subscription-key": apiKey.trim() },
        }
      );

      if (!statusRes.ok) {
        continue;
      }
      const statusJson = (await statusRes.json()) as { status?: string };
      terminalStatus = statusJson.status || terminalStatus;
    }

    if (terminalStatus === "failed" || terminalStatus === "rejected") {
      return {
        status: "Failed",
        blocks: [],
        warnings: [],
        error: `Sarvam Document AI job ${jobId} ended with status: ${terminalStatus}.`,
        external_job_id: jobId,
      };
    }

    if (
      terminalStatus !== "completed" &&
      terminalStatus !== "partially_completed"
    ) {
      return {
        status: "Failed",
        blocks: [],
        warnings: [],
        error: `Sarvam Document AI job ${jobId} timed out while polling (${terminalStatus}).`,
        external_job_id: jobId,
      };
    }

    const resultsRes = await fetchWithRetry(
      `${getSarvamDocAiBase()}/job/${encodeURIComponent(jobId)}/results`,
      {
        method: "GET",
        headers: { "api-subscription-key": apiKey.trim() },
      }
    );

    if (!resultsRes.ok) {
      return {
        status: "Failed",
        blocks: [],
        warnings: [],
        error: `Failed to retrieve Sarvam Document AI results (HTTP ${resultsRes.status}).`,
        external_job_id: jobId,
      };
    }

    const rawResults = (await resultsRes.json()) as Record<string, unknown>;
    const blocks = normalizeSarvamResults(rawResults);

    if (blocks.length === 0) {
      return {
        status: "Partially Completed",
        blocks: [],
        warnings: ["Sarvam Document AI returned no text blocks for this file."],
        error: null,
        external_job_id: jobId,
      };
    }

    return {
      status:
        terminalStatus === "partially_completed"
          ? "Partially Completed"
          : "Completed",
      blocks,
      warnings:
        terminalStatus === "partially_completed"
          ? ["Sarvam Document AI marked this document as partially completed."]
          : [],
      error: null,
      external_job_id: jobId,
    };
  } catch (err) {
    return {
      status: "Failed",
      blocks: [],
      warnings: [],
      error:
        err instanceof Error
          ? `Sarvam Document AI error: ${err.message}`
          : "Sarvam Document AI request failed.",
    };
  }
}

function normalizeSarvamResults(
  payload: Record<string, unknown>
): NormalizedBlock[] {
  const blocks: NormalizedBlock[] = [];
  let seq = 1;

  let pages: Array<Record<string, unknown>> = [];
  if (Array.isArray(payload.documents)) {
    for (const doc of payload.documents) {
      const docObj = doc as Record<string, unknown>;
      if (Array.isArray(docObj.pages)) {
        pages.push(...(docObj.pages as Array<Record<string, unknown>>));
      }
    }
  }
  if (pages.length === 0 && Array.isArray(payload.pages)) {
    pages = payload.pages as Array<Record<string, unknown>>;
  }
  if (pages.length === 0 && Array.isArray(payload.blocks)) {
    pages = [{ page_num: 1, blocks: payload.blocks }];
  }

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const pageObj = pages[pIdx];
    const pageNum =
      typeof pageObj.page_num === "number"
        ? pageObj.page_num
        : typeof pageObj.page_number === "number"
          ? pageObj.page_number
          : pIdx + 1;
    const rawPageBlocks = Array.isArray(pageObj.blocks) ? pageObj.blocks : [];
    const pageBlocks = [...rawPageBlocks].sort((a, b) => {
      const ao = typeof (a as Record<string, unknown>).reading_order === "number"
        ? ((a as Record<string, unknown>).reading_order as number)
        : Number.MAX_SAFE_INTEGER;
      const bo = typeof (b as Record<string, unknown>).reading_order === "number"
        ? ((b as Record<string, unknown>).reading_order as number)
        : Number.MAX_SAFE_INTEGER;
      return ao - bo;
    });

    let paraNum = 1;
    for (const rawBlock of pageBlocks) {
      const b = rawBlock as Record<string, unknown>;
      const text =
        typeof b.text === "string"
          ? b.text.trim()
          : typeof b.content === "string"
            ? b.content.trim()
            : "";
      if (!text) continue;

      const tag = String(b.layout_tag || b.type || "paragraph").toLowerCase();
      const contentType: NormalizedBlock["content_type"] =
        tag.includes("head") || tag.includes("title")
          ? "heading"
          : tag.includes("table")
            ? "table"
            : tag.includes("list")
              ? "list_item"
              : "paragraph";

      let bbox: number[] | null = null;
      if (Array.isArray(b.bbox)) {
        bbox = b.bbox as number[];
      } else if (b.coordinates && typeof b.coordinates === "object") {
        const c = b.coordinates as Record<string, unknown>;
        if (
          typeof c.x1 === "number" &&
          typeof c.y1 === "number" &&
          typeof c.x2 === "number" &&
          typeof c.y2 === "number"
        ) {
          bbox = [c.x1, c.y1, c.x2, c.y2];
        }
      }

      blocks.push({
        content: text,
        content_type: contentType,
        page_number: pageNum,
        paragraph_number: paraNum++,
        line_start: null,
        line_end: null,
        bounding_box: bbox,
        extraction_method: "sarvam_doc_ai_parse",
        extraction_confidence:
          typeof b.confidence === "number" ? b.confidence : null,
        sequence_number: seq++,
      });
    }
  }

  return blocks;
}
