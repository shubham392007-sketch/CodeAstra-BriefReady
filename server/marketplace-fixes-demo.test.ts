import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-mkt-fixes-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "mkt-fixes.db");
process.env.BRIEFREADY_USE_SQLITE = "true";
process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
process.env.BRIEFREADY_ENCRYPTION_KEY = "briefready-mkt-fixes-test-key-32b";

const { createApp } = await import("./index.js");
const { closeDbForTest } = await import("./db.js");
const { setTokenVerifierOverrideForTest } = await import("./supabase.js");
const { DEMO_FREELANCERS, DEMO_OPPORTUNITIES } = await import(
  "./data/marketplaceDemoCatalog.js"
);

const app = createApp();
let server: import("node:http").Server;
let baseUrl = "";

await new Promise<void>((resolve) => {
  server = app.listen(0, () => {
    const addr = server.address();
    if (addr && typeof addr === "object") {
      baseUrl = `http://127.0.0.1:${addr.port}`;
    }
    resolve();
  });
});

setTokenVerifierOverrideForTest(async (token) => {
  if (token === "fl-1") {
    return {
      id: "user_fl_1",
      email: "fl1-private@example.com",
      displayName: "Asha Test",
      role: "freelancer",
      authProvider: "email",
      accountStatus: "active",
    };
  }
  if (token === "cl-1") {
    return {
      id: "user_cl_1",
      email: "cl1@example.com",
      displayName: "Client One",
      role: "client",
      authProvider: "email",
      accountStatus: "active",
    };
  }
  if (token === "cl-2") {
    return {
      id: "user_cl_2",
      email: "cl2@example.com",
      displayName: "Client Two",
      role: "client",
      authProvider: "email",
      accountStatus: "active",
    };
  }
  return null;
});

after(async () => {
  setTokenVerifierOverrideForTest(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function api(token: string, urlPath: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test("Demo catalog contains 24 opportunities and 24 freelancers with strict demo metadata", () => {
  assert.equal(DEMO_OPPORTUNITIES.length, 24);
  assert.equal(DEMO_FREELANCERS.length, 24);
  const oppIds = new Set(DEMO_OPPORTUNITIES.map((o) => o.id));
  const flIds = new Set(DEMO_FREELANCERS.map((f) => f.userId));
  assert.equal(oppIds.size, 24);
  assert.equal(flIds.size, 24);
  for (const o of DEMO_OPPORTUNITIES) {
    assert.equal(o.isDemo, true);
    assert.ok(o.demoCatalogId.startsWith("demo_opp_"));
  }
  for (const f of DEMO_FREELANCERS) {
    assert.equal(f.isDemo, true);
    assert.ok(f.demoCatalogId.startsWith("demo_fl_"));
  }
});

test("Freelancer profile publication lifecycle, client discovery, privacy, and unpublishing", async () => {
  // 1. Publishing incomplete profile is rejected
  const badPub = await api("fl-1", "/api/marketplace/profile", {
    method: "PUT",
    body: JSON.stringify({
      headline: "",
      bio: "",
      skills: [],
      allowClientViewProfile: true,
    }),
  });
  assert.equal(badPub.status, 400);

  // 2. Saving private profile keeps it hidden from client discovery
  const privSave = await api("fl-1", "/api/marketplace/profile", {
    method: "PUT",
    body: JSON.stringify({
      displayName: "Asha Private",
      headline: "Full-Stack Engineer",
      role: "Full-Stack Developer",
      bio: "Building reliable SaaS applications with TypeScript and PostgreSQL.",
      skills: ["TypeScript", "React"],
      hourlyRate: 2100,
      allowClientViewProfile: false,
    }),
  });
  assert.equal(privSave.status, 200);
  assert.equal(privSave.data.profile.allowClientViewProfile, false);

  const discBefore = await api("cl-1", "/api/client/freelancers");
  assert.equal(discBefore.status, 200);
  assert.equal(discBefore.data.liveCount, 0);
  assert.ok(
    !discBefore.data.freelancers.some((f: { userId: string }) => f.userId === "user_fl_1")
  );

  // 3. Publishing profile makes it discoverable (without exposing private email)
  const pubSave = await api("fl-1", "/api/marketplace/profile", {
    method: "PUT",
    body: JSON.stringify({
      displayName: "Asha Published",
      headline: "Senior Full-Stack Engineer",
      role: "Full-Stack Developer",
      bio: "Building reliable SaaS applications with TypeScript and PostgreSQL.",
      skills: ["TypeScript", "React", "PostgreSQL"],
      categories: ["Web Development"],
      hourlyRate: 2200,
      allowClientViewProfile: true,
    }),
  });
  assert.equal(pubSave.status, 200);
  assert.equal(pubSave.data.profile.allowClientViewProfile, true);

  const discAfter = await api("cl-1", "/api/client/freelancers");
  assert.equal(discAfter.status, 200);
  assert.equal(discAfter.data.liveCount, 1);
  const found = discAfter.data.freelancers.find(
    (f: { userId: string }) => f.userId === "user_fl_1"
  );
  assert.ok(found);
  assert.equal(found.displayName, "Asha Published");
  assert.equal(found.hourlyRate, 2200);
  assert.equal("email" in found, false);

  // 4. Client can view public profile detail
  const detail = await api("cl-1", "/api/client/freelancers/user_fl_1");
  assert.equal(detail.status, 200);
  assert.equal(detail.data.profile.displayName, "Asha Published");

  // 5. Unpublishing hides profile again
  const unpub = await api("fl-1", "/api/marketplace/profile", {
    method: "PUT",
    body: JSON.stringify({
      displayName: "Asha Published",
      headline: "Senior Full-Stack Engineer",
      role: "Full-Stack Developer",
      bio: "Building reliable SaaS applications with TypeScript and PostgreSQL.",
      skills: ["TypeScript", "React", "PostgreSQL"],
      allowClientViewProfile: false,
    }),
  });
  assert.equal(unpub.status, 200);

  const discUnpub = await api("cl-1", "/api/client/freelancers");
  assert.equal(discUnpub.data.liveCount, 0);
});

test("Opportunity draft persistence: partial save, idempotency, revision conflict, isolation, and publish", async () => {
  // 1. Save partial draft without title
  const draft1 = await api("cl-1", "/api/client/opportunities", {
    method: "POST",
    body: JSON.stringify({
      title: "",
      summary: "",
      description: "Initial rough notes for portal",
      skills: ["React"],
      projectType: "Software development",
      timeline: "",
      lifecycleStatus: "draft",
      idempotencyKey: "idem_draft_1",
    }),
  });
  assert.equal(draft1.status, 201);
  const draftId = draft1.data.opportunity.id;
  assert.equal(draft1.data.opportunity.lifecycleStatus, "draft");
  assert.equal(draft1.data.opportunity.revision, 1);

  // 2. Repeated save with same idempotencyKey returns existing draft
  const draftDup = await api("cl-1", "/api/client/opportunities", {
    method: "POST",
    body: JSON.stringify({
      title: "",
      summary: "",
      description: "Initial rough notes for portal",
      skills: ["React"],
      projectType: "Software development",
      timeline: "",
      lifecycleStatus: "draft",
      idempotencyKey: "idem_draft_1",
    }),
  });
  assert.equal(draftDup.status, 200);
  assert.equal(draftDup.data.deduplicated, true);
  assert.equal(draftDup.data.opportunity.id, draftId);

  // 3. Client 2 cannot access Client 1's draft; Freelancer cannot discover draft
  const otherClient = await api("cl-2", `/api/client/opportunities/${draftId}`);
  assert.equal(otherClient.status, 403);
  const flDraft = await api("fl-1", `/api/marketplace/listings/${draftId}`);
  assert.equal(flDraft.status, 404);

  // 4. Update draft and verify revision increment + stale revision 409
  const patch1 = await api("cl-1", `/api/client/opportunities/${draftId}`, {
    method: "PATCH",
    body: JSON.stringify({
      title: "Customer Onboarding Portal",
      expectedRevision: 1,
    }),
  });
  assert.equal(patch1.status, 200);
  assert.equal(patch1.data.opportunity.revision, 2);

  const stalePatch = await api("cl-1", `/api/client/opportunities/${draftId}`, {
    method: "PATCH",
    body: JSON.stringify({
      title: "Stale overwrite",
      expectedRevision: 1,
    }),
  });
  assert.equal(stalePatch.status, 409);

  // 5. Publishing incomplete draft fails with 400
  const badPublish = await api("cl-1", `/api/client/opportunities/${draftId}`, {
    method: "PATCH",
    body: JSON.stringify({
      lifecycleStatus: "open",
      expectedRevision: 2,
    }),
  });
  assert.equal(badPublish.status, 400);

  // 6. Completing fields and publishing transitions same ID to open
  const published = await api("cl-1", `/api/client/opportunities/${draftId}`, {
    method: "PATCH",
    body: JSON.stringify({
      summary: "Self-serve B2B onboarding portal with role management.",
      budget: "INR 140,000",
      timeline: "6 weeks",
      lifecycleStatus: "open",
      expectedRevision: 2,
    }),
  });
  assert.equal(published.status, 200);
  assert.equal(published.data.opportunity.id, draftId);
  assert.equal(published.data.opportunity.lifecycleStatus, "open");

  const flDiscover = await api("fl-1", "/api/marketplace/listings");
  assert.equal(flDiscover.status, 200);
  assert.equal(flDiscover.data.liveCount, 1);
  assert.ok(flDiscover.data.listings.some((l: { id: string }) => l.id === draftId));

  // 7. Create another draft and delete it
  const draft2 = await api("cl-1", "/api/client/opportunities", {
    method: "POST",
    body: JSON.stringify({
      title: "Temp Draft",
      summary: "",
      description: "",
      skills: [],
      projectType: "Other",
      timeline: "",
      lifecycleStatus: "draft",
    }),
  });
  assert.equal(draft2.status, 201);
  const delRes = await api("cl-1", `/api/client/opportunities/${draft2.data.opportunity.id}`, {
    method: "DELETE",
  });
  assert.equal(delRes.status, 200);
});

test("Demo mode controls (off/auto/threshold) and strict demo transaction blocking", async () => {
  // Block applying to demo opportunity
  const applyDemo = await api("fl-1", "/api/marketplace/listings/demo_opp_01/applications", {
    method: "POST",
    body: JSON.stringify({ proposal: "Interested" }),
  });
  assert.equal(applyDemo.status, 400);

  // Block inviting or shortlisting demo freelancer
  const inviteDemo = await api("cl-1", "/api/client/freelancers/demo_fl_01/invite", {
    method: "POST",
    body: JSON.stringify({ listingId: "mkt_1", message: "Hi" }),
  });
  assert.equal(inviteDemo.status, 400);

  const shortlistDemo = await api("cl-1", "/api/client/shortlisted", {
    method: "POST",
    body: JSON.stringify({ freelancerId: "demo_fl_01" }),
  });
  assert.equal(shortlistDemo.status, 400);

  // OFF mode hides demo items
  const prevMode = process.env.MARKETPLACE_DEMO_MODE;
  const prevThresh = process.env.MARKETPLACE_DEMO_THRESHOLD;
  try {
    process.env.MARKETPLACE_DEMO_MODE = "off";
    const offFl = await api("cl-1", "/api/client/freelancers");
    assert.equal(offFl.data.demoCount, 0);
    const offOpp = await api("fl-1", "/api/marketplace/listings");
    assert.equal(offOpp.data.demoCount, 0);

    // AUTO mode hides demo opportunities once threshold (1) is met by the 1 live listing above
    process.env.MARKETPLACE_DEMO_MODE = "auto";
    process.env.MARKETPLACE_DEMO_THRESHOLD = "1";
    const autoOpp = await api("fl-1", "/api/marketplace/listings");
    assert.equal(autoOpp.data.liveCount, 1);
    assert.equal(autoOpp.data.demoCount, 0);
  } finally {
    if (prevMode === undefined) delete process.env.MARKETPLACE_DEMO_MODE;
    else process.env.MARKETPLACE_DEMO_MODE = prevMode;
    if (prevThresh === undefined) delete process.env.MARKETPLACE_DEMO_THRESHOLD;
    else process.env.MARKETPLACE_DEMO_THRESHOLD = prevThresh;
  }
});
