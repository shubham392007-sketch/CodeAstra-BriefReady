import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-client-ws-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "client-ws.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-client-workspace-test-key-32b";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb, STORAGE_DIR } = await import("./db.js");
const {
  deletePrivateStorageObjects,
  getSupabaseAdminClient,
} = await import("./supabase.js");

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

interface TestUser {
  id: string;
  email: string;
  displayName: string;
  token: string;
  client: SupabaseClient;
}

async function createUser(
  displayName: string,
  prefix: string,
  role: "freelancer" | "client"
): Promise<TestUser> {
  const admin = getSupabaseAdminClient();
  const unique = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
  const email = `${prefix}-${unique}@briefready-test.local`;
  const password = `ClientWs!${crypto.randomBytes(6).toString("hex")}`;

  const metadata: Record<string, string> = { full_name: displayName };
  if (role === "client") {
    metadata.signup_role = "client";
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: metadata,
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

  cleanups.push(async () => {
    await admin.auth.admin.deleteUser(created.user!.id).catch(() => undefined);
  });

  return {
    id: created.user.id,
    email,
    displayName,
    token: signedIn.session.access_token,
    client,
  };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

test(
  "Client Workspace End-to-End: Role Auth, Dashboard, Opportunities, Discovery Privacy, Applications, Projects, Conversations & RLS",
  { timeout: 180000 },
  async () => {
    const clientA = await createUser("Northstar Client", "cli-a", "client");
    const clientB = await createUser("Rival Client", "cli-b", "client");
    const freelancerA = await createUser("Maya Designer", "fre-a", "freelancer");
    const freelancerB = await createUser("Rohan Private", "fre-b", "freelancer");

    // 1. Role verification & route protection
    const meClient = await fetch(`${baseUrl}/api/auth/me`, {
      headers: auth(clientA.token),
    });
    assert.equal(meClient.status, 200);
    const meClientJson = (await meClient.json()) as {
      user: { role: string; accountType: string };
    };
    assert.equal(meClientJson.user.role, "client");
    assert.equal(meClientJson.user.accountType, "client");

    const meFre = await fetch(`${baseUrl}/api/auth/me`, {
      headers: auth(freelancerA.token),
    });
    assert.equal(meFre.status, 200);
    const meFreJson = (await meFre.json()) as { user: { role: string } };
    assert.equal(meFreJson.user.role, "freelancer");

    // Client cannot access Freelancer Brief Studio API; Freelancer cannot access Client API
    const clientTryProjects = await fetch(`${baseUrl}/api/projects`, {
      headers: auth(clientA.token),
    });
    assert.equal(clientTryProjects.status, 403);

    const freTryClientDash = await fetch(`${baseUrl}/api/client/dashboard`, {
      headers: auth(freelancerA.token),
    });
    assert.equal(freTryClientDash.status, 403);

    // Existing email freelancer cannot elevate to client via complete-oauth-role
    const oauthElevate = await fetch(`${baseUrl}/api/auth/complete-oauth-role`, {
      method: "POST",
      headers: { ...auth(freelancerA.token), "Content-Type": "application/json" },
      body: JSON.stringify({ intendedRole: "client" }),
    });
    assert.equal(oauthElevate.status, 200);
    assert.equal(
      ((await oauthElevate.json()) as { applied: boolean }).applied,
      false
    );

    // Direct Supabase profile role update blocked by RLS/trigger
    const roleTamper = await freelancerA.client
      .from("profiles")
      .update({ role: "client" })
      .eq("id", freelancerA.id);
    assert.ok(roleTamper.error, "Direct role mutation must fail");

    // 2. Freelancer A creates BriefReady project & opt-in profile; Freelancer B stays private
    const freProj = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: { ...auth(freelancerA.token), "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Fintech Mobile Onboarding",
        category: "Product Design",
        description: "End-to-end KYC flow specification.",
        processing_mode: "offline",
      }),
    });
    assert.equal(freProj.status, 201);

    await fetch(`${baseUrl}/api/marketplace/profile`, {
      method: "PUT",
      headers: { ...auth(freelancerA.token), "Content-Type": "application/json" },
      body: JSON.stringify({
        headline: "Senior Product Designer & Frontend Engineer",
        role: "Product Designer",
        experience: "6 years",
        availability: "Immediate",
        location: "Bengaluru, India",
        bio: "Designing accessible B2B SaaS workflows.",
        skills: ["Figma", "React", "TypeScript"],
        githubUrl: "https://github.com/maya-design",
        linkedinUrl: "https://linkedin.com/in/maya-design",
        portfolioLinks: [{ label: "Case Studies", url: "https://maya.design" }],
        allowClientViewProfile: true,
        showBriefReadyProjects: false,
      }),
    });

    await fetch(`${baseUrl}/api/marketplace/profile`, {
      method: "PUT",
      headers: { ...auth(freelancerB.token), "Content-Type": "application/json" },
      body: JSON.stringify({
        headline: "Hidden Specialist",
        role: "Backend Engineer",
        skills: ["Rust"],
        allowClientViewProfile: false,
        showBriefReadyProjects: false,
      }),
    });

    // 3. Freelancer Marketplace Discovery & Privacy
    const disc1 = await fetch(
      `${baseUrl}/api/client/freelancers?skill=Figma&specialization=Product%20Designer`,
      { headers: auth(clientA.token) }
    );
    assert.equal(disc1.status, 200);
    const disc1Json = (await disc1.json()) as {
      freelancers: Array<{
        userId: string;
        displayName: string;
        briefReadyProjects: unknown[];
        rating?: unknown;
        earnings?: unknown;
        verified?: unknown;
      }>;
    };
    assert.ok(disc1Json.freelancers.some((f) => f.userId === freelancerA.id));
    assert.ok(!disc1Json.freelancers.some((f) => f.userId === freelancerB.id));
    const mayaCard = disc1Json.freelancers.find((f) => f.userId === freelancerA.id)!;
    assert.deepEqual(mayaCard.briefReadyProjects, []);
    assert.equal("rating" in mayaCard, false);
    assert.equal("earnings" in mayaCard, false);
    assert.equal("verified" in mayaCard, false);

    // Enable showBriefReadyProjects -> now BriefReady project appears
    await fetch(`${baseUrl}/api/marketplace/profile`, {
      method: "PUT",
      headers: { ...auth(freelancerA.token), "Content-Type": "application/json" },
      body: JSON.stringify({
        headline: "Senior Product Designer & Frontend Engineer",
        role: "Product Designer",
        experience: "6 years",
        availability: "Immediate",
        location: "Bengaluru, India",
        bio: "Designing accessible B2B SaaS workflows.",
        skills: ["Figma", "React", "TypeScript"],
        githubUrl: "https://github.com/maya-design",
        allowClientViewProfile: true,
        showBriefReadyProjects: true,
      }),
    });

    const freADetail = await fetch(
      `${baseUrl}/api/client/freelancers/${freelancerA.id}`,
      { headers: auth(clientA.token) }
    );
    assert.equal(freADetail.status, 200);
    const freADetailJson = (await freADetail.json()) as {
      profile: { briefReadyProjects: Array<{ name: string }> };
    };
    assert.equal(
      freADetailJson.profile.briefReadyProjects[0]?.name,
      "Fintech Mobile Onboarding"
    );

    // Private freelancer returns 404
    const freBDetail = await fetch(
      `${baseUrl}/api/client/freelancers/${freelancerB.id}`,
      { headers: auth(clientA.token) }
    );
    assert.equal(freBDetail.status, 404);

    // 4. Client Opportunity Lifecycle: Draft -> Edit -> Publish -> Pause -> Reopen -> Close; Draft deletion
    const draftForm = new FormData();
    draftForm.set("title", "Temp Draft Opportunity");
    draftForm.set("summary", "Draft summary");
    draftForm.set("description", "Draft scope");
    draftForm.set("project_type", "Software development");
    draftForm.set("budget", "₹30,000");
    draftForm.set("timeline", "2 weeks");
    draftForm.set("lifecycle_status", "draft");
    const draftRes = await fetch(`${baseUrl}/api/client/opportunities`, {
      method: "POST",
      headers: auth(clientA.token),
      body: draftForm,
    });
    assert.equal(draftRes.status, 201);
    const draftId = ((await draftRes.json()) as { opportunity: { id: string } }).opportunity.id;

    // Draft must NOT appear in Freelancer listings
    const freListingsWhileDraft = await fetch(`${baseUrl}/api/marketplace/listings`, {
      headers: auth(freelancerA.token),
    });
    const freListJson = (await freListingsWhileDraft.json()) as {
      listings: Array<{ id: string }>;
    };
    assert.ok(!freListJson.listings.some((l) => l.id === draftId));

    // Delete draft succeeds
    const delDraft = await fetch(`${baseUrl}/api/client/opportunities/${draftId}`, {
      method: "DELETE",
      headers: auth(clientA.token),
    });
    assert.equal(delDraft.status, 200);

    // Create published opportunity + secondary opportunity for decline test
    const openForm = new FormData();
    openForm.set("title", "Design System & Onboarding Flow");
    openForm.set("summary", "Create reusable design tokens and onboarding screens.");
    openForm.set("description", "Deliver Figma tokens and React components.");
    openForm.set("skills", JSON.stringify(["Figma", "React"]));
    openForm.set("project_type", "Design & creative");
    openForm.set("budget_type", "range");
    openForm.set("budget_min", "50000");
    openForm.set("budget_max", "80000");
    openForm.set("currency", "INR");
    openForm.set("timeline", "5 weeks");
    openForm.set("work_mode", "remote");
    openForm.set("lifecycle_status", "open");
    const openRes = await fetch(`${baseUrl}/api/client/opportunities`, {
      method: "POST",
      headers: auth(clientA.token),
      body: openForm,
    });
    assert.equal(openRes.status, 201);
    const openOpp = ((await openRes.json()) as { opportunity: { id: string; budget: string } }).opportunity;
    assert.ok(openOpp.budget.includes("50,000"));

    // Client B cannot modify Client A's opportunity
    const clientBMutate = await fetch(
      `${baseUrl}/api/client/opportunities/${openOpp.id}`,
      {
        method: "PATCH",
        headers: { ...auth(clientB.token), "Content-Type": "application/json" },
        body: JSON.stringify({ lifecycleStatus: "closed" }),
      }
    );
    assert.equal(clientBMutate.status, 403);

    // Pause -> hidden from freelancers; Reopen -> visible again
    const pauseRes = await fetch(
      `${baseUrl}/api/client/opportunities/${openOpp.id}`,
      {
        method: "PATCH",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({ lifecycleStatus: "paused" }),
      }
    );
    assert.equal(pauseRes.status, 200);
    const whilePaused = await fetch(`${baseUrl}/api/marketplace/listings`, {
      headers: auth(freelancerA.token),
    });
    assert.ok(
      !((await whilePaused.json()) as { listings: Array<{ id: string }> }).listings.some(
        (l) => l.id === openOpp.id
      )
    );

    const reopenRes = await fetch(
      `${baseUrl}/api/client/opportunities/${openOpp.id}`,
      {
        method: "PATCH",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({ lifecycleStatus: "open" }),
      }
    );
    assert.equal(reopenRes.status, 200);

    // Cannot delete open opportunity
    const delOpen = await fetch(`${baseUrl}/api/client/opportunities/${openOpp.id}`, {
      method: "DELETE",
      headers: auth(clientA.token),
    });
    assert.equal(delOpen.status, 409);

    // Invite Freelancer A + duplicate invite rejected (409)
    const inviteRes = await fetch(
      `${baseUrl}/api/client/freelancers/${freelancerA.id}/invite`,
      {
        method: "POST",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: openOpp.id,
          message: "Your Figma + React background is a great match.",
        }),
      }
    );
    assert.equal(inviteRes.status, 201);
    const dupInvite = await fetch(
      `${baseUrl}/api/client/freelancers/${freelancerA.id}/invite`,
      {
        method: "POST",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({ listingId: openOpp.id }),
      }
    );
    assert.equal(dupInvite.status, 409);

    // 5. Applications Review, Shortlisting, Invalid Transitions, and Auto-Project Creation
    const applyA = await fetch(
      `${baseUrl}/api/marketplace/listings/${openOpp.id}/applications`,
      {
        method: "POST",
        headers: { ...auth(freelancerA.token), "Content-Type": "application/json" },
        body: JSON.stringify({
          proposal: "I will deliver the full Figma design system and React primitives.",
          proposedChanges: "Weekly design reviews every Friday.",
        }),
      }
    );
    assert.equal(applyA.status, 201);
    const appAId = ((await applyA.json()) as { application: { id: string } }).application.id;

    const applyB = await fetch(
      `${baseUrl}/api/marketplace/listings/${openOpp.id}/applications`,
      {
        method: "POST",
        headers: { ...auth(freelancerB.token), "Content-Type": "application/json" },
        body: JSON.stringify({ proposal: "Applying with backend focus." }),
      }
    );
    assert.equal(applyB.status, 201);
    const appBId = ((await applyB.json()) as { application: { id: string } }).application.id;

    // Freelancer cannot accept their own application (403)
    const selfAccept = await fetch(
      `${baseUrl}/api/marketplace/applications/${appAId}`,
      {
        method: "PATCH",
        headers: { ...auth(freelancerA.token), "Content-Type": "application/json" },
        body: JSON.stringify({ status: "accepted" }),
      }
    );
    assert.equal(selfAccept.status, 403);

    // Client B cannot review Client A's application (403)
    const clientBReview = await fetch(
      `${baseUrl}/api/client/applications/${appAId}`,
      {
        method: "PATCH",
        headers: { ...auth(clientB.token), "Content-Type": "application/json" },
        body: JSON.stringify({ status: "accepted" }),
      }
    );
    assert.equal(clientBReview.status, 403);

    // Shortlist Freelancer A, request changes, freelancer resubmits, then accept -> creates project
    const shortlistRes = await fetch(
      `${baseUrl}/api/client/applications/${appAId}`,
      {
        method: "PATCH",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({ isShortlisted: true }),
      }
    );
    assert.equal(shortlistRes.status, 200);

    const shortlistedList = await fetch(`${baseUrl}/api/client/shortlisted`, {
      headers: auth(clientA.token),
    });
    assert.equal(
      ((await shortlistedList.json()) as { shortlisted: unknown[] }).shortlisted.length,
      1
    );

    const reqChanges = await fetch(
      `${baseUrl}/api/client/applications/${appAId}`,
      {
        method: "PATCH",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "changes_requested",
          feedback: "Please break milestone 1 into tokens + core components.",
        }),
      }
    );
    assert.equal(reqChanges.status, 200);

    const resubmit = await fetch(
      `${baseUrl}/api/marketplace/applications/${appAId}`,
      {
        method: "PATCH",
        headers: { ...auth(freelancerA.token), "Content-Type": "application/json" },
        body: JSON.stringify({
          proposal: "Updated proposal: Milestone 1 tokens, Milestone 2 React kit.",
        }),
      }
    );
    assert.equal(resubmit.status, 200);

    const acceptRes = await fetch(
      `${baseUrl}/api/client/applications/${appAId}`,
      {
        method: "PATCH",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({ status: "accepted" }),
      }
    );
    assert.equal(acceptRes.status, 200);
    const acceptJson = (await acceptRes.json()) as {
      application: { status: string };
      project: { id: string; status: string; freelancerId: string } | null;
    };
    assert.equal(acceptJson.application.status, "accepted");
    assert.ok(acceptJson.project);
    assert.equal(acceptJson.project.status, "pending_start");
    assert.equal(acceptJson.project.freelancerId, freelancerA.id);
    const createdProjectId = acceptJson.project.id;

    // Decline App B -> invalid transition from declined -> accepted rejected (400)
    const declineB = await fetch(
      `${baseUrl}/api/client/applications/${appBId}`,
      {
        method: "PATCH",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({ status: "declined" }),
      }
    );
    assert.equal(declineB.status, 200);

    const invalidReaccept = await fetch(
      `${baseUrl}/api/client/applications/${appBId}`,
      {
        method: "PATCH",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({ status: "accepted" }),
      }
    );
    assert.equal(invalidReaccept.status, 400);

    // 6. Client Projects Management & Freelancer Assigned Project View
    const updProj = await fetch(
      `${baseUrl}/api/client/projects/${createdProjectId}`,
      {
        method: "PATCH",
        headers: { ...auth(clientA.token), "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "active",
          startDate: "2026-12-08",
          expectedDeadline: "2027-01-15",
        }),
      }
    );
    assert.equal(updProj.status, 200);

    const clientBProj = await fetch(
      `${baseUrl}/api/client/projects/${createdProjectId}`,
      { headers: auth(clientB.token) }
    );
    assert.equal(clientBProj.status, 403);

    const freAAssigned = await fetch(
      `${baseUrl}/api/marketplace/assigned-projects`,
      { headers: auth(freelancerA.token) }
    );
    assert.equal(freAAssigned.status, 200);
    assert.ok(
      ((await freAAssigned.json()) as { projects: Array<{ id: string }> }).projects.some(
        (p) => p.id === createdProjectId
      )
    );

    const freBAssignedDetail = await fetch(
      `${baseUrl}/api/marketplace/assigned-projects/${createdProjectId}`,
      { headers: auth(freelancerB.token) }
    );
    assert.equal(freBAssignedDetail.status, 404);

    // 7. Client Conversations & Unread Counts
    const freSendMsg = await fetch(
      `${baseUrl}/api/marketplace/applications/${appAId}/messages`,
      {
        method: "POST",
        headers: { ...auth(freelancerA.token), "Content-Type": "application/json" },
        body: JSON.stringify({ body: "Ready to start Milestone 1 tomorrow!" }),
      }
    );
    assert.equal(freSendMsg.status, 201);

    const inboxBefore = await fetch(`${baseUrl}/api/client/conversations`, {
      headers: auth(clientA.token),
    });
    const convsBefore = ((await inboxBefore.json()) as {
      conversations: Array<{ applicationId: string; unreadCount: number }>;
    }).conversations;
    assert.equal(
      convsBefore.find((c) => c.applicationId === appAId)?.unreadCount,
      1
    );

    // Client B cannot access Client A's conversation
    const clientBChat = await fetch(
      `${baseUrl}/api/client/conversations/${appAId}/messages`,
      { headers: auth(clientB.token) }
    );
    assert.equal(clientBChat.status, 404);

    // Client A reads messages -> unreadCount becomes 0
    const readMsgs = await fetch(
      `${baseUrl}/api/client/conversations/${appAId}/messages`,
      { headers: auth(clientA.token) }
    );
    assert.equal(readMsgs.status, 200);
    assert.equal(
      ((await readMsgs.json()) as { messages: Array<{ body: string }> }).messages[0]?.body,
      "Ready to start Milestone 1 tomorrow!"
    );

    const inboxAfter = await fetch(`${baseUrl}/api/client/conversations`, {
      headers: auth(clientA.token),
    });
    const convsAfter = ((await inboxAfter.json()) as {
      conversations: Array<{ applicationId: string; unreadCount: number }>;
    }).conversations;
    assert.equal(
      convsAfter.find((c) => c.applicationId === appAId)?.unreadCount,
      0
    );

    // 8. Client Dashboard real metrics & Client B isolation
    const dashA = await fetch(`${baseUrl}/api/client/dashboard`, {
      headers: auth(clientA.token),
    });
    assert.equal(dashA.status, 200);
    const dashAJson = (await dashA.json()) as {
      metrics: {
        totalOpportunities: number;
        activeOpportunities: number;
        totalApplicationsReceived: number;
        shortlistedFreelancers: number;
        activeProjects: number;
      };
    };
    assert.equal(dashAJson.metrics.totalOpportunities, 1);
    assert.equal(dashAJson.metrics.activeOpportunities, 1);
    assert.equal(dashAJson.metrics.totalApplicationsReceived, 2);
    assert.equal(dashAJson.metrics.shortlistedFreelancers, 1);
    assert.equal(dashAJson.metrics.activeProjects, 1);

    const dashB = await fetch(`${baseUrl}/api/client/dashboard`, {
      headers: auth(clientB.token),
    });
    const dashBJson = (await dashB.json()) as {
      metrics: { totalOpportunities: number; totalApplicationsReceived: number };
    };
    assert.equal(dashBJson.metrics.totalOpportunities, 0);
    assert.equal(dashBJson.metrics.totalApplicationsReceived, 0);

    // 9. Client Profile persistence & XSS website stripping
    const putClientProfile = await fetch(`${baseUrl}/api/client/profile`, {
      method: "PUT",
      headers: { ...auth(clientA.token), "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: "Northstar Lead",
        organizationName: "Northstar Labs",
        clientType: "startup",
        industry: "Fintech",
        location: "Bengaluru",
        description: "Building next-gen treasury workflows.",
        website: "javascript:alert(1)",
        role: "admin",
      }),
    });
    assert.equal(putClientProfile.status, 200);
    const putProfJson = (await putClientProfile.json()) as {
      profile: { website: string; role: string; organizationName: string };
    };
    assert.equal(putProfJson.profile.website, "");
    assert.equal(putProfJson.profile.role, "client");
    assert.equal(putProfJson.profile.organizationName, "Northstar Labs");

    // 10. Live Supabase RLS check on all 5 new tables
    const anonClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    for (const tbl of [
      "client_profiles",
      "client_shortlisted_freelancers",
      "client_projects",
      "client_project_activity",
      "opportunity_invitations",
    ]) {
      const res = await anonClient.from(tbl).select("*");
      assert.ok(
        res.error || (res.data?.length ?? 0) === 0,
        `Anon must not read ${tbl}`
      );
    }

    const rlsProjId = `cprj_rls_${crypto.randomBytes(4).toString("hex")}`;
    const now = new Date().toISOString();
    const insRlsProj = await clientA.client.from("client_projects").insert({
      id: rlsProjId,
      client_id: clientA.id,
      freelancer_id: freelancerA.id,
      title: "RLS Client Project",
      status: "active",
      created_at: now,
      updated_at: now,
    });
    assert.ifError(insRlsProj.error);

    // Assigned freelancerA can read via RLS; unrelated clientB and freelancerB cannot
    const freARead = await freelancerA.client
      .from("client_projects")
      .select("*")
      .eq("id", rlsProjId);
    assert.equal(freARead.data?.length, 1);

    const clientBRead = await clientB.client
      .from("client_projects")
      .select("*")
      .eq("id", rlsProjId);
    assert.equal(clientBRead.data?.length ?? 0, 0);

    const freBRead = await freelancerB.client
      .from("client_projects")
      .select("*")
      .eq("id", rlsProjId);
    assert.equal(freBRead.data?.length ?? 0, 0);
  }
);

after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  const rows = (await getDb()
    .prepare(
      "SELECT stored_name, storage_bucket, storage_object_path FROM marketplace_attachments"
    )
    .all()) as Array<{
    stored_name: string;
    storage_bucket: string | null;
    storage_object_path: string | null;
  }>;
  for (const att of rows) {
    fs.rmSync(path.resolve(path.dirname(STORAGE_DIR), "marketplace", att.stored_name), {
      force: true,
    });
    if (att.storage_bucket && att.storage_object_path) {
      await deletePrivateStorageObjects({
        useAdmin: true,
        bucket: att.storage_bucket,
        paths: [att.storage_object_path],
      }).catch(() => undefined);
    }
  }
  await Promise.all(cleanups.map((fn) => fn().catch(() => undefined)));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
