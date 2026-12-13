import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { requireUser } from "../auth.js";
import { getDb } from "../db.js";
import {
  assertConversationParticipant,
  deleteMessage,
  editMessage,
  getAttachmentSignedUrl,
  getConversationMessages,
  listConversations,
  markDelivered,
  markRead,
  MessagingError,
  resolveConversation,
  sendMessage,
  togglePinMessage,
  toggleReaction,
  updateParticipantPreferences,
  type ConversationContextType,
  type StagedAttachmentInput,
} from "../services/messagingService.js";
import { paramStr } from "./routeParams.js";

export const conversationsRouter = Router();
conversationsRouter.use(requireUser);
conversationsRouter.use((_req: Request, res: Response, next: NextFunction) => {
  if (getDb().dialect !== "postgres") {
    res.status(503).json({
      error:
        "Messaging requires Supabase PostgreSQL. Set DATABASE_URL (disable BRIEFREADY_USE_SQLITE) and apply supabase/migrations/202612120001_messaging_system_and_rls.sql.",
    });
    return;
  }
  next();
});

const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 5,
    fileSize: 25 * 1024 * 1024,
  },
});

function handleMessagingError(err: unknown, res: Response): void {
  if (err instanceof MessagingError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error:
        err.code === "LIMIT_FILE_SIZE"
          ? "Each attachment must be 25 MB or smaller."
          : "You can attach up to 5 files per message.",
    });
    return;
  }
  const pgCode =
    err && typeof err === "object" && "code" in err
      ? String((err as { code?: unknown }).code ?? "")
      : "";
  if (pgCode === "42P01" || pgCode === "42703") {
    console.error("[BriefReady:Messaging] Database schema not migrated:", pgCode);
    res.status(503).json({
      error:
        "Messaging database migration has not been applied yet. Run supabase/migrations/202612120001_messaging_system_and_rls.sql.",
    });
    return;
  }
  console.error(
    "[BriefReady:Messaging] Unexpected error:",
    err instanceof Error ? err.message : String(err)
  );
  res.status(500).json({ error: "Messaging request failed." });
}

conversationsRouter.post("/resolve", async (req: Request, res: Response) => {
  try {
    const rawContext = String(req.body?.contextType || "").trim();
    const validContexts = new Set<ConversationContextType>([
      "application",
      "direct_inquiry",
      "invitation",
      "client_project",
    ]);
    if (!validContexts.has(rawContext as ConversationContextType)) {
      res.status(400).json({ error: "Invalid conversation contextType." });
      return;
    }
    const resolved = await resolveConversation({
      actorId: req.user!.id,
      contextType: rawContext as ConversationContextType,
      applicationId:
        typeof req.body?.applicationId === "string" ? req.body.applicationId : undefined,
      invitationId:
        typeof req.body?.invitationId === "string" ? req.body.invitationId : undefined,
      clientProjectId:
        typeof req.body?.clientProjectId === "string" ? req.body.clientProjectId : undefined,
      freelancerId:
        typeof req.body?.freelancerId === "string" ? req.body.freelancerId : undefined,
    });
    res.status(resolved.created ? 201 : 200).json(resolved);
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.get("/", async (req: Request, res: Response) => {
  try {
    const filterRaw = typeof req.query.filter === "string" ? req.query.filter : "all";
    const filter =
      filterRaw === "unread" || filterRaw === "archived" ? filterRaw : "all";
    const search = typeof req.query.q === "string" ? req.query.q : "";
    const contextType = typeof req.query.contextType === "string" ? req.query.contextType : "";
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) || 50 : 50;

    const conversations = await listConversations({
      userId: req.user!.id,
      filter,
      search,
      contextType,
      limit,
    });
    res.json({ conversations });
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.get("/:id", async (req: Request, res: Response) => {
  try {
    const convId = paramStr(req.params.id);
    const { conversation } = await assertConversationParticipant(convId, req.user!.id);
    const all = await listConversations({ userId: req.user!.id, filter: "all", limit: 100 });
    let summary = all.find((c) => c.id === convId);
    if (!summary) {
      const archived = await listConversations({
        userId: req.user!.id,
        filter: "archived",
        limit: 100,
      });
      summary = archived.find((c) => c.id === convId);
    }
    if (!summary) {
      res.status(404).json({ error: "Conversation not found." });
      return;
    }

    const db = getDb();
    const [listing, application, clientProject] = await Promise.all([
      conversation.listing_id
        ? db
            .prepare("SELECT id, title, budget, timeline, status FROM marketplace_listings WHERE id = ?")
            .get(String(conversation.listing_id))
        : Promise.resolve(null),
      conversation.application_id
        ? db
            .prepare("SELECT id, status, proposal, created_at FROM marketplace_applications WHERE id = ?")
            .get(String(conversation.application_id))
        : Promise.resolve(null),
      conversation.client_project_id
        ? db
            .prepare(
              "SELECT id, title, status, budget, timeline, linked_workspace_project_id FROM client_projects WHERE id = ?"
            )
            .get(String(conversation.client_project_id))
        : Promise.resolve(null),
    ]);

    res.json({
      conversation: summary,
      listing: listing ?? null,
      application: application ?? null,
      clientProject: clientProject ?? null,
    });
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.get("/:id/messages", async (req: Request, res: Response) => {
  try {
    const convId = paramStr(req.params.id);
    const beforeSeq =
      typeof req.query.beforeSeq === "string" && req.query.beforeSeq.trim()
        ? Number(req.query.beforeSeq)
        : undefined;
    const afterSeq =
      typeof req.query.afterSeq === "string" && req.query.afterSeq.trim()
        ? Number(req.query.afterSeq)
        : undefined;
    const sinceRevision =
      typeof req.query.sinceRevision === "string" && req.query.sinceRevision.trim()
        ? Number(req.query.sinceRevision)
        : undefined;
    const search = typeof req.query.q === "string" ? req.query.q : undefined;
    const pinnedOnly = req.query.pinned === "true";
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) || 50 : 50;

    const result = await getConversationMessages({
      conversationId: convId,
      userId: req.user!.id,
      beforeSeq,
      afterSeq,
      sinceRevision,
      search,
      pinnedOnly,
      limit,
    });
    res.json(result);
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.post(
  "/:id/messages",
  (req: Request, res: Response, next: NextFunction) => {
    const ct = (req.headers["content-type"] || "").toLowerCase();
    if (ct.includes("multipart/form-data")) {
      chatUpload.array("files", 5)(req, res, (err) => {
        if (err) {
          handleMessagingError(err, res);
          return;
        }
        next();
      });
      return;
    }
    next();
  },
  async (req: Request, res: Response) => {
    try {
      const convId = paramStr(req.params.id);
      const body = req.body ?? {};
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];

      let durations: Array<number | null> = [];
      if (typeof body.durationsJson === "string") {
        try {
          const parsed = JSON.parse(body.durationsJson);
          if (Array.isArray(parsed)) {
            durations = parsed.map((v) =>
              typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null
            );
          }
        } catch {
          durations = [];
        }
      }

      const attachments: StagedAttachmentInput[] = files.map((f, idx) => ({
        originalName: f.originalname,
        mimeType: f.mimetype,
        buffer: f.buffer,
        durationMs: durations[idx] ?? null,
      }));

      const requestedType =
        body.messageType === "clarification_reply" ||
        body.messageType === "voice" ||
        body.messageType === "attachment" ||
        body.messageType === "text"
          ? body.messageType
          : "text";

      let metadata: Record<string, unknown> = {};
      if (requestedType === "clarification_reply" && body.clarificationId) {
        metadata = { clarification_id: String(body.clarificationId) };
      }

      const result = await sendMessage({
        conversationId: convId,
        senderId: req.user!.id,
        clientMessageId:
          typeof body.clientMessageId === "string" ? body.clientMessageId : null,
        messageType: requestedType,
        body: typeof body.body === "string" ? body.body : "",
        replyToMessageId:
          typeof body.replyToMessageId === "string" && body.replyToMessageId.trim()
            ? body.replyToMessageId.trim()
            : null,
        metadata,
        attachments,
      });

      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      handleMessagingError(err, res);
    }
  }
);

conversationsRouter.patch("/:id/messages/:messageId", async (req: Request, res: Response) => {
  try {
    const convId = paramStr(req.params.id);
    const messageId = paramStr(req.params.messageId);
    const message = await editMessage({
      conversationId: convId,
      messageId,
      userId: req.user!.id,
      body: typeof req.body?.body === "string" ? req.body.body : "",
    });
    res.json({ message });
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.delete("/:id/messages/:messageId", async (req: Request, res: Response) => {
  try {
    const convId = paramStr(req.params.id);
    const messageId = paramStr(req.params.messageId);
    const message = await deleteMessage({
      conversationId: convId,
      messageId,
      userId: req.user!.id,
    });
    res.json({ message });
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.post("/:id/messages/:messageId/pin", async (req: Request, res: Response) => {
  try {
    const convId = paramStr(req.params.id);
    const messageId = paramStr(req.params.messageId);
    const pinned = req.body?.pinned !== false;
    const message = await togglePinMessage({
      conversationId: convId,
      messageId,
      userId: req.user!.id,
      pinned,
    });
    res.json({ message });
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.post("/:id/messages/:messageId/reactions", async (req: Request, res: Response) => {
  try {
    const convId = paramStr(req.params.id);
    const messageId = paramStr(req.params.messageId);
    const emoji = typeof req.body?.emoji === "string" ? req.body.emoji : "";
    const message = await toggleReaction({
      conversationId: convId,
      messageId,
      userId: req.user!.id,
      emoji,
    });
    res.json({ message });
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.post("/:id/delivered", async (req: Request, res: Response) => {
  try {
    const convId = paramStr(req.params.id);
    const upToSeq = Number(req.body?.upToSeq ?? 0);
    const result = await markDelivered({
      conversationId: convId,
      userId: req.user!.id,
      upToSeq,
    });
    res.json(result);
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.post("/:id/read", async (req: Request, res: Response) => {
  try {
    const convId = paramStr(req.params.id);
    const upToSeq =
      req.body?.upToSeq !== undefined ? Number(req.body.upToSeq) : undefined;
    const result = await markRead({
      conversationId: convId,
      userId: req.user!.id,
      upToSeq,
    });
    res.json(result);
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.patch("/:id/preferences", async (req: Request, res: Response) => {
  try {
    const convId = paramStr(req.params.id);
    const prefs = await updateParticipantPreferences({
      conversationId: convId,
      userId: req.user!.id,
      archived: typeof req.body?.archived === "boolean" ? req.body.archived : undefined,
      isMuted: typeof req.body?.isMuted === "boolean" ? req.body.isMuted : undefined,
      emailNotificationsEnabled:
        typeof req.body?.emailNotificationsEnabled === "boolean"
          ? req.body.emailNotificationsEnabled
          : undefined,
    });
    res.json(prefs);
  } catch (err) {
    handleMessagingError(err, res);
  }
});

conversationsRouter.get(
  "/:id/attachments/:attachmentId/signed-url",
  async (req: Request, res: Response) => {
    try {
      const convId = paramStr(req.params.id);
      const attachmentId = paramStr(req.params.attachmentId);
      const result = await getAttachmentSignedUrl({
        conversationId: convId,
        attachmentId,
        userId: req.user!.id,
      });
      res.json(result);
    } catch (err) {
      handleMessagingError(err, res);
    }
  }
);
