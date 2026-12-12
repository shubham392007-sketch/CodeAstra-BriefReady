import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-marketplace-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "marketplace.db");
process.env.BRIEFREADY_ENCRYPTION_KEY = "briefready-marketplace-tests-key-32bytes";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb, STORAGE_DIR } = await import("./db.js");
const { createSupabaseTestUser } = await import("./testAuthHelper.js");
const { deletePrivateStorageObjects } = await import("./supabase.js");
const server = createApp().listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

const cleanups: Array<() => Promise<void>> = [];

async function register(email: string) {
  const session = await createSupabaseTestUser(email.split("@")[0], email.split("@")[0]);
  cleanups.push(session.cleanup);
  return session;
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

test("Marketplace listings, profiles, applications, private chat, and owner controls", async () => {
  const anonymous = await fetch(`${baseUrl}/api/marketplace/listings`);
  assert.equal(anonymous.status, 401);

  const client = await register("marketplace-client@test.local");
  const professional = await register("marketplace-pro@test.local");
  const stranger = await register("marketplace-stranger@test.local");

  const existingProject = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: { ...auth(professional.token), "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Previous BriefReady work", category: "Web app", processing_mode: "offline" }),
  });
  assert.equal(existingProject.status, 201);

  const profile = await fetch(`${baseUrl}/api/marketplace/profile`, {
    method: "PUT",
    headers: { ...auth(professional.token), "Content-Type": "application/json" },
    body: JSON.stringify({
      headline: "Building accessible web products",
      role: "Full-stack developer",
      experience: "4 years",
      availability: "Available for part-time work",
      location: "Remote · India",
      bio: "Full-stack developer focused on accessible products.",
      skills: ["React", "Node.js"],
      githubUrl: "https://github.com/example",
      linkedinUrl: "https://linkedin.com/in/example",
      instagramUrl: "https://instagram.com/example",
      portfolioLinks: [{ label: "Portfolio", url: "https://example.com/work" }],
      allowClientViewProfile: true,
      showBriefReadyProjects: true,
    }),
  });
  assert.equal(profile.status, 200);

  const form = new FormData();
  form.set("title", "Build a client portal");
  form.set("summary", "A responsive workspace for project updates.");
  form.set("description", "Build a secure portal with project status, file handoff, and responsive views.");
  form.set("skills", JSON.stringify(["React", "TypeScript", "Accessibility"]));
  form.set("project_type", "Software development");
  form.set("budget", "₹40,000–₹60,000");
  form.set("timeline", "4–6 weeks");
  form.set("location", "");
  form.append("attachments", new Blob(["Project scope attachment"], { type: "text/plain" }), "scope.txt");

  const created = await fetch(`${baseUrl}/api/marketplace/listings`, {
    method: "POST",
    headers: auth(client.token),
    body: form,
  });
  assert.equal(created.status, 201);
  const { listing } = (await created.json()) as { listing: { id: string; attachments: Array<{ id: string; name: string }>; status: string } };
  assert.equal(listing.attachments.length, 1);
  assert.equal(listing.attachments[0].name, "scope.txt");

  const listingFile = await fetch(`${baseUrl}/api/marketplace/attachments/${listing.attachments[0].id}`, { headers: auth(stranger.token) });
  assert.equal(listingFile.status, 200);
  assert.equal(await listingFile.text(), "Project scope attachment");

  const beforeApply = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}`, { headers: auth(professional.token) });
  assert.equal(beforeApply.status, 200);
  const privateBefore = (await beforeApply.json()) as { isOwner: boolean; application: unknown; applications: unknown[] };
  assert.equal(privateBefore.isOwner, false);
  assert.equal(privateBefore.application, null);
  assert.deepEqual(privateBefore.applications, []);

  const applicationResponse = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}/applications`, {
    method: "POST",
    headers: { ...auth(professional.token), "Content-Type": "application/json" },
    body: JSON.stringify({ proposal: "I can deliver this portal in React and Node.js.", proposedChanges: "I recommend agreeing on the first milestone together." }),
  });
  assert.equal(applicationResponse.status, 201);
  const { application } = (await applicationResponse.json()) as { application: { id: string } };

  const duplicate = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}/applications`, {
    method: "POST",
    headers: { ...auth(professional.token), "Content-Type": "application/json" },
    body: JSON.stringify({ proposal: "A duplicate proposal" }),
  });
  assert.equal(duplicate.status, 409);

  const ownerView = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}`, { headers: auth(client.token) });
  assert.equal(ownerView.status, 200);
  const ownerData = (await ownerView.json()) as { applications: Array<{ applicantId: string; profile: { headline: string; role: string; experience: string; availability: string; location: string; githubUrl: string; linkedinUrl: string; instagramUrl: string; allowClientViewProfile: boolean; briefReadyProjects: Array<{ name: string }> } }> };
  assert.equal(ownerData.applications.length, 1);
  assert.equal(ownerData.applications[0].applicantId, professional.user.id);
  assert.equal(ownerData.applications[0].profile.githubUrl, "https://github.com/example");
  assert.equal(ownerData.applications[0].profile.headline, "Building accessible web products");
  assert.equal(ownerData.applications[0].profile.role, "Full-stack developer");
  assert.equal(ownerData.applications[0].profile.experience, "4 years");
  assert.equal(ownerData.applications[0].profile.availability, "Available for part-time work");
  assert.equal(ownerData.applications[0].profile.location, "Remote · India");
  assert.equal(ownerData.applications[0].profile.linkedinUrl, "https://linkedin.com/in/example");
  assert.equal(ownerData.applications[0].profile.instagramUrl, "https://instagram.com/example");
  assert.equal(ownerData.applications[0].profile.allowClientViewProfile, true);
  assert.equal(ownerData.applications[0].profile.briefReadyProjects[0]?.name, "Previous BriefReady work");
  const privateProfile = await fetch(`${baseUrl}/api/marketplace/profile`, {
    method: "PUT",
    headers: { ...auth(professional.token), "Content-Type": "application/json" },
    body: JSON.stringify({
      bio: "Full-stack developer focused on accessible products.",
      skills: ["React", "Node.js"],
      githubUrl: "https://github.com/example",
      linkedinUrl: "https://linkedin.com/in/example",
      instagramUrl: "https://instagram.com/example",
      portfolioLinks: [{ label: "Portfolio", url: "https://example.com/work" }],
      allowClientViewProfile: false,
      showBriefReadyProjects: false,
    }),
  });
  assert.equal(privateProfile.status, 200);
  const ownerViewAfterOptOut = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}`, { headers: auth(client.token) });
  const optedOut = (await ownerViewAfterOptOut.json()) as { applications: Array<{ profile: { headline: string; bio: string; skills: unknown[]; githubUrl: string; linkedinUrl: string; instagramUrl: string; portfolioLinks: unknown[]; allowClientViewProfile: boolean; briefReadyProjects: unknown[] } }> };
  assert.equal(optedOut.applications[0]?.profile.allowClientViewProfile, false);
  assert.equal(optedOut.applications[0]?.profile.headline, "");
  assert.equal(optedOut.applications[0]?.profile.bio, "");
  assert.deepEqual(optedOut.applications[0]?.profile.skills, []);
  assert.equal(optedOut.applications[0]?.profile.githubUrl, "");
  assert.equal(optedOut.applications[0]?.profile.linkedinUrl, "");
  assert.equal(optedOut.applications[0]?.profile.instagramUrl, "");
  assert.deepEqual(optedOut.applications[0]?.profile.portfolioLinks, []);
  assert.deepEqual(optedOut.applications[0]?.profile.briefReadyProjects, []);

  const sent = await fetch(`${baseUrl}/api/marketplace/applications/${application.id}/messages`, {
    method: "POST",
    headers: { ...auth(professional.token), "Content-Type": "application/json" },
    body: JSON.stringify({ body: "I have shared my first milestone suggestion." }),
  });
  assert.equal(sent.status, 201);
  const received = await fetch(`${baseUrl}/api/marketplace/applications/${application.id}/messages`, { headers: auth(client.token) });
  assert.equal(received.status, 200);
  const chat = (await received.json()) as { messages: Array<{ body: string }> };
  assert.equal(chat.messages[0]?.body, "I have shared my first milestone suggestion.");
  const privateToStranger = await fetch(`${baseUrl}/api/marketplace/applications/${application.id}/messages`, { headers: auth(stranger.token) });
  assert.equal(privateToStranger.status, 404);

  const requestedChanges = await fetch(`${baseUrl}/api/marketplace/applications/${application.id}`, {
    method: "PATCH",
    headers: { ...auth(client.token), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "changes_requested" }),
  });
  assert.equal(requestedChanges.status, 200);
  const resubmitted = await fetch(`${baseUrl}/api/marketplace/applications/${application.id}`, {
    method: "PATCH",
    headers: { ...auth(professional.token), "Content-Type": "application/json" },
    body: JSON.stringify({ proposal: "Updated proposal with a smaller first milestone.", proposedChanges: "Split delivery into two releases." }),
  });
  assert.equal(resubmitted.status, 200);
  assert.equal(((await resubmitted.json()) as { application: { status: string } }).application.status, "submitted");

  const strangerClose = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}`, {
    method: "PATCH",
    headers: { ...auth(stranger.token), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "closed" }),
  });
  assert.equal(strangerClose.status, 403);

  const closed = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}`, {
    method: "PATCH",
    headers: { ...auth(client.token), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "closed" }),
  });
  assert.equal(closed.status, 200);
  const closedApply = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}/applications`, {
    method: "POST",
    headers: { ...auth(stranger.token), "Content-Type": "application/json" },
    body: JSON.stringify({ proposal: "I am interested" }),
  });
  assert.equal(closedApply.status, 404);

  const edited = await fetch(`${baseUrl}/api/marketplace/listings/${listing.id}`, {
    method: "PATCH",
    headers: { ...auth(client.token), "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Updated title", summary: "Updated summary", description: "Updated full brief", skills: ["React"], projectType: "Software development", budget: "₹55,000", timeline: "5 weeks", location: "Remote" }),
  });
  assert.equal(edited.status, 200);
  assert.equal(((await edited.json()) as { listing: { title: string } }).listing.title, "Updated title");
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  const attachmentRows = (await getDb()
    .prepare("SELECT stored_name, storage_bucket, storage_object_path FROM marketplace_attachments")
    .all()) as Array<{ stored_name: string; storage_bucket: string | null; storage_object_path: string | null }>;
  for (const attachment of attachmentRows) {
    fs.rmSync(path.resolve(path.dirname(STORAGE_DIR), "marketplace", attachment.stored_name), { force: true });
    if (attachment.storage_bucket && attachment.storage_object_path) {
      await deletePrivateStorageObjects({
        useAdmin: true,
        bucket: attachment.storage_bucket,
        paths: [attachment.storage_object_path],
      }).catch(() => undefined);
    }
  }
  await Promise.all(cleanups.map((fn) => fn().catch(() => undefined)));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
