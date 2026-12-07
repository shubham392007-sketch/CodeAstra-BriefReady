import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { requireUser } from "../auth.js";
import { getDb, STORAGE_DIR } from "../db.js";
import { hydrateMarketplaceFromCloud, hydrateUserFromCloud, isCloudSyncEnabled, syncMarketplaceToCloud } from "../cloudSync.js";
import {
  BUCKET_ORIGINALS,
  buildOriginalObjectPath,
  createPrivateSignedUrl,
  deletePrivateStorageObjects,
  isSupabaseConfigured,
  uploadPrivateStorageObject,
} from "../supabase.js";

export const marketplaceRouter = Router();
const uploadDir = path.resolve(path.dirname(STORAGE_DIR), "marketplace");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadDir),
    filename: (_req, file, callback) =>
      callback(null, `${crypto.randomUUID()}${path.extname(file.originalname).slice(0, 12)}`),
  }),
  limits: { files: 5, fileSize: 10 * 1024 * 1024 },
});

const routeId = (req: Request): string => {
  const value = req.params.id;
  return typeof value === "string" ? value : "";
};

marketplaceRouter.use(requireUser, async (req, res, next) => {
  await Promise.all([
    hydrateMarketplaceFromCloud(),
    hydrateUserFromCloud(req.user!.id),
  ]).catch(() => undefined);

  const cleanDisplayName = (req.user!.displayName || "").trim();
  if (cleanDisplayName) {
    getDb()
      .prepare(
        `INSERT INTO marketplace_profiles (user_id, display_name, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           display_name = CASE
             WHEN excluded.display_name <> '' THEN excluded.display_name
             ELSE marketplace_profiles.display_name
           END`
      )
      .run(req.user!.id, cleanDisplayName, new Date().toISOString());
  }

  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    res.once("finish", () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        void syncMarketplaceToCloud();
      }
    });
  }
  next();
});

const jsonArray = (value: unknown, maxItems = 30): string[] => {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof value === "string") {
    try {
      return jsonArray(JSON.parse(value), maxItems);
    } catch {
      return [];
    }
  }
  return [];
};

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function profileFor(userId: string) {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM marketplace_profiles WHERE user_id = ?")
    .get(userId) as
    | {
        user_id: string;
        display_name?: string;
        headline: string;
        role: string;
        experience: string;
        availability: string;
        location: string;
        bio: string;
        skills_json: string;
        github_url: string;
        linkedin_url: string;
        instagram_url: string;
        portfolio_links_json: string;
        show_briefready_projects: number;
        allow_client_view_profile: number;
        updated_at: string;
      }
    | undefined;
  const profile = row ?? {
    user_id: userId,
    display_name: "",
    headline: "",
    role: "",
    experience: "",
    availability: "",
    location: "",
    bio: "",
    skills_json: "[]",
    github_url: "",
    linkedin_url: "",
    instagram_url: "",
    portfolio_links_json: "[]",
    show_briefready_projects: 0,
    allow_client_view_profile: 0,
    updated_at: "",
  };
  const projects = profile.show_briefready_projects
    ? (db
        .prepare(
          "SELECT id, name, category, description FROM projects WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 12"
        )
        .all(userId) as Array<{
        id: string;
        name: string;
        category: string | null;
        description: string | null;
      }>)
    : [];
  return {
    userId,
    displayName: profile.display_name?.trim() || "BriefReady member",
    headline: profile.headline,
    role: profile.role,
    experience: profile.experience,
    availability: profile.availability,
    location: profile.location,
    bio: profile.bio,
    skills: parseJson<string[]>(profile.skills_json, []),
    githubUrl: profile.github_url,
    linkedinUrl: profile.linkedin_url,
    instagramUrl: profile.instagram_url,
    portfolioLinks: parseJson<Array<{ label: string; url: string }>>(
      profile.portfolio_links_json,
      []
    ),
    allowClientViewProfile: Boolean(profile.allow_client_view_profile),
    showBriefReadyProjects: Boolean(profile.show_briefready_projects),
    briefReadyProjects: projects,
  };
}

function profileForClient(userId: string) {
  const profile = profileFor(userId);
  if (profile.allowClientViewProfile) return profile;
  return {
    ...profile,
    headline: "",
    role: "",
    experience: "",
    availability: "",
    location: "",
    bio: "",
    skills: [],
    githubUrl: "",
    linkedinUrl: "",
    instagramUrl: "",
    portfolioLinks: [],
  };
}

function listingById(id: string) {
  return getDb()
    .prepare("SELECT * FROM marketplace_listings WHERE id = ?")
    .get(id) as
    | {
        id: string;
        owner_id: string;
        title: string;
        summary: string;
        description: string;
        skills_json: string;
        project_type: string;
        budget: string;
        timeline: string;
        location: string | null;
        status: "open" | "closed";
        created_at: string;
        updated_at: string;
      }
    | undefined;
}

function serializeListing(row: NonNullable<ReturnType<typeof listingById>>) {
  const db = getDb();
  const owner = db
    .prepare("SELECT display_name FROM marketplace_profiles WHERE user_id = ?")
    .get(row.owner_id) as { display_name: string } | undefined;
  const counts = db
    .prepare("SELECT COUNT(*) AS total FROM marketplace_applications WHERE listing_id = ?")
    .get(row.id) as { total: number };
  const attachments = db
    .prepare(
      "SELECT id, original_name, mime_type, file_size FROM marketplace_attachments WHERE listing_id = ? ORDER BY created_at"
    )
    .all(row.id) as Array<{
    id: string;
    original_name: string;
    mime_type: string;
    file_size: number;
  }>;
  return {
    id: row.id,
    ownerId: row.owner_id,
    ownerName: owner?.display_name?.trim() || "BriefReady member",
    title: row.title,
    summary: row.summary,
    description: row.description,
    skills: parseJson<string[]>(row.skills_json, []),
    projectType: row.project_type,
    budget: row.budget,
    timeline: row.timeline,
    location: row.location,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    applicationCount: counts.total,
    attachments: attachments.map((item) => ({
      id: item.id,
      name: item.original_name,
      mimeType: item.mime_type,
      size: item.file_size,
    })),
  };
}

function isParticipant(applicationId: string, userId: string) {
  return getDb()
    .prepare(
      `SELECT a.*, l.owner_id FROM marketplace_applications a
       JOIN marketplace_listings l ON l.id = a.listing_id WHERE a.id = ?`
    )
    .get(applicationId) as
    | {
        id: string;
        listing_id: string;
        applicant_id: string;
        proposal: string;
        proposed_changes: string;
        status: string;
        created_at: string;
        updated_at: string;
        owner_id: string;
      }
    | undefined;
}

function serializeApplication(row: {
  id: string;
  listing_id: string;
  applicant_id: string;
  proposal: string;
  proposed_changes: string;
  status: string;
  created_at: string;
  updated_at: string;
  display_name?: string;
}) {
  return {
    id: row.id,
    listingId: row.listing_id,
    applicantId: row.applicant_id,
    applicantName: row.display_name,
    proposal: row.proposal,
    proposedChanges: row.proposed_changes,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

marketplaceRouter.get("/listings", (req: Request, res: Response) => {
  const db = getDb();
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const category = typeof req.query.type === "string" ? req.query.type.trim() : "";
  const rows = db
    .prepare(
      `SELECT l.* FROM marketplace_listings l
       WHERE l.status = 'open' AND l.owner_id != ?
         AND (? = '' OR lower(l.title || ' ' || l.summary || ' ' || l.description || ' ' || l.skills_json) LIKE ?)
         AND (? = '' OR l.project_type = ?)
       ORDER BY l.created_at DESC LIMIT 100`
    )
    .all(req.user!.id, query, `%${query.toLowerCase()}%`, category, category) as Array<
    NonNullable<ReturnType<typeof listingById>>
  >;
  const hasApplied = db.prepare(
    "SELECT id FROM marketplace_applications WHERE listing_id = ? AND applicant_id = ?"
  );
  res.json({
    listings: rows.map((row) => ({
      ...serializeListing(row),
      hasApplied: Boolean(hasApplied.get(row.id, req.user!.id)),
    })),
  });
});

marketplaceRouter.get("/mine", (req: Request, res: Response) => {
  const db = getDb();
  const owned = db
    .prepare("SELECT * FROM marketplace_listings WHERE owner_id = ? ORDER BY updated_at DESC")
    .all(req.user!.id) as Array<NonNullable<ReturnType<typeof listingById>>>;
  const applications = db
    .prepare(
      `SELECT a.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE a.applicant_id = ? ORDER BY a.updated_at DESC`
    )
    .all(req.user!.id) as Parameters<typeof serializeApplication>[0][];
  res.json({
    listings: owned.map(serializeListing),
    applications: applications.map((app) => ({
      ...serializeApplication(app),
      listing: serializeListing(listingById(app.listing_id)!),
    })),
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
  const db = getDb();
  const id = `mkt_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  if (files.length > 0 && isCloudSyncEnabled() && !isSupabaseConfigured()) {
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
  db.prepare(
    `INSERT INTO marketplace_listings
      (id, owner_id, title, summary, description, skills_json, project_type, budget, timeline, location, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, req.user!.id, title.trim(), summary.trim(), description.trim(), JSON.stringify(skills), project_type.trim(), budget.trim(), timeline.trim(), typeof location === "string" ? location.trim().slice(0, 120) || null : null, now, now);
  const insertFile = db.prepare(
    `INSERT INTO marketplace_attachments (id, listing_id, original_name, stored_name, mime_type, file_size, storage_bucket, storage_object_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const item of preparedFiles) {
    const { file } = item;
    insertFile.run(item.id, id, path.basename(file.originalname), file.filename, file.mimetype, file.size, item.objectPath ? BUCKET_ORIGINALS : null, item.objectPath, now);
  }
  res.status(201).json({ listing: serializeListing(listingById(id)!) });
});

marketplaceRouter.get("/listings/:id", (req: Request, res: Response) => {
  const row = listingById(routeId(req));
  if (!row) {
    res.status(404).json({ error: "Listing not found." });
    return;
  }
  const db = getDb();
  const ownApplication = db
    .prepare("SELECT * FROM marketplace_applications WHERE listing_id = ? AND applicant_id = ?")
    .get(row.id, req.user!.id) as Parameters<typeof serializeApplication>[0] | undefined;
  if (row.status === "closed" && row.owner_id !== req.user!.id && !ownApplication) {
    res.status(404).json({ error: "Listing not found." });
    return;
  }
  const listing = serializeListing(row);
  const isOwner = row.owner_id === req.user!.id;
  const applications = isOwner
    ? (db
        .prepare(
          `SELECT a.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
           FROM marketplace_applications a
           LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
           WHERE a.listing_id = ? ORDER BY a.created_at DESC`
        )
        .all(row.id) as Parameters<typeof serializeApplication>[0][]).map((app) => ({
        ...serializeApplication(app),
        profile: profileForClient(app.applicant_id),
      }))
    : [];
  res.json({
    listing,
    isOwner,
    application: ownApplication ? serializeApplication(ownApplication) : null,
    applications,
  });
});

marketplaceRouter.patch("/listings/:id", (req: Request, res: Response) => {
  const row = listingById(routeId(req));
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
    getDb()
      .prepare("UPDATE marketplace_listings SET status = ?, updated_at = ? WHERE id = ?")
      .run(body.status, new Date().toISOString(), row.id);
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
    getDb()
      .prepare(`UPDATE marketplace_listings SET title = ?, summary = ?, description = ?, skills_json = ?, project_type = ?, budget = ?, timeline = ?, location = ?, updated_at = ? WHERE id = ?`)
      .run(title.trim(), summary.trim(), description.trim(), JSON.stringify(jsonArray(body.skills)), projectType.trim(), budget.trim(), timeline.trim(), typeof location === "string" ? location.trim().slice(0, 120) || null : null, new Date().toISOString(), row.id);
  }
  res.json({ listing: serializeListing(listingById(row.id)!) });
});

marketplaceRouter.get("/attachments/:id", async (req: Request, res: Response) => {
  const item = getDb()
    .prepare(
      `SELECT a.*, l.status, l.owner_id FROM marketplace_attachments a
       JOIN marketplace_listings l ON l.id = a.listing_id WHERE a.id = ?`
    )
    .get(routeId(req)) as
    | { stored_name: string; original_name: string; listing_id: string; owner_id: string; status: string; storage_bucket: string | null; storage_object_path: string | null }
    | undefined;
  if (!item) {
    res.status(404).json({ error: "Attachment not found." });
    return;
  }
  const isApplicant = getDb()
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
  res.download(path.join(uploadDir, item.stored_name), item.original_name);
});

marketplaceRouter.get("/profile", (req: Request, res: Response) => {
  res.json({ profile: profileFor(req.user!.id) });
});

marketplaceRouter.put("/profile", (req: Request, res: Response) => {
  const {
    headline,
    role,
    experience,
    availability,
    location,
    bio,
    githubUrl,
    linkedinUrl,
    instagramUrl,
    showBriefReadyProjects,
    allowClientViewProfile,
  } = req.body ?? {};
  const safeUrl = (value: unknown) => {
    if (typeof value !== "string" || !value.trim()) return "";
    try {
      const url = new URL(value.trim());
      return ["http:", "https:"].includes(url.protocol) ? url.toString() : "";
    } catch {
      return "";
    }
  };
  const portfolioLinks = (Array.isArray(req.body?.portfolioLinks) ? req.body.portfolioLinks : [])
    .slice(0, 12)
    .map((item: { label?: unknown; url?: unknown }) => ({
      label: typeof item?.label === "string" ? item.label.trim().slice(0, 80) : "Portfolio",
      url: safeUrl(item?.url),
    }))
    .filter((item: { url: string }) => item.url);
  const db = getDb();
  db.prepare(
    `INSERT INTO marketplace_profiles
       (user_id, headline, role, experience, availability, location, bio, skills_json, github_url, linkedin_url,
        instagram_url, portfolio_links_json, show_briefready_projects, allow_client_view_profile, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET headline=excluded.headline, role=excluded.role,
       experience=excluded.experience, availability=excluded.availability, location=excluded.location,
       bio=excluded.bio, skills_json=excluded.skills_json, github_url=excluded.github_url,
       linkedin_url=excluded.linkedin_url, instagram_url=excluded.instagram_url,
       portfolio_links_json=excluded.portfolio_links_json,
       show_briefready_projects=excluded.show_briefready_projects,
       allow_client_view_profile=excluded.allow_client_view_profile, updated_at=excluded.updated_at`
  ).run(
    req.user!.id,
    typeof headline === "string" ? headline.trim().slice(0, 120) : "",
    typeof role === "string" ? role.trim().slice(0, 100) : "",
    typeof experience === "string" ? experience.trim().slice(0, 100) : "",
    typeof availability === "string" ? availability.trim().slice(0, 120) : "",
    typeof location === "string" ? location.trim().slice(0, 120) : "",
    typeof bio === "string" ? bio.trim().slice(0, 1200) : "",
    JSON.stringify(jsonArray(req.body?.skills)),
    safeUrl(githubUrl),
    safeUrl(linkedinUrl),
    safeUrl(instagramUrl),
    JSON.stringify(portfolioLinks),
    showBriefReadyProjects ? 1 : 0,
    allowClientViewProfile ? 1 : 0,
    new Date().toISOString()
  );
  res.json({ profile: profileFor(req.user!.id) });
});

marketplaceRouter.post("/listings/:id/applications", (req: Request, res: Response) => {
  const listing = listingById(routeId(req));
  if (!listing || listing.status !== "open") {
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
  try {
    db.prepare(
      `INSERT INTO marketplace_applications (id, listing_id, applicant_id, proposal, proposed_changes, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?)`
    ).run(id, listing.id, req.user!.id, proposal.slice(0, 8000), proposedChanges.slice(0, 5000), now, now);
  } catch {
    res.status(409).json({ error: "You have already applied to this listing." });
    return;
  }
  const displayName = (req.user!.displayName || "").trim() || "BriefReady member";
  res.status(201).json({ application: serializeApplication({ id, listing_id: listing.id, applicant_id: req.user!.id, proposal, proposed_changes: proposedChanges, status: "submitted", created_at: now, updated_at: now, display_name: displayName }) });
});

marketplaceRouter.patch("/applications/:id", (req: Request, res: Response) => {
  const app = isParticipant(routeId(req), req.user!.id);
  if (!app) {
    res.status(404).json({ error: "Application not found." });
    return;
  }
  const listing = listingById(app.listing_id)!;
  if (listing.owner_id === req.user!.id) {
    const status = req.body?.status;
    if (typeof status !== "string" || !["changes_requested", "accepted", "declined"].includes(status)) {
      res.status(400).json({ error: "Choose request changes, accept, or decline." });
      return;
    }
    getDb()
      .prepare("UPDATE marketplace_applications SET status = ?, updated_at = ? WHERE id = ?")
      .run(status, new Date().toISOString(), app.id);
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
    getDb()
      .prepare("UPDATE marketplace_applications SET proposal = ?, proposed_changes = ?, status = 'submitted', updated_at = ? WHERE id = ?")
      .run(proposal.slice(0, 8000), proposedChanges.slice(0, 5000), new Date().toISOString(), app.id);
  }
  const updated = getDb()
    .prepare(
      `SELECT a.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_applications a
       LEFT JOIN marketplace_profiles mp ON mp.user_id = a.applicant_id
       WHERE a.id = ?`
    )
    .get(app.id) as Parameters<typeof serializeApplication>[0];
  res.json({ application: serializeApplication(updated) });
});

marketplaceRouter.get("/applications/:id", (req: Request, res: Response) => {
  const app = isParticipant(routeId(req), req.user!.id);
  if (!app || ![app.applicant_id, app.owner_id].includes(req.user!.id)) {
    res.status(404).json({ error: "Conversation not found." });
    return;
  }
  const listing = listingById(app.listing_id)!;
  const applicantProfile = getDb()
    .prepare("SELECT display_name FROM marketplace_profiles WHERE user_id = ?")
    .get(app.applicant_id) as { display_name: string } | undefined;
  res.json({
    application: serializeApplication({
      ...app,
      display_name: applicantProfile?.display_name?.trim() || "BriefReady member",
    }),
    listing: serializeListing(listing),
    profile: app.applicant_id === req.user!.id
      ? profileFor(app.applicant_id)
      : profileForClient(app.applicant_id),
    viewerIsApplicant: app.applicant_id === req.user!.id,
  });
});

marketplaceRouter.get("/applications/:id/messages", (req: Request, res: Response) => {
  const app = isParticipant(routeId(req), req.user!.id);
  if (!app || ![app.applicant_id, app.owner_id].includes(req.user!.id)) {
    res.status(404).json({ error: "Conversation not found." });
    return;
  }
  const messages = getDb()
    .prepare(
      `SELECT m.*, COALESCE(NULLIF(mp.display_name, ''), 'BriefReady member') AS display_name
       FROM marketplace_messages m
       LEFT JOIN marketplace_profiles mp ON mp.user_id = m.sender_id
       WHERE m.application_id = ? ORDER BY m.created_at ASC`
    )
    .all(app.id) as Array<{ id: string; application_id: string; sender_id: string; body: string; created_at: string; display_name: string }>;
  res.json({ messages: messages.map((message) => ({ id: message.id, applicationId: message.application_id, senderId: message.sender_id, senderName: message.display_name, body: message.body, createdAt: message.created_at })) });
});

marketplaceRouter.post("/applications/:id/messages", (req: Request, res: Response) => {
  const app = isParticipant(routeId(req), req.user!.id);
  if (!app || ![app.applicant_id, app.owner_id].includes(req.user!.id)) {
    res.status(404).json({ error: "Conversation not found." });
    return;
  }
  const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
  if (!body || body.length > 5000) {
    res.status(400).json({ error: "Messages must be between 1 and 5,000 characters." });
    return;
  }
  const id = `msg_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  getDb()
    .prepare("INSERT INTO marketplace_messages (id, application_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, app.id, req.user!.id, body, createdAt);
  const senderName = (req.user!.displayName || "").trim() || "BriefReady member";
  res.status(201).json({ message: { id, applicationId: app.id, senderId: req.user!.id, senderName, body, createdAt } });
});

// Keep file upload errors inside the API's normal JSON response shape.
marketplaceRouter.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Each attachment must be 10 MB or smaller." : "You can attach up to five files." });
    return;
  }
  res.status(500).json({ error: "Marketplace request failed." });
});
