import { decryptSecret } from "../crypto.js";
import { getDb, isPostgresAuthoritative } from "../db.js";
import {
  DEFAULT_EMBEDDING_MODEL,
  DEFAULT_OLLAMA_BASE_URL,
  getCentralOllamaApiKey,
  validateOllamaEndpointUrl,
} from "../providers.js";
import {
  countProjectIndexedChunks,
  searchPgVectorEvidence,
} from "./embeddings.js";
import { runPythonQuery } from "./pipeline.js";
import type { LocationMetadata } from "./types.js";

export interface RagSearchResult {
  chunk_id: string;
  chunk_text: string;
  source_id: string;
  source_label: string;
  evidence_ids: string[];
  location_metadata: LocationMetadata;
  score: number;
  match_type: "hybrid" | "semantic" | "keyword";
}

export type RagCapabilityStatus =
  | "operational"
  | "cloud_embedding_not_configured"
  | "ollama_unreachable";

export interface RagSearchResponse {
  results: RagSearchResult[];
  semantic_available: boolean;
  retrieval_mode: "hybrid" | "keyword_only";
  embedding_provider: string | null;
  capability_status: RagCapabilityStatus;
  capability_detail: string;
}

export async function searchProjectEvidence(params: {
  projectId: string;
  query: string;
  sourceId?: string;
  contentType?: string;
  topK?: number;
}): Promise<RagSearchResponse> {
  const { projectId, query, sourceId, contentType, topK = 6 } = params;
  const cleanQuery = query.trim();

  const db = getDb();
  const cfg = await db
    .prepare(
      "SELECT processing_mode, ollama_base_url, has_api_key, encrypted_api_key, key_iv, key_auth_tag FROM project_processing_config WHERE project_id = ?"
    )
    .get<{
      processing_mode?: "online" | "offline";
      ollama_base_url: string | null;
      has_api_key?: number;
      encrypted_api_key?: string | null;
      key_iv?: string | null;
      key_auth_tag?: string | null;
    }>(projectId);
  const mode = cfg?.processing_mode ?? "offline";
  const ollamaUrl = cfg?.ollama_base_url || DEFAULT_OLLAMA_BASE_URL;
  let ollamaApiKey = getCentralOllamaApiKey();
  if (
    cfg?.has_api_key &&
    cfg.encrypted_api_key &&
    cfg.key_iv &&
    cfg.key_auth_tag
  ) {
    try {
      ollamaApiKey = decryptSecret(
        cfg.encrypted_api_key,
        cfg.key_iv,
        cfg.key_auth_tag
      );
    } catch {
      // Keep fallback env key if decrypt fails
    }
  }

  if (!cleanQuery) {
    return {
      results: [],
      semantic_available: mode === "offline",
      retrieval_mode: mode === "offline" ? "hybrid" : "keyword_only",
      embedding_provider:
        mode === "offline"
          ? `${isPostgresAuthoritative() ? "pgvector/" : ""}ollama/${DEFAULT_EMBEDDING_MODEL}`
          : null,
      capability_status:
        mode === "offline" ? "operational" : "cloud_embedding_not_configured",
      capability_detail:
        mode === "offline"
          ? isPostgresAuthoritative()
            ? "Vector semantic retrieval is enabled via Supabase pgvector and Ollama."
            : "Vector semantic retrieval is enabled via local Ollama."
          : "Vector semantic retrieval is unavailable in Online Mode because no cloud embedding provider is configured.",
    };
  }

  const sourceLabels = new Map<string, string>();
  const srcRows = await db
    .prepare("SELECT id, source_label FROM source_documents WHERE project_id = ?")
    .all<{ id: string; source_label: string }>(projectId);
  for (const s of srcRows) sourceLabels.set(s.id, s.source_label);

  // 1. Semantic retrieval via Supabase pgvector (prod) or ChromaDB + Ollama nomic-embed-text (local Offline Mode ONLY)
  let semanticAvailable = false;
  let capabilityStatus: RagCapabilityStatus =
    mode === "online" ? "cloud_embedding_not_configured" : "ollama_unreachable";
  let capabilityDetail =
    mode === "online"
      ? "Vector semantic retrieval is unavailable in Online Mode because no cloud embedding provider is configured; returning keyword-matched evidence chunks only."
      : "Ollama embedding service is unreachable; returning keyword-matched evidence chunks only.";
  let embeddingProvider: string | null = null;

  const semanticMap = new Map<
    string,
    {
      chunk_id: string;
      chunk_text: string;
      source_id: string;
      evidence_ids: string[];
      location_metadata: LocationMetadata;
      semantic_score: number;
    }
  >();

  if (mode === "offline") {
    const endpointValidation = validateOllamaEndpointUrl(ollamaUrl);
    if (!endpointValidation.valid || !endpointValidation.normalizedUrl) {
      semanticAvailable = false;
      capabilityStatus = "ollama_unreachable";
      capabilityDetail =
        endpointValidation.reason ||
        `Offline vector semantic retrieval is unavailable for Ollama endpoint (${ollamaUrl}); returning keyword-matched evidence chunks only.`;
    } else if (isPostgresAuthoritative()) {
      try {
        const matches = await searchPgVectorEvidence(projectId, cleanQuery, {
          ollamaBaseUrl: endpointValidation.normalizedUrl,
          ollamaApiKey,
          embeddingModel: DEFAULT_EMBEDDING_MODEL,
          topK: topK * 2,
        });
        for (const m of matches) {
          if (sourceId && m.sourceId !== sourceId) continue;
          semanticMap.set(m.chunkId, {
            chunk_id: m.chunkId,
            chunk_text: m.text,
            source_id: m.sourceId,
            evidence_ids: [],
            location_metadata: {
              source_id: m.sourceId,
              source_label: sourceLabels.get(m.sourceId) || m.sourceName,
              source_type: m.fileType,
              page_number: m.pageNumber ?? null,
              paragraph_number: null,
              line_start: null,
              line_end: null,
              bounding_box: null,
            },
            semantic_score: m.similarity,
          });
        }
        const indexedCount = await countProjectIndexedChunks(projectId);
        semanticAvailable = true;
        embeddingProvider = `pgvector/ollama/${DEFAULT_EMBEDDING_MODEL}`;
        capabilityStatus = "operational";
        capabilityDetail =
          indexedCount === 0
            ? `Supabase pgvector retrieval ready via Ollama (${DEFAULT_EMBEDDING_MODEL}), no vector chunks indexed yet (run re-index to populate embeddings).`
            : `Hybrid pgvector + keyword retrieval active via Supabase PostgreSQL and Ollama (${DEFAULT_EMBEDDING_MODEL}).`;
      } catch (err) {
        semanticAvailable = false;
        embeddingProvider = null;
        capabilityStatus = "ollama_unreachable";
        capabilityDetail = `External Ollama embedding service at ${endpointValidation.normalizedUrl} is unreachable (${err instanceof Error ? err.message : "error"}); returning keyword-matched evidence chunks only.`;
      }
    } else {
      try {
        const pyRes = (await runPythonQuery({
          project_id: projectId,
          query: cleanQuery,
          source_id: sourceId,
          top_k: topK * 2,
          ollama_url: endpointValidation.normalizedUrl,
          ollama_api_key: ollamaApiKey,
        })) as {
          matches?: Array<{
            chunk_id: string;
            chunk_text: string;
            source_id: string;
            evidence_ids: string[];
            location_metadata: LocationMetadata;
            semantic_score: number;
          }>;
        };

        for (const m of pyRes.matches ?? []) {
          semanticMap.set(m.chunk_id, m);
        }
        semanticAvailable = true;
        embeddingProvider = `ollama/${DEFAULT_EMBEDDING_MODEL}`;
        capabilityStatus = "operational";
        capabilityDetail = `Hybrid vector + keyword retrieval active via ChromaDB and Ollama (${DEFAULT_EMBEDDING_MODEL}).`;
      } catch {
        semanticAvailable = false;
        embeddingProvider = null;
        capabilityStatus = "ollama_unreachable";
        capabilityDetail = `Ollama embedding service at ${endpointValidation.normalizedUrl} is unreachable; returning keyword-matched evidence chunks only.`;
      }
    }
  }

  // 2. Keyword & exact phrase search over evidence_chunks (strictly project_id scoped)
  const lowerQuery = cleanQuery.toLowerCase();
  const terms = lowerQuery
    .split(/\s+/)
    .map((t) => t.replace(/[^\w]/g, ""))
    .filter((t) => t.length >= 2);

  let sql = "SELECT * FROM evidence_chunks WHERE project_id = ?";
  const sqlParams: (string | number)[] = [projectId];
  if (sourceId) {
    sql += " AND source_id = ?";
    sqlParams.push(sourceId);
  }

  const chunkRows = await db.prepare(sql).all<{
    id: string;
    project_id: string;
    source_id: string;
    chunk_text: string;
    evidence_ids: string;
    location_metadata: string;
  }>(...sqlParams);

  const combined = new Map<string, RagSearchResult>();

  for (const row of chunkRows) {
    const loc = JSON.parse(row.location_metadata) as LocationMetadata;
    if (contentType && loc.source_type !== contentType) {
      continue;
    }

    const lowerText = row.chunk_text.toLowerCase();
    let keywordScore = 0;
    if (lowerText.includes(lowerQuery)) {
      keywordScore += 0.9;
    }
    if (terms.length > 0) {
      let matched = 0;
      for (const term of terms) {
        if (lowerText.includes(term)) matched += 1;
      }
      keywordScore += (matched / terms.length) * 0.6;
    }

    const sem = semanticMap.get(row.id);
    const semScore = sem?.semantic_score ?? 0;

    if (keywordScore > 0 || semScore > 0) {
      const matchType: RagSearchResult["match_type"] =
        keywordScore > 0 && semScore > 0
          ? "hybrid"
          : semScore > 0
            ? "semantic"
            : "keyword";

      combined.set(row.id, {
        chunk_id: row.id,
        chunk_text: row.chunk_text,
        source_id: row.source_id,
        source_label: sourceLabels.get(row.source_id) || loc.source_label,
        evidence_ids: JSON.parse(row.evidence_ids) as string[],
        location_metadata: loc,
        score: Number((semScore * 0.65 + keywordScore * 0.55).toFixed(4)),
        match_type: matchType,
      });
    }
  }

  // Deduplicate identical normalized chunk texts & rank descending
  const seenFingerprints = new Set<string>();
  const deduped = Array.from(combined.values())
    .sort((a, b) => b.score - a.score)
    .filter((item) => {
      const fp = `${item.source_id}:${item.chunk_text
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim()}`;
      if (seenFingerprints.has(fp)) return false;
      seenFingerprints.add(fp);
      return true;
    });

  // Ensure multi-source coverage: pick top chunk per source first, then fill remaining topK by score
  const pickedIds = new Set<string>();
  const balanced: RagSearchResult[] = [];
  if (!sourceId && deduped.length > 0) {
    const seenSources = new Set<string>();
    for (const item of deduped) {
      if (balanced.length >= topK) break;
      if (!seenSources.has(item.source_id)) {
        seenSources.add(item.source_id);
        pickedIds.add(item.chunk_id);
        balanced.push(item);
      }
    }
  }
  for (const item of deduped) {
    if (balanced.length >= topK) break;
    if (!pickedIds.has(item.chunk_id)) {
      pickedIds.add(item.chunk_id);
      balanced.push(item);
    }
  }

  return {
    results: balanced,
    semantic_available: semanticAvailable,
    retrieval_mode: semanticAvailable ? "hybrid" : "keyword_only",
    embedding_provider: embeddingProvider,
    capability_status: capabilityStatus,
    capability_detail: capabilityDetail,
  };
}
