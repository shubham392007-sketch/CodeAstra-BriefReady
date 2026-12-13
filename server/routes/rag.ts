import { Router, type Request, type Response } from "express";
import { requireUser } from "../auth.js";
import { countProjectIndexedChunks } from "../intelligence/embeddings.js";
import {
  reindexProjectVectors,
  reindexSourceVectors,
} from "../intelligence/pipeline.js";
import { searchProjectEvidence } from "../intelligence/rag.js";
import { assertProjectAccess } from "../services/workspaceService.js";
import { paramStr } from "./routeParams.js";

export const ragRouter = Router({ mergeParams: true });
ragRouter.use(requireUser);

ragRouter.post("/search", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(
    paramStr(req.params.id),
    req.user!.id,
    res,
    "read"
  );
  if (!access) return;
  const project = access.project;

  const { query, source_id, content_type, top_k } = req.body ?? {};
  if (typeof query !== "string" || !query.trim()) {
    res.status(400).json({ error: "Search query is required." });
    return;
  }

  const out = await searchProjectEvidence({
    projectId: project.id,
    query: query.trim(),
    sourceId: typeof source_id === "string" && source_id ? source_id : undefined,
    contentType:
      typeof content_type === "string" && content_type
        ? content_type
        : undefined,
    topK: typeof top_k === "number" ? Math.min(20, Math.max(1, top_k)) : 6,
  });

  res.json(out);
});

ragRouter.post("/reindex", async (req: Request, res: Response) => {
  const access = await assertProjectAccess(
    paramStr(req.params.id),
    req.user!.id,
    res,
    "edit"
  );
  if (!access) return;

  try {
    const sourceId =
      typeof req.body?.source_id === "string" && req.body.source_id.trim()
        ? req.body.source_id.trim()
        : null;
    if (sourceId) {
      const result = await reindexSourceVectors(access.project.id, sourceId);
      res.json({
        project_id: access.project.id,
        ...result,
        indexed_vectors_total: await countProjectIndexedChunks(access.project.id),
      });
      return;
    }
    const result = await reindexProjectVectors(access.project.id);
    res.json({
      ...result,
      indexed_vectors_total: await countProjectIndexedChunks(access.project.id),
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Vector re-indexing failed.",
    });
  }
});
