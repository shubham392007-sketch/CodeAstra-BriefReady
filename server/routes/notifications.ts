import { Router, type Request, type Response } from "express";
import { requireUser } from "../auth.js";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  MessagingError,
} from "../services/messagingService.js";
import { paramStr } from "./routeParams.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireUser);

notificationsRouter.get("/", async (req: Request, res: Response) => {
  try {
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) || 25 : 25;
    const result = await listNotifications({
      userId: req.user!.id,
      limit,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof MessagingError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: "Failed to load notifications." });
  }
});

notificationsRouter.post("/:id/read", async (req: Request, res: Response) => {
  try {
    await markNotificationRead({
      notificationId: paramStr(req.params.id),
      userId: req.user!.id,
    });
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof MessagingError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: "Failed to mark notification read." });
  }
});

notificationsRouter.post("/read-all", async (req: Request, res: Response) => {
  try {
    await markAllNotificationsRead(req.user!.id);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "Failed to mark notifications read." });
  }
});
