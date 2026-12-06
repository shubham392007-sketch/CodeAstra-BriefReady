import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-supa-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "supabase-integration.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-supabase-test-master-key-32b";

const { createApp } = await import("./index.js");
const { closeDbForTest } = await import("./db.js");
const { getSupabaseAdminClient, BUCKET_ORIGINALS } = await import(
  "./supabase.js"
);

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY!;

test(
  "Supabase Auth, Freelancer Isolation, Private Storage RLS, Signed URLs & Account Deletion",
  { timeout: 120000 },
  async () => {
    const admin = getSupabaseAdminClient();
    const runId = Date.now().toString(36);
    const emailA = `freelancer-a-${runId}@briefready-test.local`;
    const emailB = `freelancer-b-${runId}@briefready-test.local`;
    const password = "StrongPassword123!";

    // 1. Create two confirmed freelancer users in Supabase Auth
    const { data: uA, error: errA } = await admin.auth.admin.createUser({
      email: emailA,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Freelancer Alpha" },
    });
    assert.ifError(errA);
    assert.ok(uA.user);

    const { data: uB, error: errB } = await admin.auth.admin.createUser({
      email: emailB,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Freelancer Beta" },
    });
    assert.ifError(errB);
    assert.ok(uB.user);

    try {
      // 2. Reject invalid credentials
      const clientA = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const badLogin = await clientA.auth.signInWithPassword({
        email: emailA,
        password: "WrongPassword!",
      });
      assert.ok(badLogin.error, "Invalid credentials must be rejected");

      // 3. Valid login for Freelancer A & B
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

      // 4. Reject unauthenticated /api/projects
      const unauthRes = await fetch(`${baseUrl}/api/projects`);
      assert.equal(unauthRes.status, 401);

      // 5. Verify /api/auth/me with Supabase JWT enforces freelancer accountType
      const meRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(meRes.status, 200);
      const meJson = (await meRes.json()) as {
        user: { id: string; accountType: string; isGuest: boolean };
      };
      assert.equal(meJson.user.id, uA.user.id);
      assert.equal(meJson.user.accountType, "freelancer");
      assert.equal(meJson.user.isGuest, false);

      // 6. Create project as A (trying to forge owner_id = uB.user.id must be ignored)
      const createProj = await fetch(`${baseUrl}/api/projects`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          owner_id: uB.user.id,
          name: "Alpha Private Project",
          processing_mode: "offline",
        }),
      });
      assert.equal(createProj.status, 201);
      const { project } = (await createProj.json()) as {
        project: { id: string; owner_id: string };
      };
      assert.equal(
        project.owner_id,
        uA.user.id,
        "Backend must enforce owner_id from verified JWT, not request body"
      );

      // 7. Freelancer B cannot see or access Freelancer A's project
      const listB = await fetch(`${baseUrl}/api/projects`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      const listBJson = (await listB.json()) as { projects: unknown[] };
      assert.equal(listBJson.projects.length, 0);

      const crossProj = await fetch(`${baseUrl}/api/projects/${project.id}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(crossProj.status, 403);

      // 8. Upload TXT source to private Supabase Storage bucket (briefready-originals)
      const fd = new FormData();
      fd.append(
        "files",
        new Blob(["Private client spec for Alpha only."], {
          type: "text/plain",
        }),
        "alpha-spec.txt"
      );
      const upRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/sources/upload`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${tokenA}` },
          body: fd,
        }
      );
      const upBody = await upRes.text();
      assert.equal(upRes.status, 201, `Upload failed: ${upBody}`);
      const upJson = JSON.parse(upBody) as {
        sources: Array<{
          id: string;
          storage_bucket: string | null;
          storage_object_path: string | null;
        }>;
      };
      const uploaded = upJson.sources[0];
      assert.equal(uploaded.storage_bucket, BUCKET_ORIGINALS);
      assert.ok(
        uploaded.storage_object_path?.startsWith(`${uA.user.id}/${project.id}/`),
        "Object path must follow {user_id}/{project_id}/{source_id}/{filename}"
      );

      // 9. Authorized signed URL download succeeds
      const signA = await fetch(
        `${baseUrl}/api/projects/${project.id}/sources/${uploaded.id}/signed-url`,
        { headers: { Authorization: `Bearer ${tokenA}` } }
      );
      assert.equal(signA.status, 200);
      const { signed_url } = (await signA.json()) as { signed_url: string };
      const dlRes = await fetch(signed_url);
      assert.equal(dlRes.status, 200);
      assert.equal(await dlRes.text(), "Private client spec for Alpha only.");

      // 10. Public (unsigned) access to private bucket URL fails
      const publicTry = await fetch(
        `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_ORIGINALS}/${uploaded.storage_object_path}`
      );
      assert.ok(publicTry.status >= 400);

      // 11. Cross-user signed URL & direct Storage download rejected
      const signB = await fetch(
        `${baseUrl}/api/projects/${project.id}/sources/${uploaded.id}/signed-url`,
        { headers: { Authorization: `Bearer ${tokenB}` } }
      );
      assert.equal(signB.status, 403);

      const directB = await clientB.storage
        .from(BUCKET_ORIGINALS)
        .download(uploaded.storage_object_path!);
      assert.ok(directB.error, "Cross-user storage download must fail");

      // 12. Delete source -> Storage object cleaned up
      const delSrc = await fetch(
        `${baseUrl}/api/projects/${project.id}/sources/${uploaded.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${tokenA}` },
        }
      );
      assert.equal(delSrc.status, 200);

      const { data: leftover } = await admin.storage
        .from(BUCKET_ORIGINALS)
        .list(`${uA.user.id}/${project.id}/${uploaded.id}`);
      assert.equal(leftover?.length ?? 0, 0);

      // 13. Account deletion removes data & Auth user cleanly
      const delAccA = await fetch(`${baseUrl}/api/auth/account`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({ confirmation: "DELETE" }),
      });
      assert.equal(delAccA.status, 200);

      const delAccB = await fetch(`${baseUrl}/api/auth/account`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenB}`,
        },
        body: JSON.stringify({ confirmation: "DELETE" }),
      });
      assert.equal(delAccB.status, 200);

      // Confirm deleted Auth users no longer exist
      const checkA = await admin.auth.admin.getUserById(uA.user.id);
      assert.ok(checkA.error || !checkA.data.user);
    } finally {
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
