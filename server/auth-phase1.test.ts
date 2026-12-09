import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-p1-auth-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "phase1-auth.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-phase1-auth-test-master-key-32b";

const { createApp } = await import("./index.js");
const { closeDbForTest } = await import("./db.js");
const {
  BUCKET_GENERATED,
  BUCKET_ORIGINALS,
  buildGeneratedObjectPath,
  buildOriginalObjectPath,
  createPrivateSignedUrl,
  deletePrivateStorageObjects,
  getSupabaseAdminClient,
  uploadPrivateStorageObject,
  validateSupabaseEnv,
} = await import("./supabase.js");

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY!;

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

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

test("12. Environment Configuration & Secret Isolation Validation", () => {
  const envCheck = validateSupabaseEnv();
  assert.equal(envCheck.ok, true, `Env check issues: ${envCheck.issues.join("; ")}`);
  assert.equal(envCheck.configured, true);
  assert.equal(envCheck.hasAdminKey, true);
  assert.equal(envCheck.missing.length, 0);

  const gitignore = fs.readFileSync(path.resolve(".gitignore"), "utf8");
  assert.match(gitignore, /^\.env$/m);
  assert.match(gitignore, /^\.env\.\*$/m);
  assert.match(gitignore, /^!\.env\.example$/m);

  const envExample = fs.readFileSync(path.resolve(".env.example"), "utf8");
  for (const key of [
    "VITE_SUPABASE_URL=",
    "VITE_SUPABASE_PUBLISHABLE_KEY=",
    "SUPABASE_URL=",
    "SUPABASE_PUBLISHABLE_KEY=",
    "SUPABASE_SECRET_KEY=",
    "BRIEFREADY_ALLOWED_ORIGIN=",
  ]) {
    assert.ok(envExample.includes(key), `.env.example must document ${key}`);
  }
  assert.ok(!envExample.includes("pepwlefcuawgxoxdmlyo"));

  // Ensure no frontend file under src/ references secret/service_role env keys
  const srcFiles: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) srcFiles.push(full);
    }
  };
  walk(path.resolve("src"));
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, "utf8");
    assert.ok(
      !content.includes("SUPABASE_SECRET_KEY") &&
        !content.includes("SUPABASE_SERVICE_ROLE_KEY"),
      `Frontend file ${file} must never reference secret keys`
    );
  }
});

test(
  "1-6. Profiles Schema, Trigger Metadata (Google/GitHub/Missing Email/Avatar), and Duplicate Prevention",
  { timeout: 60000 },
  async () => {
    const pgClient = await connectTestPg();
    try {
      // 1. Verify profiles schema, RLS enabled, and indexes
      const rlsRes = await pgClient.query<{ relrowsecurity: boolean }>(
        `SELECT relrowsecurity FROM pg_class WHERE oid = 'public.profiles'::regclass`
      );
      assert.equal(rlsRes.rows[0]?.relrowsecurity, true);

      const colsRes = await pgClient.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'profiles'`
      );
      const colSet = new Set(colsRes.rows.map((r) => r.column_name));
      for (const expected of [
        "id",
        "email",
        "full_name",
        "avatar_url",
        "role",
        "auth_provider",
        "onboarding_completed",
        "account_status",
        "created_at",
        "updated_at",
      ]) {
        assert.ok(colSet.has(expected), `Missing profiles column: ${expected}`);
      }

      const idxRes = await pgClient.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'profiles'`
      );
      const idxSet = new Set(idxRes.rows.map((r) => r.indexname));
      assert.ok(idxSet.has("idx_profiles_email_unique"));
      assert.ok(idxSet.has("idx_profiles_account_status"));
      assert.ok(idxSet.has("idx_profiles_auth_provider"));

      // Verify OAuth & edge-case trigger behavior inside a rolled-back transaction
      await pgClient.query("BEGIN");
      try {
        const googleId = crypto.randomUUID();
        const githubId = crypto.randomUUID();
        const noEmail1 = crypto.randomUUID();
        const noEmail2 = crypto.randomUUID();

        // 3. Google OAuth metadata (uses 'name' + 'picture', plus attempted role escalation in user_metadata)
        await pgClient.query(
          `INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
           VALUES ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3::jsonb, $4::jsonb, NOW(), NOW())`,
          [
            googleId,
            "Google.Freelancer@Example.com",
            JSON.stringify({ provider: "google", providers: ["google"] }),
            JSON.stringify({
              name: "Google Freelancer",
              picture: "https://lh3.googleusercontent.com/avatar-g",
              role: "admin",
              account_status: "suspended",
            }),
          ]
        );

        const gProf = await pgClient.query(
          `SELECT * FROM public.profiles WHERE id = $1`,
          [googleId]
        );
        assert.equal(gProf.rows.length, 1);
        assert.equal(gProf.rows[0].email, "google.freelancer@example.com");
        assert.equal(gProf.rows[0].full_name, "Google Freelancer");
        assert.equal(
          gProf.rows[0].avatar_url,
          "https://lh3.googleusercontent.com/avatar-g"
        );
        assert.equal(gProf.rows[0].role, "freelancer");
        assert.equal(gProf.rows[0].auth_provider, "google");
        assert.equal(gProf.rows[0].onboarding_completed, false);
        assert.equal(gProf.rows[0].account_status, "active");

        // 4. GitHub OAuth metadata (uses 'user_name' + 'avatar_url')
        await pgClient.query(
          `INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
           VALUES ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, $3::jsonb, $4::jsonb, NOW(), NOW())`,
          [
            githubId,
            "octocat@example.com",
            JSON.stringify({ provider: "github", providers: ["github"] }),
            JSON.stringify({
              user_name: "octocat_dev",
              avatar_url: "https://avatars.githubusercontent.com/u/99?v=4",
            }),
          ]
        );

        const ghProf = await pgClient.query(
          `SELECT * FROM public.profiles WHERE id = $1`,
          [githubId]
        );
        assert.equal(ghProf.rows[0].full_name, "octocat_dev");
        assert.equal(
          ghProf.rows[0].avatar_url,
          "https://avatars.githubusercontent.com/u/99?v=4"
        );
        assert.equal(ghProf.rows[0].auth_provider, "github");
        assert.equal(ghProf.rows[0].role, "freelancer");

        // 5. Missing email & missing avatar handling (two null-email users must succeed cleanly)
        await pgClient.query(
          `INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
           VALUES ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, $2::jsonb, $3::jsonb, NOW(), NOW())`,
          [
            noEmail1,
            JSON.stringify({ provider: "github" }),
            JSON.stringify({ preferred_username: "private_gh_user" }),
          ]
        );
        await pgClient.query(
          `INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
           VALUES ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '{}'::jsonb, '{}'::jsonb, NOW(), NOW())`,
          [noEmail2]
        );

        const pNo1 = await pgClient.query(
          `SELECT * FROM public.profiles WHERE id = $1`,
          [noEmail1]
        );
        const pNo2 = await pgClient.query(
          `SELECT * FROM public.profiles WHERE id = $1`,
          [noEmail2]
        );
        assert.equal(pNo1.rows[0].email, null);
        assert.equal(pNo1.rows[0].full_name, "private_gh_user");
        assert.equal(pNo1.rows[0].avatar_url, null);
        assert.equal(pNo2.rows[0].email, null);
        assert.equal(pNo2.rows[0].full_name, "Freelancer");
        assert.equal(pNo2.rows[0].avatar_url, null);

        // 6. Duplicate profile prevention: PK violation if manual duplicate INSERT attempted
        await assert.rejects(
          pgClient.query(
            `INSERT INTO public.profiles (id, email, full_name) VALUES ($1, 'dup@example.com', 'Dup')`,
            [googleId]
          )
        );
      } finally {
        await pgClient.query("ROLLBACK");
      }
    } finally {
      await pgClient.end();
    }
  }
);

test(
  "2, 7-11. Live Auth Trigger, Profile Ownership/Update Restrictions, Cross-User Domain RLS, Express API & Private Storage Isolation",
  { timeout: 120000 },
  async () => {
    const admin = getSupabaseAdminClient();
    const runId = `${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
    const emailA = `p1-a-${runId}@briefready-test.local`;
    const emailB = `p1-b-${runId}@briefready-test.local`;
    const password = "StrongPassword123!";

    const { data: uA, error: errA } = await admin.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Alpha Freelancer", role: "admin" },
    });
    assert.ifError(errA);
    assert.ok(uA.user);

    const { data: uB, error: errB } = await admin.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Beta Freelancer" },
    });
    assert.ifError(errB);
    assert.ok(uB.user);

    const createdPgProjectIds: string[] = [];

    try {
      const anonClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const clientA = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const loginA = await clientA.auth.signInWithPassword({
        email: emailA,
        password,
      });
      assert.ifError(loginA.error);
      const tokenA = loginA.data.session!.access_token;

      const clientB = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const loginB = await clientB.auth.signInWithPassword({
        email: emailB,
        password,
      });
      assert.ifError(loginB.error);
      const tokenB = loginB.data.session!.access_token;

      // 2 & 7. Profile created automatically; role='freelancer' (ignores metadata role='admin'); ownership enforced
      const anonRead = await anonClient.from("profiles").select("*");
      assert.ok(
        anonRead.error || (anonRead.data?.length ?? 0) === 0,
        "Anon must not read profiles"
      );

      const ownProfA = await clientA
        .from("profiles")
        .select("*")
        .eq("id", uA.user.id)
        .single();
      assert.ifError(ownProfA.error);
      assert.equal(ownProfA.data.role, "freelancer");
      assert.equal(ownProfA.data.account_status, "active");
      assert.equal(ownProfA.data.onboarding_completed, false);
      assert.equal(ownProfA.data.full_name, "Alpha Freelancer");

      const crossProfRead = await clientA
        .from("profiles")
        .select("*")
        .eq("id", uB.user.id);
      assert.equal(crossProfRead.data?.length ?? 0, 0);

      // Client INSERT into profiles must be denied
      const clientInsert = await clientA.from("profiles").insert({
        id: crypto.randomUUID(),
        email: "forged@example.com",
        full_name: "Forged",
      });
      assert.ok(clientInsert.error, "Direct client INSERT into profiles must fail");

      // 8. Profile update restrictions
      const oldUpdatedAt = ownProfA.data.updated_at;
      await new Promise((r) => setTimeout(r, 50));
      const allowedUpdate = await clientA
        .from("profiles")
        .update({
          full_name: "Alpha Updated",
          avatar_url: "https://example.com/avatar.png",
          onboarding_completed: true,
        })
        .eq("id", uA.user.id)
        .select("*")
        .single();
      assert.ifError(allowedUpdate.error);
      assert.equal(allowedUpdate.data.full_name, "Alpha Updated");
      assert.equal(allowedUpdate.data.onboarding_completed, true);
      assert.notEqual(allowedUpdate.data.updated_at, oldUpdatedAt);

      // Protected columns must fail when updated by authenticated client
      for (const badPatch of [
        { role: "admin" },
        { account_status: "suspended" },
        { auth_provider: "github" },
        { email: "hijacked@example.com" },
      ]) {
        const res = await clientA
          .from("profiles")
          .update(badPatch)
          .eq("id", uA.user.id);
        assert.ok(
          res.error,
          `Updating protected field ${Object.keys(badPatch)[0]} must be rejected`
        );
      }

      // Cross-user update & direct DELETE must not affect anything
      const crossUpdate = await clientA
        .from("profiles")
        .update({ full_name: "Tampered" })
        .eq("id", uB.user.id)
        .select("*");
      assert.equal(crossUpdate.data?.length ?? 0, 0);

      const directDelete = await clientA
        .from("profiles")
        .delete()
        .eq("id", uA.user.id);
      assert.ok(directDelete.error, "Direct client DELETE on profiles must fail");

      // 9. Cross-user RLS isolation on Supabase domain table (public.projects)
      const pgProjId = `prj_rls_${runId}`;
      createdPgProjectIds.push(pgProjId);
      const insProjA = await clientA
        .from("projects")
        .insert({
          id: pgProjId,
          owner_id: uA.user.id,
          name: "RLS Protected Project",
          status_label: "Needs Input",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select("*")
        .single();
      assert.ifError(insProjA.error);

      const readProjB = await clientB
        .from("projects")
        .select("*")
        .eq("id", pgProjId);
      assert.equal(readProjB.data?.length ?? 0, 0);

      const forgeProjB = await clientB.from("projects").insert({
        id: `prj_forge_${runId}`,
        owner_id: uA.user.id,
        name: "Forged Owner Project",
        status_label: "Needs Input",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      assert.ok(forgeProjB.error, "Forging another user's owner_id must fail RLS");

      // Express backend checks: no legacy auth endpoints, no unauth /api/auth/me
      const unauthMe = await fetch(`${baseUrl}/api/auth/me`);
      assert.equal(unauthMe.status, 401);

      const legacyReg = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "x@y.com", password: "Password123!" }),
      });
      assert.equal(legacyReg.status, 404);

      const legacyLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "x@y.com", password: "Password123!" }),
      });
      assert.equal(legacyLogin.status, 404);

      const authMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(authMe.status, 200);
      const authMeJson = (await authMe.json()) as {
        user: {
          id: string;
          displayName: string;
          role: string;
          accountType: string;
          onboardingCompleted: boolean;
          isGuest: boolean;
        };
      };
      assert.equal(authMeJson.user.id, uA.user.id);
      assert.equal(authMeJson.user.displayName, "Alpha Updated");
      assert.equal(authMeJson.user.role, "freelancer");
      assert.equal(authMeJson.user.accountType, "freelancer");
      assert.equal(authMeJson.user.onboardingCompleted, true);
      assert.equal(authMeJson.user.isGuest, false);

      // 10 & 11. Private Storage access & unauthorized isolation across both buckets
      const origPath = buildOriginalObjectPath(
        uA.user.id,
        pgProjId,
        "src_1",
        "client-notes.txt"
      );
      const genPath = buildGeneratedObjectPath(
        uA.user.id,
        pgProjId,
        "doc_1",
        "brief.md"
      );

      await uploadPrivateStorageObject({
        accessToken: tokenA,
        bucket: BUCKET_ORIGINALS,
        objectPath: origPath,
        buffer: Buffer.from("Confidential original note", "utf8"),
        contentType: "text/plain",
      });
      await uploadPrivateStorageObject({
        accessToken: tokenA,
        bucket: BUCKET_GENERATED,
        objectPath: genPath,
        buffer: Buffer.from("# Confidential Generated Brief", "utf8"),
        contentType: "text/markdown",
      });

      const signedOrig = await createPrivateSignedUrl({
        accessToken: tokenA,
        bucket: BUCKET_ORIGINALS,
        objectPath: origPath,
      });
      const signedGen = await createPrivateSignedUrl({
        accessToken: tokenA,
        bucket: BUCKET_GENERATED,
        objectPath: genPath,
      });

      const dlOrig = await fetch(signedOrig);
      assert.equal(dlOrig.status, 200);
      assert.equal(await dlOrig.text(), "Confidential original note");

      const dlGen = await fetch(signedGen);
      assert.equal(dlGen.status, 200);
      assert.equal(await dlGen.text(), "# Confidential Generated Brief");

      // Public unsigned access rejected
      const pubTry = await fetch(
        `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_ORIGINALS}/${origPath}`
      );
      assert.ok(pubTry.status >= 400);

      // User B cannot download, upload into, or delete User A's paths
      const bDownload = await clientB.storage
        .from(BUCKET_ORIGINALS)
        .download(origPath);
      assert.ok(bDownload.error);

      const bGenDownload = await clientB.storage
        .from(BUCKET_GENERATED)
        .download(genPath);
      assert.ok(bGenDownload.error);

      const bUploadSpoof = await clientB.storage
        .from(BUCKET_ORIGINALS)
        .upload(
          buildOriginalObjectPath(uA.user.id, pgProjId, "src_spoof", "evil.txt"),
          Buffer.from("spoof"),
          { contentType: "text/plain" }
        );
      assert.ok(bUploadSpoof.error);

      const bDeleteSpoof = await clientB.storage
        .from(BUCKET_ORIGINALS)
        .remove([origPath]);
      // Storage remove either errors or deletes 0 files; verify file still exists for A
      assert.ok(
        bDeleteSpoof.error || (bDeleteSpoof.data?.length ?? 0) === 0,
        "Cross-user storage delete must not remove User A's file"
      );

      // Path traversal & disallowed MIME validation
      assert.throws(() =>
        buildOriginalObjectPath(uA.user.id, "../escape", "src_1", "a.txt")
      );
      await assert.rejects(
        uploadPrivateStorageObject({
          accessToken: tokenA,
          bucket: BUCKET_ORIGINALS,
          objectPath: buildOriginalObjectPath(uA.user.id, pgProjId, "src_exe", "bad.exe"),
          buffer: Buffer.from("MZ"),
          contentType: "application/x-msdownload",
        })
      );

      // Cleanup storage objects as User A
      await deletePrivateStorageObjects({
        accessToken: tokenA,
        bucket: BUCKET_ORIGINALS,
        paths: [origPath],
      });
      await deletePrivateStorageObjects({
        accessToken: tokenA,
        bucket: BUCKET_GENERATED,
        paths: [genPath],
      });
    } finally {
      for (const pid of createdPgProjectIds) {
        await admin.from("projects").delete().eq("id", pid);
      }
      await admin.auth.admin.deleteUser(uA.user.id).catch(() => undefined);
      await admin.auth.admin.deleteUser(uB.user.id).catch(() => undefined);
    }
  }
);

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
