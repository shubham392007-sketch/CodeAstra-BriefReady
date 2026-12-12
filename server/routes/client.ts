import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { requireClient, requireUser } from "../auth.js";
import {
  deleteMarketplaceRowFromCloud,
  deleteShortlistFromCloud,
  hydrateMarketplaceFromCloud,
  isCloudSyncEnabled,
  syncMarketplaceToCloud,
} from "../cloudSync.js";
import { getDb, isPostgresAuthoritative, withTransaction } from "../db.js";
import {
  DEMO_FREELANCERS,
  getMarketplaceDemoMode,
  getMarketplaceDemoThreshold,
  isDemoId,
} from "../data/marketplaceDemoCatalog.js";
import {
  getConversationMessages,
  listConversations,
  markRead,
  postSystemEventMessage,
  resolveConversation,
  sendMessage,
} from "../services/messagingService.js";
import {
  BUCKET_ORIGINALS,
  buildOriginalObjectPath,
  deletePrivateStorageObjects,
  isSupabaseConfigured,
  uploadPrivateStorageObject,
} from "../supabase.js";
import {
  appendStatusHistory,
  createMarketplaceUpload,
  getMarketplaceUploadDir,
  jsonArray,
  listingById,
  parseJson,
  profileForClient,
  resolveLifecycleStatus,
  safeHttpUrl,
  serializeApplication,
  serializeListing,
  syncMarketplaceIdentity,
  type ApplicationRow,
  type ListingRow,
  type MarketplaceProfileRow,
} from "./marketplaceHelpers.js";

export const clientRouter = Router();
const upload = createMarketplaceUpload();

const paramStr = (req: Request, key = "id"): string => {
  const val = req.params[key];
  return typeof val === "string" ? val : "";
};

const VALID_OPPORTUNITY_STATUSES = new Set(["draft", "open", "paused", "closed"]);
const VALID_PROJECT_STATUSES = new Set([
  "pending_start",
  "active",
  "on_hold",
  "completed",
  "cancelled",
]);

async function ensureClientProfileRow(userId: string, fullName: string): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO client_profiles (user_id, full_name, created_at, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO NOTHING`
    )
    .run(userId, (fullName || "").trim(), now, now);
}

function formatBudgetDisplay(params: {
  budget?: unknown;
  budgetType?: string;
  budgetMin?: number | null;
  budgetMax?: number | null;
  currency?: string;
}): string {
  if (typeof params.budget === "string" && params.budget.trim()) {
    return params.budget.trim().slice(0, 120);
  }
  const currency = (params.currency || "INR").trim().toUpperCase().slice(0, 8);
  const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : "₹";
  const min = params.budgetMin;
  const max = params.budgetMax;
  const suffix = params.budgetType === "hourly" ? "/hr" : "";
  if (typeof min === "number" && Number.isFinite(min) && typeof max === "number" && Number.isFinite(max)) {
    return `${symbol}${min.toLocaleString()}–${symbol}${max.toLocaleString()}${suffix}`;
  }
  if (typeof min === "number" && Number.isFinite(min)) {
    return `${symbol}${min.toLocaleString()}${suffix}`;
  }
  if (typeof max === "number" && Number.isFinite(max)) {
    return `Up to ${symbol}${max.toLocaleString()}${suffix}`;
  }
  return "";
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

interface ClientProjectRow {
  id: string;
  client_id: string;
  freelancer_id: string | null;
  listing_id: string | null;
  application_id: string | null;
  title: string;
  summary: string;
  requirements: string;
  status: "pending_start" | "active" | "on_hold" | "completed" | "cancelled";
  start_date: string | null;
  expected_deadline: string | null;
  budget: string;
  timeline: string;
  created_at: string;
  updated_at: string;
}

async function serializeClientProject(row: ClientProjectRow) {
  const db = getDb();
  const [freelancer, listing, latestActivity] = await Promise.all([
    row.freelancer_id
      ? db
          .prepare("SELECT display_name FROM marketplace_profiles WHERE user_id = ?")
          .get<{ display_name: string }>(row.freelancer_id)
      : Promise.resolve(undefined),
    row.listing_id
      ? db
          .prepare("SELECT title, project_type FROM marketplace_listings WHERE id = ?")
          .get<{ title: string; project_type: string }>(row.listing_id)
      : Promise.resolve(undefined),
    db
      .prepare(
        "SELECT title, created_at FROM client_project_activity WHERE client_project_id = ? ORDER BY created_at DESC LIMIT 1"
      )
      .get<{ title: string; created_at: string }>(row.id),
  ]);

  return {
    id: row.id,
    clientId: row.client_id,
    freelancerId: row.freelancer_id,
    freelancerName: freelancer?.display_name?.trim() || (row.freelancer_id ? "Assigned freelancer" : null),
    listingId: row.listing_id,
    listingTitle: listing?.title ?? null,
    applicationId: row.application_id,
    title: row.title,
    summary: row.summary,
    requirements: row.requirements,
    status: row.status,
    startDate: row.start_date,
    expectedDeadline: row.expected_deadline,
    budget: row.budget,
    timeline: row.timeline,
    lastActivityAt: latestActivity?.created_at ?? row.updated_at,
    lastActivityTitle: latestActivity?.title ?? "Project created",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function logProjectActivity(params: {
  projectId: string;
  actorId: string;
  actorName: string;
  actorRole?: string;
  eventType: string;
  title: string;
  body?: string;
  createdAt?: string;
}): Promise<string> {
  const db = getDb();
  const id = `cpa_${crypto.randomUUID()}`;
  const createdAt = params.createdAt ?? new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO client_project_activity (id, client_project_id, actor_id, actor_name, actor_role, event_type, title, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.projectId,
      params.actorId,
      params.actorName,
      params.actorRole ?? "client",
      params.eventType,
      params.title,
      params.body ?? "",
      createdAt
    );
  return id;
}

async function countUnreadForApplication(
  applicationId: string,
  applicantId: string,
  clientLastReadAt: string | null | undefined
): Promise<number> {
  const db = getDb();
  if (clientLastReadAt) {
    const row = (await db
      .prepare(
        `SELECT COUNT(*) AS total
         FROM marketplace_messages
         WHERE application_id = ?
           AND sender_id = ?
           AND created_at > ?`
      )
      .get<{ total: number }>(applicationId, applicantId, clientLastReadAt))!;
    return Number(row.total);
  }
  const row = (await db
    .prepare(
      `SELECT COUNT(*) AS total
       FROM marketplace_messages
       WHERE application_id = ?
         AND sender_id = ?`
    )
    .get<{ total: number }>(applicationId, applicantId))!;
  return Number(row.total);
}

async function isDiscoverableFreelancer(userId: string): Promise<boolean> {
  const row = await getDb()
    .prepare(
      "SELECT user_id, allow_client_view_profile, COALESCE(account_role, 'freelancer') AS account_role FROM marketplace_profiles WHERE user_id = ?"
    )
    .get<{ user_id: string; allow_client_view_profile: number; account_role: string }>(
      userId
    );
  return Boolean(row && row.account_role === "freelancer" && row.allow_client_view_profile === 1);
}

async function hasAppliedToClient(freelancerId: string, clientId: string): Promise<boolean> {
  const row = await getDb()
    .prepare(
      `SELECT a.id FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id
       WHERE a.applicant_id = ? AND l.owner_id = ? LIMIT 1`
    )
    .get(freelancerId, clientId);
  return Boolean(row);
}

async function assertOwnedListing(
  listingId: string,
  clientId: string,
  res: Response
): Promise<ListingRow | null> {
  const row = await listingById(listingId);
  if (!row) {
    res.status(404).json({ error: "Opportunity not found." });
    return null;
  }
  if (row.owner_id !== clientId) {
    res.status(403).json({ error: "Forbidden: you do not own this opportunity." });
    return null;
  }
  return row;
}

async function assertOwnedProject(
  projectId: string,
  clientId: string,
  res: Response
): Promise<ClientProjectRow | null> {
  const row = await getDb()
    .prepare("SELECT * FROM client_projects WHERE id = ?")
    .get<ClientProjectRow>(projectId);
  if (!row) {
    res.status(404).json({ error: "Project not found." });
    return null;
  }
  if (row.client_id !== clientId) {
    res.status(403).json({ error: "Forbidden: you do not own this project." });
    return null;
  }
  return row;
}

clientRouter.use(requireUser, requireClient, async (req, res, next) => {
  await hydrateMarketplaceFromCloud().catch(() => undefined);

  await syncMarketplaceIdentity(req.user!.id, req.user!.displayName, "client");
  await ensureClientProfileRow(req.user!.id, req.user!.displayName);

  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    res.once("finish", () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        void syncMarketplaceToCloud();
      }
    });
  }
  next();
});

// 1. CLIENT DASHBOARD
clientRouter.get("/dashboard", async (req: Request, res: Response) => {
  const db = getDb();
  const clientId = req.user!.id;

  const [ownedListingsRaw, applicationsRaw, shortlistedRowRaw, projectsRaw] =
    await Promise.all([
      db
        .prepare("SELECT * FROM marketplace_listings WHERE owner_id = ? ORDER BY updated_at DESC")
        .all(clientId),
      db
        .prepare(
          `SELECT a.*, l.title AS listing_title, l.skills_json AS listing_skills_json,
                  COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
           FROM marketplace_applications a
           JOIN marketplace_listings l ON l.id = a.listing_id
           LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
           WHERE l.owner_id = ?
           ORDER BY a.created_at DESC`
        )
        .all(clientId),
      db
        .prepare(
          "SELECT COUNT(*) AS total FROM client_shortlisted_freelancers WHERE client_id = ?"
        )
        .get<{ total: number }>(clientId),
      db
        .prepare(
          "SELECT * FROM client_projects WHERE client_id = ? ORDER BY updated_at DESC"
        )
        .all(clientId),
    ]);

  const ownedListings = ownedListingsRaw as unknown as ListingRow[];

  const totalOpportunities = ownedListings.length;
  const activeOpportunitiesList = ownedListings.filter(
    (l) => resolveLifecycleStatus(l) === "open"
  );
  const draftOpportunitiesCount = ownedListings.filter(
    (l) => resolveLifecycleStatus(l) === "draft"
  ).length;
  const pausedOpportunitiesCount = ownedListings.filter(
    (l) => resolveLifecycleStatus(l) === "paused"
  ).length;
  const closedOpportunitiesCount = ownedListings.filter(
    (l) => resolveLifecycleStatus(l) === "closed"
  ).length;

  const applications = applicationsRaw as unknown as Array<
    ApplicationRow & { listing_title: string; listing_skills_json: string }
  >;

  const pendingReviewApplications = applications.filter(
    (a) => a.status === "submitted" || a.status === "changes_requested"
  ).length;

  const shortlistedRow = shortlistedRowRaw!;

  const projects = projectsRaw as unknown as ClientProjectRow[];

  const activeProjectsCount = projects.filter(
    (p) => p.status === "pending_start" || p.status === "active"
  ).length;

  const conversations = await Promise.all(
    applications.map(async (app) => {
      const [lastMsg, unreadCount] = await Promise.all([
        db
          .prepare(
            `SELECT m.body, m.created_at, m.sender_id
             FROM marketplace_messages m
             WHERE m.application_id = ?
             ORDER BY m.created_at DESC LIMIT 1`
          )
          .get<{ body: string; created_at: string; sender_id: string }>(app.id),
        countUnreadForApplication(
          app.id,
          app.applicant_id,
          app.client_last_read_at
        ),
      ]);
      return {
        applicationId: app.id,
        listingId: app.listing_id,
        listingTitle: app.listing_title,
        freelancerId: app.applicant_id,
        freelancerName: app.display_name || "BriefReady member",
        applicationStatus: app.status,
        lastMessage: lastMsg?.body ?? null,
        lastMessageAt: lastMsg?.created_at ?? app.updated_at,
        lastSenderId: lastMsg?.sender_id ?? null,
        unreadCount,
      };
    })
  );

  conversations.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  const unreadConversationsCount = conversations.filter((c) => c.unreadCount > 0).length;

  const recentApplications = await Promise.all(
    applications.slice(0, 6).map(async (app) => {
      const profile = await profileForClient(app.applicant_id);
      const reqSkills = new Set(parseJson<string[]>(app.listing_skills_json, []).map((s) => s.toLowerCase()));
      const matchedSkills = profile.skills.filter((s) => reqSkills.has(s.toLowerCase()));
      return {
        ...serializeApplication(app),
        listingTitle: app.listing_title,
        profile,
        matchedSkills,
        unreadCount: await countUnreadForApplication(app.id, app.applicant_id, app.client_last_read_at),
      };
    })
  );

  const activeOpportunities = await Promise.all(
    ownedListings
      .filter((l) => ["open", "paused"].includes(resolveLifecycleStatus(l)))
      .slice(0, 6)
      .map(serializeListing)
  );

  const activeProjects = await Promise.all(
    projects
      .filter((p) => p.status !== "cancelled")
      .slice(0, 6)
      .map(serializeClientProject)
  );

  const nextActions: Array<{
    id: string;
    label: string;
    description: string;
    count: number;
    to: string;
  }> = [];

  if (pendingReviewApplications > 0) {
    nextActions.push({
      id: "review-apps",
      label: "Review pending applications",
      description: `${pendingReviewApplications} application${pendingReviewApplications === 1 ? "" : "s"} awaiting your evaluation.`,
      count: pendingReviewApplications,
      to: "/client/applications?status=pending",
    });
  }
  if (unreadConversationsCount > 0) {
    nextActions.push({
      id: "unread-chats",
      label: "Reply to unread messages",
      description: `${unreadConversationsCount} applicant conversation${unreadConversationsCount === 1 ? "" : "s"} with new messages.`,
      count: unreadConversationsCount,
      to: "/client/conversations",
    });
  }
  if (draftOpportunitiesCount > 0) {
    nextActions.push({
      id: "publish-drafts",
      label: "Finish draft opportunities",
      description: `${draftOpportunitiesCount} saved draft${draftOpportunitiesCount === 1 ? "" : "s"} not yet published.`,
      count: draftOpportunitiesCount,
      to: "/client/opportunities?status=draft",
    });
  }
  const pendingStartProjects = projects.filter((p) => p.status === "pending_start").length;
  if (pendingStartProjects > 0) {
    nextActions.push({
      id: "kickoff-projects",
      label: "Kick off pending projects",
      description: `${pendingStartProjects} project${pendingStartProjects === 1 ? "" : "s"} ready to move to active status.`,
      count: pendingStartProjects,
      to: "/client/projects?status=pending_start",
    });
  }
  if (totalOpportunities === 0) {
    nextActions.push({
      id: "create-first-opp",
      label: "Publish your first opportunity",
      description: "Share project scope, required skills, and timeline to receive proposals.",
      count: 0,
      to: "/client/opportunities/new",
    });
  }

  res.json({
    metrics: {
      totalOpportunities,
      activeOpportunities: activeOpportunitiesList.length,
      draftOpportunities: draftOpportunitiesCount,
      pausedOpportunities: pausedOpportunitiesCount,
      closedOpportunities: closedOpportunitiesCount,
      totalApplicationsReceived: applications.length,
      pendingReviewApplications,
      shortlistedFreelancers: shortlistedRow.total,
      activeProjects: activeProjectsCount,
      unreadConversations: unreadConversationsCount,
    },
    recentApplications,
    activeOpportunities,
    activeProjects,
    recentConversations: conversations.filter((c) => c.lastMessage !== null).slice(0, 5),
    nextActions,
  });
});

// 2. CLIENT OPPORTUNITIES
clientRouter.get("/opportunities", async (req: Request, res: Response) => {
  const db = getDb();
  const clientId = req.user!.id;
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
  const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "all";
  const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
  const sort = typeof req.query.sort === "string" ? req.query.sort.trim() : "updated_desc";
  const page = Math.max(1, Number(req.query.page || 1) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12) || 12));

  const allOwned = (await db
    .prepare("SELECT * FROM marketplace_listings WHERE owner_id = ?")
    .all(clientId)) as unknown as ListingRow[];

  const countsByStatus = {
    all: allOwned.length,
    draft: 0,
    open: 0,
    paused: 0,
    closed: 0,
  };
  for (const row of allOwned) {
    const lc = resolveLifecycleStatus(row);
    countsByStatus[lc] += 1;
  }

  let items = await Promise.all(allOwned.map(serializeListing));
  if (statusFilter !== "all" && VALID_OPPORTUNITY_STATUSES.has(statusFilter)) {
    items = items.filter((item) => item.lifecycleStatus === statusFilter);
  }
  if (category) {
    items = items.filter(
      (item) => item.projectType === category || item.category === category
    );
  }
  if (q) {
    items = items.filter((item) => {
      const hay = [
        item.title,
        item.summary,
        item.description,
        item.category,
        item.projectType,
        item.skills.join(" "),
        item.location ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  items.sort((a, b) => {
    if (sort === "oldest") return a.createdAt.localeCompare(b.createdAt);
    if (sort === "newest") return b.createdAt.localeCompare(a.createdAt);
    if (sort === "most_applications") return b.applicationCount - a.applicationCount;
    if (sort === "deadline") {
      if (!a.deadline && !b.deadline) return b.updatedAt.localeCompare(a.updatedAt);
      if (!a.deadline) return 1;
      if (!b.deadline) return -1;
      return a.deadline.localeCompare(b.deadline);
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  res.json({
    opportunities: items.slice(offset, offset + limit),
    total,
    page: safePage,
    limit,
    totalPages,
    countsByStatus,
  });
});

clientRouter.post(
  "/opportunities",
  upload.array("attachments", 5),
  async (req: Request, res: Response) => {
    const body = req.body ?? {};
    const files = (req.files ?? []) as Express.Multer.File[];
    const cleanupUploads = () =>
      files.forEach((file) => fs.rmSync(file.path, { force: true }));

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const summary = typeof body.summary === "string" ? body.summary.trim() : "";
    const description =
      typeof body.description === "string" ? body.description.trim() : "";
    const projectType =
      typeof body.project_type === "string" && body.project_type.trim()
        ? body.project_type.trim()
        : typeof body.projectType === "string" && body.projectType.trim()
          ? body.projectType.trim()
          : "Software development";
    const category =
      typeof body.category === "string" && body.category.trim()
        ? body.category.trim().slice(0, 80)
        : projectType;
    const budgetType =
      typeof body.budget_type === "string" && ["fixed", "hourly", "range"].includes(body.budget_type)
        ? body.budget_type
        : typeof body.budgetType === "string" && ["fixed", "hourly", "range"].includes(body.budgetType)
          ? body.budgetType
          : "fixed";
    const budgetMin = parseOptionalNumber(body.budget_min ?? body.budgetMin);
    const budgetMax = parseOptionalNumber(body.budget_max ?? body.budgetMax);
    const currency =
      typeof body.currency === "string" && body.currency.trim()
        ? body.currency.trim().toUpperCase().slice(0, 8)
        : "INR";
    const budget = formatBudgetDisplay({
      budget: body.budget,
      budgetType,
      budgetMin,
      budgetMax,
      currency,
    });
    const timeline = typeof body.timeline === "string" ? body.timeline.trim() : "";
    const deadline =
      typeof body.deadline === "string" && body.deadline.trim()
        ? body.deadline.trim().slice(0, 40)
        : null;
    const experienceLevel =
      typeof body.experience_level === "string"
        ? body.experience_level.trim().slice(0, 80)
        : typeof body.experienceLevel === "string"
          ? body.experienceLevel.trim().slice(0, 80)
          : "";
    const workMode =
      typeof body.work_mode === "string" && ["remote", "onsite", "hybrid"].includes(body.work_mode)
        ? body.work_mode
        : typeof body.workMode === "string" && ["remote", "onsite", "hybrid"].includes(body.workMode)
          ? body.workMode
          : "remote";
    const location =
      typeof body.location === "string"
        ? body.location.trim().slice(0, 120) || null
        : null;
    const skills = jsonArray(body.skills);
    const scope = typeof body.scope === "string" ? body.scope.trim().slice(0, 4000) : "";
    const deliverables = jsonArray(body.deliverables, 25);
    const screeningQuestions = jsonArray(body.screeningQuestions ?? body.screening_questions, 15);
    const idempotencyKey =
      typeof (body.idempotencyKey ?? body.idempotency_key) === "string"
        ? String(body.idempotencyKey ?? body.idempotency_key).trim().slice(0, 120) || null
        : null;
    const rawLifecycle =
      typeof body.lifecycle_status === "string"
        ? body.lifecycle_status
        : typeof body.lifecycleStatus === "string"
          ? body.lifecycleStatus
          : "open";
    const lifecycleStatus = rawLifecycle === "draft" ? "draft" : "open";
    const dbStatus = lifecycleStatus === "open" ? "open" : "closed";

    if (idempotencyKey) {
      const existingByKey = await getDb()
        .prepare("SELECT * FROM marketplace_listings WHERE owner_id = ? AND idempotency_key = ?")
        .get<ListingRow>(req.user!.id, idempotencyKey);
      if (existingByKey) {
        cleanupUploads();
        res.status(200).json({ opportunity: await serializeListing(existingByKey), deduplicated: true });
        return;
      }
    }

    if (
      lifecycleStatus === "open" &&
      ![title, summary, description, projectType, budget, timeline].every(Boolean)
    ) {
      cleanupUploads();
      res.status(400).json({
        error:
          "Complete title, summary, project requirements, project type, budget, and timeline before publishing.",
      });
      return;
    }
    if (title.length > 120 || summary.length > 260 || description.length > 12000) {
      cleanupUploads();
      res.status(400).json({ error: "Some opportunity details exceed allowed lengths." });
      return;
    }
    if (files.length > 0 && (isPostgresAuthoritative() || isCloudSyncEnabled()) && !isSupabaseConfigured()) {
      cleanupUploads();
      res.status(503).json({
        error: "Configure Supabase Storage to upload opportunity attachments.",
      });
      return;
    }

    const id = `mkt_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const preparedFiles: Array<{
      file: Express.Multer.File;
      id: string;
      objectPath: string | null;
    }> = [];

    try {
      for (const file of files) {
        const attachmentId = `att_${crypto.randomUUID()}`;
        const objectPath = isSupabaseConfigured()
          ? buildOriginalObjectPath(req.user!.id, id, attachmentId, file.originalname)
          : null;
        if (objectPath) {
          await uploadPrivateStorageObject({
            accessToken: req.user!.accessToken,
            bucket: BUCKET_ORIGINALS,
            objectPath,
            buffer: fs.readFileSync(file.path),
            contentType: file.mimetype || "application/octet-stream",
          });
        }
        preparedFiles.push({ file, id: attachmentId, objectPath });
      }
    } catch (err) {
      const uploaded = preparedFiles
        .map((item) => item.objectPath)
        .filter((value): value is string => Boolean(value));
      if (uploaded.length) {
        await deletePrivateStorageObjects({
          accessToken: req.user!.accessToken,
          bucket: BUCKET_ORIGINALS,
          paths: uploaded,
        }).catch(() => undefined);
      }
      cleanupUploads();
      res.status(503).json({
        error:
          err instanceof Error ? err.message : "Could not store opportunity attachments.",
      });
      return;
    }

    await withTransaction(async (tx) => {
      await tx
        .prepare(
          `INSERT INTO marketplace_listings
            (id, owner_id, title, summary, description, skills_json, project_type, budget, timeline, location,
             status, lifecycle_status, category, budget_type, budget_min, budget_max, currency, deadline,
             experience_level, work_mode, revision, idempotency_key, scope, deliverables_json, screening_questions_json,
             created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          req.user!.id,
          title,
          summary,
          description,
          JSON.stringify(skills),
          projectType,
          budget,
          timeline,
          location,
          dbStatus,
          lifecycleStatus,
          category,
          budgetType,
          budgetMin,
          budgetMax,
          currency,
          deadline,
          experienceLevel,
          workMode,
          idempotencyKey,
          scope,
          JSON.stringify(deliverables),
          JSON.stringify(screeningQuestions),
          now,
          now
        );

      const insertFile = tx.prepare(
        `INSERT INTO marketplace_attachments
          (id, listing_id, original_name, stored_name, mime_type, file_size, storage_bucket, storage_object_path, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const item of preparedFiles) {
        const { file } = item;
        await insertFile.run(
          item.id,
          id,
          path.basename(file.originalname),
          file.filename,
          file.mimetype,
          file.size,
          item.objectPath ? BUCKET_ORIGINALS : null,
          item.objectPath,
          now
        );
        if (item.objectPath) {
          fs.rmSync(file.path, { force: true });
        }
      }
    });

    res.status(201).json({ opportunity: await serializeListing((await listingById(id))!) });
  }
);

clientRouter.get("/opportunities/:id", async (req: Request, res: Response) => {
  const row = await assertOwnedListing(paramStr(req), req.user!.id, res);
  if (!row) return;

  const db = getDb();
  const apps = (await db
    .prepare(
      `SELECT a.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE a.listing_id = ?
       ORDER BY a.created_at DESC`
    )
    .all(row.id)) as unknown as ApplicationRow[];

  const applications = await Promise.all(
    apps.map(async (app) => ({
      ...serializeApplication(app),
      profile: await profileForClient(app.applicant_id),
      unreadCount: await countUnreadForApplication(
        app.id,
        app.applicant_id,
        app.client_last_read_at
      ),
    }))
  );

  const convRow = (await db
    .prepare(
      `SELECT COUNT(DISTINCT m.application_id) AS total
       FROM marketplace_messages m
       JOIN marketplace_applications a ON a.id = m.application_id
       WHERE a.listing_id = ?`
    )
    .get<{ total: number }>(row.id))!;

  const stats = {
    totalApplications: apps.length,
    pendingCount: apps.filter((a) => a.status === "submitted").length,
    shortlistedCount: apps.filter((a) => Boolean(a.is_shortlisted)).length,
    changesRequestedCount: apps.filter((a) => a.status === "changes_requested").length,
    acceptedCount: apps.filter((a) => a.status === "accepted").length,
    declinedCount: apps.filter((a) => a.status === "declined").length,
    conversationCount: Number(convRow.total),
  };

  res.json({
    opportunity: await serializeListing(row),
    applications,
    stats,
  });
});

clientRouter.patch("/opportunities/:id", async (req: Request, res: Response) => {
  const row = await assertOwnedListing(paramStr(req), req.user!.id, res);
  if (!row) return;

  const body = req.body ?? {};
  const nextTitle =
    typeof body.title === "string" ? body.title.trim() : row.title;
  const nextSummary =
    typeof body.summary === "string" ? body.summary.trim() : row.summary;
  const nextDescription =
    typeof body.description === "string" ? body.description.trim() : row.description;
  const nextProjectType =
    typeof body.projectType === "string"
      ? body.projectType.trim()
      : typeof body.project_type === "string"
        ? body.project_type.trim()
        : row.project_type;
  const nextCategory =
    typeof body.category === "string"
      ? body.category.trim().slice(0, 80)
      : row.category || nextProjectType;
  const nextBudgetType =
    typeof body.budgetType === "string" && ["fixed", "hourly", "range"].includes(body.budgetType)
      ? body.budgetType
      : typeof body.budget_type === "string" && ["fixed", "hourly", "range"].includes(body.budget_type)
        ? body.budget_type
        : row.budget_type || "fixed";
  const nextBudgetMin =
    body.budgetMin !== undefined || body.budget_min !== undefined
      ? parseOptionalNumber(body.budgetMin ?? body.budget_min)
      : row.budget_min ?? null;
  const nextBudgetMax =
    body.budgetMax !== undefined || body.budget_max !== undefined
      ? parseOptionalNumber(body.budgetMax ?? body.budget_max)
      : row.budget_max ?? null;
  const nextCurrency =
    typeof body.currency === "string" && body.currency.trim()
      ? body.currency.trim().toUpperCase().slice(0, 8)
      : row.currency || "INR";
  const nextBudget =
    body.budget !== undefined || body.budgetMin !== undefined || body.budgetMax !== undefined || body.budget_min !== undefined || body.budget_max !== undefined
      ? formatBudgetDisplay({
          budget: body.budget,
          budgetType: nextBudgetType,
          budgetMin: nextBudgetMin,
          budgetMax: nextBudgetMax,
          currency: nextCurrency,
        }) || row.budget
      : row.budget;
  const nextTimeline =
    typeof body.timeline === "string" ? body.timeline.trim() : row.timeline;
  const nextDeadline =
    body.deadline !== undefined
      ? typeof body.deadline === "string" && body.deadline.trim()
        ? body.deadline.trim().slice(0, 40)
        : null
      : row.deadline ?? null;
  const nextExperienceLevel =
    typeof body.experienceLevel === "string"
      ? body.experienceLevel.trim().slice(0, 80)
      : typeof body.experience_level === "string"
        ? body.experience_level.trim().slice(0, 80)
        : row.experience_level || "";
  const nextWorkMode =
    typeof body.workMode === "string" && ["remote", "onsite", "hybrid"].includes(body.workMode)
      ? body.workMode
      : typeof body.work_mode === "string" && ["remote", "onsite", "hybrid"].includes(body.work_mode)
        ? body.work_mode
        : row.work_mode || "remote";
  const nextLocation =
    body.location !== undefined
      ? typeof body.location === "string"
        ? body.location.trim().slice(0, 120) || null
        : null
      : row.location;
  const nextSkills =
    body.skills !== undefined ? jsonArray(body.skills) : parseJson<string[]>(row.skills_json, []);
  const nextScope =
    typeof body.scope === "string" ? body.scope.trim().slice(0, 4000) : (row.scope ?? "");
  const nextDeliverables =
    body.deliverables !== undefined
      ? jsonArray(body.deliverables, 25)
      : parseJson<string[]>(row.deliverables_json, []);
  const nextScreeningQuestions =
    body.screeningQuestions !== undefined || body.screening_questions !== undefined
      ? jsonArray(body.screeningQuestions ?? body.screening_questions, 15)
      : parseJson<string[]>(row.screening_questions_json, []);

  const expectedRevision =
    body.expectedRevision !== undefined && body.expectedRevision !== null
      ? Number(body.expectedRevision)
      : undefined;
  if (
    expectedRevision !== undefined &&
    Number.isFinite(expectedRevision) &&
    Number(row.revision ?? 1) !== expectedRevision
  ) {
    res.status(409).json({
      error: "This draft was updated elsewhere. Reload to get the latest version.",
    });
    return;
  }

  const requestedLifecycle =
    typeof body.lifecycleStatus === "string"
      ? body.lifecycleStatus
      : typeof body.lifecycle_status === "string"
        ? body.lifecycle_status
        : typeof body.status === "string"
          ? body.status
          : undefined;

  let nextLifecycle = resolveLifecycleStatus(row);
  if (requestedLifecycle !== undefined) {
    if (!VALID_OPPORTUNITY_STATUSES.has(requestedLifecycle)) {
      res.status(400).json({ error: "Lifecycle status must be draft, open, paused, or closed." });
      return;
    }
    nextLifecycle = requestedLifecycle as "draft" | "open" | "paused" | "closed";
  }

  if (
    nextLifecycle === "open" &&
    ![nextTitle, nextSummary, nextDescription, nextProjectType, nextBudget, nextTimeline].every(Boolean)
  ) {
    res.status(400).json({
      error:
        "Complete title, summary, project requirements, project type, budget, and timeline before publishing.",
    });
    return;
  }
  if (nextTitle.length > 120 || nextSummary.length > 260 || nextDescription.length > 12000) {
    res.status(400).json({ error: "Some opportunity details exceed allowed lengths." });
    return;
  }

  const nextDbStatus = nextLifecycle === "open" ? "open" : "closed";
  const now = new Date().toISOString();

  await getDb()
    .prepare(
      `UPDATE marketplace_listings
       SET title = ?, summary = ?, description = ?, skills_json = ?, project_type = ?, budget = ?,
           timeline = ?, location = ?, status = ?, lifecycle_status = ?, category = ?, budget_type = ?,
           budget_min = ?, budget_max = ?, currency = ?, deadline = ?, experience_level = ?,
           work_mode = ?, scope = ?, deliverables_json = ?, screening_questions_json = ?,
           revision = COALESCE(revision, 1) + 1, updated_at = ?
       WHERE id = ?`
    )
    .run(
      nextTitle,
      nextSummary,
      nextDescription,
      JSON.stringify(nextSkills),
      nextProjectType,
      nextBudget,
      nextTimeline,
      nextLocation,
      nextDbStatus,
      nextLifecycle,
      nextCategory,
      nextBudgetType,
      nextBudgetMin,
      nextBudgetMax,
      nextCurrency,
      nextDeadline,
      nextExperienceLevel,
      nextWorkMode,
      nextScope,
      JSON.stringify(nextDeliverables),
      JSON.stringify(nextScreeningQuestions),
      now,
      row.id
    );

  res.json({ opportunity: await serializeListing((await listingById(row.id))!) });
});

clientRouter.post(
  "/opportunities/:id/attachments",
  upload.array("attachments", 5),
  async (req: Request, res: Response) => {
    const row = await assertOwnedListing(paramStr(req), req.user!.id, res);
    const files = (req.files ?? []) as Express.Multer.File[];
    const cleanupUploads = () =>
      files.forEach((file) => fs.rmSync(file.path, { force: true }));

    if (!row) {
      cleanupUploads();
      return;
    }

    const db = getDb();
    const existingCount = Number(
      (
        (await db
          .prepare("SELECT COUNT(*) AS total FROM marketplace_attachments WHERE listing_id = ?")
          .get<{ total: number }>(row.id))!
      ).total
    );

    if (existingCount + files.length > 5) {
      cleanupUploads();
      res.status(400).json({ error: "Opportunities can have at most 5 attachments." });
      return;
    }
    if (files.length > 0 && (isPostgresAuthoritative() || isCloudSyncEnabled()) && !isSupabaseConfigured()) {
      cleanupUploads();
      res.status(503).json({
        error: "Configure Supabase Storage to upload opportunity attachments.",
      });
      return;
    }

    const now = new Date().toISOString();
    const preparedFiles: Array<{
      file: Express.Multer.File;
      id: string;
      objectPath: string | null;
    }> = [];

    try {
      for (const file of files) {
        const attachmentId = `att_${crypto.randomUUID()}`;
        const objectPath = isSupabaseConfigured()
          ? buildOriginalObjectPath(req.user!.id, row.id, attachmentId, file.originalname)
          : null;
        if (objectPath) {
          await uploadPrivateStorageObject({
            accessToken: req.user!.accessToken,
            bucket: BUCKET_ORIGINALS,
            objectPath,
            buffer: fs.readFileSync(file.path),
            contentType: file.mimetype || "application/octet-stream",
          });
        }
        preparedFiles.push({ file, id: attachmentId, objectPath });
      }
    } catch (err) {
      const uploaded = preparedFiles
        .map((item) => item.objectPath)
        .filter((value): value is string => Boolean(value));
      if (uploaded.length) {
        await deletePrivateStorageObjects({
          accessToken: req.user!.accessToken,
          bucket: BUCKET_ORIGINALS,
          paths: uploaded,
        }).catch(() => undefined);
      }
      cleanupUploads();
      res.status(503).json({
        error:
          err instanceof Error ? err.message : "Could not store opportunity attachments.",
      });
      return;
    }

    const insertFile = db.prepare(
      `INSERT INTO marketplace_attachments
        (id, listing_id, original_name, stored_name, mime_type, file_size, storage_bucket, storage_object_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const item of preparedFiles) {
      const { file } = item;
      await insertFile.run(
        item.id,
        row.id,
        path.basename(file.originalname),
        file.filename,
        file.mimetype,
        file.size,
        item.objectPath ? BUCKET_ORIGINALS : null,
        item.objectPath,
        now
      );
      if (item.objectPath) {
        fs.rmSync(file.path, { force: true });
      }
    }

    res.json({ opportunity: await serializeListing((await listingById(row.id))!) });
  }
);

clientRouter.delete(
  "/opportunities/:id/attachments/:attachmentId",
  async (req: Request, res: Response) => {
    const row = await assertOwnedListing(paramStr(req, "id"), req.user!.id, res);
    if (!row) return;
    const attachmentId = paramStr(req, "attachmentId");
    const db = getDb();
    const att = await db
      .prepare("SELECT * FROM marketplace_attachments WHERE id = ? AND listing_id = ?")
      .get<{
        id: string;
        stored_name: string;
        storage_bucket: string | null;
        storage_object_path: string | null;
      }>(attachmentId, row.id);

    if (!att) {
      res.status(404).json({ error: "Attachment not found." });
      return;
    }

    await db.prepare("DELETE FROM marketplace_attachments WHERE id = ?").run(att.id);
    await deleteMarketplaceRowFromCloud("marketplace_attachments", att.id);

    fs.rmSync(path.join(getMarketplaceUploadDir(), att.stored_name), { force: true });
    if (isSupabaseConfigured() && att.storage_bucket && att.storage_object_path) {
      await deletePrivateStorageObjects({
        useAdmin: true,
        bucket: att.storage_bucket,
        paths: [att.storage_object_path],
      }).catch(() => undefined);
    }

    res.json({ opportunity: await serializeListing((await listingById(row.id))!) });
  }
);

clientRouter.delete("/opportunities/:id", async (req: Request, res: Response) => {
  const row = await assertOwnedListing(paramStr(req), req.user!.id, res);
  if (!row) return;

  const lifecycle = resolveLifecycleStatus(row);
  const db = getDb();
  const appCount = Number(
    (
      (await db
        .prepare("SELECT COUNT(*) AS total FROM marketplace_applications WHERE listing_id = ?")
        .get<{ total: number }>(row.id))!
    ).total
  );

  if (lifecycle !== "draft" || appCount > 0) {
    res.status(409).json({
      error:
        "Only draft opportunities with no applications can be deleted. Close the opportunity instead.",
    });
    return;
  }

  const attachments = await db
    .prepare(
      "SELECT id, stored_name, storage_bucket, storage_object_path FROM marketplace_attachments WHERE listing_id = ?"
    )
    .all<{
      id: string;
      stored_name: string;
      storage_bucket: string | null;
      storage_object_path: string | null;
    }>(row.id);

  await db
    .prepare("DELETE FROM marketplace_listings WHERE id = ? AND owner_id = ?")
    .run(row.id, req.user!.id);
  await deleteMarketplaceRowFromCloud("marketplace_listings", row.id);

  for (const att of attachments) {
    fs.rmSync(path.join(getMarketplaceUploadDir(), att.stored_name), { force: true });
    if (isSupabaseConfigured() && att.storage_bucket && att.storage_object_path) {
      await deletePrivateStorageObjects({
        useAdmin: true,
        bucket: att.storage_bucket,
        paths: [att.storage_object_path],
      }).catch(() => undefined);
    }
  }

  res.json({ deleted: true, id: row.id });
});

// 3. FREELANCER DISCOVERY MARKETPLACE
clientRouter.get("/freelancers", async (req: Request, res: Response) => {
  const db = getDb();
  const clientId = req.user!.id;
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
  const skill = typeof req.query.skill === "string" ? req.query.skill.trim().toLowerCase() : "";
  const specialization =
    typeof req.query.specialization === "string"
      ? req.query.specialization.trim().toLowerCase()
      : "";
  const experience =
    typeof req.query.experience === "string"
      ? req.query.experience.trim().toLowerCase()
      : "";
  const availability =
    typeof req.query.availability === "string"
      ? req.query.availability.trim().toLowerCase()
      : "";
  const location =
    typeof req.query.location === "string" ? req.query.location.trim().toLowerCase() : "";
  const hasSharedProjects = req.query.hasSharedProjects === "true";
  const category = typeof req.query.category === "string" ? req.query.category.trim().toLowerCase() : "";
  const hourlyRateMaxRaw = req.query.hourlyRateMax ? Number(req.query.hourlyRateMax) : null;
  const hourlyRateMax =
    hourlyRateMaxRaw !== null && Number.isFinite(hourlyRateMaxRaw) && hourlyRateMaxRaw > 0
      ? hourlyRateMaxRaw
      : null;
  const includeExamples = req.query.includeExamples === "true";
  const sort = typeof req.query.sort === "string" ? req.query.sort.trim() : "recent";
  const page = Math.max(1, Number(req.query.page || 1) || 1);
  const limit = Math.min(48, Math.max(1, Number(req.query.limit || 12) || 12));

  const rows = (await db
    .prepare(
      isPostgresAuthoritative()
        ? `SELECT mp.*
           FROM marketplace_profiles mp
           JOIN profiles pr ON pr.id::text = mp.user_id
           WHERE pr.account_status = 'active'
             AND pr.role = 'freelancer'
             AND COALESCE(mp.account_role, 'freelancer') = 'freelancer'
             AND mp.allow_client_view_profile = 1
             AND mp.user_id != ?`
        : `SELECT mp.*
           FROM marketplace_profiles mp
           WHERE COALESCE(mp.account_role, 'freelancer') = 'freelancer'
             AND mp.allow_client_view_profile = 1
             AND mp.user_id != ?`
    )
    .all(clientId)) as unknown as MarketplaceProfileRow[];

  const shortlistedRows = await db
    .prepare("SELECT freelancer_id FROM client_shortlisted_freelancers WHERE client_id = ?")
    .all<{ freelancer_id: string }>(clientId);
  const shortlistedSet = new Set(shortlistedRows.map((r) => r.freelancer_id));

  const livePool = await Promise.all(
    rows.map(async (row) => {
      const profile = await profileForClient(row.user_id);
      const existingApp = await db
        .prepare(
          `SELECT a.id FROM marketplace_applications a
           JOIN marketplace_listings l ON l.id = a.listing_id
           WHERE a.applicant_id = ? AND l.owner_id = ?
           ORDER BY a.updated_at DESC LIMIT 1`
        )
        .get<{ id: string }>(row.user_id, clientId);

      return {
        ...profile,
        isDemo: false as const,
        isShortlisted: shortlistedSet.has(row.user_id),
        existingApplicationId: existingApp?.id ?? null,
      };
    })
  );

  const liveCount = livePool.length;

  const filterList = <
    T extends {
      displayName: string;
      headline: string;
      role: string;
      bio: string;
      experience: string;
      availability: string;
      location: string;
      skills: string[];
      categories?: string[];
      hourlyRate?: number | null;
      showBriefReadyProjects: boolean;
      briefReadyProjects: unknown[];
    },
  >(
    list: T[]
  ) =>
    list.filter((item) => {
      if (q) {
        const hay = [
          item.displayName,
          item.headline,
          item.role,
          item.bio,
          item.experience,
          item.location,
          item.skills.join(" "),
          (item.categories ?? []).join(" "),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (skill && !item.skills.some((s) => s.toLowerCase().includes(skill))) {
        return false;
      }
      if (category && !(item.categories ?? []).some((c) => c.toLowerCase().includes(category))) {
        return false;
      }
      if (specialization && !item.role.toLowerCase().includes(specialization)) {
        return false;
      }
      if (experience && !item.experience.toLowerCase().includes(experience)) {
        return false;
      }
      if (availability && !item.availability.toLowerCase().includes(availability)) {
        return false;
      }
      if (location && !item.location.toLowerCase().includes(location)) {
        return false;
      }
      if (hourlyRateMax !== null && (item.hourlyRate == null || item.hourlyRate > hourlyRateMax)) {
        return false;
      }
      if (
        hasSharedProjects &&
        (!item.showBriefReadyProjects || item.briefReadyProjects.length === 0)
      ) {
        return false;
      }
      return true;
    });

  const filteredLive = filterList(livePool).sort((a, b) => {
    if (sort === "name") return a.displayName.localeCompare(b.displayName);
    if (sort === "skills") return b.skills.length - a.skills.length;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const demoMode = getMarketplaceDemoMode();
  const demoThreshold = getMarketplaceDemoThreshold();
  const hasActiveFilters = Boolean(
    q || skill || category || specialization || experience || availability || location || hourlyRateMax !== null || hasSharedProjects
  );
  const shouldIncludeDemo =
    demoMode !== "off" &&
    (demoMode === "showcase" ||
      includeExamples ||
      (demoMode === "auto" &&
        liveCount < demoThreshold &&
        !(liveCount > 0 && hasActiveFilters && filteredLive.length === 0)));

  const filteredDemo = shouldIncludeDemo
    ? filterList(DEMO_FREELANCERS).sort((a, b) => {
        if (sort === "name") return a.displayName.localeCompare(b.displayName);
        if (sort === "skills") return b.skills.length - a.skills.length;
        return a.displayName.localeCompare(b.displayName);
      })
    : [];

  const combinedPool = [...filteredLive, ...filteredDemo];
  const metadataPool = shouldIncludeDemo ? [...livePool, ...DEMO_FREELANCERS] : livePool;

  const specializations = Array.from(
    new Set(metadataPool.map((p) => p.role.trim()).filter(Boolean))
  ).sort();
  const availabilities = Array.from(
    new Set(metadataPool.map((p) => p.availability.trim()).filter(Boolean))
  ).sort();
  const locations = Array.from(
    new Set(metadataPool.map((p) => p.location.trim()).filter(Boolean))
  ).sort();
  const skillsPool = Array.from(
    new Set(metadataPool.flatMap((p) => p.skills.map((s) => s.trim()).filter(Boolean)))
  ).sort();

  const total = combinedPool.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  res.json({
    freelancers: combinedPool.slice(offset, offset + limit),
    total,
    liveCount,
    demoCount: filteredDemo.length,
    demoMode,
    demoThreshold,
    page: safePage,
    limit,
    totalPages,
    filterOptions: {
      specializations,
      skills: skillsPool,
      availabilities,
      locations,
    },
  });
});

clientRouter.get("/freelancers/:id", async (req: Request, res: Response) => {
  const freelancerId = paramStr(req);
  const clientId = req.user!.id;
  if (isDemoId(freelancerId)) {
    if (getMarketplaceDemoMode() === "off") {
      res.status(404).json({ error: "Freelancer profile not found." });
      return;
    }
    const demo = DEMO_FREELANCERS.find((f) => f.userId === freelancerId);
    if (!demo) {
      res.status(404).json({ error: "Freelancer profile not found." });
      return;
    }
    res.json({
      profile: demo,
      isShortlisted: false,
      shortlistNote: "",
      existingApplications: [],
      invitations: [],
    });
    return;
  }
  if (freelancerId === clientId) {
    res.status(404).json({ error: "Freelancer profile not found." });
    return;
  }

  const discoverable = await isDiscoverableFreelancer(freelancerId);
  const applicantToClient = await hasAppliedToClient(freelancerId, clientId);
  if (!discoverable && !applicantToClient) {
    res.status(404).json({ error: "Freelancer profile not found or not shared." });
    return;
  }

  const db = getDb();
  const profile = await profileForClient(freelancerId);
  const shortlistRow = await db
    .prepare(
      "SELECT id, note FROM client_shortlisted_freelancers WHERE client_id = ? AND freelancer_id = ?"
    )
    .get<{ id: string; note: string }>(clientId, freelancerId);

  const existingApplications = (await db
    .prepare(
      `SELECT a.id, a.listing_id, l.title AS listing_title, a.status, a.created_at
       FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id
       WHERE a.applicant_id = ? AND l.owner_id = ?
       ORDER BY a.created_at DESC`
    )
    .all(freelancerId, clientId)) as Array<{
    id: string;
    listing_id: string;
    listing_title: string;
    status: string;
    created_at: string;
  }>;

  const invitations = (await db
    .prepare(
      `SELECT oi.*, l.title AS listing_title
       FROM opportunity_invitations oi
       JOIN marketplace_listings l ON l.id = oi.listing_id
       WHERE oi.client_id = ? AND oi.freelancer_id = ?
       ORDER BY oi.created_at DESC`
    )
    .all(clientId, freelancerId)) as Array<{
    id: string;
    listing_id: string;
    listing_title: string;
    message: string;
    status: string;
    created_at: string;
  }>;

  res.json({
    profile,
    isShortlisted: Boolean(shortlistRow),
    shortlistNote: shortlistRow?.note ?? "",
    existingApplications: existingApplications.map((a) => ({
      id: a.id,
      listingId: a.listing_id,
      listingTitle: a.listing_title,
      status: a.status,
      createdAt: a.created_at,
    })),
    invitations: invitations.map((inv) => ({
      id: inv.id,
      listingId: inv.listing_id,
      listingTitle: inv.listing_title,
      message: inv.message,
      status: inv.status,
      createdAt: inv.created_at,
    })),
  });
});

clientRouter.post("/freelancers/:id/invite", async (req: Request, res: Response) => {
  const freelancerId = paramStr(req);
  if (isDemoId(freelancerId)) {
    res.status(400).json({
      error:
        "This is a demo freelancer profile. You can explore its details, but invitations are available only for live freelancer accounts.",
    });
    return;
  }
  const clientId = req.user!.id;
  const listingId = typeof req.body?.listingId === "string" ? req.body.listingId.trim() : "";
  const message = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 1500) : "";

  if (!listingId) {
    res.status(400).json({ error: "Select an open opportunity to invite this freelancer." });
    return;
  }

  const listing = await assertOwnedListing(listingId, clientId, res);
  if (!listing) return;

  if (listing.status !== "open" || resolveLifecycleStatus(listing) !== "open") {
    res.status(400).json({ error: "You can only invite freelancers to open opportunities." });
    return;
  }

  if (freelancerId === clientId || !(await isDiscoverableFreelancer(freelancerId))) {
    res.status(404).json({ error: "Freelancer profile not found or not available for discovery." });
    return;
  }

  const db = getDb();
  const alreadyApplied = await db
    .prepare("SELECT id FROM marketplace_applications WHERE listing_id = ? AND applicant_id = ?")
    .get(listingId, freelancerId);
  if (alreadyApplied) {
    res.status(409).json({ error: "This freelancer has already applied to that opportunity." });
    return;
  }

  const id = `inv_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  try {
    await db
      .prepare(
        `INSERT INTO opportunity_invitations (id, listing_id, client_id, freelancer_id, message, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'sent', ?)`
      )
      .run(id, listingId, clientId, freelancerId, message, now);
  } catch {
    res.status(409).json({ error: "You already invited this freelancer to that opportunity." });
    return;
  }

  res.status(201).json({
    invitation: {
      id,
      listingId,
      listingTitle: listing.title,
      clientId,
      freelancerId,
      message,
      status: "sent",
      createdAt: now,
    },
  });
});

// 4. SHORTLISTED FREELANCERS
clientRouter.get("/shortlisted", async (req: Request, res: Response) => {
  const db = getDb();
  const clientId = req.user!.id;
  const rows = (await db
    .prepare(
      `SELECT s.*, ml.title AS listing_title
       FROM client_shortlisted_freelancers s
       LEFT JOIN marketplace_listings ml ON ml.id = s.listing_id
       WHERE s.client_id = ?
       ORDER BY s.created_at DESC`
    )
    .all(clientId)) as Array<{
    id: string;
    client_id: string;
    freelancer_id: string;
    listing_id: string | null;
    listing_title: string | null;
    application_id: string | null;
    note: string;
    created_at: string;
  }>;

  const items = await Promise.all(
    rows.map(async (row) => {
      const existingApp = row.application_id
        ? await db
            .prepare("SELECT id, status FROM marketplace_applications WHERE id = ?")
            .get<{ id: string; status: string }>(row.application_id)
        : await db
            .prepare(
              `SELECT a.id, a.status FROM marketplace_applications a
               JOIN marketplace_listings l ON l.id = a.listing_id
               WHERE a.applicant_id = ? AND l.owner_id = ?
               ORDER BY a.updated_at DESC LIMIT 1`
            )
            .get<{ id: string; status: string }>(row.freelancer_id, clientId);

      return {
        id: row.id,
        freelancerId: row.freelancer_id,
        listingId: row.listing_id,
        listingTitle: row.listing_title,
        applicationId: existingApp?.id ?? null,
        applicationStatus: existingApp?.status ?? null,
        note: row.note,
        createdAt: row.created_at,
        profile: await profileForClient(row.freelancer_id),
      };
    })
  );

  res.json({ shortlisted: items });
});

clientRouter.post("/shortlisted", async (req: Request, res: Response) => {
  const clientId = req.user!.id;
  const freelancerId =
    typeof req.body?.freelancerId === "string" ? req.body.freelancerId.trim() : "";
  const listingId =
    typeof req.body?.listingId === "string" && req.body.listingId.trim()
      ? req.body.listingId.trim()
      : null;
  const applicationId =
    typeof req.body?.applicationId === "string" && req.body.applicationId.trim()
      ? req.body.applicationId.trim()
      : null;
  const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 500) : "";

  if (!freelancerId || freelancerId === clientId) {
    res.status(400).json({ error: "Valid freelancerId is required." });
    return;
  }
  if (isDemoId(freelancerId)) {
    res.status(400).json({
      error:
        "This is a demo freelancer profile. You can explore its details, but shortlisting is available only for live freelancer accounts.",
    });
    return;
  }

  const canSee =
    (await isDiscoverableFreelancer(freelancerId)) ||
    (await hasAppliedToClient(freelancerId, clientId));
  if (!canSee) {
    res.status(404).json({ error: "Freelancer not found or not accessible." });
    return;
  }

  const db = getDb();
  if (listingId) {
    const owned = await assertOwnedListing(listingId, clientId, res);
    if (!owned) return;
  }
  if (applicationId) {
    const appRow = await db
      .prepare(
        `SELECT a.id FROM marketplace_applications a
         JOIN marketplace_listings l ON l.id = a.listing_id
         WHERE a.id = ? AND a.applicant_id = ? AND l.owner_id = ?`
      )
      .get(applicationId, freelancerId, clientId);
    if (!appRow) {
      res.status(404).json({ error: "Referenced application not found." });
      return;
    }
  }

  const id = `sh_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO client_shortlisted_freelancers (id, client_id, freelancer_id, listing_id, application_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(client_id, freelancer_id) DO UPDATE SET
         listing_id = COALESCE(excluded.listing_id, client_shortlisted_freelancers.listing_id),
         application_id = COALESCE(excluded.application_id, client_shortlisted_freelancers.application_id),
         note = CASE WHEN excluded.note <> '' THEN excluded.note ELSE client_shortlisted_freelancers.note END`
    )
    .run(id, clientId, freelancerId, listingId, applicationId, note, now);

  if (applicationId) {
    await db
      .prepare(
        "UPDATE marketplace_applications SET is_shortlisted = 1, shortlisted_at = ? WHERE id = ?"
      )
      .run(now, applicationId);
  }

  res.status(201).json({ shortlisted: true, freelancerId });
});

clientRouter.delete("/shortlisted/:freelancerId", async (req: Request, res: Response) => {
  const clientId = req.user!.id;
  const freelancerId = paramStr(req, "freelancerId");
  const db = getDb();

  await db
    .prepare(
      "DELETE FROM client_shortlisted_freelancers WHERE client_id = ? AND freelancer_id = ?"
    )
    .run(clientId, freelancerId);

  await db
    .prepare(
      `UPDATE marketplace_applications
       SET is_shortlisted = 0, shortlisted_at = NULL
       WHERE applicant_id = ?
         AND listing_id IN (SELECT id FROM marketplace_listings WHERE owner_id = ?)`
    )
    .run(freelancerId, clientId);

  await deleteShortlistFromCloud(clientId, freelancerId);
  res.json({ removed: true, freelancerId });
});

// 5. APPLICATIONS REVIEW & EVALUATION
clientRouter.get("/applications", async (req: Request, res: Response) => {
  const db = getDb();
  const clientId = req.user!.id;
  const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "all";
  const listingId = typeof req.query.listingId === "string" ? req.query.listingId.trim() : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
  const sort = typeof req.query.sort === "string" ? req.query.sort.trim() : "newest";

  const rows = (await db
    .prepare(
      `SELECT a.*, l.title AS listing_title, l.skills_json AS listing_skills_json,
              COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE l.owner_id = ?`
    )
    .all(clientId)) as unknown as Array<
    ApplicationRow & { listing_title: string; listing_skills_json: string }
  >;

  const counts = {
    all: rows.length,
    pending: rows.filter((a) => a.status === "submitted").length,
    shortlisted: rows.filter((a) => Boolean(a.is_shortlisted)).length,
    changes_requested: rows.filter((a) => a.status === "changes_requested").length,
    accepted: rows.filter((a) => a.status === "accepted").length,
    declined: rows.filter((a) => a.status === "declined").length,
  };

  let items = await Promise.all(
    rows.map(async (row) => {
      const profile = await profileForClient(row.applicant_id);
      const reqSkills = new Set(parseJson<string[]>(row.listing_skills_json, []).map((s) => s.toLowerCase()));
      const matchedSkills = profile.skills.filter((s) => reqSkills.has(s.toLowerCase()));
      const linkedProject = await db
        .prepare("SELECT id FROM client_projects WHERE application_id = ?")
        .get<{ id: string }>(row.id);
      return {
        ...serializeApplication(row),
        listingTitle: row.listing_title,
        profile,
        matchedSkills,
        linkedProjectId: linkedProject?.id ?? null,
        unreadCount: await countUnreadForApplication(row.id, row.applicant_id, row.client_last_read_at),
      };
    })
  );

  if (listingId) {
    items = items.filter((item) => item.listingId === listingId);
  }
  if (statusFilter === "pending") {
    items = items.filter((item) => item.status === "submitted");
  } else if (statusFilter === "shortlisted") {
    items = items.filter((item) => item.isShortlisted);
  } else if (
    ["submitted", "changes_requested", "accepted", "declined"].includes(statusFilter)
  ) {
    items = items.filter((item) => item.status === statusFilter);
  }
  if (q) {
    items = items.filter((item) => {
      const hay = [
        item.profile.displayName,
        item.profile.headline,
        item.listingTitle,
        item.proposal,
        item.profile.skills.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  items.sort((a, b) =>
    sort === "oldest"
      ? a.createdAt.localeCompare(b.createdAt)
      : b.updatedAt.localeCompare(a.updatedAt)
  );

  res.json({ applications: items, counts });
});

clientRouter.get("/applications/:id", async (req: Request, res: Response) => {
  const db = getDb();
  const appId = paramStr(req);
  const row = await db
    .prepare(
      `SELECT a.*, l.owner_id, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE a.id = ?`
    )
    .get<ApplicationRow & { owner_id: string }>(appId);

  if (!row) {
    res.status(404).json({ error: "Application not found." });
    return;
  }
  if (row.owner_id !== req.user!.id) {
    res.status(403).json({ error: "Forbidden: only the opportunity owner can review this application." });
    return;
  }

  const listing = (await listingById(row.listing_id))!;
  const serializedListing = await serializeListing(listing);
  const profile = await profileForClient(row.applicant_id);
  const reqSkills = new Set(serializedListing.skills.map((s) => s.toLowerCase()));
  const matchedSkills = profile.skills.filter((s) => reqSkills.has(s.toLowerCase()));

  const messages = await db
    .prepare(
      `SELECT m.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_messages m
       LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
       WHERE m.application_id = ?
       ORDER BY m.created_at ASC`
    )
    .all<{
      id: string;
      application_id: string;
      sender_id: string;
      body: string;
      created_at: string;
      display_name: string;
    }>(row.id);

  const linkedProjectRow = await db
    .prepare("SELECT * FROM client_projects WHERE application_id = ?")
    .get<ClientProjectRow>(row.id);

  res.json({
    application: serializeApplication(row),
    listing: serializedListing,
    profile,
    matchedSkills,
    messages: messages.map((m) => ({
      id: m.id,
      applicationId: m.application_id,
      senderId: m.sender_id,
      senderName: m.display_name,
      body: m.body,
      createdAt: m.created_at,
    })),
    linkedProject: linkedProjectRow ? await serializeClientProject(linkedProjectRow) : null,
  });
});

clientRouter.patch("/applications/:id", async (req: Request, res: Response) => {
  const db = getDb();
  const appId = paramStr(req);
  const clientId = req.user!.id;
  const row = await db
    .prepare(
      `SELECT a.*, l.owner_id, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE a.id = ?`
    )
    .get<ApplicationRow & { owner_id: string }>(appId);

  if (!row) {
    res.status(404).json({ error: "Application not found." });
    return;
  }
  if (row.owner_id !== clientId) {
    res.status(403).json({ error: "Forbidden: only the opportunity owner can review this application." });
    return;
  }

  const now = new Date().toISOString();
  const { status, isShortlisted, feedback, createProject } = req.body ?? {};
  const cleanFeedback = typeof feedback === "string" ? feedback.trim().slice(0, 2000) : undefined;

  if (typeof isShortlisted === "boolean") {
    if (isShortlisted && row.status === "declined") {
      res.status(400).json({ error: "Declined applications cannot be shortlisted." });
      return;
    }
    await db
      .prepare(
        "UPDATE marketplace_applications SET is_shortlisted = ?, shortlisted_at = ?, updated_at = ? WHERE id = ?"
      )
      .run(isShortlisted ? 1 : 0, isShortlisted ? now : null, now, row.id);

    if (isShortlisted) {
      await db
        .prepare(
          `INSERT INTO client_shortlisted_freelancers (id, client_id, freelancer_id, listing_id, application_id, note, created_at)
           VALUES (?, ?, ?, ?, ?, '', ?)
           ON CONFLICT(client_id, freelancer_id) DO UPDATE SET
             listing_id = excluded.listing_id,
             application_id = excluded.application_id`
        )
        .run(`sh_${crypto.randomUUID()}`, clientId, row.applicant_id, row.listing_id, row.id, now);
    } else {
      await db
        .prepare(
          "DELETE FROM client_shortlisted_freelancers WHERE client_id = ? AND freelancer_id = ?"
        )
        .run(clientId, row.applicant_id);
    }
  }

  let createdOrLinkedProject: Awaited<ReturnType<typeof serializeClientProject>> | null = null;

  if (status !== undefined) {
    if (typeof status !== "string" || !["changes_requested", "accepted", "declined"].includes(status)) {
      res.status(400).json({ error: "Choose changes_requested, accepted, or declined." });
      return;
    }
    if (row.status === "declined") {
      res.status(400).json({ error: "A declined application cannot transition to another status." });
      return;
    }
    if (row.status === "accepted" && status !== "accepted") {
      res.status(400).json({ error: "An accepted application cannot be reverted." });
      return;
    }

    const nextHistory = appendStatusHistory(row.status_history_json, {
      status,
      changedBy: clientId,
      changedAt: now,
      note: cleanFeedback,
    });

    await db
      .prepare(
        `UPDATE marketplace_applications
         SET status = ?,
             client_feedback = COALESCE(?, client_feedback),
             status_history_json = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(status, cleanFeedback ?? null, nextHistory, now, row.id);

    if (status === "accepted" && createProject !== false) {
      const existingProject = await db
        .prepare("SELECT * FROM client_projects WHERE application_id = ?")
        .get<ClientProjectRow>(row.id);
      if (existingProject) {
        createdOrLinkedProject = await serializeClientProject(existingProject);
      } else {
        const listing = (await listingById(row.listing_id))!;
        const projId = `cprj_${crypto.randomUUID()}`;
        await db
          .prepare(
            `INSERT INTO client_projects
              (id, client_id, freelancer_id, listing_id, application_id, title, summary, requirements, status, expected_deadline, budget, timeline, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_start', ?, ?, ?, ?, ?)`
          )
          .run(
            projId,
            clientId,
            row.applicant_id,
            listing.id,
            row.id,
            listing.title,
            listing.summary,
            listing.description,
            listing.deadline ?? null,
            listing.budget,
            listing.timeline,
            now,
            now
          );
        await logProjectActivity({
          projectId: projId,
          actorId: clientId,
          actorName: req.user!.displayName,
          eventType: "created",
          title: "Project created from accepted application",
          body: `Accepted application from ${row.display_name || "freelancer"} for "${listing.title}".`,
          createdAt: now,
        });
        const created = (await db
          .prepare("SELECT * FROM client_projects WHERE id = ?")
          .get(projId)) as unknown as ClientProjectRow;
        createdOrLinkedProject = await serializeClientProject(created);
      }
    }

    if (isPostgresAuthoritative()) {
      try {
        const { conversationId } = await resolveConversation({
          actorId: clientId,
          contextType: "application",
          applicationId: row.id,
        });
        if (createdOrLinkedProject) {
          await db
            .prepare(
              `UPDATE conversations
               SET context_type = 'client_project', client_project_id = ?, updated_at = NOW()
               WHERE id = ?`
            )
            .run(createdOrLinkedProject.id, conversationId);
        }
        const label =
          status === "accepted"
            ? "accepted the application and created a project"
            : status === "declined"
              ? "declined the application"
              : "requested changes to the proposal";
        await postSystemEventMessage({
          conversationId,
          actorId: clientId,
          body: `${req.user!.displayName || "Client"} ${label}.`,
          metadata: {
            event: "application_status_changed",
            application_id: row.id,
            status,
            client_project_id: createdOrLinkedProject?.id ?? null,
          },
          clientMessageId: `sys_app_status_${row.id}_${status}`,
        });
      } catch {
        // Non-fatal system event hook
      }
    }
  } else if (cleanFeedback !== undefined) {
    await db
      .prepare(
        "UPDATE marketplace_applications SET client_feedback = ?, updated_at = ? WHERE id = ?"
      )
      .run(cleanFeedback, now, row.id);
  }

  const updated = (await db
    .prepare(
      `SELECT a.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE a.id = ?`
    )
    .get(row.id)) as unknown as ApplicationRow;

  const existingProject =
    createdOrLinkedProject ??
    (await (async () => {
      const proj = await db
        .prepare("SELECT * FROM client_projects WHERE application_id = ?")
        .get<ClientProjectRow>(row.id);
      return proj ? serializeClientProject(proj) : null;
    })());

  res.json({
    application: serializeApplication(updated),
    project: existingProject,
  });
});

// 6. CLIENT PROJECTS
clientRouter.get("/projects", async (req: Request, res: Response) => {
  const db = getDb();
  const clientId = req.user!.id;
  const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "all";
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

  const rows = (await db
    .prepare("SELECT * FROM client_projects WHERE client_id = ? ORDER BY updated_at DESC")
    .all(clientId)) as unknown as ClientProjectRow[];

  const counts = {
    all: rows.length,
    pending_start: rows.filter((r) => r.status === "pending_start").length,
    active: rows.filter((r) => r.status === "active").length,
    on_hold: rows.filter((r) => r.status === "on_hold").length,
    completed: rows.filter((r) => r.status === "completed").length,
    cancelled: rows.filter((r) => r.status === "cancelled").length,
  };

  let items = await Promise.all(rows.map(serializeClientProject));
  if (statusFilter !== "all" && VALID_PROJECT_STATUSES.has(statusFilter)) {
    items = items.filter((item) => item.status === statusFilter);
  }
  if (q) {
    items = items.filter((item) =>
      [item.title, item.summary, item.freelancerName ?? "", item.listingTitle ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }

  res.json({ projects: items, counts });
});

clientRouter.post("/projects", async (req: Request, res: Response) => {
  const clientId = req.user!.id;
  const body = req.body ?? {};
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 140) {
    res.status(400).json({ error: "Project title is required (max 140 characters)." });
    return;
  }

  const summary = typeof body.summary === "string" ? body.summary.trim().slice(0, 400) : "";
  const requirements =
    typeof body.requirements === "string" ? body.requirements.trim().slice(0, 12000) : "";
  const status =
    typeof body.status === "string" && VALID_PROJECT_STATUSES.has(body.status)
      ? (body.status as ClientProjectRow["status"])
      : "pending_start";
  const startDate =
    typeof body.startDate === "string" && body.startDate.trim()
      ? body.startDate.trim().slice(0, 40)
      : null;
  const expectedDeadline =
    typeof body.expectedDeadline === "string" && body.expectedDeadline.trim()
      ? body.expectedDeadline.trim().slice(0, 40)
      : null;
  const budget = typeof body.budget === "string" ? body.budget.trim().slice(0, 120) : "";
  const timeline = typeof body.timeline === "string" ? body.timeline.trim().slice(0, 120) : "";
  const listingId =
    typeof body.listingId === "string" && body.listingId.trim()
      ? body.listingId.trim()
      : null;
  const applicationId =
    typeof body.applicationId === "string" && body.applicationId.trim()
      ? body.applicationId.trim()
      : null;
  let freelancerId =
    typeof body.freelancerId === "string" && body.freelancerId.trim()
      ? body.freelancerId.trim()
      : null;

  const db = getDb();
  if (listingId) {
    const owned = await assertOwnedListing(listingId, clientId, res);
    if (!owned) return;
  }
  if (applicationId) {
    const appRow = await db
      .prepare(
        `SELECT a.*, l.owner_id FROM marketplace_applications a
         JOIN marketplace_listings l ON l.id = a.listing_id WHERE a.id = ?`
      )
      .get<ApplicationRow & { owner_id: string }>(applicationId);
    if (!appRow || appRow.owner_id !== clientId) {
      res.status(404).json({ error: "Referenced application not found." });
      return;
    }
    freelancerId = freelancerId || appRow.applicant_id;
  }
  if (freelancerId) {
    const canAssign =
      (await isDiscoverableFreelancer(freelancerId)) ||
      (await hasAppliedToClient(freelancerId, clientId));
    if (!canAssign || freelancerId === clientId) {
      res.status(400).json({ error: "Selected freelancer cannot be assigned to this project." });
      return;
    }
  }

  const id = `cprj_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  try {
    await db
      .prepare(
        `INSERT INTO client_projects
          (id, client_id, freelancer_id, listing_id, application_id, title, summary, requirements, status, start_date, expected_deadline, budget, timeline, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        clientId,
        freelancerId,
        listingId,
        applicationId,
        title,
        summary,
        requirements,
        status,
        startDate,
        expectedDeadline,
        budget,
        timeline,
        now,
        now
      );
  } catch {
    res.status(409).json({ error: "A project already exists for this application." });
    return;
  }

  await logProjectActivity({
    projectId: id,
    actorId: clientId,
    actorName: req.user!.displayName,
    eventType: "created",
    title: "Project created",
    body: summary || `Created project "${title}".`,
    createdAt: now,
  });

  const created = (await db
    .prepare("SELECT * FROM client_projects WHERE id = ?")
    .get(id)) as unknown as ClientProjectRow;
  res.status(201).json({ project: await serializeClientProject(created) });
});

clientRouter.get("/projects/:id", async (req: Request, res: Response) => {
  const row = await assertOwnedProject(paramStr(req), req.user!.id, res);
  if (!row) return;

  const db = getDb();
  const freelancerProfile = row.freelancer_id ? await profileForClient(row.freelancer_id) : null;
  const listingRow = row.listing_id ? await listingById(row.listing_id) : undefined;
  const listing = listingRow ? await serializeListing(listingRow) : null;
  const applicationRow = row.application_id
    ? await db
        .prepare(
          `SELECT a.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
           FROM marketplace_applications a
           LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
           WHERE a.id = ?`
        )
        .get<ApplicationRow>(row.application_id)
    : undefined;
  const activity = await db
    .prepare(
      "SELECT * FROM client_project_activity WHERE client_project_id = ? ORDER BY created_at DESC"
    )
    .all<{
      id: string;
      client_project_id: string;
      actor_id: string;
      actor_name: string;
      actor_role: string;
      event_type: string;
      title: string;
      body: string;
      created_at: string;
    }>(row.id);

  res.json({
    project: await serializeClientProject(row),
    freelancerProfile,
    listing,
    application: applicationRow ? serializeApplication(applicationRow) : null,
    attachments: listing?.attachments ?? [],
    activity: activity.map((item) => ({
      id: item.id,
      clientProjectId: item.client_project_id,
      actorId: item.actor_id,
      actorName: item.actor_name,
      actorRole: item.actor_role,
      eventType: item.event_type,
      title: item.title,
      body: item.body,
      createdAt: item.created_at,
    })),
  });
});

clientRouter.patch("/projects/:id", async (req: Request, res: Response) => {
  const row = await assertOwnedProject(paramStr(req), req.user!.id, res);
  if (!row) return;

  const body = req.body ?? {};
  const nextTitle =
    typeof body.title === "string" && body.title.trim()
      ? body.title.trim().slice(0, 140)
      : row.title;
  const nextSummary =
    body.summary !== undefined
      ? typeof body.summary === "string"
        ? body.summary.trim().slice(0, 400)
        : ""
      : row.summary;
  const nextRequirements =
    body.requirements !== undefined
      ? typeof body.requirements === "string"
        ? body.requirements.trim().slice(0, 12000)
        : ""
      : row.requirements;
  const nextStartDate =
    body.startDate !== undefined
      ? typeof body.startDate === "string" && body.startDate.trim()
        ? body.startDate.trim().slice(0, 40)
        : null
      : row.start_date;
  const nextExpectedDeadline =
    body.expectedDeadline !== undefined
      ? typeof body.expectedDeadline === "string" && body.expectedDeadline.trim()
        ? body.expectedDeadline.trim().slice(0, 40)
        : null
      : row.expected_deadline;
  const nextBudget =
    body.budget !== undefined
      ? typeof body.budget === "string"
        ? body.budget.trim().slice(0, 120)
        : ""
      : row.budget;
  const nextTimeline =
    body.timeline !== undefined
      ? typeof body.timeline === "string"
        ? body.timeline.trim().slice(0, 120)
        : ""
      : row.timeline;

  let nextStatus = row.status;
  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !VALID_PROJECT_STATUSES.has(body.status)) {
      res.status(400).json({ error: "Invalid project status." });
      return;
    }
    nextStatus = body.status as ClientProjectRow["status"];
  }

  const now = new Date().toISOString();
  const db = getDb();
  await db
    .prepare(
      `UPDATE client_projects
       SET title = ?, summary = ?, requirements = ?, status = ?, start_date = ?, expected_deadline = ?, budget = ?, timeline = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(
      nextTitle,
      nextSummary,
      nextRequirements,
      nextStatus,
      nextStartDate,
      nextExpectedDeadline,
      nextBudget,
      nextTimeline,
      now,
      row.id
    );

  if (nextStatus !== row.status) {
    await logProjectActivity({
      projectId: row.id,
      actorId: req.user!.id,
      actorName: req.user!.displayName,
      eventType: "status_change",
      title: `Status changed to ${nextStatus.replace(/_/g, " ")}`,
      body:
        typeof body.statusNote === "string" && body.statusNote.trim()
          ? body.statusNote.trim().slice(0, 1000)
          : `Moved from ${row.status.replace(/_/g, " ")} to ${nextStatus.replace(/_/g, " ")}.`,
      createdAt: now,
    });
  } else {
    await logProjectActivity({
      projectId: row.id,
      actorId: req.user!.id,
      actorName: req.user!.displayName,
      eventType: "updated",
      title: "Project details updated",
      body: "Updated project scope, timeline, or schedule details.",
      createdAt: now,
    });
  }

  const updated = (await db
    .prepare("SELECT * FROM client_projects WHERE id = ?")
    .get(row.id)) as unknown as ClientProjectRow;
  res.json({ project: await serializeClientProject(updated) });
});

clientRouter.post("/projects/:id/activity", async (req: Request, res: Response) => {
  const row = await assertOwnedProject(paramStr(req), req.user!.id, res);
  if (!row) return;

  const title =
    typeof req.body?.title === "string" && req.body.title.trim()
      ? req.body.title.trim().slice(0, 120)
      : "Client update";
  const body =
    typeof req.body?.body === "string" ? req.body.body.trim().slice(0, 2000) : "";
  if (!body) {
    res.status(400).json({ error: "Activity update text is required." });
    return;
  }

  const now = new Date().toISOString();
  const id = await logProjectActivity({
    projectId: row.id,
    actorId: req.user!.id,
    actorName: req.user!.displayName,
    actorRole: "client",
    eventType: "note",
    title,
    body,
    createdAt: now,
  });
  await getDb().prepare("UPDATE client_projects SET updated_at = ? WHERE id = ?").run(now, row.id);

  res.status(201).json({
    activityItem: {
      id,
      clientProjectId: row.id,
      actorId: req.user!.id,
      actorName: req.user!.displayName,
      actorRole: "client",
      eventType: "note",
      title,
      body,
      createdAt: now,
    },
  });
});

// 7. CLIENT CONVERSATIONS
clientRouter.get("/conversations", async (req: Request, res: Response) => {
  const db = getDb();
  const clientId = req.user!.id;
  if (isPostgresAuthoritative()) {
    const unified = await listConversations({ userId: clientId, filter: "all", limit: 100 });
    res.json({
      conversations: unified.map((c) => ({
        conversationId: c.id,
        applicationId: c.applicationId ?? c.id,
        listingId: c.listingId,
        listingTitle: c.title,
        freelancerId: c.otherParticipant.userId,
        freelancerName: c.otherParticipant.displayName,
        applicationStatus: c.applicationStatus ?? "active",
        isShortlisted: false,
        lastMessage: c.lastMessagePreview,
        lastMessageAt: c.lastMessageAt ?? c.updatedAt,
        lastSenderId: c.lastSenderId,
        messageCount: c.revision,
        unreadCount: c.unreadCount,
        contextType: c.contextType,
        clientProjectId: c.clientProjectId,
      })),
    });
    return;
  }
  const rows = (await db
    .prepare(
      `SELECT a.*, l.title AS listing_title,
              COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE l.owner_id = ?`
    )
    .all(clientId)) as unknown as Array<ApplicationRow & { listing_title: string }>;

  const conversations = await Promise.all(
    rows.map(async (app) => {
      const lastMsg = await db
        .prepare(
          `SELECT body, created_at, sender_id
           FROM marketplace_messages
           WHERE application_id = ?
           ORDER BY created_at DESC LIMIT 1`
        )
        .get<{ body: string; created_at: string; sender_id: string }>(app.id);
      const msgCount = Number(
        (
          (await db
            .prepare("SELECT COUNT(*) AS total FROM marketplace_messages WHERE application_id = ?")
            .get<{ total: number }>(app.id))!
        ).total
      );
      return {
        applicationId: app.id,
        listingId: app.listing_id,
        listingTitle: app.listing_title,
        freelancerId: app.applicant_id,
        freelancerName: app.display_name || "BriefReady member",
        applicationStatus: app.status,
        isShortlisted: Boolean(app.is_shortlisted),
        lastMessage: lastMsg?.body ?? null,
        lastMessageAt: lastMsg?.created_at ?? app.updated_at,
        lastSenderId: lastMsg?.sender_id ?? null,
        messageCount: msgCount,
        unreadCount: await countUnreadForApplication(app.id, app.applicant_id, app.client_last_read_at),
      };
    })
  );

  conversations.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  res.json({ conversations });
});

clientRouter.get("/conversations/:applicationId/messages", async (req: Request, res: Response) => {
  const db = getDb();
  const applicationId = paramStr(req, "applicationId");
  const app = await db
    .prepare(
      `SELECT a.*, l.owner_id, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE a.id = ?`
    )
    .get<ApplicationRow & { owner_id: string }>(applicationId);

  if (!app || app.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Conversation not found." });
    return;
  }

  if (isPostgresAuthoritative()) {
    const { conversationId } = await resolveConversation({
      actorId: req.user!.id,
      contextType: "application",
      applicationId: app.id,
    });
    const { messages } = await getConversationMessages({
      conversationId,
      userId: req.user!.id,
      limit: 100,
    });
    await markRead({ conversationId, userId: req.user!.id });
    const linkedProject = await db
      .prepare("SELECT id FROM client_projects WHERE application_id = ?")
      .get<{ id: string }>(app.id);
    res.json({
      conversationId,
      application: serializeApplication(app),
      listing: await serializeListing((await listingById(app.listing_id))!),
      profile: await profileForClient(app.applicant_id),
      linkedProjectId: linkedProject?.id ?? null,
      messages: messages.map((m) => ({
        id: m.id,
        applicationId: app.id,
        senderId: m.senderId,
        senderName: m.senderName,
        body: m.isDeleted ? "" : m.body,
        createdAt: m.createdAt,
      })),
    });
    return;
  }

  const now = new Date().toISOString();
  await db
    .prepare("UPDATE marketplace_applications SET client_last_read_at = ? WHERE id = ?")
    .run(now, app.id);

  const messages = await db
    .prepare(
      `SELECT m.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_messages m
       LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
       WHERE m.application_id = ?
       ORDER BY m.created_at ASC`
    )
    .all<{
      id: string;
      application_id: string;
      sender_id: string;
      body: string;
      created_at: string;
      display_name: string;
    }>(app.id);

  const linkedProject = await db
    .prepare("SELECT id FROM client_projects WHERE application_id = ?")
    .get<{ id: string }>(app.id);

  res.json({
    application: serializeApplication(app),
    listing: await serializeListing((await listingById(app.listing_id))!),
    profile: await profileForClient(app.applicant_id),
    linkedProjectId: linkedProject?.id ?? null,
    messages: messages.map((m) => ({
      id: m.id,
      applicationId: m.application_id,
      senderId: m.sender_id,
      senderName: m.display_name,
      body: m.body,
      createdAt: m.created_at,
    })),
  });
});

clientRouter.post("/conversations/:applicationId/messages", async (req: Request, res: Response) => {
  const db = getDb();
  const applicationId = paramStr(req, "applicationId");
  const app = await db
    .prepare(
      `SELECT a.*, l.owner_id FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id
       WHERE a.id = ?`
    )
    .get<ApplicationRow & { owner_id: string }>(applicationId);

  if (!app || app.owner_id !== req.user!.id) {
    res.status(404).json({ error: "Conversation not found." });
    return;
  }

  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body || body.length > 5000) {
    res.status(400).json({ error: "Messages must be between 1 and 5,000 characters." });
    return;
  }

  if (isPostgresAuthoritative()) {
    const { conversationId } = await resolveConversation({
      actorId: req.user!.id,
      contextType: "application",
      applicationId: app.id,
    });
    const { message } = await sendMessage({
      conversationId,
      senderId: req.user!.id,
      clientMessageId:
        typeof req.body?.clientMessageId === "string" ? req.body.clientMessageId : null,
      body,
    });
    res.status(201).json({
      message: {
        id: message.id,
        applicationId: app.id,
        senderId: message.senderId,
        senderName: message.senderName,
        body: message.body,
        createdAt: message.createdAt,
      },
    });
    return;
  }

  const id = `msg_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  await db
    .prepare(
      "INSERT INTO marketplace_messages (id, application_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)"
    )
    .run(id, app.id, req.user!.id, body, createdAt);
  await db
    .prepare("UPDATE marketplace_applications SET client_last_read_at = ? WHERE id = ?")
    .run(createdAt, app.id);

  const senderName = (req.user!.displayName || "").trim() || "Client";
  res.status(201).json({
    message: {
      id,
      applicationId: app.id,
      senderId: req.user!.id,
      senderName,
      body,
      createdAt,
    },
  });
});

// 8. CLIENT PROFILE
clientRouter.get("/profile", async (req: Request, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;
  const row = await db
    .prepare("SELECT * FROM client_profiles WHERE user_id = ?")
    .get<{
      user_id: string;
      full_name: string;
      organization_name: string;
      client_type: string;
      industry: string;
      location: string;
      description: string;
      website: string;
      contact_preferences_json: string;
      created_at: string;
      updated_at: string;
    }>(userId);

  const prefs = parseJson<{
    preferredChannel?: string;
    showLocation?: boolean;
    timezone?: string;
    contactEmail?: string;
  }>(row?.contact_preferences_json, {});

  res.json({
    profile: {
      userId,
      email: req.user!.email,
      role: req.user!.role,
      authProvider: req.user!.authProvider,
      accountStatus: req.user!.accountStatus,
      fullName: row?.full_name?.trim() || req.user!.displayName,
      organizationName: row?.organization_name ?? "",
      clientType: row?.client_type || "individual",
      industry: row?.industry ?? "",
      location: row?.location ?? "",
      description: row?.description ?? "",
      website: row?.website ?? "",
      contactPreferences: {
        preferredChannel: prefs.preferredChannel || "in_app",
        showLocation: prefs.showLocation ?? true,
        timezone: prefs.timezone || "",
        contactEmail: prefs.contactEmail || "",
      },
      createdAt: row?.created_at ?? "",
      updatedAt: row?.updated_at ?? "",
    },
  });
});

clientRouter.put("/profile", async (req: Request, res: Response) => {
  const db = getDb();
  const userId = req.user!.id;
  const body = req.body ?? {};
  const existing = await db
    .prepare("SELECT created_at FROM client_profiles WHERE user_id = ?")
    .get<{ created_at: string }>(userId);

  const fullName =
    typeof body.fullName === "string" && body.fullName.trim()
      ? body.fullName.trim().slice(0, 120)
      : req.user!.displayName;
  const organizationName =
    typeof body.organizationName === "string" ? body.organizationName.trim().slice(0, 120) : "";
  const clientType =
    typeof body.clientType === "string" &&
    ["individual", "startup", "agency", "enterprise", "nonprofit"].includes(body.clientType)
      ? body.clientType
      : "individual";
  const industry = typeof body.industry === "string" ? body.industry.trim().slice(0, 100) : "";
  const location = typeof body.location === "string" ? body.location.trim().slice(0, 120) : "";
  const description =
    typeof body.description === "string" ? body.description.trim().slice(0, 2000) : "";
  const website = safeHttpUrl(body.website);
  const rawPrefs = (body.contactPreferences ?? {}) as Record<string, unknown>;
  const contactPreferences = {
    preferredChannel:
      typeof rawPrefs.preferredChannel === "string" &&
      ["in_app", "email"].includes(rawPrefs.preferredChannel)
        ? rawPrefs.preferredChannel
        : "in_app",
    showLocation: rawPrefs.showLocation !== false,
    timezone:
      typeof rawPrefs.timezone === "string" ? rawPrefs.timezone.trim().slice(0, 80) : "",
    contactEmail:
      typeof rawPrefs.contactEmail === "string" ? rawPrefs.contactEmail.trim().slice(0, 120) : "",
  };

  const now = new Date().toISOString();
  const createdAt = existing?.created_at || now;

  await db
    .prepare(
      `INSERT INTO client_profiles
        (user_id, full_name, organization_name, client_type, industry, location, description, website, contact_preferences_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         full_name = excluded.full_name,
         organization_name = excluded.organization_name,
         client_type = excluded.client_type,
         industry = excluded.industry,
         location = excluded.location,
         description = excluded.description,
         website = excluded.website,
         contact_preferences_json = excluded.contact_preferences_json,
         updated_at = excluded.updated_at`
    )
    .run(
      userId,
      fullName,
      organizationName,
      clientType,
      industry,
      location,
      description,
      website,
      JSON.stringify(contactPreferences),
      createdAt,
      now
    );

  await syncMarketplaceIdentity(userId, organizationName || fullName, "client");

  res.json({
    profile: {
      userId,
      email: req.user!.email,
      role: req.user!.role,
      authProvider: req.user!.authProvider,
      accountStatus: req.user!.accountStatus,
      fullName,
      organizationName,
      clientType,
      industry,
      location,
      description,
      website,
      contactPreferences,
      createdAt,
      updatedAt: now,
    },
  });
});

clientRouter.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error:
        err.code === "LIMIT_FILE_SIZE"
          ? "Each attachment must be 10 MB or smaller."
          : "You can attach up to five files.",
    });
    return;
  }
  if (err instanceof Error && err.message.startsWith("Unsupported attachment file type")) {
    res.status(400).json({ error: err.message });
    return;
  }
  console.error(
    "[BriefReady:ClientError]",
    err instanceof Error ? err.stack || err.message : String(err)
  );
  res.status(500).json({ error: "Client workspace request failed." });
});
