import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { requireUser } from "../auth.js";
import { getDb, isPostgresAuthoritative, withTransaction } from "../db.js";
import {
  getConversationMessages,
  markRead,
  postSystemEventMessage,
  resolveConversation,
  sendMessage,
} from "../services/messagingService.js";
import { assertProjectAccess } from "../services/workspaceService.js";
import {
  hydrateMarketplaceFromCloud,
  hydrateUserFromCloud,
  isCloudSyncEnabled,
  syncMarketplaceToCloud,
} from "../cloudSync.js";
import {
  BUCKET_ORIGINALS,
  buildOriginalObjectPath,
  createPrivateSignedUrl,
  deletePrivateStorageObjects,
  isSupabaseConfigured,
  uploadPrivateStorageObject,
} from "../supabase.js";
import {
  DEMO_OPPORTUNITIES,
  getMarketplaceDemoMode,
  getMarketplaceDemoThreshold,
  isDemoId,
} from "../data/marketplaceDemoCatalog.js";
import {
  appendStatusHistory,
  createMarketplaceUpload,
  isParticipant,
  jsonArray,
  listingById,
  MARKETPLACE_UPLOAD_DIR,
  profileFor,
  profileForClient,
  safeHttpUrl,
  serializeApplication,
  serializeListing,
  syncMarketplaceIdentity,
  type ApplicationRow,
  type ListingRow,
} from "./marketplaceHelpers.js";

export const marketplaceRouter = Router();
const upload = createMarketplaceUpload();

const routeId = (req: Request): string => {
  const value = req.params.id;
  return typeof value === "string" ? value : "";
};

marketplaceRouter.use(requireUser, async (req, res, next) => {
  const hydration = Promise.all([
    hydrateMarketplaceFromCloud(),
    hydrateUserFromCloud(req.user!.id),
  ]).catch(() => undefined);

  await Promise.race([
    hydration,
    new Promise<void>((resolve) => setTimeout(resolve, 1500)),
  ]);

  await syncMarketplaceIdentity(req.user!.id, req.user!.displayName, req.user!.role);

  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    res.once("finish", () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        void syncMarketplaceToCloud();
      }
    });
  }
  next();
});

marketplaceRouter.get("/listings", async (req: Request, res: Response) => {
  const db = getDb();
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const category = typeof req.query.type === "string" ? req.query.type.trim() : "";
  const includeExamples = req.query.includeExamples === "true";

  const liveTotalRow = await db
    .prepare(
      `SELECT COUNT(*) AS total FROM marketplace_listings l
       WHERE l.status = 'open'
         AND COALESCE(l.lifecycle_status, l.status) = 'open'
         AND l.owner_id != ?`
    )
    .get<{ total: number }>(req.user!.id);
  const liveCount = Number(liveTotalRow?.total ?? 0);

  const rows = (await db
    .prepare(
      `SELECT l.* FROM marketplace_listings l
       WHERE l.status = 'open'
         AND COALESCE(l.lifecycle_status, l.status) = 'open'
         AND l.owner_id != ?
         AND (? = '' OR lower(l.title || ' ' || l.summary || ' ' || l.description || ' ' || l.skills_json || ' ' || COALESCE(l.category, '')) LIKE ?)
         AND (? = '' OR l.project_type = ? OR l.category = ?)
       ORDER BY l.created_at DESC LIMIT 100`
    )
    .all(req.user!.id, query, `%${query.toLowerCase()}%`, category, category, category)) as unknown as ListingRow[];
  const hasAppliedStmt = db.prepare(
    "SELECT id FROM marketplace_applications WHERE listing_id = ? AND applicant_id = ?"
  );
  const liveListings = await Promise.all(
    rows.map(async (row) => ({
      ...(await serializeListing(row)),
      hasApplied: Boolean(await hasAppliedStmt.get(row.id, req.user!.id)),
      isDemo: false as const,
    }))
  );

  const demoMode = getMarketplaceDemoMode();
  const demoThreshold = getMarketplaceDemoThreshold();
  const hasSearchOrFilter = Boolean(query || category);
  const shouldIncludeDemo =
    demoMode !== "off" &&
    (demoMode === "showcase" ||
      includeExamples ||
      (demoMode === "auto" &&
        liveCount < demoThreshold &&
        !(liveCount > 0 && hasSearchOrFilter && liveListings.length === 0)));

  const demoListings = shouldIncludeDemo
    ? DEMO_OPPORTUNITIES.filter((item) => {
        if (category && item.projectType !== category && item.category !== category) {
          return false;
        }
        if (query) {
          const hay = [
            item.title,
            item.summary,
            item.description,
            item.category,
            item.ownerName,
            item.skills.join(" "),
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(query.toLowerCase())) return false;
        }
        return true;
      }).map((item) => ({
        ...item,
        hasApplied: false,
        pendingCount: 0,
        attachments: [],
      }))
    : [];

  res.json({
    listings: [...liveListings, ...demoListings],
    liveCount,
    demoCount: demoListings.length,
    demoMode,
    demoThreshold,
  });
});

marketplaceRouter.get("/mine", async (req: Request, res: Response) => {
  const db = getDb();
  const owned = (await db
    .prepare("SELECT * FROM marketplace_listings WHERE owner_id = ? ORDER BY updated_at DESC")
    .all(req.user!.id)) as unknown as ListingRow[];
  const applications = (await db
    .prepare(
      `SELECT a.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE a.applicant_id = ? ORDER BY a.updated_at DESC`
    )
    .all(req.user!.id)) as unknown as ApplicationRow[];
  res.json({
    listings: await Promise.all(owned.map(serializeListing)),
    applications: await Promise.all(
      applications.map(async (app) => ({
        ...serializeApplication(app),
        listing: await serializeListing((await listingById(app.listing_id))!),
      }))
    ),
  });
});

marketplaceRouter.post("/listings", upload.array("attachments", 5), async (req: Request, res: Response) => {
  const { title, summary, description, project_type, budget, timeline, location } = req.body ?? {};
  const skills = jsonArray(req.body?.skills);
  const files = (req.files ?? []) as Express.Multer.File[];
  const cleanupUploads = () => files.forEach((file) => fs.rmSync(file.path, { force: true }));
  if (![title, summary, description, project_type, budget, timeline].every((value) => typeof value === "string" && value.trim())) {
    cleanupUploads();
    res.status(400).json({ error: "Complete the title, summary, project brief, project type, budget, and timeline." });
    return;
  }
  if (title.trim().length > 120 || summary.trim().length > 260 || description.trim().length > 12000) {
    cleanupUploads();
    res.status(400).json({ error: "Some project details are longer than allowed." });
    return;
  }
  const id = `mkt_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  if (files.length > 0 && (isPostgresAuthoritative() || isCloudSyncEnabled()) && !isSupabaseConfigured()) {
    cleanupUploads();
    res.status(503).json({ error: "Configure Supabase Storage to share project attachments across app servers." });
    return;
  }
  const preparedFiles: Array<{ file: Express.Multer.File; id: string; objectPath: string | null }> = [];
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
    const uploaded = preparedFiles.map((item) => item.objectPath).filter((value): value is string => Boolean(value));
    if (uploaded.length) {
      await deletePrivateStorageObjects({ accessToken: req.user!.accessToken, bucket: BUCKET_ORIGINALS, paths: uploaded }).catch(() => undefined);
    }
    cleanupUploads();
    res.status(503).json({ error: err instanceof Error ? err.message : "Could not store project attachments." });
    return;
  }
  await withTransaction(async (tx) => {
    await tx
      .prepare(
        `INSERT INTO marketplace_listings
          (id, owner_id, title, summary, description, skills_json, project_type, budget, timeline, location, status, lifecycle_status, category, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 'open', ?, ?, ?)`
      )
      .run(
        id,
        req.user!.id,
        title.trim(),
        summary.trim(),
        description.trim(),
        JSON.stringify(skills),
        project_type.trim(),
        budget.trim(),
        timeline.trim(),
        typeof location === "string" ? location.trim().slice(0, 120) || null : null,
        project_type.trim(),
        now,
        now
      );
    const insertFile = tx.prepare(
      `INSERT INTO marketplace_attachments (id, listing_id, original_name, stored_name, mime_type, file_size, storage_bucket, storage_object_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const item of preparedFiles) {
      const { file } = item;
      await insertFile.run(item.id, id, path.basename(file.originalname), file.filename, file.mimetype, file.size, item.objectPath ? BUCKET_ORIGINALS : null, item.objectPath, now);
      if (item.objectPath) {
        fs.rmSync(file.path, { force: true });
      }
    }
  });
  res.status(201).json({ listing: await serializeListing((await listingById(id))!) });
});

marketplaceRouter.get("/listings/:id", async (req: Request, res: Response) => {
  const targetId = routeId(req);
  if (isDemoId(targetId)) {
    if (getMarketplaceDemoMode() === "off") {
      res.status(404).json({ error: "Listing not found." });
      return;
    }
    const demo = DEMO_OPPORTUNITIES.find((item) => item.id === targetId);
    if (!demo) {
      res.status(404).json({ error: "Listing not found." });
      return;
    }
    res.json({
      listing: {
        ...demo,
        pendingCount: 0,
        attachments: [],
      },
      isOwner: false,
      ownApplication: null,
      applications: [],
    });
    return;
  }
  const row = await listingById(targetId);
  if (!row) {
    res.status(404).json({ error: "Listing not found." });
    return;
  }
  const db = getDb();
  const ownApplication = await db
    .prepare("SELECT * FROM marketplace_applications WHERE listing_id = ? AND applicant_id = ?")
    .get<ApplicationRow>(row.id, req.user!.id);
  if (row.status === "closed" && row.owner_id !== req.user!.id && !ownApplication) {
    res.status(404).json({ error: "Listing not found." });
    return;
  }
  const listing = await serializeListing(row);
  const isOwner = row.owner_id === req.user!.id;
  const applications = isOwner
    ? await Promise.all(
        (
          (await db
            .prepare(
              `SELECT a.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
               FROM marketplace_applications a
               LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
               WHERE a.listing_id = ? ORDER BY a.created_at DESC`
            )
            .all(row.id)) as unknown as ApplicationRow[]
        ).map(async (app) => ({
          ...serializeApplication(app),
          profile: await profileForClient(app.applicant_id),
        }))
      )
    : [];
  res.json({
    listing,
    isOwner,
    application: ownApplication ? serializeApplication(ownApplication) : null,
    applications,
  });
});

marketplaceRouter.patch("/listings/:id", async (req: Request, res: Response) => {
  const row = await listingById(routeId(req));
  if (!row) {
    res.status(404).json({ error: "Listing not found." });
    return;
  }
  if (row.owner_id !== req.user!.id) {
    res.status(403).json({ error: "Only the listing owner can manage it." });
    return;
  }
  const body = req.body ?? {};
  if (body.status !== undefined) {
    if (body.status !== "open" && body.status !== "closed") {
      res.status(400).json({ error: "Choose open or closed." });
      return;
    }
    await getDb()
      .prepare("UPDATE marketplace_listings SET status = ?, lifecycle_status = ?, updated_at = ? WHERE id = ?")
      .run(body.status, body.status, new Date().toISOString(), row.id);
  } else {
    const { title, summary, description, projectType, budget, timeline, location } = body;
    if (![title, summary, description, projectType, budget, timeline].every((value) => typeof value === "string" && value.trim())) {
      res.status(400).json({ error: "Complete all required project details before saving." });
      return;
    }
    if (title.trim().length > 120 || summary.trim().length > 260 || description.trim().length > 12000) {
      res.status(400).json({ error: "Some project details are longer than allowed." });
      return;
    }
    await getDb()
      .prepare(`UPDATE marketplace_listings SET title = ?, summary = ?, description = ?, skills_json = ?, project_type = ?, budget = ?, timeline = ?, location = ?, updated_at = ? WHERE id = ?`)
      .run(title.trim(), summary.trim(), description.trim(), JSON.stringify(jsonArray(body.skills)), projectType.trim(), budget.trim(), timeline.trim(), typeof location === "string" ? location.trim().slice(0, 120) || null : null, new Date().toISOString(), row.id);
  }
  res.json({ listing: await serializeListing((await listingById(row.id))!) });
});

marketplaceRouter.get("/attachments/:id", async (req: Request, res: Response) => {
  const item = await getDb()
    .prepare(
      `SELECT a.*, l.status, l.owner_id FROM marketplace_attachments a
       JOIN marketplace_listings l ON l.id = a.listing_id WHERE a.id = ?`
    )
    .get<{ stored_name: string; original_name: string; listing_id: string; owner_id: string; status: string; storage_bucket: string | null; storage_object_path: string | null }>(routeId(req));
  if (!item) {
    res.status(404).json({ error: "Attachment not found." });
    return;
  }
  const isApplicant = await getDb()
    .prepare("SELECT id FROM marketplace_applications WHERE listing_id = ? AND applicant_id = ?")
    .get(item.listing_id, req.user!.id);
  if (item.status === "closed" && item.owner_id !== req.user!.id && !isApplicant) {
    res.status(404).json({ error: "Attachment not found." });
    return;
  }
  if (item.storage_bucket && item.storage_object_path) {
    try {
      const url = await createPrivateSignedUrl({
        useAdmin: true,
        bucket: item.storage_bucket,
        objectPath: item.storage_object_path,
      });
      res.redirect(302, url);
    } catch {
      res.status(503).json({ error: "Could not retrieve this project attachment." });
    }
    return;
  }
  res.download(path.join(MARKETPLACE_UPLOAD_DIR, item.stored_name), item.original_name);
});

marketplaceRouter.get("/profile", async (req: Request, res: Response) => {
  res.json({ profile: await profileFor(req.user!.id) });
});

marketplaceRouter.put("/profile", async (req: Request, res: Response) => {
  const {
    displayName,
    headline,
    role,
    experience,
    availability,
    location,
    bio,
    hourlyRate,
    githubUrl,
    linkedinUrl,
    instagramUrl,
    showBriefReadyProjects,
    allowClientViewProfile,
  } = req.body ?? {};
  const cleanHeadline = typeof headline === "string" ? headline.trim().slice(0, 120) : "";
  const cleanRole = typeof role === "string" ? role.trim().slice(0, 100) : "";
  const cleanBio = typeof bio === "string" ? bio.trim().slice(0, 1200) : "";
  const cleanSkills = jsonArray(req.body?.skills);
  const cleanCategories = jsonArray(req.body?.categories, 12);
  const cleanLanguages = jsonArray(req.body?.languages, 12);
  const parsedHourlyRate =
    hourlyRate !== undefined && hourlyRate !== null && hourlyRate !== "" && Number.isFinite(Number(hourlyRate))
      ? Math.max(0, Math.round(Number(hourlyRate)))
      : null;
  const wantsPublish = Boolean(allowClientViewProfile);

  if (wantsPublish) {
    const missing: string[] = [];
    if (!cleanHeadline && !cleanRole) missing.push("professional title or role");
    if (cleanBio.length < 10) missing.push("short bio (at least 10 characters)");
    if (cleanSkills.length === 0) missing.push("at least one skill");
    if (missing.length > 0) {
      res.status(400).json({
        error: `Complete your ${missing.join(", ")} before publishing your profile to the Client Marketplace.`,
      });
      return;
    }
  }

  const portfolioLinks = (Array.isArray(req.body?.portfolioLinks) ? req.body.portfolioLinks : [])
    .slice(0, 12)
    .map((item: { label?: unknown; url?: unknown }) => ({
      label: typeof item?.label === "string" ? item.label.trim().slice(0, 80) : "Portfolio",
      url: safeHttpUrl(item?.url),
    }))
    .filter((item: { url: string }) => item.url);
  const db = getDb();
  const cleanDisplayName =
    typeof displayName === "string" && displayName.trim()
      ? displayName.trim().slice(0, 100)
      : req.user!.displayName;
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO marketplace_profiles
         (user_id, display_name, headline, role, experience, availability, location, bio, skills_json,
          categories_json, languages_json, hourly_rate, github_url, linkedin_url,
          instagram_url, portfolio_links_json, show_briefready_projects, allow_client_view_profile,
          account_role, published_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         display_name=CASE WHEN excluded.display_name <> '' THEN excluded.display_name ELSE marketplace_profiles.display_name END,
         headline=excluded.headline, role=excluded.role,
         experience=excluded.experience, availability=excluded.availability, location=excluded.location,
         bio=excluded.bio, skills_json=excluded.skills_json,
         categories_json=excluded.categories_json, languages_json=excluded.languages_json,
         hourly_rate=excluded.hourly_rate, github_url=excluded.github_url,
         linkedin_url=excluded.linkedin_url, instagram_url=excluded.instagram_url,
         portfolio_links_json=excluded.portfolio_links_json,
         show_briefready_projects=excluded.show_briefready_projects,
         allow_client_view_profile=excluded.allow_client_view_profile,
         account_role=excluded.account_role,
         published_at=CASE WHEN excluded.allow_client_view_profile = 1 THEN COALESCE(marketplace_profiles.published_at, excluded.published_at) ELSE NULL END,
         updated_at=excluded.updated_at`
    )
    .run(
      req.user!.id,
      cleanDisplayName,
      cleanHeadline,
      cleanRole,
      typeof experience === "string" ? experience.trim().slice(0, 100) : "",
      typeof availability === "string" ? availability.trim().slice(0, 120) : "",
      typeof location === "string" ? location.trim().slice(0, 120) : "",
      cleanBio,
      JSON.stringify(cleanSkills),
      JSON.stringify(cleanCategories),
      JSON.stringify(cleanLanguages),
      parsedHourlyRate,
      safeHttpUrl(githubUrl),
      safeHttpUrl(linkedinUrl),
      safeHttpUrl(instagramUrl),
      JSON.stringify(portfolioLinks),
      showBriefReadyProjects ? 1 : 0,
      wantsPublish ? 1 : 0,
      req.user!.role,
      wantsPublish ? now : null,
      now
    );
  res.json({ profile: await profileFor(req.user!.id) });
});

marketplaceRouter.post("/listings/:id/applications", async (req: Request, res: Response) => {
  const targetId = routeId(req);
  if (isDemoId(targetId)) {
    res.status(400).json({
      error:
        "This is a demo opportunity. You can explore its details, but applications are available only for live opportunities.",
    });
    return;
  }
  const listing = await listingById(targetId);
  if (!listing || listing.status !== "open" || (listing.lifecycle_status && listing.lifecycle_status !== "open")) {
    res.status(404).json({ error: "This listing is no longer open." });
    return;
  }
  if (listing.owner_id === req.user!.id) {
    res.status(400).json({ error: "You cannot apply to your own listing." });
    return;
  }
  const proposal = typeof req.body?.proposal === "string" ? req.body.proposal.trim() : "";
  const proposedChanges = typeof req.body?.proposedChanges === "string" ? req.body.proposedChanges.trim() : "";
  if (!proposal) {
    res.status(400).json({ error: "Add a proposal before applying." });
    return;
  }
  const db = getDb();
  const id = `app_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const history = JSON.stringify([
    { status: "submitted", changedBy: req.user!.id, changedAt: now },
  ]);
  try {
    await db
      .prepare(
        `INSERT INTO marketplace_applications (id, listing_id, applicant_id, proposal, proposed_changes, status, status_history_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?, ?)`
      )
      .run(id, listing.id, req.user!.id, proposal.slice(0, 8000), proposedChanges.slice(0, 5000), history, now, now);
    await db
      .prepare(
        `UPDATE opportunity_invitations SET status = 'applied' WHERE listing_id = ? AND freelancer_id = ?`
      )
      .run(listing.id, req.user!.id);
  } catch {
    res.status(409).json({ error: "You have already applied to this listing." });
    return;
  }
  const displayName = (req.user!.displayName || "").trim() || "BriefReady member";
  if (isPostgresAuthoritative()) {
    try {
      const { conversationId } = await resolveConversation({
        actorId: req.user!.id,
        contextType: "application",
        applicationId: id,
      });
      await postSystemEventMessage({
        conversationId,
        actorId: req.user!.id,
        body: `${displayName} submitted a proposal for "${listing.title}".`,
        metadata: { event: "application_submitted", application_id: id, listing_id: listing.id },
        clientMessageId: `sys_app_submitted_${id}`,
      });
    } catch {
      // Do not fail application submission if system message logging fails
    }
  }
  res.status(201).json({
    application: serializeApplication({
      id,
      listing_id: listing.id,
      applicant_id: req.user!.id,
      proposal,
      proposed_changes: proposedChanges,
      status: "submitted",
      status_history_json: history,
      created_at: now,
      updated_at: now,
      display_name: displayName,
    }),
  });
});

marketplaceRouter.patch("/applications/:id", async (req: Request, res: Response) => {
  const app = await isParticipant(routeId(req), req.user!.id);
  if (!app) {
    res.status(404).json({ error: "Application not found." });
    return;
  }
  const listing = (await listingById(app.listing_id))!;
  const now = new Date().toISOString();
  if (listing.owner_id === req.user!.id) {
    const status = req.body?.status;
    if (typeof status !== "string" || !["changes_requested", "accepted", "declined"].includes(status)) {
      res.status(400).json({ error: "Choose request changes, accept, or decline." });
      return;
    }
    if (app.status === "declined") {
      res.status(400).json({ error: "Declined applications cannot be reopened or changed." });
      return;
    }
    if (app.status === "accepted" && status !== "accepted") {
      res.status(400).json({ error: "Accepted applications cannot revert to an earlier state." });
      return;
    }
    const nextHistory = appendStatusHistory(app.status_history_json, {
      status,
      changedBy: req.user!.id,
      changedAt: now,
    });
    await getDb()
      .prepare("UPDATE marketplace_applications SET status = ?, status_history_json = ?, updated_at = ? WHERE id = ?")
      .run(status, nextHistory, now, app.id);
  } else {
    if (app.applicant_id !== req.user!.id || app.status !== "changes_requested") {
      res.status(403).json({ error: "The client must request changes before a proposal can be revised." });
      return;
    }
    const proposal = typeof req.body?.proposal === "string" ? req.body.proposal.trim() : "";
    const proposedChanges = typeof req.body?.proposedChanges === "string" ? req.body.proposedChanges.trim() : "";
    if (!proposal) {
      res.status(400).json({ error: "Add a proposal before resubmitting." });
      return;
    }
    const nextHistory = appendStatusHistory(app.status_history_json, {
      status: "submitted",
      changedBy: req.user!.id,
      changedAt: now,
      note: "Resubmitted after requested changes",
    });
    await getDb()
      .prepare("UPDATE marketplace_applications SET proposal = ?, proposed_changes = ?, status = 'submitted', status_history_json = ?, updated_at = ? WHERE id = ?")
      .run(proposal.slice(0, 8000), proposedChanges.slice(0, 5000), nextHistory, now, app.id);
  }
  const updated = (await getDb()
    .prepare(
      `SELECT a.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE a.id = ?`
    )
    .get(app.id)) as unknown as ApplicationRow;
  res.json({ application: serializeApplication(updated) });
});

marketplaceRouter.get("/applications/:id", async (req: Request, res: Response) => {
  const app = await isParticipant(routeId(req), req.user!.id);
  if (!app || ![app.applicant_id, app.owner_id].includes(req.user!.id)) {
    res.status(404).json({ error: "Conversation not found." });
    return;
  }
  const listing = (await listingById(app.listing_id))!;
  const applicantProfile = await getDb()
    .prepare("SELECT display_name FROM marketplace_profiles WHERE user_id = ?")
    .get<{ display_name: string }>(app.applicant_id);
  res.json({
    application: serializeApplication({
      ...app,
      display_name: applicantProfile?.display_name?.trim() || "BriefReady member",
    }),
    listing: await serializeListing(listing),
    profile: app.applicant_id === req.user!.id
      ? await profileFor(app.applicant_id)
      : await profileForClient(app.applicant_id),
    viewerIsApplicant: app.applicant_id === req.user!.id,
  });
});

marketplaceRouter.get("/applications/:id/messages", async (req: Request, res: Response) => {
  const app = await isParticipant(routeId(req), req.user!.id);
  if (!app || ![app.applicant_id, app.owner_id].includes(req.user!.id)) {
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
    res.json({
      conversationId,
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
  const db = getDb();
  if (app.owner_id === req.user!.id) {
    await db.prepare("UPDATE marketplace_applications SET client_last_read_at = ? WHERE id = ?").run(now, app.id);
  } else {
    await db.prepare("UPDATE marketplace_applications SET applicant_last_read_at = ? WHERE id = ?").run(now, app.id);
  }
  const messages = await db
    .prepare(
      `SELECT m.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_messages m
       LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
       WHERE m.application_id = ? ORDER BY m.created_at ASC`
    )
    .all<{ id: string; application_id: string; sender_id: string; body: string; created_at: string; display_name: string }>(app.id);
  res.json({ messages: messages.map((message) => ({ id: message.id, applicationId: message.application_id, senderId: message.sender_id, senderName: message.display_name, body: message.body, createdAt: message.created_at })) });
});

marketplaceRouter.post("/applications/:id/messages", async (req: Request, res: Response) => {
  const app = await isParticipant(routeId(req), req.user!.id);
  if (!app || ![app.applicant_id, app.owner_id].includes(req.user!.id)) {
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
  const db = getDb();
  await db.prepare("INSERT INTO marketplace_messages (id, application_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)").run(id, app.id, req.user!.id, body, createdAt);
  if (app.owner_id === req.user!.id) {
    await db.prepare("UPDATE marketplace_applications SET client_last_read_at = ? WHERE id = ?").run(createdAt, app.id);
  } else {
    await db.prepare("UPDATE marketplace_applications SET applicant_last_read_at = ? WHERE id = ?").run(createdAt, app.id);
  }
  const senderName = (req.user!.displayName || "").trim() || "BriefReady member";
  res.status(201).json({ message: { id, applicationId: app.id, senderId: req.user!.id, senderName, body, createdAt } });
});

// Freelancer-accessible view of assigned client projects
marketplaceRouter.get("/assigned-projects", async (req: Request, res: Response) => {
  const db = getDb();
  const rows = await db
    .prepare(
      `SELECT cp.*, COALESCE(NULLIF(cprof.organization_name, ''), NULLIF(cprof.full_name, ''), NULLIF(mp.display_name, ''), 'Client') AS client_name,
              ml.title AS listing_title
       FROM client_projects cp
       LEFT JOIN client_profiles cprof ON cprof.user_id = cp.client_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = cp.client_id
       LEFT JOIN marketplace_listings ml ON ml.id = cp.listing_id
       WHERE cp.freelancer_id = ?
       ORDER BY cp.updated_at DESC`
    )
    .all<{
      id: string;
      client_id: string;
      freelancer_id: string | null;
      listing_id: string | null;
      application_id: string | null;
      title: string;
      summary: string;
      requirements: string;
      status: string;
      start_date: string | null;
      expected_deadline: string | null;
      budget: string;
      timeline: string;
      created_at: string;
      updated_at: string;
      client_name: string;
      listing_title: string | null;
    }>(req.user!.id);
  res.json({
    projects: rows.map((row) => ({
      id: row.id,
      clientId: row.client_id,
      clientName: row.client_name,
      freelancerId: row.freelancer_id,
      listingId: row.listing_id,
      listingTitle: row.listing_title,
      applicationId: row.application_id,
      title: row.title,
      summary: row.summary,
      requirements: row.requirements,
      status: row.status,
      startDate: row.start_date,
      expectedDeadline: row.expected_deadline,
      budget: row.budget,
      timeline: row.timeline,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
});

marketplaceRouter.get("/assigned-projects/:id", async (req: Request, res: Response) => {
  const db = getDb();
  const row = await db
    .prepare(
      `SELECT cp.*, COALESCE(NULLIF(cprof.organization_name, ''), NULLIF(cprof.full_name, ''), NULLIF(mp.display_name, ''), 'Client') AS client_name,
              ml.title AS listing_title
       FROM client_projects cp
       LEFT JOIN client_profiles cprof ON cprof.user_id = cp.client_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = cp.client_id
       LEFT JOIN marketplace_listings ml ON ml.id = cp.listing_id
       WHERE cp.id = ?`
    )
    .get<Record<string, unknown>>(routeId(req));
  if (!row || row.freelancer_id !== req.user!.id) {
    res.status(404).json({ error: "Assigned project not found." });
    return;
  }
  const activity = await db
    .prepare("SELECT * FROM client_project_activity WHERE client_project_id = ? ORDER BY created_at DESC")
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
    }>(String(row.id));
  res.json({
    project: {
      id: row.id,
      clientId: row.client_id,
      clientName: row.client_name,
      freelancerId: row.freelancer_id,
      listingId: row.listing_id,
      listingTitle: row.listing_title,
      applicationId: row.application_id,
      title: row.title,
      summary: row.summary,
      requirements: row.requirements,
      status: row.status,
      startDate: row.start_date,
      expectedDeadline: row.expected_deadline,
      budget: row.budget,
      timeline: row.timeline,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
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

marketplaceRouter.post("/assigned-projects/:id/activity", async (req: Request, res: Response) => {
  const db = getDb();
  const project = await db
    .prepare("SELECT * FROM client_projects WHERE id = ?")
    .get<{ id: string; freelancer_id: string | null }>(routeId(req));
  if (!project || project.freelancer_id !== req.user!.id) {
    res.status(404).json({ error: "Assigned project not found." });
    return;
  }
  const title = typeof req.body?.title === "string" && req.body.title.trim()
    ? req.body.title.trim().slice(0, 120)
    : "Freelancer update";
  const body = typeof req.body?.body === "string" ? req.body.body.trim().slice(0, 2000) : "";
  if (!body) {
    res.status(400).json({ error: "Update details are required." });
    return;
  }
  const id = `cpa_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const actorName = (req.user!.displayName || "").trim() || "Freelancer";
  await db.prepare(
    `INSERT INTO client_project_activity (id, client_project_id, actor_id, actor_name, actor_role, event_type, title, body, created_at)
     VALUES (?, ?, ?, ?, 'freelancer', 'note', ?, ?, ?)`
  ).run(id, project.id, req.user!.id, actorName, title, body, now);
  await db.prepare("UPDATE client_projects SET updated_at = ? WHERE id = ?").run(now, project.id);
  res.status(201).json({
    activityItem: {
      id,
      clientProjectId: project.id,
      actorId: req.user!.id,
      actorName,
      actorRole: "freelancer",
      eventType: "note",
      title,
      body,
      createdAt: now,
    },
  });
});

// Explicitly link or unlink a BriefReady intelligence workspace project (prj_...) to an assigned client project (cprj_...)
marketplaceRouter.post("/assigned-projects/:id/link-project", async (req: Request, res: Response) => {
  const db = getDb();
  const clientProjectId = routeId(req);
  const cp = await db
    .prepare("SELECT * FROM client_projects WHERE id = ?")
    .get<{ id: string; client_id: string; freelancer_id: string | null; title: string }>(clientProjectId);
  if (!cp || cp.freelancer_id !== req.user!.id) {
    res.status(404).json({ error: "Assigned project not found." });
    return;
  }

  const workspaceProjectId =
    typeof req.body?.workspaceProjectId === "string" && req.body.workspaceProjectId.trim()
      ? req.body.workspaceProjectId.trim()
      : null;

  if (workspaceProjectId) {
    const access = await assertProjectAccess(workspaceProjectId, req.user!.id, res, "edit");
    if (!access) return;
  }

  await db
    .prepare("UPDATE client_projects SET linked_workspace_project_id = ?, updated_at = ? WHERE id = ?")
    .run(workspaceProjectId, new Date().toISOString(), cp.id);

  if (isPostgresAuthoritative()) {
    const { conversationId } = await resolveConversation({
      actorId: req.user!.id,
      contextType: "client_project",
      clientProjectId: cp.id,
    });
    await db
      .prepare("UPDATE conversations SET linked_workspace_project_id = ?, updated_at = NOW() WHERE id = ?")
      .run(workspaceProjectId, conversationId);
  }

  res.json({
    clientProjectId: cp.id,
    linkedWorkspaceProjectId: workspaceProjectId,
  });
});

marketplaceRouter.get("/invitations", async (req: Request, res: Response) => {
  const db = getDb();
  const rows = await db
    .prepare(
      `SELECT oi.*, ml.title AS listing_title, ml.summary AS listing_summary, ml.budget, ml.timeline, ml.status AS listing_status,
              COALESCE(NULLIF(cprof.organization_name, ''), NULLIF(cprof.full_name, ''), NULLIF(mp.display_name, ''), 'Client') AS client_name
       FROM opportunity_invitations oi
       JOIN marketplace_listings ml ON ml.id = oi.listing_id
       LEFT JOIN client_profiles cprof ON cprof.user_id = oi.client_id
       LEFT JOIN marketplace_profiles mp ON mp.user_id = oi.client_id
       WHERE oi.freelancer_id = ?
       ORDER BY oi.created_at DESC`
    )
    .all<Record<string, unknown>>(req.user!.id);
  res.json({
    invitations: rows.map((r) => ({
      id: r.id,
      listingId: r.listing_id,
      listingTitle: r.listing_title,
      listingSummary: r.listing_summary,
      budget: r.budget,
      timeline: r.timeline,
      listingStatus: r.listing_status,
      clientId: r.client_id,
      clientName: r.client_name,
      message: r.message,
      status: r.status,
      createdAt: r.created_at,
    })),
  });
});

// Keep file upload errors inside the API's normal JSON response shape.
marketplaceRouter.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Each attachment must be 10 MB or smaller." : "You can attach up to five files." });
    return;
  }
  if (err instanceof Error && err.message.startsWith("Unsupported attachment file type")) {
    res.status(400).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: "Marketplace request failed." });
});
