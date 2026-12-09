import { Router, type NextFunction, type Request, type Response } from "express";
import { requireUser } from "../auth.js";
import {
  authenticateWorkerToken,
  claimNextWorkerJob,
  completeWorkerJob,
  failWorkerJob,
  getLocalWorkerAvailability,
  isWorkerAdminAuthorized,
  listWorkers,
  recordWorkerHeartbeat,
  registerWorker,
  reportWorkerJobProgress,
  revokeWorker,
  rotateWorkerToken,
  sanitizeWorkerRecord,
  type LocalWorkerRecord,
} from "../services/workerOrchestrator.js";
import { paramStr } from "./routeParams.js";

declare global {
  namespace Express {
    interface Request {
      worker?: LocalWorkerRecord;
    }
  }
}

export const workerRouter = Router();

function requireWorkerAdmin(req: Request, res: Response, next: NextFunction) {
  const secret = req.header("x-worker-admin-secret");
  if (!isWorkerAdminAuthorized(secret)) {
    res.status(401).json({ error: "Unauthorized worker admin request." });
    return;
  }
  next();
}

async function requireWorkerAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const auth = req.header("authorization") || "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  const worker = await authenticateWorkerToken(token);
  if (!worker) {
    res.status(401).json({ error: "Invalid or revoked worker credential." });
    return;
  }
  req.worker = worker;
  next();
}

// Authenticated user-facing read-only summary (never exposes worker secrets/tokens)
workerRouter.get("/status", requireUser, async (_req: Request, res: Response) => {
  const summary = await getLocalWorkerAvailability();
  res.json({ worker: summary });
});

// Admin credential management (protected by BRIEFREADY_WORKER_ADMIN_SECRET)
workerRouter.get("/admin/list", requireWorkerAdmin, async (_req: Request, res: Response) => {
  const workers = await listWorkers();
  res.json({ workers });
});

workerRouter.post("/admin/register", requireWorkerAdmin, async (req: Request, res: Response) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name : "";
    const result = await registerWorker(name);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to register worker.",
    });
  }
});

workerRouter.post("/admin/:workerId/rotate", requireWorkerAdmin, async (req: Request, res: Response) => {
  try {
    const result = await rotateWorkerToken(paramStr(req.params.workerId));
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to rotate worker credential.",
    });
  }
});

workerRouter.post("/admin/:workerId/revoke", requireWorkerAdmin, async (req: Request, res: Response) => {
  try {
    const worker = await revokeWorker(paramStr(req.params.workerId));
    res.json({ worker });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : "Failed to revoke worker.",
    });
  }
});

// Outbound worker polling & lifecycle endpoints (authenticated via brw_... bearer token)
workerRouter.post("/heartbeat", requireWorkerAuth, async (req: Request, res: Response) => {
  const updated = await recordWorkerHeartbeat({
    workerId: req.worker!.id,
    capabilities: req.body?.capabilities,
    busy: Boolean(req.body?.busy),
    activeJobId:
      typeof req.body?.active_job_id === "string" ? req.body.active_job_id : null,
    activeJobType:
      req.body?.active_job_type === "source" ||
      req.body?.active_job_type === "analysis"
        ? req.body.active_job_type
        : null,
  });
  res.json({ worker: updated });
});

workerRouter.get("/health", requireWorkerAuth, async (req: Request, res: Response) => {
  const summary = await getLocalWorkerAvailability();
  res.json({
    ok: true,
    worker: sanitizeWorkerRecord(req.worker!),
    availability: summary,
  });
});

workerRouter.post("/jobs/claim", requireWorkerAuth, async (req: Request, res: Response) => {
  const leaseSeconds =
    typeof req.body?.lease_seconds === "number" ? req.body.lease_seconds : undefined;
  const job = await claimNextWorkerJob({
    workerId: req.worker!.id,
    leaseSeconds,
  });
  res.json({ job });
});

workerRouter.post("/jobs/:jobId/progress", requireWorkerAuth, async (req: Request, res: Response) => {
  const jobType = req.body?.job_type;
  const leaseToken = req.body?.lease_token;
  if (
    (jobType !== "source" && jobType !== "analysis") ||
    typeof leaseToken !== "string" ||
    !leaseToken
  ) {
    res.status(400).json({ error: "job_type and lease_token are required." });
    return;
  }

  const out = await reportWorkerJobProgress({
    workerId: req.worker!.id,
    jobId: paramStr(req.params.jobId),
    jobType,
    leaseToken,
    status: typeof req.body?.status === "string" ? req.body.status : undefined,
    progressPercent:
      typeof req.body?.progress_percent === "number"
        ? req.body.progress_percent
        : undefined,
    progressStage:
      typeof req.body?.progress_stage === "string"
        ? req.body.progress_stage
        : undefined,
    checkpoint: req.body?.checkpoint,
    leaseSeconds:
      typeof req.body?.lease_seconds === "number"
        ? req.body.lease_seconds
        : undefined,
  });

  if (!out.ok) {
    res.status(out.cancelled ? 409 : 403).json(out);
    return;
  }
  res.json(out);
});

workerRouter.post("/jobs/:jobId/complete", requireWorkerAuth, async (req: Request, res: Response) => {
  const jobType = req.body?.job_type;
  const leaseToken = req.body?.lease_token;
  const result = req.body?.result;
  if (
    (jobType !== "source" && jobType !== "analysis") ||
    typeof leaseToken !== "string" ||
    !leaseToken ||
    !result ||
    typeof result !== "object"
  ) {
    res
      .status(400)
      .json({ error: "job_type, lease_token, and result object are required." });
    return;
  }

  const out = await completeWorkerJob({
    workerId: req.worker!.id,
    jobId: paramStr(req.params.jobId),
    jobType,
    leaseToken,
    result: result as Record<string, unknown>,
  });

  if (!out.ok) {
    res.status(400).json(out);
    return;
  }
  res.json(out);
});

workerRouter.post("/jobs/:jobId/fail", requireWorkerAuth, async (req: Request, res: Response) => {
  const jobType = req.body?.job_type;
  const leaseToken = req.body?.lease_token;
  const errorMessage =
    typeof req.body?.error_message === "string" && req.body.error_message.trim()
      ? req.body.error_message.trim()
      : "Local worker processing failed.";

  if (
    (jobType !== "source" && jobType !== "analysis") ||
    typeof leaseToken !== "string" ||
    !leaseToken
  ) {
    res.status(400).json({ error: "job_type and lease_token are required." });
    return;
  }

  const out = await failWorkerJob({
    workerId: req.worker!.id,
    jobId: paramStr(req.params.jobId),
    jobType,
    leaseToken,
    errorMessage,
    retryable: Boolean(req.body?.retryable),
  });

  if (!out.ok) {
    res.status(403).json(out);
    return;
  }
  res.json(out);
});
