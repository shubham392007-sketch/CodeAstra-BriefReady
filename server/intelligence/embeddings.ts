import crypto from "node:crypto";
import { getDb, isPostgresAuthoritative } from "../db.js";
import { logStructured } from "../logger.js";
import {
  DEFAULT_EMBEDDING_MODEL,
  getCentralOllamaApiKey,
  validateOllamaEndpointUrl,
} from "../providers.js";

export const EMBEDDING_DIMENSION = 768;

export interface ChunkEmbeddingInput {
  chunkId: string;
  chunkIndex: number;
  chunkText: string;
  pageNumber?: number | null;
}

export interface UpsertEmbeddingsResult {
  indexed: number;
  failed: number;
  errors: string[];
}

export interface PgVectorMatch {
  chunkId: string;
  sourceId: string;
  sourceName: string;
  fileType: string;
  pageNumber: number | null;
  chunkIndex: number;
  text: string;
  distance: number;
  similarity: number;
}

export function formatPgVector(vector: number[]): string {
  if (vector.length !== EMBEDDING_DIMENSION) {
    throw new Error(
      `Invalid embedding dimension: expected ${EMBEDDING_DIMENSION}, got ${vector.length}.`
    );
  }
  const normalized = vector.map((val) => {
    if (typeof val !== "number" || !Number.isFinite(val)) {
      throw new Error("Embedding contains non-finite numeric values.");
    }
    return Number(val.toFixed(8));
  });
  return `[${normalized.join(",")}]`;
}

export async function fetchOllamaEmbedding(
  text: string,
  options: {
    baseUrl: string;
    model?: string;
    apiKey?: string | null;
    signal?: AbortSignal;
    timeoutMs?: number;
  }
): Promise<number[]> {
  const validation = validateOllamaEndpointUrl(options.baseUrl);
  if (!validation.valid || !validation.normalizedUrl) {
    throw new Error(validation.reason || "Invalid Ollama endpoint URL.");
  }

  const endpoint = `${validation.normalizedUrl}/api/embeddings`;
  const model = (options.model || DEFAULT_EMBEDDING_MODEL).trim();
  const apiKey = (options.apiKey || getCentralOllamaApiKey()).trim();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 60_000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        prompt: text,
      }),
      signal: controller.signal,
    });

    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `Ollama authentication failed for embedding model "${model}" (HTTP ${res.status}).`
      );
    }

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `Ollama embeddings error HTTP ${res.status}: ${body.slice(0, 300)}`
      );
    }

    const payload = (await res.json()) as { embedding?: unknown };
    if (!Array.isArray(payload.embedding) || payload.embedding.length === 0) {
      throw new Error(
        `Ollama embeddings returned empty vector for model "${model}". Verify "ollama pull ${model}".`
      );
    }

    const vec = payload.embedding.map((v) => Number(v));
    if (vec.length !== EMBEDDING_DIMENSION) {
      throw new Error(
        `Embedding model "${model}" returned ${vec.length} dimensions, expected ${EMBEDDING_DIMENSION}.`
      );
    }
    return vec;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", onParentAbort);
  }
}

export async function upsertProjectChunkEmbeddings(
  projectId: string,
  sourceId: string,
  chunks: ChunkEmbeddingInput[],
  options: {
    ollamaBaseUrl: string;
    ollamaApiKey?: string | null;
    embeddingModel?: string;
    signal?: AbortSignal;
    concurrency?: number;
  }
): Promise<UpsertEmbeddingsResult> {
  if (!isPostgresAuthoritative() || chunks.length === 0) {
    return { indexed: 0, failed: 0, errors: [] };
  }

  const db = getDb();
  const model = (options.embeddingModel || DEFAULT_EMBEDDING_MODEL).trim();
  const concurrency = Math.max(1, Math.min(options.concurrency ?? 2, 4));
  let indexed = 0;
  let failed = 0;
  const errors: string[] = [];

  for (let i = 0; i < chunks.length; i += concurrency) {
    if (options.signal?.aborted) {
      throw new Error("Embedding indexing cancelled.");
    }
    const batch = chunks.slice(i, i + concurrency);
    const results = await Promise.allSettled(
      batch.map(async (chunk) => {
        const vector = await fetchOllamaEmbedding(chunk.chunkText, {
          baseUrl: options.ollamaBaseUrl,
          model,
          apiKey: options.ollamaApiKey,
          signal: options.signal,
        });
        const vectorLiteral = formatPgVector(vector);
        const now = new Date().toISOString();
        const id = `emb_${crypto.randomUUID().slice(0, 12)}`;

        await db
          .prepare(
            `INSERT INTO evidence_chunk_embeddings
               (id, project_id, source_id, chunk_id, chunk_index, page_number, chunk_text, embedding_model, embedding_dim, embedding, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::vector, ?, ?)
             ON CONFLICT (chunk_id) DO UPDATE SET
               chunk_index = EXCLUDED.chunk_index,
               page_number = EXCLUDED.page_number,
               chunk_text = EXCLUDED.chunk_text,
               embedding_model = EXCLUDED.embedding_model,
               embedding_dim = EXCLUDED.embedding_dim,
               embedding = EXCLUDED.embedding,
               updated_at = EXCLUDED.updated_at`
          )
          .run(
            id,
            projectId,
            sourceId,
            chunk.chunkId,
            chunk.chunkIndex,
            chunk.pageNumber ?? null,
            chunk.chunkText,
            model,
            EMBEDDING_DIMENSION,
            vectorLiteral,
            now,
            now
          );
      })
    );

    for (const r of results) {
      if (r.status === "fulfilled") {
        indexed += 1;
      } else {
        failed += 1;
        const msg =
          r.reason instanceof Error ? r.reason.message : String(r.reason);
        if (errors.length < 5) {
          errors.push(msg);
        }
      }
    }
  }

  logStructured(failed > 0 ? "warn" : "info", "PgVectorIndexing", {
    projectId,
    sourceId,
    model,
    totalChunks: chunks.length,
    indexed,
    failed,
  });

  return { indexed, failed, errors };
}

export async function deleteSourceEmbeddings(
  projectId: string,
  sourceId: string
): Promise<void> {
  if (!isPostgresAuthoritative()) return;
  const db = getDb();
  await db
    .prepare(
      "DELETE FROM evidence_chunk_embeddings WHERE project_id = ? AND source_id = ?"
    )
    .run(projectId, sourceId);
}

export async function deleteProjectEmbeddings(projectId: string): Promise<void> {
  if (!isPostgresAuthoritative()) return;
  const db = getDb();
  await db
    .prepare("DELETE FROM evidence_chunk_embeddings WHERE project_id = ?")
    .run(projectId);
}

export async function countProjectIndexedChunks(
  projectId: string
): Promise<number> {
  if (!isPostgresAuthoritative()) return 0;
  const db = getDb();
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM evidence_chunk_embeddings WHERE project_id = ?"
    )
    .get<{ cnt: number }>(projectId);
  return Number(row?.cnt ?? 0);
}

export async function searchPgVectorEvidence(
  projectId: string,
  queryText: string,
  options: {
    ollamaBaseUrl: string;
    ollamaApiKey?: string | null;
    embeddingModel?: string;
    topK?: number;
  }
): Promise<PgVectorMatch[]> {
  if (!isPostgresAuthoritative()) {
    throw new Error("pgvector search requires PostgreSQL authoritative mode.");
  }

  const topK = Math.max(1, Math.min(options.topK ?? 8, 25));
  const queryVec = await fetchOllamaEmbedding(queryText, {
    baseUrl: options.ollamaBaseUrl,
    model: options.embeddingModel || DEFAULT_EMBEDDING_MODEL,
    apiKey: options.ollamaApiKey,
  });
  const vecLiteral = formatPgVector(queryVec);

  const db = getDb();
  const rows = await db
    .prepare(
      `SELECT
         e.chunk_id,
         e.source_id,
         COALESCE(s.source_label, s.original_filename) AS source_name,
         s.source_type AS file_type,
         e.page_number,
         e.chunk_index,
         e.chunk_text,
         (e.embedding <=> ?::vector) AS distance
       FROM evidence_chunk_embeddings e
       JOIN source_documents s ON s.id = e.source_id
       WHERE e.project_id = ?
       ORDER BY e.embedding <=> ?::vector ASC
       LIMIT ?`
    )
    .all<{
      chunk_id: string;
      source_id: string;
      source_name: string;
      file_type: string;
      page_number: number | null;
      chunk_index: number;
      chunk_text: string;
      distance: number;
    }>(vecLiteral, projectId, vecLiteral, topK);

  return rows.map((r) => {
    const distance = Number(r.distance ?? 1);
    return {
      chunkId: r.chunk_id,
      sourceId: r.source_id,
      sourceName: r.source_name || "Unknown source",
      fileType: r.file_type || "txt",
      pageNumber: r.page_number ?? null,
      chunkIndex: Number(r.chunk_index ?? 0),
      text: r.chunk_text || "",
      distance,
      similarity: Math.max(0, Number((1 - distance).toFixed(4))),
    };
  });
}
