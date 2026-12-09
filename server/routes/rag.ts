import { Router, type Request, type Response } from "express";
import { requireUser } from "../auth.js";
import { searchProjectEvidence } from "../intelligence/rag.js";
import { assertProjectAccess } from "../services/workspaceService.js";
import { paramStr } from "./routeParams.js";

export const ragRouter = Router({ mergeParams: true });
ragRouter.use(requireUser);

ragRouter.post("/search", async (req: Request, res: Response) => {
  const access = assertProjectAccess(paramStr(req.params.id), req.user!.id, res, "read");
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
