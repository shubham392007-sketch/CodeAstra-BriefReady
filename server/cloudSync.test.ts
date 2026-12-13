import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-cloudsync-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "cloudsync.db");
process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-cloudsync-test-master-key-32b";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb } = await import("./db.js");
const {
  deleteUserFromCloud,
  hydrateUserFromCloud,
  isCloudSyncEnabled,
  syncProjectToCloud,
} = await import("./cloudSync.js");
const { clearVerifiedTokenCacheForUser, verifySupabaseAccessToken } =
  await import("./supabase.js");

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

test("CloudSync & Token Cache Regression: no SQLite users dependency, expired JWT rejected, no br_session cookie", async () => {
  // 1. Confirm legacy SQLite users & sessions tables are dropped by 009_remove_legacy_sqlite_auth.sql
  const db = getDb();
  const legacyTables = (await db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('users', 'sessions')"
    )
    .all()) as Array<{ name: string }>;
  assert.equal(legacyTables.length, 0);

  // 2. isCloudSyncEnabled() respects explicit BRIEFREADY_DISABLE_CLOUD_SYNC opt-out,
  // and is NOT disabled solely because BRIEFREADY_DB_PATH points to a persistent SQLite file.
  assert.equal(isCloudSyncEnabled(), false);

  const prevDbUrl = process.env.DATABASE_URL;
  const prevDisable = process.env.BRIEFREADY_DISABLE_CLOUD_SYNC;
  const prevDbPath = process.env.BRIEFREADY_DB_PATH;
  try {
    process.env.DATABASE_URL = "postgresql://postgres:test@db.example.supabase.co:5432/postgres";
    process.env.BRIEFREADY_DB_PATH = "/var/data/briefready.db";
    delete process.env.BRIEFREADY_DISABLE_CLOUD_SYNC;
    assert.equal(isCloudSyncEnabled(), true);

    process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
    assert.equal(isCloudSyncEnabled(), false);

    delete process.env.DATABASE_URL;
    delete process.env.BRIEFREADY_DISABLE_CLOUD_SYNC;
    assert.equal(isCloudSyncEnabled(), false);
  } finally {
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    if (prevDisable === undefined) delete process.env.BRIEFREADY_DISABLE_CLOUD_SYNC;
    else process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = prevDisable;
    if (prevDbPath === undefined) delete process.env.BRIEFREADY_DB_PATH;
    else process.env.BRIEFREADY_DB_PATH = prevDbPath;
  }

  // 3. Cloud sync functions never fail with 'no such table: users'
  await syncProjectToCloud("prj_nonexistent");
  await hydrateUserFromCloud("00000000-0000-0000-0000-000000000000");
  await deleteUserFromCloud("00000000-0000-0000-0000-000000000000");

  // 4. Expired or malformed JWTs are rejected before hitting cache or Supabase
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url"
  );
  const expiredPayload = Buffer.from(
    JSON.stringify({ sub: "user-1", exp: Math.floor(Date.now() / 1000) - 60 })
  ).toString("base64url");
  const expiredToken = `${header}.${expiredPayload}.sig`;

  assert.equal(await verifySupabaseAccessToken(expiredToken), null);
  assert.equal(await verifySupabaseAccessToken("not-a-jwt"), null);

  clearVerifiedTokenCacheForUser("00000000-0000-0000-0000-000000000000");

  // 5. /api/auth/me rejects unauthenticated & expired tokens and never sets br_session
  const unauthRes = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(unauthRes.status, 401);
  assert.equal(unauthRes.headers.get("set-cookie"), null);

  const expiredRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });
  assert.equal(expiredRes.status, 401);
  assert.equal(expiredRes.headers.get("set-cookie"), null);
});

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
