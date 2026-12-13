import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-post-merge-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "post-merge.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-post-merge-audit-key-32b";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb, STORAGE_DIR } = await import("./db.js");
const { createSupabaseTestUser } = await import("./testAuthHelper.js");
const {
  BUCKET_GENERATED,
  BUCKET_ORIGINALS,
  clearVerifiedTokenCacheForUser,
  deletePrivateStorageObjects,
  getSupabaseAdminClient,
} = await import("./supabase.js");
const { validateAndGuardAnalysis } = await import("./reasoning/validator.js");

const SUPABASE_URL = (process.env.SUPABASE_URL || "").trim();
const SUPABASE_PUBLISHABLE_KEY = (
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  ""
).trim();

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

const cleanups: Array<() => Promise<void>> = [];

async function connectTestPg(): Promise<pg.Client> {
  const dbUrl = process.env.DATABASE_URL!;
  const parsed = new URL(dbUrl);
  const password = decodeURIComponent(parsed.password);
  const database = parsed.pathname.replace(/^\//, "") || "postgres";
  const ref = parsed.hostname
    .replace(/^db\./, "")
    .replace(/\.supabase\.co$/, "");

  const direct = new pg.Client({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 4000,
  });
  try {
    await direct.connect();
    return direct;
  } catch {
    const pooler = new pg.Client({
      host:
        process.env.SUPABASE_DB_POOLER_HOST ||
        "aws-1-ap-northeast-2.pooler.supabase.com",
      port: Number(process.env.SUPABASE_DB_POOLER_PORT || 5432),
      database,
      user: `postgres.${ref}`,
      password,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 8000,
    });
    await pooler.connect();
    return pooler;
  }
}

async function createAuthedClientUser(displayName: string, prefix: string) {
  const admin = getSupabaseAdminClient();
  const unique = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
  const email = `${prefix}-${unique}@briefready-test.local`;
  const password = `AuditPass!${crypto.randomBytes(6).toString("hex")}`;

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: displayName },
  });
  assert.ifError(createErr);
  assert.ok(created.user);

  const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: signedIn, error: signInErr } =
    await client.auth.signInWithPassword({ email, password });
  assert.ifError(signInErr);
  assert.ok(signedIn.session?.access_token);

  const cleanup = async () => {
    await admin.auth.admin.deleteUser(created.user!.id).catch(() => undefined);
  };
  cleanups.push(cleanup);

  return {
    id: created.user.id,
    email,
    password,
    token: signedIn.session.access_token,
    client,
    cleanup,
  };
}

test(
  "1. Live Supabase RLS on all 6 marketplace_* tables and legacy public.users removal",
  { timeout: 120000 },
  async () => {
    const pgClient = await connectTestPg();
    try {
      const legacyUsersCheck = await pgClient.query<{ exists: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'users'
         ) AS exists`
      );
      assert.equal(legacyUsersCheck.rows[0]?.exists, false);

      const rlsRes = await pgClient.query<{
        relname: string;
        relrowsecurity: boolean;
      }>(
        `SELECT c.relname, c.relrowsecurity
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'marketplace_%'
         ORDER BY c.relname`
      );
      assert.equal(rlsRes.rows.length, 6);
      for (const row of rlsRes.rows) {
        assert.equal(
          row.relrowsecurity,
          true,
          `${row.relname} must have RLS enabled`
        );
      }

      const anonPrivs = await pgClient.query<{
        table_name: string;
        privilege_type: string;
      }>(
        `SELECT table_name, privilege_type
         FROM information_schema.role_table_grants
         WHERE table_schema = 'public'
           AND table_name LIKE 'marketplace_%'
           AND grantee IN ('anon', 'PUBLIC')`
      );
      assert.equal(anonPrivs.rows.length, 0);
    } finally {
      await pgClient.end();
    }

    const userA = await createAuthedClientUser("RLS Owner", "rls-a");
    const userB = await createAuthedClientUser("RLS Applicant", "rls-b");
    const userC = await createAuthedClientUser("RLS Stranger", "rls-c");

    const anonClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    for (const tbl of [
      "marketplace_profiles",
      "marketplace_listings",
      "marketplace_attachments",
      "marketplace_applications",
      "marketplace_messages",
    ]) {
      const res = await anonClient.from(tbl).select("*");
      assert.ok(
        res.error || (res.data?.length ?? 0) === 0,
        `Anon must not read ${tbl}`
      );
    }

    const suffix = crypto.randomBytes(4).toString("hex");
    const now = new Date().toISOString();
    const openListingId = `mkt_open_${suffix}`;
    const closedListingId = `mkt_closed_${suffix}`;
    const appId = `app_${suffix}`;
    const msgId = `msg_${suffix}`;

    const insProfB = await userB.client.from("marketplace_profiles").insert({
      user_id: userB.id,
      display_name: "RLS Applicant",
      headline: "Secret headline",
      allow_client_view_profile: 0,
      updated_at: now,
    });
    assert.ifError(insProfB.error);

    // Unrelated user cannot read Applicant profile
    const aReadHiddenProf = await userA.client
      .from("marketplace_profiles")
      .select("*")
      .eq("user_id", userB.id);
    assert.equal(aReadHiddenProf.data?.length ?? 0, 0);

    // Owner inserts open + closed listings
    assert.ifError(
      (
        await userA.client.from("marketplace_listings").insert([
          {
            id: openListingId,
            owner_id: userA.id,
            title: "Open RLS Listing",
            summary: "Open summary",
            description: "Open description",
            project_type: "Software development",
            budget: "1000",
            timeline: "2w",
            status: "open",
            created_at: now,
            updated_at: now,
          },
          {
            id: closedListingId,
            owner_id: userA.id,
            title: "Closed RLS Listing",
            summary: "Closed summary",
            description: "Closed description",
            project_type: "Software development",
            budget: "1000",
            timeline: "2w",
            status: "closed",
            created_at: now,
            updated_at: now,
          },
        ])
      ).error
    );

    // Non-owner cannot see closed listing, cannot update open listing, cannot forge owner_id
    const bClosed = await userB.client
      .from("marketplace_listings")
      .select("*")
      .eq("id", closedListingId);
    assert.equal(bClosed.data?.length ?? 0, 0);

    const bUpdateA = await userB.client
      .from("marketplace_listings")
      .update({ title: "Hijacked" })
      .eq("id", openListingId)
      .select("*");
    assert.equal(bUpdateA.data?.length ?? 0, 0);

    const cForge = await userC.client.from("marketplace_listings").insert({
      id: `mkt_forge_${suffix}`,
      owner_id: userA.id,
      title: "Forged",
      summary: "s",
      description: "d",
      project_type: "Other",
      budget: "1",
      timeline: "1d",
      created_at: now,
      updated_at: now,
    });
    assert.ok(cForge.error);

    // Applicant B applies to open listing; Stranger C cannot see application
    assert.ifError(
      (
        await userB.client.from("marketplace_applications").insert({
          id: appId,
          listing_id: openListingId,
          applicant_id: userB.id,
          proposal: "RLS verified proposal",
          status: "submitted",
          created_at: now,
          updated_at: now,
        })
      ).error
    );

    const cReadApps = await userC.client
      .from("marketplace_applications")
      .select("*")
      .eq("id", appId);
    assert.equal(cReadApps.data?.length ?? 0, 0);

    // Before allow_client_view_profile = 1, Owner A still cannot read Applicant B profile directly
    const aReadStillHidden = await userA.client
      .from("marketplace_profiles")
      .select("*")
      .eq("user_id", userB.id);
    assert.equal(aReadStillHidden.data?.length ?? 0, 0);

    // Enable allow_client_view_profile = 1 -> Owner A can read Applicant B profile, Stranger C still cannot
    assert.ifError(
      (
        await userB.client
          .from("marketplace_profiles")
          .update({ allow_client_view_profile: 1 })
          .eq("user_id", userB.id)
      ).error
    );
    const aReadVisible = await userA.client
      .from("marketplace_profiles")
      .select("*")
      .eq("user_id", userB.id);
    assert.equal(aReadVisible.data?.length, 1);
    const cReadNotApplicantOwner = await userC.client
      .from("marketplace_profiles")
      .select("*")
      .eq("user_id", userB.id);
    assert.equal(cReadNotApplicantOwner.data?.length ?? 0, 0);

    // Private message readable by A & B, blocked for Stranger C
    assert.ifError(
      (
        await userB.client.from("marketplace_messages").insert({
          id: msgId,
          application_id: appId,
          sender_id: userB.id,
          body: "Confidential chat note",
          created_at: now,
        })
      ).error
    );
    const aReadMsgs = await userA.client
      .from("marketplace_messages")
      .select("*")
      .eq("application_id", appId);
    assert.equal(aReadMsgs.data?.length, 1);
    const cReadMsgs = await userC.client
      .from("marketplace_messages")
      .select("*")
      .eq("application_id", appId);
    assert.equal(cReadMsgs.data?.length ?? 0, 0);

    const cInsertMsg = await userC.client.from("marketplace_messages").insert({
      id: `msg_forge_${suffix}`,
      application_id: appId,
      sender_id: userC.id,
      body: "Intruder",
      created_at: now,
    });
    assert.ok(cInsertMsg.error);
  }
);

test(
  "2 & 3. Enhanced Profile 4-state Privacy Matrix, URL XSS sanitization & Attachment MIME Validation",
  { timeout: 120000 },
  async () => {
    const owner = await createSupabaseTestUser("Matrix Owner", "mat-owner");
    const applicant = await createSupabaseTestUser("Matrix Pro", "mat-pro");
    const stranger = await createSupabaseTestUser("Matrix Stranger", "mat-str");
    cleanups.push(owner.cleanup, applicant.cleanup, stranger.cleanup);

    // Create a BriefReady project for the applicant
    const projRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${applicant.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Portfolio Showcase App",
        category: "SaaS",
        processing_mode: "offline",
      }),
    });
    assert.equal(projRes.status, 201);

    // Malicious attachment (.exe / .html / .svg) rejected with 400 and leaves zero disk files
    const mktDir = path.resolve(path.dirname(STORAGE_DIR), "marketplace");
    const beforeFiles = new Set(
      fs.existsSync(mktDir) ? fs.readdirSync(mktDir) : []
    );

    const badForm = new FormData();
    badForm.set("title", "Disallowed file test");
    badForm.set("summary", "Should reject exe");
    badForm.set("description", "Attempt upload of executable");
    badForm.set("project_type", "Software development");
    badForm.set("budget", "1000");
    badForm.set("timeline", "1w");
    badForm.append(
      "attachments",
      new Blob(["MZ_BAD"], { type: "application/x-msdownload" }),
      "payload.exe"
    );
    const badRes = await fetch(`${baseUrl}/api/marketplace/listings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${owner.token}` },
      body: badForm,
    });
    assert.equal(badRes.status, 400);
    const badJson = (await badRes.json()) as { error: string };
    assert.match(badJson.error, /Unsupported attachment file type/i);
    const afterFiles = fs.existsSync(mktDir) ? fs.readdirSync(mktDir) : [];
    const leftover = afterFiles.filter((f) => !beforeFiles.has(f));
    assert.equal(leftover.length, 0);

    // Valid listing with valid attachment
    const goodForm = new FormData();
    goodForm.set("title", "Privacy Matrix Listing");
    goodForm.set("summary", "Verify all 4 toggle combinations");
    goodForm.set("description", "Full privacy matrix check");
    goodForm.set("project_type", "Design & creative");
    goodForm.set("budget", "₹50,000");
    goodForm.set("timeline", "3 weeks");
    goodForm.append(
      "attachments",
      new Blob(["Valid spec text"], { type: "text/plain" }),
      "spec.txt"
    );
    const createdRes = await fetch(`${baseUrl}/api/marketplace/listings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${owner.token}` },
      body: goodForm,
    });
    assert.equal(createdRes.status, 201);
    const { listing } = (await createdRes.json()) as {
      listing: { id: string; attachments: Array<{ id: string }> };
    };
    const attachmentId = listing.attachments[0].id;

    // Apply as applicant
    const appRes = await fetch(
      `${baseUrl}/api/marketplace/listings/${listing.id}/applications`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${applicant.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ proposal: "Ready to collaborate" }),
      }
    );
    assert.equal(appRes.status, 201);
    const { application } = (await appRes.json()) as {
      application: { id: string };
    };

    // Attempt XSS URLs + test all 4 privacy flag states: OFF/OFF, OFF/ON, ON/OFF, ON/ON
    const putProfile = async (
      allowClientViewProfile: boolean,
      showBriefReadyProjects: boolean
    ) => {
      const res = await fetch(`${baseUrl}/api/marketplace/profile`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${applicant.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          headline: "Principal Designer",
          role: "Product Designer",
          experience: "6 years",
          availability: "Immediate",
          location: "Pune",
          bio: "Design systems specialist",
          skills: ["Figma", "React"],
          githubUrl: "javascript:alert(1)",
          linkedinUrl: "https://linkedin.com/in/matrix-pro",
          instagramUrl: "data:text/html,<script>alert(1)</script>",
          portfolioLinks: [
            { label: "Bad", url: "javascript:void(0)" },
            { label: "Good", url: "https://portfolio.example.com/work" },
          ],
          allowClientViewProfile,
          showBriefReadyProjects,
        }),
      });
      assert.equal(res.status, 200);
      return (await res.json()) as {
        profile: {
          githubUrl: string;
          linkedinUrl: string;
          instagramUrl: string;
          portfolioLinks: Array<{ label: string; url: string }>;
        };
      };
    };

    const readOwnerView = async () => {
      const res = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}`, {
        headers: { Authorization: `Bearer ${owner.token}` },
      });
      assert.equal(res.status, 200);
      const data = (await res.json()) as {
        applications: Array<{
          profile: {
            headline: string;
            linkedinUrl: string;
            portfolioLinks: Array<{ label: string; url: string }>;
            allowClientViewProfile: boolean;
            showBriefReadyProjects: boolean;
            briefReadyProjects: Array<{ name: string }>;
          };
        }>;
      };
      return data.applications[0].profile;
    };

    // 1) OFF / OFF
    const p1 = await putProfile(false, false);
    assert.equal(p1.profile.githubUrl, "");
    assert.equal(p1.profile.instagramUrl, "");
    assert.deepEqual(p1.profile.portfolioLinks, [
      { label: "Good", url: "https://portfolio.example.com/work" },
    ]);
    const v1 = await readOwnerView();
    assert.equal(v1.allowClientViewProfile, false);
    assert.equal(v1.headline, "");
    assert.equal(v1.linkedinUrl, "");
    assert.deepEqual(v1.briefReadyProjects, []);

    // 2) OFF / ON -> profile fields hidden, BriefReady projects visible
    await putProfile(false, true);
    const v2 = await readOwnerView();
    assert.equal(v2.allowClientViewProfile, false);
    assert.equal(v2.headline, "");
    assert.equal(v2.briefReadyProjects[0]?.name, "Portfolio Showcase App");

    // 3) ON / OFF -> profile fields visible, BriefReady projects hidden
    await putProfile(true, false);
    const v3 = await readOwnerView();
    assert.equal(v3.allowClientViewProfile, true);
    assert.equal(v3.headline, "Principal Designer");
    assert.equal(v3.linkedinUrl, "https://linkedin.com/in/matrix-pro");
    assert.deepEqual(v3.briefReadyProjects, []);

    // 4) ON / ON -> both visible
    await putProfile(true, true);
    const v4 = await readOwnerView();
    assert.equal(v4.allowClientViewProfile, true);
    assert.equal(v4.headline, "Principal Designer");
    assert.equal(v4.briefReadyProjects[0]?.name, "Portfolio Showcase App");

    // Stranger cannot see applications or chat or closed listing's attachment
    const strangerListing = await fetch(
      `${baseUrl}/api/marketplace/listings/${listing.id}`,
      { headers: { Authorization: `Bearer ${stranger.token}` } }
    );
    const strData = (await strangerListing.json()) as { applications: unknown[] };
    assert.deepEqual(strData.applications, []);

    const strangerChat = await fetch(
      `${baseUrl}/api/marketplace/applications/${application.id}`,
      { headers: { Authorization: `Bearer ${stranger.token}` } }
    );
    assert.equal(strangerChat.status, 404);

    // Close listing -> attachment blocked (404) for stranger, allowed for applicant & owner
    await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${owner.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "closed" }),
    });
    const closedAttStranger = await fetch(
      `${baseUrl}/api/marketplace/attachments/${attachmentId}`,
      { headers: { Authorization: `Bearer ${stranger.token}` } }
    );
    assert.equal(closedAttStranger.status, 404);
    const closedAttApplicant = await fetch(
      `${baseUrl}/api/marketplace/attachments/${attachmentId}`,
      { headers: { Authorization: `Bearer ${applicant.token}` } }
    );
    assert.equal(closedAttApplicant.status, 200);
    assert.equal(await closedAttApplicant.text(), "Valid spec text");

    // Cleanup Storage object uploaded for attachment
    const attRow = (await getDb()
      .prepare("SELECT stored_name, storage_bucket, storage_object_path FROM marketplace_attachments WHERE id = ?")
      .get(attachmentId)) as {
      stored_name: string;
      storage_bucket: string | null;
      storage_object_path: string | null;
    } | undefined;
    if (attRow) {
      fs.rmSync(path.join(mktDir, attRow.stored_name), { force: true });
      if (attRow.storage_bucket && attRow.storage_object_path) {
        await deletePrivateStorageObjects({
          useAdmin: true,
          bucket: attRow.storage_bucket,
          paths: [attRow.storage_object_path],
        }).catch(() => undefined);
      }
    }
  }
);

test(
  "4. Fail-closed backend authentication for suspended or missing profiles",
  { timeout: 60000 },
  async () => {
    const user = await createSupabaseTestUser("Status Check", "failclosed");
    cleanups.push(user.cleanup);
    const admin = getSupabaseAdminClient();

    // Active user succeeds initially
    const okRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    assert.equal(okRes.status, 200);

    // Suspend user in public.profiles -> backend must reject 401
    const { error: suspErr } = await admin
      .from("profiles")
      .update({ account_status: "suspended" })
      .eq("id", user.user.id);
    assert.ifError(suspErr);
    clearVerifiedTokenCacheForUser(user.user.id);

    const suspRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    assert.equal(suspRes.status, 401);

    // Delete profile row temporarily -> backend must fail closed with 401
    const { error: delProfErr } = await admin
      .from("profiles")
      .delete()
      .eq("id", user.user.id);
    assert.ifError(delProfErr);
    clearVerifiedTokenCacheForUser(user.user.id);

    const missingProfRes = await fetch(`${baseUrl}/api/projects`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    assert.equal(missingProfRes.status, 401);
  }
);

test(
  "5 & 6. Single-project Storage cleanup & full Account Deletion cascade",
  { timeout: 120000 },
  async () => {
    const user = await createSupabaseTestUser("Delete Cascade", "delcascade");
    const other = await createSupabaseTestUser("Other Owner", "delother");
    cleanups.push(user.cleanup, other.cleanup);
    const admin = getSupabaseAdminClient();

    // 5. Project deletion cleans up local + Storage source & export files
    const projRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${user.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Temp Project Cleanup",
        processing_mode: "offline",
      }),
    });
    assert.equal(projRes.status, 201);
    const { project } = (await projRes.json()) as { project: { id: string } };

    const upForm = new FormData();
    upForm.append(
      "files",
      new Blob(["Client scope requirement line"], { type: "text/plain" }),
      "notes.txt"
    );
    const upRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/sources/upload`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${user.token}` },
        body: upForm,
      }
    );
    assert.equal(upRes.status, 201);
    const upJson = (await upRes.json()) as {
      sources: Array<{ storage_object_path: string | null }>;
    };
    const origObjectPath = upJson.sources[0]?.storage_object_path;
    assert.ok(origObjectPath, "Source should upload to Supabase Storage");

    const delProj = await fetch(`${baseUrl}/api/projects/${project.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${user.token}` },
    });
    assert.equal(delProj.status, 200);

    const checkDeletedObj = await admin.storage
      .from(BUCKET_ORIGINALS)
      .download(origObjectPath!);
    assert.ok(checkDeletedObj.error, "Deleted project source must be gone from Storage");

    // 6. Full Account Deletion removes projects, marketplace listings, attachments, applications, messages & auth.users
    const acctProjRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${user.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "Account Cascade Project",
        processing_mode: "offline",
      }),
    });
    assert.equal(acctProjRes.status, 201);

    // Other creates a listing that `user` applies to + sends a chat message
    const otherForm = new FormData();
    otherForm.set("title", "Other Listing");
    otherForm.set("summary", "Summary");
    otherForm.set("description", "Desc");
    otherForm.set("project_type", "Other");
    otherForm.set("budget", "500");
    otherForm.set("timeline", "1w");
    const otherListingRes = await fetch(`${baseUrl}/api/marketplace/listings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${other.token}` },
      body: otherForm,
    });
    const otherListingId = ((await otherListingRes.json()) as { listing: { id: string } }).listing.id;

    const userAppRes = await fetch(
      `${baseUrl}/api/marketplace/listings/${otherListingId}/applications`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${user.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ proposal: "Soon-to-be-deleted proposal" }),
      }
    );
    const userAppId = ((await userAppRes.json()) as { application: { id: string } }).application.id;
    await fetch(`${baseUrl}/api/marketplace/applications/${userAppId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${user.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ body: "Delete me too" }),
    });

    // `user` also owns a listing with an attachment
    const userForm = new FormData();
    userForm.set("title", "User Own Listing");
    userForm.set("summary", "Own Summary");
    userForm.set("description", "Own Desc");
    userForm.set("project_type", "Other");
    userForm.set("budget", "900");
    userForm.set("timeline", "2w");
    userForm.append(
      "attachments",
      new Blob(["Attachment to delete"], { type: "text/plain" }),
      "delete-me.txt"
    );
    const userListingRes = await fetch(`${baseUrl}/api/marketplace/listings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${user.token}` },
      body: userForm,
    });
    assert.equal(userListingRes.status, 201);

    const db = getDb();
    const userAtt = (await db
      .prepare(
        `SELECT a.storage_object_path FROM marketplace_attachments a
         JOIN marketplace_listings l ON l.id = a.listing_id
         WHERE l.owner_id = ?`
      )
      .get(user.user.id)) as { storage_object_path: string | null } | undefined;
    assert.ok(userAtt?.storage_object_path);

    // Wrong confirmation rejected
    const badDel = await fetch(`${baseUrl}/api/auth/account`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${user.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ confirmation: "NOPE" }),
    });
    assert.equal(badDel.status, 400);

    // Valid DELETE confirmation succeeds
    const goodDel = await fetch(`${baseUrl}/api/auth/account`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${user.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ confirmation: "DELETE" }),
    });
    assert.equal(goodDel.status, 200);

    assert.equal(
      (
        (await db
          .prepare("SELECT COUNT(*) AS c FROM projects WHERE owner_id = ?")
          .get(user.user.id)) as { c: number }
      ).c,
      0
    );
    assert.equal(
      (
        (await db
          .prepare("SELECT COUNT(*) AS c FROM marketplace_listings WHERE owner_id = ?")
          .get(user.user.id)) as { c: number }
      ).c,
      0
    );
    assert.equal(
      (
        (await db
          .prepare("SELECT COUNT(*) AS c FROM marketplace_applications WHERE applicant_id = ?")
          .get(user.user.id)) as { c: number }
      ).c,
      0
    );
    assert.equal(
      (
        (await db
          .prepare("SELECT COUNT(*) AS c FROM marketplace_messages WHERE sender_id = ?")
          .get(user.user.id)) as { c: number }
      ).c,
      0
    );

    const dlDeletedAtt = await admin.storage
      .from(BUCKET_ORIGINALS)
      .download(userAtt!.storage_object_path!);
    assert.ok(dlDeletedAtt.error, "Deleted user's marketplace attachment must be removed from Storage");

    const afterAuthCheck = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    assert.equal(afterAuthCheck.status, 401);
  }
);

test(
  "7, 8 & 9. Password Recovery/Reset, Logout Session Revocation, Live OAuth PKCE Redirects & Static API Checks",
  { timeout: 60000 },
  async () => {
    const user = await createAuthedClientUser("Recovery Tester", "rec");
    const admin = getSupabaseAdminClient();

    // Password recovery link generation
    const { data: recLink, error: recErr } = await admin.auth.admin.generateLink({
      type: "recovery",
      email: user.email,
    });
    assert.ifError(recErr);
    assert.ok(recLink.properties?.action_link);

    // Password update
    const newPassword = `UpdatedPass!${crypto.randomBytes(6).toString("hex")}`;
    const { error: updErr } = await user.client.auth.updateUser({
      password: newPassword,
    });
    assert.ifError(updErr);

    const freshClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const oldLogin = await freshClient.auth.signInWithPassword({
      email: user.email,
      password: user.password,
    });
    assert.ok(oldLogin.error, "Old password must be rejected after reset");

    const newLogin = await freshClient.auth.signInWithPassword({
      email: user.email,
      password: newPassword,
    });
    assert.ifError(newLogin.error);
    const activeToken = newLogin.data.session!.access_token;

    // Logout (global scope) invalidates token on backend
    const { error: signOutErr } = await freshClient.auth.signOut({
      scope: "global",
    });
    assert.ifError(signOutErr);
    clearVerifiedTokenCacheForUser(user.id);

    const afterLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    assert.equal(afterLogoutMe.status, 401);

    // Live OAuth settings & PKCE authorize redirects (Google & GitHub)
    const settingsRes = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
    });
    assert.equal(settingsRes.status, 200);
    const settings = (await settingsRes.json()) as {
      external: Record<string, boolean>;
      disable_signup: boolean;
    };
    assert.equal(settings.external.email, true);
    assert.equal(settings.external.google, true);
    assert.equal(settings.external.github, true);
    assert.equal(settings.external.anonymous_users, false);
    assert.equal(settings.disable_signup, false);

    for (const [provider, expectedHost] of [
      ["google", "accounts.google.com"],
      ["github", "github.com"],
    ] as const) {
      const authzUrl = `${SUPABASE_URL}/auth/v1/authorize?provider=${provider}&redirect_to=${encodeURIComponent(
        "http://localhost:5173/auth/callback"
      )}&code_challenge=testchallenge1234567890123456789012345678901234&code_challenge_method=s256`;
      const authzRes = await fetch(authzUrl, { redirect: "manual" });
      assert.equal(authzRes.status, 302);
      const location = authzRes.headers.get("location") || "";
      assert.ok(
        location.includes(expectedHost),
        `${provider} authorize must redirect to ${expectedHost}, got ${location}`
      );
      assert.ok(location.includes("client_id="));
    }

    // Static guard checks on frontend API & auth files
    const apiTs = fs.readFileSync(path.resolve("src/lib/api.ts"), "utf8");
    assert.ok(!apiTs.includes('credentials: "include"'));
    assert.match(apiTs, /downloadMarketplaceAttachment[\s\S]*authenticatedFetch\(/);
    assert.equal(typeof BUCKET_GENERATED, "string");

    // Malformed LLM vague_terms / conflicts / missing_information must never crash validator
    const guardedMalformed = validateAndGuardAnalysis(
      {
        summary: "Test",
        requirements: [],
        vague_terms: [null as never, {} as never, { phrase: undefined } as never],
        conflicts: [null as never, { title: undefined } as never],
        missing_information: [null as never, { field: undefined } as never],
      },
      {
        projectId: "prj_guard",
        projectName: "Guard",
        sources: [],
        evidenceUnits: [],
        ragPassages: [],
      }
    );
    assert.equal(Array.isArray(guardedMalformed.vague_terms), true);
  }
);

test.after(async () => {
  await Promise.all(cleanups.map((fn) => fn().catch(() => undefined)));
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
