import "dotenv/config";
import assert from "node:assert/strict";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const BASE_URL = process.env.BRIEFREADY_APP_URL || "http://127.0.0.1:4173";
const API_URL = process.env.BRIEFREADY_API_URL || "http://127.0.0.1:4000";
const ARTIFACT_DIR =
  "C:\\Users\\verni\\.gemini\\antigravity\\brain\\2975ba81-e968-42a6-9b89-b29babc138c6";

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
  const email = `l9-e2e-${ts}@example.com`;
  const password = "TestPassword!2026";
  const { token, session } = await createSupabaseTestUser(
    email,
    password,
    "Level 9 E2E"
  );

  // Seed a realistic project
  const pRes = await apiJson(token, "/api/projects", {
    method: "POST",
    body: JSON.stringify({
      name: `Atlas Platform ${ts}`,
      client_name: "Atlas Logistics",
      category: "SaaS",
      description: "Unified logistics & dispatch brief.",
      processing_mode: "offline",
    }),
  });
  assert.equal(pRes.status, 201);
  const projectId = pRes.body.project.id;

  const arrangement = {
    projectId,
    selectedSectionIds: [],
    sectionOrder: [],
    includeRequirements: true,
    includeClarifications: true,
    includeChecklist: true,
    includeEvidence: true,
    includeStatistics: true,
  };

  // Measure cold vs warm preview generation
  const tColdStart = performance.now();
  const coldPrev = await fetch(
    `${API_URL}/api/visual-designs/fig_white_paper_template/project-preview.pdf`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ projectId, arrangement }),
    }
  );
  assert.equal(coldPrev.status, 200);
  await coldPrev.arrayBuffer();
  const coldPreviewMs = Math.round(performance.now() - tColdStart);

  const tWarmStart = performance.now();
  const warmPrev = await fetch(
    `${API_URL}/api/visual-designs/fig_white_paper_template/project-preview.pdf`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ projectId, arrangement }),
    }
  );
  assert.equal(warmPrev.status, 200);
  await warmPrev.arrayBuffer();
  const warmPreviewMs = Math.round(performance.now() - tWarmStart);
  const contentHash = warmPrev.headers.get("x-content-hash");
  const configHash = warmPrev.headers.get("x-preview-config-hash");

  const createRes = await apiJson(token, "/api/visual-documents", {
    method: "POST",
    body: JSON.stringify({
      projectId,
      designId: "fig_white_paper_template",
      title: `Atlas Brief ${ts}`,
      arrangement,
      expectedContentHash: contentHash,
      expectedConfigHash: configHash,
      idempotencyKey: `l9_e2e_${ts}`,
    }),
  });
  assert.equal(createRes.status, 201);
  const docId = createRes.body.document.id;

  // Insert a paragraph with adjacent inline formatting runs (`<strong>Hello</strong> world`)
  // and a second separate paragraph (`Hello` + `world` across paragraphs must NOT match)
  const draftRes = await apiJson(token, `/api/documents/${docId}/visual-draft`, {
    method: "PUT",
    body: JSON.stringify({
      baseDraftRevision: createRes.body.document.draft.revisionCounter,
      skipPdfRender: true,
      operations: [
        {
          op: "insert",
          pageIndex: 2,
          instanceId: "l9_crossrun_box",
          elementKind: "textbox",
          geometry: { x: 48, y: 180, width: 420, height: 120, zIndex: 35 },
          html: "<p><strong>Hello</strong> world and <em>Hello</em> world.</p><p>Hello</p><p>world</p>",
          text: "Hello world and Hello world. Hello world",
        },
      ],
    }),
  });
  assert.equal(draftRes.status, 200);

  // Measure export generation
  const tExpStart = performance.now();
  const expRes = await apiJson(token, `/api/documents/${docId}/export-centre`, {
    method: "POST",
    body: JSON.stringify({ format: "pdf" }),
  });
  assert.equal(expRes.status, 201);
  const pdfExportMs = Math.round(performance.now() - tExpStart);

  const projectRef = new URL(process.env.SUPABASE_URL).hostname.split(".")[0];
  const storageKey = `sb-${projectRef}-auth-token`;

  // Launch Playwright and measure UI route timings + verify cross-run Find & Replace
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
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("requestfailed", (req) => {
      failedRequests.push(`${req.method()} ${req.url()}: ${req.failure()?.errorText}`);
    });

    const tStudio = performance.now();
    await page.goto(`${BASE_URL}/app/documents`, { waitUntil: "networkidle" });
    const docStudioMs = Math.round(performance.now() - tStudio);

    const tTemplates = performance.now();
    await page.goto(`${BASE_URL}/app/templates`, { waitUntil: "networkidle" });
    const templateGalleryMs = Math.round(performance.now() - tTemplates);

    const tEditor = performance.now();
    await page.goto(`${BASE_URL}/app/pdf-editor/${docId}`, { waitUntil: "networkidle" });
    await page.getByTestId("visual-edit-surface").waitFor({ state: "visible", timeout: 15000 });
    const editorInitMs = Math.round(performance.now() - tEditor);

    // Cross-run Find & Replace verification
    const boxDebug = await page.evaluate(() => {
      const host = document.querySelector('[data-testid="visual-edit-surface"]');
      const box = host?.shadowRoot?.querySelector('[data-instance-id="l9_crossrun_box"]');
      return box ? box.outerHTML : "MISSING_BOX";
    });
    console.log("BOX_DEBUG:", boxDebug);
    await page.keyboard.press("Control+h");
    await page.getByTestId("visual-find-replace-bar").waitFor({ state: "visible", timeout: 5000 });
    await page.getByTestId("find-query-input").fill("Hello");
    await page.waitForTimeout(200);
    const singleWordCount = await page.getByTestId("find-match-count").innerText();
    console.log("SINGLE_WORD_COUNT:", singleWordCount);
    await page.getByTestId("find-query-input").fill("Hello world");
    await page.waitForTimeout(300);
    const dbg = await page.evaluate(() => {
      const inp = document.querySelector('[data-testid="find-query-input"]');
      const host = document.querySelector('[data-testid="visual-edit-surface"]');
      const marks = host?.shadowRoot?.querySelectorAll("mark[data-find-match]")?.length ?? -1;
      const box = host?.shadowRoot?.querySelector('[data-instance-id="l9_crossrun_box"]');
      return { val: inp?.value, marks, boxHtml: box?.innerHTML };
    });
    console.log("FIND_DBG:", dbg);
    const matchText = await page.getByTestId("find-match-count").innerText();
    // Should match the 2 inline cross-run occurrences ("Hello world" x2), NOT the split <p>Hello</p><p>world</p>
    assert.ok(matchText.includes("2"), `Expected 2 cross-run matches (not 3 across paragraphs), got "${matchText}"`);

    await page.getByTestId("replace-input").fill("Hi there");
    await page.getByTestId("replace-all-btn").click();
    await page.waitForTimeout(200);

    const afterCrossRun = await page.evaluate(() => {
      const host = document.querySelector('[data-testid="visual-edit-surface"]');
      const box = host?.shadowRoot?.querySelector('[data-instance-id="l9_crossrun_box"]');
      return box ? box.innerHTML : "";
    });
    assert.ok(
      afterCrossRun.includes("<strong>Hi there</strong>") &&
        afterCrossRun.includes("<em>Hi there</em>") &&
        afterCrossRun.includes("<p>Hello</p><p>world</p>"),
      `Unexpected cross-run replacement HTML: ${afterCrossRun}`
    );

    // Single Undo reverses Replace All as one transaction
    await page.getByTestId("visual-undo-btn").click();
    await page.waitForTimeout(200);
    const afterUndo = await page.evaluate(() => {
      const host = document.querySelector('[data-testid="visual-edit-surface"]');
      const box = host?.shadowRoot?.querySelector('[data-instance-id="l9_crossrun_box"]');
      return box ? box.innerHTML : "";
    });
    assert.ok(
      afterUndo.includes("<strong>Hello</strong> world"),
      `Expected single Undo to restore cross-run HTML, got: ${afterUndo}`
    );

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "level9_editor_integrated.png"),
      fullPage: false,
    });

    const tVersions = performance.now();
    await page.goto(`${BASE_URL}/app/documents/${docId}/versions`, { waitUntil: "networkidle" });
    const versionHistoryMs = Math.round(performance.now() - tVersions);

    const tExports = performance.now();
    await page.goto(`${BASE_URL}/app/exports?documentId=${docId}`, { waitUntil: "networkidle" });
    const exportCentreMs = Math.round(performance.now() - tExports);

    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(" | ")}`);
    assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join(" | ")}`);

    console.log("LEVEL9_INTEGRATION_METRICS", {
      coldPreviewMs,
      warmPreviewMs,
      pdfExportMs,
      docStudioMs,
      templateGalleryMs,
      editorInitMs,
      versionHistoryMs,
      exportCentreMs,
      consoleErrors: consoleErrors.length,
      failedRequests: failedRequests.length,
    });
    console.log("ALL LEVEL 9 INTEGRATION CHECKS PASSED!");
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("LEVEL 9 INTEGRATION FAILED:", err);
  process.exit(1);
});
