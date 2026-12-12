import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { createClient } from "@supabase/supabase-js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-team-collab-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "team-collab.db");
process.env.BRIEFREADY_ENCRYPTION_KEY = "briefready-team-collab-test-key-32b";
process.env.RESEND_API_KEY = "re_test_mock_key_never_logged";
process.env.RESEND_FROM_EMAIL = "BriefReady <invites@briefready.test>";
process.env.APP_BASE_URL = "https://studio.briefready.test";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb } = await import("./db.js");
const { createSupabaseTestUser: rawCreateSupabaseTestUser } = await import("./testAuthHelper.js");

async function createSupabaseTestUser(
  displayName: string,
  emailPrefix: string,
  options?: { role?: "freelancer" | "client" }
) {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (options?.role === "client") {
        const admin = getSupabaseAdminClient();
        const unique = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
        const email = `${emailPrefix}-${unique}@briefready-test.local`;
        const password = `TestPass!${crypto.randomBytes(6).toString("hex")}`;
        const { data: created, error: createErr } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { full_name: displayName, signup_role: "client" },
        });
        if (createErr || !created.user) {
          throw new Error(`Failed to create Supabase test user: ${createErr?.message || "unknown"}`);
        }
        const sb = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: signedIn, error: signInErr } = await sb.auth.signInWithPassword({ email, password });
        if (signInErr || !signedIn.session?.access_token) {
          await admin.auth.admin.deleteUser(created.user.id).catch(() => undefined);
          throw new Error(`Failed to sign in Supabase test user: ${signInErr?.message || "no token"}`);
        }
        return {
          token: signedIn.session.access_token,
          user: { id: created.user.id, email, displayName },
          cleanup: async () => {
            await admin.auth.admin.deleteUser(created.user!.id).catch(() => undefined);
          },
        };
      }
      return await rawCreateSupabaseTestUser(displayName, emailPrefix);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : "";
      if (!msg.includes("fetch failed") || attempt === 3) throw err;
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastErr;
}
const {
  BUCKET_ORIGINALS,
  deletePrivateStorageObjects,
  getSupabaseAdminClient,
  uploadPrivateStorageObject,
} = await import("./supabase.js");
const {
  setEmailSendOverrideForTest,
  validateEmailServiceConfig,
} = await import("./services/emailService.js");
const { resetInviteRateLimiterForTest } = await import("./routes/workspaces.js");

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

after(async () => {
  setEmailSendOverrideForTest(null);
  for (const fn of cleanups.reverse()) {
    await fn().catch(() => undefined);
  }
  closeDbForTest();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function extractInviteTokenFromHtml(html: string): string {
  const match = /\/invite\/([A-Za-z0-9_-]+)/.exec(html);
  assert.ok(match?.[1], "Invitation email HTML must include /invite/<token> link");
  return decodeURIComponent(match[1]);
}

async function apiReq(
  token: string | null,
  method: string,
  routePath: string,
  body?: unknown
) {
  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

test(
  "1. Resend Email Config, Template, Provider Failures, Network Errors & Token Rotation",
  { timeout: 120000 },
  async () => {
    resetInviteRateLimiterForTest();
    const owner = await createSupabaseTestUser("Owner Alice", "collab-owner1");
    cleanups.push(owner.cleanup);

    // Ensure owner workspace exists
    const wsRes = await apiReq(owner.token, "GET", "/api/workspaces");
    assert.equal(wsRes.status, 200);
    const wsId = wsRes.json.owned_workspace_id as string;
    assert.ok(wsId.startsWith("ws_"));

    // Create a project for project access assignment
    const p1Res = await apiReq(owner.token, "POST", "/api/projects", {
      name: "Alpha Scope Project",
      processing_mode: "offline",
    });
    assert.equal(p1Res.status, 201);
    const p1Id = (p1Res.json.project as { id: string }).id;

    // 1A. Missing Resend config -> fails honestly with 503 and records failed delivery
    const prevApiKey = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = "";
    setEmailSendOverrideForTest(null);
    assert.equal(validateEmailServiceConfig().ok, false);

    const missingCfgRes = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      {
        email: "missingcfg@briefready.test",
        role: "editor",
        project_scope: "selected",
        project_assignments: [{ project_id: p1Id, permission: "editor" }],
      }
    );
    assert.equal(missingCfgRes.status, 503);
    assert.equal(missingCfgRes.json.email_delivered, false);
    assert.equal(missingCfgRes.json.delivery_error_code, "EMAIL_NOT_CONFIGURED");
    const missingCfgInvId = (missingCfgRes.json.invitation as { id: string }).id;
    assert.equal(
      (missingCfgRes.json.invitation as { delivery_status: string }).delivery_status,
      "failed"
    );

    // Revoke the failed invite so we keep state clean
    const revFailed = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations/${missingCfgInvId}/revoke`
    );
    assert.equal(revFailed.status, 200);
    process.env.RESEND_API_KEY = prevApiKey;

    // 1B. Provider rejection (e.g. unverified domain) -> 502 + delivery_status='failed'
    setEmailSendOverrideForTest(async () => ({
      data: null,
      error: { statusCode: 403, message: "The domain is not verified." },
    }));

    const rejectedRes = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      {
        email: "rejected@briefready.test",
        role: "viewer",
        project_scope: "selected",
        project_assignments: [{ project_id: p1Id, permission: "viewer" }],
      }
    );
    assert.equal(rejectedRes.status, 502);
    assert.equal(rejectedRes.json.email_delivered, false);
    assert.equal(rejectedRes.json.delivery_error_code, "UNVERIFIED_DOMAIN");

    // 1C. Network failure on resend -> 502 + delivery_status='failed'
    const rejectedInvId = (rejectedRes.json.invitation as { id: string }).id;
    setEmailSendOverrideForTest(async () => {
      throw new Error("ECONNRESET");
    });
    const netFailRes = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations/${rejectedInvId}/resend`
    );
    assert.equal(netFailRes.status, 502);
    assert.equal(netFailRes.json.email_delivered, false);
    assert.equal(netFailRes.json.delivery_error_code, "NETWORK_ERROR");

    // 1D. Successful Resend send + HTML template checks + token hashing + resend rotation
    const sentPayloads: Array<{
      from: string;
      to: string[];
      subject: string;
      html: string;
      text: string;
    }> = [];
    setEmailSendOverrideForTest(async (payload) => {
      sentPayloads.push(payload);
      return { data: { id: `msg_${crypto.randomUUID().slice(0, 8)}` }, error: null };
    });

    const okRes = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations/${rejectedInvId}/resend`
    );
    assert.equal(okRes.status, 200);
    assert.equal(okRes.json.email_delivered, true);
    assert.equal(sentPayloads.length, 1);

    const firstMail = sentPayloads[0];
    assert.deepEqual(firstMail.to, ["rejected@briefready.test"]);
    assert.match(firstMail.html, /BRIEFREADY DOCUMENT STUDIO/i);
    assert.match(firstMail.html, /Owner Alice/i);
    assert.match(firstMail.html, /Alpha Scope Project/i);
    assert.match(firstMail.html, /Security Notice:/i);
    assert.match(firstMail.html, /https:\/\/studio\.briefready\.test\/invite\//);

    const token1 = extractInviteTokenFromHtml(firstMail.html);
    const db = getDb();
    const invRow = (await db
      .prepare("SELECT token_hash FROM workspace_invitations WHERE id = ?")
      .get(rejectedInvId)) as { token_hash: string };
    assert.notEqual(invRow.token_hash, token1);
    assert.equal(
      invRow.token_hash,
      crypto.createHash("sha256").update(token1).digest("hex")
    );

    // Ensure raw token is NOT stored in workspace_activity
    const actRows = (await db
      .prepare("SELECT metadata_json FROM workspace_activity WHERE workspace_id = ?")
      .all(wsId)) as Array<{ metadata_json: string }>;
    for (const a of actRows) {
      assert.equal(a.metadata_json.includes(token1), false);
    }

    // Resend again -> rotates token and invalidates token1 immediately
    const resend2 = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations/${rejectedInvId}/resend`
    );
    assert.equal(resend2.status, 200);
    const token2 = extractInviteTokenFromHtml(sentPayloads[1].html);
    assert.notEqual(token1, token2);

    const inspectOld = await apiReq(null, "POST", "/api/invitations/inspect", {
      token: token1,
    });
    assert.equal(inspectOld.status, 404);

    const inspectNew = await apiReq(null, "POST", "/api/invitations/inspect", {
      token: token2,
    });
    assert.equal(inspectNew.status, 200);
    assert.equal(inspectNew.json.valid, true);
  }
);

test(
  "2. Invitation Validation, Acceptance Security, Email Binding, Expiration & Revocation",
  { timeout: 120000 },
  async () => {
    resetInviteRateLimiterForTest();
    const owner = await createSupabaseTestUser("Owner Bob", "collab-owner2");
    const teammate = await createSupabaseTestUser("Teammate Sam", "collab-sam");
    const wrongUser = await createSupabaseTestUser("Wrong Eve", "collab-eve");
    const clientUser = await createSupabaseTestUser("Client Pat", "collab-client", {
      role: "client",
    });
    cleanups.push(
      owner.cleanup,
      teammate.cleanup,
      wrongUser.cleanup,
      clientUser.cleanup
    );

    const sentTokens: string[] = [];
    setEmailSendOverrideForTest(async (payload) => {
      sentTokens.push(extractInviteTokenFromHtml(payload.html));
      return { data: { id: `msg_${crypto.randomUUID().slice(0, 8)}` }, error: null };
    });

    const wsRes = await apiReq(owner.token, "GET", "/api/workspaces");
    const wsId = wsRes.json.owned_workspace_id as string;

    const p1 = (
      await apiReq(owner.token, "POST", "/api/projects", {
        name: "Public-to-Team Project",
        processing_mode: "offline",
      })
    ).json.project as { id: string };

    // Other user's project (for IDOR test)
    const otherProj = (
      await apiReq(wrongUser.token, "POST", "/api/projects", {
        name: "Eve Private Project",
        processing_mode: "offline",
      })
    ).json.project as { id: string };

    // Invalid email -> 400
    const badEmail = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      { email: "not-an-email", role: "editor", project_scope: "none" }
    );
    assert.equal(badEmail.status, 400);

    // Self-invitation -> 400
    const selfInv = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      { email: owner.user.email, role: "editor", project_scope: "none" }
    );
    assert.equal(selfInv.status, 400);

    // Viewer cannot get editor project assignment -> 400
    const viewerCeiling = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      {
        email: teammate.user.email,
        role: "viewer",
        project_scope: "selected",
        project_assignments: [{ project_id: p1.id, permission: "editor" }],
      }
    );
    assert.equal(viewerCeiling.status, 400);

    // Cross-workspace project assignment IDOR -> 403
    const crossWs = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      {
        email: teammate.user.email,
        role: "editor",
        project_scope: "selected",
        project_assignments: [{ project_id: otherProj.id, permission: "editor" }],
      }
    );
    assert.equal(crossWs.status, 403);

    // Valid invitation to teammate
    const validInv = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      {
        email: teammate.user.email,
        role: "editor",
        project_scope: "selected",
        project_assignments: [{ project_id: p1.id, permission: "editor" }],
      }
    );
    assert.equal(validInv.status, 201);
    const invToken = sentTokens[sentTokens.length - 1];

    // Duplicate pending invitation -> 409
    const dupInv = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      { email: teammate.user.email, role: "viewer", project_scope: "none" }
    );
    assert.equal(dupInv.status, 409);

    // Wrong user cannot accept -> 403
    const wrongAccept = await apiReq(
      wrongUser.token,
      "POST",
      "/api/invitations/accept",
      { token: invToken }
    );
    assert.equal(wrongAccept.status, 403);

    // Client-role user cannot accept -> 403
    const clientAccept = await apiReq(
      clientUser.token,
      "POST",
      "/api/invitations/accept",
      { token: invToken }
    );
    assert.equal(clientAccept.status, 403);

    // Unauthenticated inspect does NOT grant access
    const beforeAcceptProjects = await apiReq(
      teammate.token,
      "GET",
      `/api/projects/${p1.id}`
    );
    assert.equal(beforeAcceptProjects.status, 403);

    // Teammate accepts cleanly -> 200
    const acceptRes = await apiReq(
      teammate.token,
      "POST",
      "/api/invitations/accept",
      { token: invToken }
    );
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.json.accepted, true);

    // Token reuse blocked -> 409
    const reuseRes = await apiReq(
      teammate.token,
      "POST",
      "/api/invitations/accept",
      { token: invToken }
    );
    assert.equal(reuseRes.status, 409);

    // Inviting an existing active member blocked -> 409
    const existingMemberInv = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      { email: teammate.user.email, role: "viewer", project_scope: "none" }
    );
    assert.equal(existingMemberInv.status, 409);

    // Expired invitation blocked -> 410
    const expInvRes = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      { email: wrongUser.user.email, role: "viewer", project_scope: "none" }
    );
    assert.equal(expInvRes.status, 201);
    const expInvId = (expInvRes.json.invitation as { id: string }).id;
    const expToken = sentTokens[sentTokens.length - 1];
    await getDb()
      .prepare("UPDATE workspace_invitations SET expires_at = ? WHERE id = ?")
      .run("2020-01-01T00:00:00.000Z", expInvId);

    const expAccept = await apiReq(
      wrongUser.token,
      "POST",
      "/api/invitations/accept",
      { token: expToken }
    );
    assert.equal(expAccept.status, 410);

    // Revoked invitation blocked -> 410 / 404
    const revInvRes = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      { email: wrongUser.user.email, role: "viewer", project_scope: "none" }
    );
    assert.equal(revInvRes.status, 201);
    const revInvId = (revInvRes.json.invitation as { id: string }).id;
    const revToken = sentTokens[sentTokens.length - 1];

    const doRevoke = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations/${revInvId}/revoke`
    );
    assert.equal(doRevoke.status, 200);

    const revAccept = await apiReq(
      wrongUser.token,
      "POST",
      "/api/invitations/accept",
      { token: revToken }
    );
    assert.equal(revAccept.status, 404);
  }
);

test(
  "3. Role Hierarchy, Project-Level Access Control, Viewer Restrictions & Member Removal",
  { timeout: 120000 },
  async () => {
    resetInviteRateLimiterForTest();
    const owner = await createSupabaseTestUser("Studio Owner", "perm-owner");
    const admin = await createSupabaseTestUser("Studio Admin", "perm-admin");
    const editor = await createSupabaseTestUser("Studio Editor", "perm-editor");
    const viewer = await createSupabaseTestUser("Studio Viewer", "perm-viewer");
    const outsider = await createSupabaseTestUser("Outsider", "perm-outsider");
    cleanups.push(
      owner.cleanup,
      admin.cleanup,
      editor.cleanup,
      viewer.cleanup,
      outsider.cleanup
    );

    const sentTokens: string[] = [];
    setEmailSendOverrideForTest(async (payload) => {
      sentTokens.push(extractInviteTokenFromHtml(payload.html));
      return { data: { id: `msg_${crypto.randomUUID().slice(0, 8)}` }, error: null };
    });

    const wsId = (await apiReq(owner.token, "GET", "/api/workspaces")).json
      .owned_workspace_id as string;

    // Owner creates 2 projects: SharedProj and PrivateProj
    const sharedProj = (
      await apiReq(owner.token, "POST", "/api/projects", {
        name: "Shared Project",
        processing_mode: "offline",
      })
    ).json.project as { id: string };
    const privateProj = (
      await apiReq(owner.token, "POST", "/api/projects", {
        name: "Private Project",
        processing_mode: "offline",
      })
    ).json.project as { id: string };

    // Add a source message to both projects
    const srcShared = await apiReq(
      owner.token,
      "POST",
      `/api/projects/${sharedProj.id}/sources/message`,
      { content: "Customer needs login and invoice export.", source_label: "Email 1" }
    );
    assert.equal(srcShared.status, 201);

    // Invite Admin (all projects), Editor (SharedProj editor), Viewer (SharedProj viewer)
    await apiReq(owner.token, "POST", `/api/workspaces/${wsId}/invitations`, {
      email: admin.user.email,
      role: "admin",
      project_scope: "all",
      project_assignments: [],
    });
    await apiReq(admin.token, "POST", "/api/invitations/accept", {
      token: sentTokens.pop()!,
    });

    await apiReq(owner.token, "POST", `/api/workspaces/${wsId}/invitations`, {
      email: editor.user.email,
      role: "editor",
      project_scope: "selected",
      project_assignments: [{ project_id: sharedProj.id, permission: "editor" }],
    });
    await apiReq(editor.token, "POST", "/api/invitations/accept", {
      token: sentTokens.pop()!,
    });

    await apiReq(owner.token, "POST", `/api/workspaces/${wsId}/invitations`, {
      email: viewer.user.email,
      role: "viewer",
      project_scope: "selected",
      project_assignments: [{ project_id: sharedProj.id, permission: "viewer" }],
    });
    await apiReq(viewer.token, "POST", "/api/invitations/accept", {
      token: sentTokens.pop()!,
    });

    // Outsider cannot read workspace or either project
    assert.equal((await apiReq(outsider.token, "GET", `/api/workspaces/${wsId}`)).status, 403);
    assert.equal((await apiReq(outsider.token, "GET", `/api/projects/${sharedProj.id}`)).status, 403);
    assert.equal((await apiReq(outsider.token, "GET", `/api/projects/${sharedProj.id}/sources`)).status, 403);

    // Editor & Viewer see ONLY SharedProj in /api/projects, never PrivateProj
    const editorProjects = (await apiReq(editor.token, "GET", "/api/projects")).json
      .projects as Array<{ id: string }>;
    assert.deepEqual(
      editorProjects.map((p) => p.id),
      [sharedProj.id]
    );
    assert.equal(
      (await apiReq(editor.token, "GET", `/api/projects/${privateProj.id}`)).status,
      403
    );
    assert.equal(
      (await apiReq(viewer.token, "GET", `/api/projects/${privateProj.id}/sources`)).status,
      403
    );

    // Viewer can READ SharedProj, sources, brief, analysis, RAG, but CANNOT mutate anything
    assert.equal((await apiReq(viewer.token, "GET", `/api/projects/${sharedProj.id}`)).status, 200);
    assert.equal((await apiReq(viewer.token, "GET", `/api/projects/${sharedProj.id}/sources`)).status, 200);
    assert.equal((await apiReq(viewer.token, "GET", `/api/projects/${sharedProj.id}/brief`)).status, 200);
    assert.equal(
      (
        await apiReq(viewer.token, "POST", `/api/projects/${sharedProj.id}/rag/search`, {
          query: "login",
        })
      ).status,
      200
    );
    assert.equal(
      (
        await apiReq(viewer.token, "POST", `/api/projects/${sharedProj.id}/sources/message`, {
          content: "Viewer should fail",
        })
      ).status,
      403
    );
    assert.equal(
      (
        await apiReq(viewer.token, "PATCH", `/api/projects/${sharedProj.id}`, {
          name: "Hacked",
        })
      ).status,
      403
    );
    assert.equal(
      (
        await apiReq(viewer.token, "POST", `/api/projects/${sharedProj.id}/brief/exports`, {
          format: "md",
        })
      ).status,
      403
    );

    // Editor CAN add source message & edit project, CANNOT delete project or manage team
    assert.equal(
      (
        await apiReq(editor.token, "POST", `/api/projects/${sharedProj.id}/sources/message`, {
          content: "Editor added requirement detail.",
          source_label: "Editor Note",
        })
      ).status,
      201
    );
    assert.equal(
      (await apiReq(editor.token, "DELETE", `/api/projects/${sharedProj.id}`)).status,
      403
    );
    assert.equal(
      (
        await apiReq(editor.token, "POST", `/api/workspaces/${wsId}/invitations`, {
          email: "anyone@briefready.test",
          role: "viewer",
          project_scope: "none",
        })
      ).status,
      403
    );
    // Editor & Viewer do not see pending invitations list
    const editorWs = await apiReq(editor.token, "GET", `/api/workspaces/${wsId}`);
    assert.equal(editorWs.status, 200);
    assert.deepEqual(editorWs.json.invitations, []);

    // Lookup member IDs
    const ownerWs = await apiReq(owner.token, "GET", `/api/workspaces/${wsId}`);
    const members = ownerWs.json.members as Array<{ id: string; user_id: string; role: string }>;
    const ownerMem = members.find((m) => m.user_id === owner.user.id)!;
    const adminMem = members.find((m) => m.user_id === admin.user.id)!;
    const editorMem = members.find((m) => m.user_id === editor.user.id)!;
    const viewerMem = members.find((m) => m.user_id === viewer.user.id)!;

    // Admin restrictions: cannot remove owner, cannot demote owner, cannot promote self/others to admin
    assert.equal(
      (
        await apiReq(
          admin.token,
          "DELETE",
          `/api/workspaces/${wsId}/members/${ownerMem.id}`
        )
      ).status,
      403
    );
    assert.equal(
      (
        await apiReq(
          admin.token,
          "PATCH",
          `/api/workspaces/${wsId}/members/${ownerMem.id}/role`,
          { role: "viewer" }
        )
      ).status,
      403
    );
    assert.equal(
      (
        await apiReq(
          admin.token,
          "PATCH",
          `/api/workspaces/${wsId}/members/${editorMem.id}/role`,
          { role: "admin" }
        )
      ).status,
      403
    );
    assert.equal(
      (
        await apiReq(
          admin.token,
          "PATCH",
          `/api/workspaces/${wsId}/members/${adminMem.id}/role`,
          { role: "viewer" }
        )
      ).status,
      403
    );

    // Owner cannot self-remove or self-demote
    assert.equal(
      (
        await apiReq(
          owner.token,
          "DELETE",
          `/api/workspaces/${wsId}/members/${ownerMem.id}`
        )
      ).status,
      403
    );

    // Admin CAN downgrade Editor -> Viewer, which automatically clamps Editor's project permission to Viewer
    const downgradeRes = await apiReq(
      admin.token,
      "PATCH",
      `/api/workspaces/${wsId}/members/${editorMem.id}/role`,
      { role: "viewer" }
    );
    assert.equal(downgradeRes.status, 200);
    assert.equal(
      (
        await apiReq(editor.token, "POST", `/api/projects/${sharedProj.id}/sources/message`, {
          content: "Downgraded editor cannot write",
        })
      ).status,
      403
    );

    // Admin revokes Viewer's project access -> Viewer immediately gets 403 on SharedProj
    const revokeAccess = await apiReq(
      admin.token,
      "PUT",
      `/api/workspaces/${wsId}/members/${viewerMem.id}/project-access`,
      { project_scope: "none", assignments: [] }
    );
    assert.equal(revokeAccess.status, 200);
    assert.equal((await apiReq(viewer.token, "GET", `/api/projects/${sharedProj.id}`)).status, 403);

    // Admin removes Editor -> loses workspace + project access while project data remains intact
    const removeRes = await apiReq(
      admin.token,
      "DELETE",
      `/api/workspaces/${wsId}/members/${editorMem.id}`
    );
    assert.equal(removeRes.status, 200);
    assert.equal((await apiReq(editor.token, "GET", `/api/workspaces/${wsId}`)).status, 403);
    assert.equal((await apiReq(editor.token, "GET", `/api/projects/${sharedProj.id}`)).status, 403);

    // Owner's project and sources are preserved
    const ownerSourcesAfter = await apiReq(
      owner.token,
      "GET",
      `/api/projects/${sharedProj.id}/sources`
    );
    assert.equal(ownerSourcesAfter.status, 200);
    assert.equal((ownerSourcesAfter.json.sources as unknown[]).length, 2);
  }
);

test(
  "4. Live Supabase Postgres RLS & Private Storage Access Enforcement for Collaborators vs Outsiders",
  { timeout: 120000 },
  async () => {
    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      return;
    }

    const owner = await createSupabaseTestUser("RLS WS Owner", "rls-ws-own");
    const viewer = await createSupabaseTestUser("RLS WS Viewer", "rls-ws-vw");
    const outsider = await createSupabaseTestUser("RLS WS Outsider", "rls-ws-out");
    cleanups.push(owner.cleanup, viewer.cleanup, outsider.cleanup);

    const admin = getSupabaseAdminClient();
    const ownerClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${owner.token}` } },
    });
    const viewerClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${viewer.token}` } },
    });
    const outsiderClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${outsider.token}` } },
    });

    const suffix = crypto.randomBytes(4).toString("hex");
    const now = new Date().toISOString();
    const wsId = `ws_rls_${suffix}`;
    const projId = `prj_rls_${suffix}`;
    const memId = `mem_rls_${suffix}`;
    const srcId = `src_rls_${suffix}`;
    const storagePath = `${owner.user.id}/${projId}/${srcId}/shared-spec.txt`;

    cleanups.push(async () => {
      await deletePrivateStorageObjects({
        useAdmin: true,
        bucket: BUCKET_ORIGINALS,
        paths: [storagePath],
      }).catch(() => undefined);
      await admin.from("projects").delete().eq("id", projId);
      await admin.from("workspaces").delete().eq("id", wsId);
    });

    // Owner inserts workspace & project via user-scoped RLS client
    assert.ifError(
      (
        await ownerClient.from("workspaces").insert({
          id: wsId,
          owner_id: owner.user.id,
          name: "RLS Collaboration Studio",
          created_at: now,
          updated_at: now,
        })
      ).error
    );
    assert.ifError(
      (
        await ownerClient.from("projects").insert({
          id: projId,
          owner_id: owner.user.id,
          workspace_id: wsId,
          name: "RLS Shared Project",
          created_at: now,
          updated_at: now,
        })
      ).error
    );

    // Upload private file to Storage
    await uploadPrivateStorageObject({
      accessToken: owner.token,
      bucket: BUCKET_ORIGINALS,
      objectPath: storagePath,
      buffer: Buffer.from("Confidential brief source text", "utf8"),
      contentType: "text/plain",
    });

    // Outsider cannot insert themselves into workspace_members (self-escalation blocked by RLS)
    const selfJoin = await outsiderClient.from("workspace_members").insert({
      id: `mem_evil_${suffix}`,
      workspace_id: wsId,
      user_id: outsider.user.id,
      email: outsider.user.email,
      display_name: "Evil",
      role: "owner",
      status: "active",
      project_scope: "all",
      joined_at: now,
      created_at: now,
      updated_at: now,
    });
    assert.ok(selfJoin.error, "RLS must block unauthorized self-join into workspace");

    // Grant viewer membership + selected project viewer access
    assert.ifError(
      (
        await ownerClient.from("workspace_members").insert({
          id: memId,
          workspace_id: wsId,
          user_id: viewer.user.id,
          email: viewer.user.email,
          display_name: "Viewer",
          role: "viewer",
          status: "active",
          project_scope: "selected",
          invited_by: owner.user.id,
          joined_at: now,
          created_at: now,
          updated_at: now,
        })
      ).error
    );
    assert.ifError(
      (
        await ownerClient.from("workspace_project_access").insert({
          id: `wpa_rls_${suffix}`,
          workspace_id: wsId,
          project_id: projId,
          member_id: memId,
          user_id: viewer.user.id,
          permission: "viewer",
          granted_by: owner.user.id,
          created_at: now,
          updated_at: now,
        })
      ).error
    );

    // Viewer CAN read shared project & private storage object via RLS, CANNOT update project
    const vwProj = await viewerClient.from("projects").select("id, name").eq("id", projId);
    assert.equal(vwProj.data?.length, 1);

    const vwStorage = await viewerClient.storage
      .from(BUCKET_ORIGINALS)
      .createSignedUrl(storagePath, 60);
    assert.ifError(vwStorage.error);
    assert.ok(vwStorage.data?.signedUrl);

    const vwUpdateProj = await viewerClient
      .from("projects")
      .update({ name: "Tampered" })
      .eq("id", projId)
      .select("id");
    assert.equal(vwUpdateProj.data?.length ?? 0, 0);

    // Outsider CANNOT read project or private storage object
    const outProj = await outsiderClient.from("projects").select("id").eq("id", projId);
    assert.equal(outProj.data?.length ?? 0, 0);

    const outStorage = await outsiderClient.storage
      .from(BUCKET_ORIGINALS)
      .createSignedUrl(storagePath, 60);
    assert.ok(outStorage.error, "Outsider must not get signed URL from Storage RLS");

    // Revoke viewer membership -> viewer immediately loses project & storage access
    assert.ifError(
      (
        await ownerClient
          .from("workspace_members")
          .update({ status: "removed", project_scope: "none" })
          .eq("id", memId)
      ).error
    );

    const vwProjAfter = await viewerClient.from("projects").select("id").eq("id", projId);
    assert.equal(vwProjAfter.data?.length ?? 0, 0);

    const vwStorageAfter = await viewerClient.storage
      .from(BUCKET_ORIGINALS)
      .createSignedUrl(storagePath, 60);
    assert.ok(vwStorageAfter.error, "Removed member must lose Storage signed URL access");
  }
);

test(
  "5. Workspace Limits, Rate Limiting, All-Scope Viewer Clamping, and Account Deletion Cleanup",
  { timeout: 120000 },
  async () => {
    resetInviteRateLimiterForTest();
    const owner = await createSupabaseTestUser("Limit Owner", "lim-owner");
    const viewer = await createSupabaseTestUser("All Viewer", "lim-viewer");
    cleanups.push(owner.cleanup, viewer.cleanup);

    const sentTokens: string[] = [];
    setEmailSendOverrideForTest(async (payload) => {
      sentTokens.push(extractInviteTokenFromHtml(payload.html));
      return { data: { id: `msg_${crypto.randomUUID().slice(0, 8)}` }, error: null };
    });

    const wsId = (await apiReq(owner.token, "GET", "/api/workspaces")).json
      .owned_workspace_id as string;

    const p1 = (
      await apiReq(owner.token, "POST", "/api/projects", {
        name: "All Scope Proj 1",
        processing_mode: "offline",
      })
    ).json.project as { id: string };
    const p2 = (
      await apiReq(owner.token, "POST", "/api/projects", {
        name: "All Scope Proj 2",
        processing_mode: "offline",
      })
    ).json.project as { id: string };

    // Viewer invited with project_scope='all' gets read-only access to all projects
    const invRes = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      {
        email: viewer.user.email,
        role: "viewer",
        project_scope: "all",
        project_assignments: [],
      }
    );
    assert.equal(invRes.status, 201);
    await apiReq(viewer.token, "POST", "/api/invitations/accept", {
      token: sentTokens.pop()!,
    });

    const vwList = (await apiReq(viewer.token, "GET", "/api/projects")).json
      .projects as Array<{ id: string; project_permission: string }>;
    assert.equal(vwList.length, 2);
    assert.ok(vwList.every((p) => p.project_permission === "viewer"));
    assert.equal(
      (
        await apiReq(viewer.token, "PATCH", `/api/projects/${p1.id}`, {
          name: "Viewer Cannot Edit",
        })
      ).status,
      403
    );
    assert.equal((await apiReq(viewer.token, "GET", `/api/projects/${p2.id}`)).status, 200);

    // Owner configures max_members = 2 (already at 2 active: owner + viewer) -> next invite fails 400
    const patchWs = await apiReq(owner.token, "PATCH", `/api/workspaces/${wsId}`, {
      name: "Capped Studio",
      max_members: 2,
    });
    assert.equal(patchWs.status, 200);

    const overLimit = await apiReq(
      owner.token,
      "POST",
      `/api/workspaces/${wsId}/invitations`,
      {
        email: "extra@briefready.test",
        role: "editor",
        project_scope: "none",
      }
    );
    assert.equal(overLimit.status, 400);
    assert.match(String(overLimit.json.error), /limit/i);

    // Raise limit & test rate limiting
    await apiReq(owner.token, "PATCH", `/api/workspaces/${wsId}`, {
      max_members: 50,
    });
    const prevRateLimit = process.env.BRIEFREADY_INVITE_RATE_LIMIT;
    process.env.BRIEFREADY_INVITE_RATE_LIMIT = "2";
    resetInviteRateLimiterForTest();

    const r1 = await apiReq(owner.token, "POST", `/api/workspaces/${wsId}/invitations`, {
      email: "rate1@briefready.test",
      role: "viewer",
      project_scope: "none",
    });
    const r2 = await apiReq(owner.token, "POST", `/api/workspaces/${wsId}/invitations`, {
      email: "rate2@briefready.test",
      role: "viewer",
      project_scope: "none",
    });
    const r3 = await apiReq(owner.token, "POST", `/api/workspaces/${wsId}/invitations`, {
      email: "rate3@briefready.test",
      role: "viewer",
      project_scope: "none",
    });
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.equal(r3.status, 429);
    process.env.BRIEFREADY_INVITE_RATE_LIMIT = prevRateLimit || "";
  }
);
