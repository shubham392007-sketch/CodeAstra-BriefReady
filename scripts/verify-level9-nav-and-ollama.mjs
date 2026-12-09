import "dotenv/config";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const BASE_URL = process.env.BRIEFREADY_APP_URL || "http://127.0.0.1:4173";
const API_URL = process.env.BRIEFREADY_API_URL || "http://127.0.0.1:4000";
const SCRATCH_DIR =
  "C:\\Users\\verni\\.gemini\\antigravity\\brain\\2975ba81-e968-42a6-9b89-b29babc138c6\\scratch";

async function createSupabaseTestUser(email, password, displayName) {
  const admin = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const { data: u, error: uErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (uErr || !u.user) throw new Error(uErr?.message || "Failed to create user");

  const anon = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_ANON_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const { data: loginData, error: loginErr } = await anon.auth.signInWithPassword({
    email,
    password,
  });
  if (loginErr || !loginData.session) throw new Error(loginErr?.message || "Login failed");
  return {
    userId: u.user.id,
    token: loginData.session.access_token,
    session: loginData.session,
  };
}

async function apiJson(token, urlPath, init = {}) {
  const res = await fetch(`${API_URL}${urlPath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
  });
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => ({})) };
}

async function main() {
  const ts = Date.now();
  const { token, session } = await createSupabaseTestUser(
    `l9-nav-ollama-${ts}@example.com`,
    "TestPassword!2026",
    "Level 9 Nav & Ollama"
  );

  // PART 1: Real Ollama qwen3:8b extraction smoke test -> Requirement Workspace -> Brief Studio -> Document Studio -> PDF
  console.log("--- PART 1: Ollama qwen3:8b Extraction Smoke Test ---");
  const tagsRes = await fetch("http://127.0.0.1:11434/api/tags");
  assert.equal(tagsRes.status, 200, "Ollama must be reachable");
  const tags = await tagsRes.json();
  assert.ok(
    (tags.models || []).some((m) => String(m.name).startsWith("qwen3:8b")),
    "qwen3:8b model must be installed in Ollama"
  );

  const pRes = await apiJson(token, "/api/projects", {
    method: "POST",
    body: JSON.stringify({
      name: `Northstar Portal ${ts}`,
      client_name: "Northstar Health",
      category: "Healthcare SaaS",
      description: "Patient intake and appointment scheduling portal.",
      processing_mode: "offline",
    }),
  });
  assert.equal(pRes.status, 201);
  const projectId = pRes.body.project.id;

  const msgRes = await apiJson(token, `/api/projects/${projectId}/sources/message`, {
    method: "POST",
    body: JSON.stringify({
      source_label: "Client Kickoff Notes",
      sender_name: "Dr. Elena Vance",
      content: [
        "We need a HIPAA-compliant patient intake portal.",
        "1. Patients must authenticate using two-factor SMS verification.",
        "2. Appointment booking must sync with Google Calendar within 60 seconds.",
        "3. What EHR system do we integrate with (Epic or Athena)? Please clarify.",
      ].join("\n"),
    }),
  });
  assert.equal(msgRes.status, 201);

  const tExtract = performance.now();
  const runRes = await apiJson(token, `/api/projects/${projectId}/analysis/run`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  assert.equal(runRes.status, 201, `Analysis run failed: ${JSON.stringify(runRes.body)}`);
  const extractMs = Math.round(performance.now() - tExtract);

  const latestRes = await apiJson(token, `/api/projects/${projectId}/analysis/latest`);
  assert.equal(latestRes.status, 200);
  const reqs = latestRes.body.result?.requirements || [];
  assert.ok(reqs.length >= 2, `Expected >= 2 extracted requirements, got ${reqs.length}`);
  assert.ok(
    reqs.every((r) => /^REQ-\d+/.test(r.reqCode || r.req_code)),
    "Extracted requirements must preserve REQ-XX identifiers"
  );
  console.log(`PASS: Ollama qwen3:8b extracted ${reqs.length} requirements in ${extractMs}ms`);

  // Generate Brief in Brief Studio
  const briefRes = await apiJson(token, `/api/projects/${projectId}/brief/generate`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  assert.ok(briefRes.status === 200 || briefRes.status === 201, `Expected 200/201 from brief/generate, got ${briefRes.status}`);

  // Verify Document Studio unified data
  const docDataRes = await apiJson(token, `/api/projects/${projectId}/document-data`);
  assert.equal(docDataRes.status, 200);
  const docData = docDataRes.body.data ?? docDataRes.body;
  assert.ok(docData.requirements.length >= 2);
  assert.ok(docData.brief.sections.length >= 1);

  // Render live preview & create actual PDF document
  const arrangement = {
    projectId,
    selectedSectionIds: docData.brief.sections.map((s) => s.sectionId),
    sectionOrder: docData.brief.sections.map((s) => s.sectionId),
    includeRequirements: true,
    includeClarifications: true,
    includeChecklist: true,
    includeEvidence: true,
    includeStatistics: true,
  };
  const prevRes = await fetch(
    `${API_URL}/api/visual-designs/fig_white_paper_template/project-preview.pdf`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ projectId, arrangement }),
    }
  );
  assert.equal(prevRes.status, 200);

  const createRes = await apiJson(token, "/api/visual-documents", {
    method: "POST",
    body: JSON.stringify({
      projectId,
      designId: "fig_white_paper_template",
      title: `Northstar Portal Spec ${ts}`,
      arrangement,
      expectedContentHash: prevRes.headers.get("x-content-hash"),
      expectedConfigHash: prevRes.headers.get("x-preview-config-hash"),
    }),
  });
  assert.equal(createRes.status, 201);
  const docId = createRes.body.document.id;

  const pdfRes = await fetch(`${API_URL}/api/documents/${docId}/visual-preview.pdf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(pdfRes.status, 200);
  const pdfPath = path.join(SCRATCH_DIR, `l9-ollama-${ts}.pdf`);
  fs.writeFileSync(pdfPath, Buffer.from(await pdfRes.arrayBuffer()));
  execFileSync("python", [
    "-c",
    `import pymupdf, sys
doc = pymupdf.open(sys.argv[1])
txt = " ".join(" ".join(p.get_text() for p in doc).split())
assert "Northstar Portal" in txt, "PDF missing project title"
assert "REQ-001" in txt or "REQ-01" in txt, "PDF missing extracted REQ identifier"`,
    pdfPath,
  ]);
  console.log("PASS: Real qwen3:8b extraction -> Requirement Workspace -> Brief Studio -> Document Studio -> PDF verified!");

  // PART 2: Playwright Navigation & Unsaved Document Protection Tests
  console.log("--- PART 2: Navigation & Unsaved Changes Guard ---");
  const projectRef = new URL(process.env.SUPABASE_URL).hostname.split(".")[0];
  const storageKey = `sb-${projectRef}-auth-token`;

  const browser = await chromium.launch({ headless: true });
  const consoleErrors = [];
  const failedRequests = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript(
      ({ key, sess }) => {
        window.localStorage.setItem(key, JSON.stringify(sess));
      },
      { key: storageKey, sess: session }
    );
    const page = await context.newPage();
    let expect409Conflict = false;
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (expect409Conflict && text.includes("409 (Conflict)")) return;
        consoleErrors.push(text);
      }
    });
    let expectAbortedDiscard = false;
    page.on("requestfailed", (req) => {
      const errText = req.failure()?.errorText || "";
      if (expectAbortedDiscard && errText === "net::ERR_ABORTED") return;
      failedRequests.push(`${req.method()} ${req.url()}: ${errText}`);
    });

    // 2A. Immediate navigation when NO unsaved edits exist
    await page.goto(`${BASE_URL}/app/documents`, { waitUntil: "networkidle" });
    await page.goto(`${BASE_URL}/app/pdf-editor/${docId}`, { waitUntil: "networkidle" });
    await page.getByTestId("visual-edit-surface").waitFor({ state: "visible", timeout: 15000 });
    await page.locator('aside a[href="/app/projects"]').first().click();
    await page.waitForURL(/\/app\/projects/, { timeout: 5000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    console.log("PASS: Immediate sidebar navigation with no unsaved edits");

    // 2B. Immediate sidebar navigation right after typing in Tiptap (before 1200ms autosave)
    await page.goto(`${BASE_URL}/app/pdf-editor/${docId}`, { waitUntil: "networkidle" });
    await page.getByTestId("visual-edit-surface").waitFor({ state: "visible", timeout: 15000 });
    const editHost = page.getByTestId("visual-edit-surface");
    const firstEditable = editHost.locator('[data-editable="true"]').first();
    await firstEditable.click();
    await page.waitForFunction(
      () => {
        const host = document.querySelector('[data-testid="visual-edit-surface"]');
        return Boolean(host?.shadowRoot?.querySelector('[data-active-region="true"]'));
      },
      null,
      { timeout: 5000 }
    );
    await page.waitForTimeout(80);
    const typedMarker = `IMMEDIATE_NAV_${ts}`;
    await page.keyboard.type(` ${typedMarker}`);
    // Click sidebar link IMMEDIATELY without blurring or waiting for autosave
    await page.locator('aside a[href="/app/projects"]').first().click();
    await page.waitForURL(/\/app\/projects/, { timeout: 10000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    // Re-open editor and confirm typedMarker persisted!
    await page.goto(`${BASE_URL}/app/pdf-editor/${docId}`, { waitUntil: "networkidle" });
    await page.getByTestId("visual-edit-surface").waitFor({ state: "visible", timeout: 15000 });
    const hasTyped = await page.evaluate((marker) => {
      const host = document.querySelector('[data-testid="visual-edit-surface"]');
      return (host?.shadowRoot?.textContent || "").includes(marker);
    }, typedMarker);
    assert.ok(hasTyped, "Immediate sidebar navigation after typing must commit and persist active Tiptap edits");
    console.log("PASS: Immediate sidebar navigation committed active Tiptap edits before leaving");

    // 2C. Pending structural edit + Browser Back (SPA popstate)
    await page.goto(`${BASE_URL}/app/documents/${docId}`, { waitUntil: "networkidle" });
    await page.getByTestId("open-in-advanced-editor-btn").click();
    await page.waitForURL(new RegExp(`/app/pdf-editor/${docId}`), { timeout: 10000 });
    await page.getByTestId("visual-edit-surface").waitFor({ state: "visible", timeout: 15000 });
    await page.getByTestId("ribbon-tab-insert").click();
    await page.getByTestId("insert-textbox-btn").click();
    await page.waitForTimeout(100);
    await page.goBack();
    await page.waitForURL(new RegExp(`/app/documents/${docId}`), { timeout: 10000 });
    await page.waitForLoadState("networkidle");
    await page.goto(`${BASE_URL}/app/pdf-editor/${docId}`, { waitUntil: "networkidle" });
    await page.getByTestId("visual-edit-surface").waitFor({ state: "visible", timeout: 15000 });
    const userElemCount = await page.evaluate(() => {
      const host = document.querySelector('[data-testid="visual-edit-surface"]');
      return host?.shadowRoot?.querySelectorAll('[data-user-element="true"]').length ?? 0;
    });
    assert.ok(userElemCount >= 1, "Pending structural element insert must persist across Browser Back popstate guard");
    console.log("PASS: Browser Back (popstate) committed pending structural edit before leaving");

    // 2D. Revision conflict during navigation -> Retry / Stay in Editor / Discard
    expect409Conflict = true;
    const curDoc = await apiJson(token, `/api/documents/${docId}`);
    const curRev = curDoc.body.document.draft.revisionCounter;
    // Bump server revision behind editor's back
    const bumpRes = await apiJson(token, `/api/documents/${docId}/visual-draft`, {
      method: "PUT",
      body: JSON.stringify({
        baseDraftRevision: curRev,
        skipPdfRender: true,
        title: `Northstar Portal Spec ${ts} (External)`,
      }),
    });
    assert.equal(bumpRes.status, 200);

    // Type in editor while holding stale revision
    const conflictMarker = `CONFLICT_LOCAL_${ts}`;
    await editHost.locator('[data-editable="true"]').first().click();
    await page.waitForFunction(
      () => Boolean(document.querySelector('[data-testid="visual-edit-surface"]')?.shadowRoot?.querySelector('[data-active-region="true"]')),
      null,
      { timeout: 5000 }
    );
    await page.waitForTimeout(80);
    await page.keyboard.type(` ${conflictMarker}`);
    await page.locator('aside a[href="/app/projects"]').first().click();
    await page.getByTestId("unsaved-nav-modal").waitFor({ state: "visible", timeout: 10000 });

    // Stay in Editor preserves local edits
    await page.getByTestId("unsaved-nav-stay-btn").click();
    await page.getByTestId("unsaved-nav-modal").waitFor({ state: "hidden", timeout: 5000 });
    assert.ok(page.url().includes(`/app/pdf-editor/${docId}`), "Stay in Editor must keep user on editor route");
    const stillHasConflictMarker = await page.evaluate((m) => {
      const host = document.querySelector('[data-testid="visual-edit-surface"]');
      return (host?.shadowRoot?.textContent || "").includes(m);
    }, conflictMarker);
    assert.ok(stillHasConflictMarker, "Stay in Editor must retain local unsaved changes");

    // Trigger navigation again and explicitly confirm Discard Changes & Leave
    expectAbortedDiscard = true;
    await page.locator('aside a[href="/app/projects"]').first().click();
    await page.getByTestId("unsaved-nav-modal").waitFor({ state: "visible", timeout: 10000 });
    await page.getByTestId("unsaved-nav-discard-btn").click();
    await page.waitForURL(/\/app\/projects/, { timeout: 10000 });
    await page.waitForLoadState("networkidle");
    console.log("PASS: Revision conflict modal Stay in Editor & Discard Changes & Leave verified");

    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(" | ")}`);
    assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join(" | ")}`);
    console.log("ALL LEVEL 9 NAV & OLLAMA VERIFICATIONS PASSED!");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("LEVEL 9 NAV & OLLAMA FAILED:", err);
  process.exit(1);
});
