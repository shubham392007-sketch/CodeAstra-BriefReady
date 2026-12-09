import { verifyFontEditor } from "./verify-font-editor.js";
import { verifyEditorRefinement } from "./verify-editor-refinement.js";
import { verifyDesignLibrary } from "./verify-design-library.js";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
import { createServer as createViteServer, preview as previewVite } from "vite";
import { createApp } from "../server/index.js";
import { getDb } from "../server/db.js";
import { createDocumentWithInitialVersion } from "../server/documents/documentService.js";
import { buildFullHtmlFromSnapshot, extractEditablePagesFromHtml, getSavedVisualDocumentPdf, sanitizeVisualCss, sanitizeVisualHtml, type VisualDocumentRepresentationV1 } from "../server/documents/visualDocumentService.js";
import { closeSharedChromiumBrowser, composeProjectVisualBody, getProjectCompositionPack, getProjectTemplateTheme, renderVisualDesignPdfBuffer } from "../server/documents/visualTemplateRenderer.js";
import { getVisualDesignById } from "../server/documents/visualTemplatesRegistry.js";
import { verifyObjectManipulation } from "./verify-object-manipulation.js";
import { saveFileAsset } from "../server/documents/storage.js";

const base = process.env.BRIEFREADY_APP_URL || "http://127.0.0.1:5173";
const stage7 = process.env.BRIEFREADY_STAGE7_BROWSER === "1";
const stage8 = process.env.BRIEFREADY_STAGE8_BROWSER === "1";
const stage6 = process.env.BRIEFREADY_STAGE6_BROWSER === "1";
const stage5 = process.env.BRIEFREADY_STAGE5_BROWSER === "1";
const stage4 = process.env.BRIEFREADY_STAGE4_BROWSER === "1";
const traffic: Array<{ method: string; path: string; status: number | string; ms?: number }> = [];
const canary = stage4 || process.env.BRIEFREADY_CANARY_BROWSER === "1";
const canaryWizard = canary && process.env.BRIEFREADY_CANARY_EDITOR_ONLY !== "1";
const matrixDesign = process.env.BRIEFREADY_MATRIX_EDITOR_DESIGN;
const out = process.env.BRIEFREADY_EDITOR_TEST_OUT || (matrixDesign ? `output/playwright/${matrixDesign}` : canary ? "output/playwright/canary" : "output/playwright/editorial");
const key = new URL(process.env.SUPABASE_URL!).hostname.split(".")[0];
const authOptions = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, authOptions);
const anon = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!, authOptions);
const email = `editorial-${randomUUID()}@example.com`;
const password = randomUUID();
const registered = await admin.auth.admin.createUser({ email, password, email_confirm: true });
if (registered.error) throw registered.error;
const login = await anon.auth.signInWithPassword({ email, password });
if (login.error || !login.data.session) throw login.error || new Error("Missing test session");
const session = login.data.session;
const ownerId = session.user.id;
const apiPort = stage8 ? 4009 : stage7 ? 4008 : stage6 ? 4007 : stage5 ? Number(process.env.BRIEFREADY_STAGE5_API_PORT || 4005) : stage4 ? 4004 : 4000;
const api = "http://127.0.0.1:" + apiPort;
const apiHealthy = await fetch(`${api}/api/health`).then((response) => response.ok, () => false);
assert.ok(!(stage4 || stage5 || stage6 || stage7 || stage8) || !apiHealthy, "Verification requires an isolated API port.");
const server = apiHealthy ? null : createApp().listen(apiPort, "127.0.0.1");
if (server) {
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  server.unref();
}
const headers = { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" };
const projectResponse = await fetch(`${api}/api/projects`, {
  method: "POST", headers,
  body: JSON.stringify({ name: canary ? "Canary browser verification" : "Editorial browser verification", processing_mode: "offline" }),
});
assert.equal(projectResponse.status, 201, await projectResponse.clone().text());
const projectId: string = (await projectResponse.json()).project.id;
let docId = "";
if (canaryWizard) {
  const db = getDb();
  const analysis = randomUUID();
  const now = new Date().toISOString();
  db.prepare("INSERT INTO analyses (id, project_id, version_number, provider, model_identifier, summary, created_at) VALUES (?, ?, 1, 'ollama', 'verification-fixture', '', ?)")
    .run(analysis, projectId, now);
  const blocks = [
    { id: "browser-client", type: "key_value", entries: [{ key: "Client / Organization", value: "Canary test studio" }] },
    { id: "browser-paragraph", type: "paragraph", text: "The studio will deliver a reviewed editorial proof." },
  ];
  const sections = [{ section_id: "canary-overview", key: "project_overview", heading: "Executive Summary", content: "", visible: true, editable: true, requirement_refs: [], evidence_refs: [], blocks, last_modified: now }];
  db.prepare("INSERT INTO brief_drafts (id, analysis_id, project_id, executive_summary, sections_json, current_version_number, created_at, updated_at) VALUES (?, ?, ?, '', ?, 1, ?, ?)")
    .run(randomUUID(), analysis, projectId, JSON.stringify(sections), now, now);
} else {
const source = getDb().prepare("SELECT native_json FROM document_drafts WHERE document_id = ?")
  .get(canary ? "doc_cd3a3007-620" : "doc_cbb962b9-6c5") as { native_json: string };
assert.ok(source, "The local native verification fixture must exist");
const rep = JSON.parse(source.native_json) as VisualDocumentRepresentationV1;
rep.sourceProjectId = projectId;
rep.adaptedContent.project.id = projectId;
const design = getVisualDesignById(matrixDesign || rep.visualDesign.id)!;
const pack = getProjectCompositionPack(design)!;
if (matrixDesign) {
  rep.visualDesign = { id: design.id, name: design.name, version: design.version, sourceFormat: pack.manifest.sourceFormat, provenance: design.provenance };
  rep.appearance = {
    ...design.defaultStyling,
    ...(process.env.BRIEFREADY_MATRIX_LANDSCAPE === "1" ? { orientation: "landscape" as const } : {}),
  };
}
rep.snapshot.assetDataUris = pack.assetDataUris;
rep.snapshot.themeCss = sanitizeVisualCss(getProjectTemplateTheme(pack));
rep.snapshot.renderedBodyHtml = sanitizeVisualHtml(await composeProjectVisualBody(pack, rep.appearance, rep.adaptedContent));
rep.editablePages = extractEditablePagesFromHtml(rep.snapshot.renderedBodyHtml);
const pdf = await renderVisualDesignPdfBuffer(buildFullHtmlFromSnapshot(rep), rep.appearance);
await closeSharedChromiumBrowser();
const asset = saveFileAsset({ ownerId, projectId, buffer: pdf, contentType: "application/pdf", originalFilename: "editorial-fixture.pdf" });
const doc = createDocumentWithInitialVersion({
  projectId, ownerId, title: "Editorial browser verification", documentType: "visual_layout",
  editorType: "native", nativeJson: rep as unknown as Record<string, unknown>,
  pdfAssetId: asset.id, pageConfiguration: { pageSize: rep.appearance.pageSize, orientation: rep.appearance.orientation },
  changeType: "initial_generation", changeSummary: "Isolated browser verification copy", createdBy: ownerId,
});
docId = doc.id;
}
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const appHealthy = await fetch(base).then((response) => response.ok, () => false);
const viteServer = { host: "127.0.0.1", port: Number(new URL(base).port), strictPort: true };
const proxy = { "/api": { target: api }, "/uploads": { target: api } };
const previewServer = !appHealthy && (stage8 || (stage7 && process.env.BRIEFREADY_STAGE7_DEV !== "1") || stage6 || stage5 || (stage4 && process.env.BRIEFREADY_STAGE4_PRODUCTION_PREVIEW === "1"))
  ? await previewVite({ preview: { ...viteServer, proxy } }) : null;
const vite = appHealthy || previewServer ? null : await createViteServer({
  ...(stage4 || stage7 ? {
    cacheDir: mkdtempSync(join(tmpdir(), "briefready-vite-")),
    optimizeDeps: { entries: ["index.html"] },
  } : {}),
  server: { ...viteServer, ...(stage4 || stage7 ? { proxy } : {}) },
});
await vite?.listen();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(({ key, session }) => localStorage.setItem(key, JSON.stringify(session)), {
    key: `sb-${key}-auth-token`, session,
  });
  const page = await context.newPage();
  if (stage4) page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => console.error("Browser error:", error.message));
  if (canaryWizard) {
    if (stage4) {
      const started = new Map<object, number>();
      page.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith("/api/")) started.set(request, Date.now());
      });
      page.on("response", (response) => {
        const request = response.request();
        const time = started.get(request);
        if (time === undefined) return;
        traffic.push({ method: request.method(), path: new URL(request.url()).pathname, status: response.status(), ms: Date.now() - time });
        if (response.status() >= 400) void response.text().then((body) => console.error(response.status(), response.url(), body.slice(0, 500))).catch(() => {});
      });
      page.on("requestfailed", (request) => {
        if (!started.has(request)) return;
        traffic.push({ method: request.method(), path: new URL(request.url()).pathname, status: request.failure()?.errorText ?? "failed" });
      });
    } else {
      await page.route("**/api/visual-designs/*/pages/*.png", (route) =>
        route.request().url().includes("/pack_crea_weasy_report/") ? route.continue() : route.abort());
    }
    await page.goto(`${base}/app/templates`);
    if (stage4) {
      const grid = page.getByRole("heading", { name: "ALL VISUAL DESIGNS (38)", exact: true }).locator("..");
      const cards = grid.locator("article");
      await cards.first().waitFor();
      assert.equal(await cards.count(), 38);
      for (const card of await cards.all()) await card.scrollIntoViewIfNeeded();
      const obsoleteCard = cards.filter({ has: page.getByRole("heading", { name: "Verdant Corporate Handbook", exact: true }) });
      await obsoleteCard.getByRole("button", { name: "Preview", exact: true }).click();
      await page.getByRole("button", { name: "Close Preview" }).click();
      for (const name of ["Apex Teal Consulting Proposal", "Chevron Cyan Agency Brochure", "Canary & Charcoal Studio Report"]) {
        const card = cards.filter({ has: page.getByRole("heading", { name, exact: true }) });
        const pending = page.waitForResponse((response) => /\/visual-designs\/[^/]+\/preview\.pdf$/.test(new URL(response.url()).pathname));
        await card.getByRole("button", { name: "Preview", exact: true }).click();
        const response = await pending;
        assert.equal(response.status(), 200);
        await page.getByRole("button", { name: "Close Preview" }).click();
      }
      await grid.locator('img[alt$="cover preview"]').nth(37).waitFor({ timeout: 120000 });
      await page.waitForFunction(() => document.querySelectorAll('img[alt$="cover preview"]').length >= 38, {}, { timeout: 120000 });
    }
    const card = page.locator("article").filter({ has: page.getByRole("heading", { name: "Canary & Charcoal Studio Report", exact: true }) }).first();
    await card.getByRole("button", { name: "Customize", exact: true }).click({ timeout: 90000 });
    await page.getByRole("button", { name: "My Project Preview", exact: true }).click();
    await page.getByLabel("Select Project for Preview").selectOption(projectId);
    await page.getByText("My Project: Canary browser verification", { exact: true }).waitFor({ timeout: stage4 ? 15000 : 90000 });
    await page.getByRole("button", { name: "Appearance", exact: true }).click();
    const customizedResponse = stage4 ? page.waitForResponse((response) => response.url().endsWith("/project-preview.pdf") &&
      response.request().postData()?.includes("#edb824") === true) : null;
    if (stage4) await page.getByLabel("Canary Yellow Band").fill("#cca822");
    await page.getByLabel("Canary Yellow Band").fill("#edb824");
    if (stage4) {
      assert.equal((await customizedResponse)?.status(), 200);
    }
    await page.getByRole("dialog").getByRole("button", { name: "Select Design", exact: true }).click();
    await page.goto(`${base}/app/documents`);
    await page.getByRole("button", { name: "Create Document", exact: true }).first().click();
    const wizard = page.getByRole("dialog");
    await wizard.getByRole("button", { name: /Canary browser verification/ }).click();
    await wizard.getByRole("button", { name: "Next", exact: true }).click();
    await wizard.getByRole("button", { name: "Next", exact: true }).click();
    await wizard.getByRole("button", { name: "Next", exact: true }).click();
    await wizard.getByText("Approved Preview Ready to Save", { exact: true }).waitFor({ timeout: stage4 ? 15000 : 90000 });
    await page.screenshot({ path: `${out}/wizard-preview.png` });
    await wizard.getByRole("button", { name: "Create Document", exact: true }).click({ timeout: stage4 ? 15000 : 90000 });
    await page.waitForURL(/\/app\/documents\/doc_[^/?]+/, { timeout: stage4 ? 15000 : 90000 });
    docId = new URL(page.url()).pathname.split("/").at(-1)!;
    const created = await fetch(`${api}/api/documents/${docId}`, { headers });
    assert.ok(created.ok);
    const result = (await created.json()).document;
    assert.equal(result.draft.nativeJson.visualDesign.id, "pack_crea_weasy_report");
    assert.equal(result.draft.nativeJson.appearance.primaryColor.toLowerCase(), "#edb824");
  }
  const editor = `${base}/app/pdf-editor/${docId}`;
  const sidebar = Promise.withResolvers<void>();
  let sidebarPending = false;
  if (stage4) await page.route(`**/api/projects/${projectId}/documents`, async (route) => {
    sidebarPending = true;
    await sidebar.promise;
    await route.continue();
  });
  await page.goto(editor);
  const host = page.getByTestId("visual-edit-surface");
  await host.waitFor({ timeout: 15000 }).catch(async (error) => {
    await page.screenshot({ path: `${out}/editor-unavailable.png` });
    console.error("Editor route state:", new URL(page.url()).pathname, (await page.locator("body").innerText()).slice(0, 1500));
    throw error;
  });
  if (stage4) {
    assert.ok(sidebarPending, "The editor must load while the related-documents request is still pending.");
    sidebar.resolve();
  }
  if (stage8) {
    const { blankId } = await verifyEditorRefinement(page, host, out);
    const saved = await getSavedVisualDocumentPdf(docId, ownerId);
    assert.equal(saved.status, "ok");
    if (saved.status === "ok") assert.ok(readFileSync(out + "/editor-refinement.pdf").equals(saved.buffer));
    const path = `${api}/api/documents/${docId}/versions`;
    const checkpoint = await fetch(path, { method: "POST", headers, body: JSON.stringify({ versionName: "Editor refinement" }) });
    assert.equal(checkpoint.status, 201, await checkpoint.clone().text());
    const { version } = await checkpoint.json();
    const restored = await fetch(path + "/" + version.id + "/restore", {
      method: "POST", headers, body: JSON.stringify({ createRecoveryCheckpoint: false }),
    });
    assert.equal(restored.status, 200, await restored.clone().text());
    const row = getDb().prepare("SELECT native_json FROM document_drafts WHERE document_id = ?").get(docId) as { native_json: string };
    const rep = JSON.parse(row.native_json) as VisualDocumentRepresentationV1;
    const blank = rep.editablePages.find((page) => page.pageId === blankId);
    assert.ok(blank?.blank);
    assert.deepEqual([blank.widthPx, blank.heightPx, blank.backgroundColor, blank.elements.length], [792, 612, "#f6e7cf", 0]);
    const restoredPdf = await getSavedVisualDocumentPdf(docId, ownerId);
    assert.equal(restoredPdf.status, "ok");
    if (restoredPdf.status === "ok") writeFileSync(out + "/restored-blank.pdf", restoredPdf.buffer);
    console.log("Verified editor refinement, blank page, saved export and version restoration", out);
  } else if (stage7) {
    await verifyFontEditor(page, host, out);
    const saved = await getSavedVisualDocumentPdf(docId, ownerId);
    assert.equal(saved.status, "ok");
    if (saved.status === "ok") assert.ok(readFileSync(out + "/google-fonts.pdf").equals(saved.buffer));
    const path = `${api}/api/documents/${docId}/versions`;
    const checkpoint = await fetch(path, { method: "POST", headers, body: JSON.stringify({ versionName: "Typography checkpoint" }) });
    assert.equal(checkpoint.status, 201, await checkpoint.clone().text());
    const versions = await fetch(path, { headers }).then((response) => response.json());
    const versionId = versions.versions[0].id;
    const restored = await fetch(path + "/" + versionId + "/restore", {
      method: "POST", headers, body: JSON.stringify({ createRecoveryCheckpoint: false }),
    });
    assert.equal(restored.status, 200, await restored.clone().text());
    const draft = getDb().prepare("SELECT native_json FROM document_drafts WHERE document_id = ?").get(docId) as { native_json: string };
    const typography = JSON.parse(draft.native_json) as VisualDocumentRepresentationV1;
    assert.equal(typography.fontAssets?.length, 7);
    assert.match(typography.snapshot.renderedBodyHtml, /CASL/);
    assert.match(typography.snapshot.renderedBodyHtml, /<span[^>]+-ofl-roboto[^>]*>sample<\/span>/);
    console.log("Verified seven Google Fonts in the native editor and saved PDF", out);
  } else if (stage6) {
    await verifyDesignLibrary(page, host, out);
    const saved = await getSavedVisualDocumentPdf(docId, ownerId);
    assert.equal(saved.status, "ok");
    if (saved.status === "ok") assert.ok(readFileSync(out + "/graphics.pdf").equals(saved.buffer));
    console.log("Verified Stage 6 editor and PDF", out);
  } else if (stage5) {
    await verifyObjectManipulation(page, host, out);
    const saved = await getSavedVisualDocumentPdf(docId, ownerId);
    assert.equal(saved.status, "ok");
    if (saved.status === "ok") assert.ok(readFileSync(out + "/manipulated.pdf").equals(saved.buffer));
  } else {
  const family = canary ? "Fira Sans" : "Outfit";
  if (!matrixDesign) {
    await page.evaluate((family) => document.fonts.load(`400 12px "${family}"`), family);
    assert.ok(await page.evaluate((family) => Array.from(document.fonts)
      .some((font) => font.family.replace(/['"]/g, "") === family && font.status === "loaded"), family));
  }
  const edits = canaryWizard ? [
    ["Client / Organization", "METAEDIT"],
    ["The studio will deliver", "PARAGRAPHEDIT"],
  ] : [
    ["Client / Organization", "METAEDIT"],
    ["Executive Summary", "HEADINGEDIT"],
    ["Confirmed scope currently covers", "PARAGRAPHEDIT"],
    ["Customers should be able to filter products", "REQUIREMENTEDIT"],
    ["Deliverable: Product Inventory", "CHECKLISTEDIT"],
  ].filter(([, marker]) => !(canary || matrixDesign) || marker !== "HEADINGEDIT");
  const targets = await Promise.all(edits.map(async ([text, marker]) => ({
    marker,
    id: await host.locator("[data-editable=true]").filter({ hasText: text }).first().getAttribute("data-instance-id"),
  })));
  assert.equal(new Set(targets.map(({ id }) => id)).size, edits.length);
  const snapshot = () => host.locator("[data-editable=true][data-instance-id]").evaluateAll((nodes) =>
    Object.fromEntries(nodes.map((node) => [node.getAttribute("data-instance-id"), node.textContent])));
  const layout = (id: string | null) => host.locator(`[data-instance-id="${id}"]`).evaluate((node) =>
    Array.from(node.querySelectorAll("*"))
      .filter((child) => !child.closest(".br-resize-handle, .br-rotate-handle"))
      .filter((child) => child.tagName !== "DIV" || child.textContent?.trim() || child.childElementCount)
      .map((child) => [child.tagName, child.getAttribute("style")]));
  const before = await snapshot();
  const beforeLayouts = await Promise.all(targets.map(({ id }) => layout(id)));
  for (const { id, marker } of targets) {
    const node = host.locator(`[data-instance-id="${id}"]`);
    await node.dblclick();
    const active = node.locator(".ProseMirror");
    await active.waitFor();
    if (marker === "METAEDIT") {
      await active.locator("td").last().click();
      await page.keyboard.press("End");
    } else {
      await active.click();
      await page.keyboard.press("Control+End");
    }
    await page.keyboard.insertText(` ${marker}`);
    const autosave = marker === "METAEDIT" ? page.waitForResponse((r) =>
      r.url().includes("/visual-draft") && r.request().method() === "PUT" && r.ok()) : null;
    await page.keyboard.press("Escape");
    if (autosave) await autosave;
    assert.match(await node.innerText(), new RegExp(marker));
  }
  await page.getByTestId("visual-save-btn").click();
  await page.getByTestId("visual-save-status").getByText("Saved", { exact: true }).waitFor();
  await page.reload();
  for (const [index, { id, marker }] of targets.entries()) {
    const edited = host.locator(`[data-editable=true][data-instance-id="${id}"]`);
    await edited.filter({ hasText: marker }).waitFor();
    assert.equal(await host.locator("[data-editable=true]").filter({ hasText: marker }).count(), 1);
    assert.deepEqual(await layout(id), beforeLayouts[index], `Text edit changed layout markup: ${id}`);
  }
  const after = await snapshot();
  for (const [id, text] of Object.entries(before)) {
    if (!targets.some((target) => target.id === id)) assert.equal(after[id], text, `Unrelated object changed: ${id}`);
  }
  const reopened = host.locator(`[data-instance-id="${targets[0].id}"]`);
  await reopened.dblclick();
  await reopened.locator(".ProseMirror").filter({ hasText: targets[0].marker }).waitFor();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: `${out}/editor-after-reload.png` });
  await page.getByTestId("editor-export-btn").click();
  await page.getByTestId("doc-format-card-pdf").click();
  const download = page.waitForEvent("download");
  await page.getByTestId("export-document-btn").click();
  await (await download).saveAs(`${out}/editorial-edits.pdf`);
  const synchronized = await getSavedVisualDocumentPdf(docId, ownerId);
  assert.equal(synchronized.status, "ok");
  if (synchronized.status === "ok") {
    assert.ok(readFileSync(`${out}/editorial-edits.pdf`).equals(synchronized.buffer), "Downloaded PDF differs from the synchronized saved PDF.");
  }
  if (stage4) {
    const thumbnails = new Set(traffic.filter((entry) => entry.status === 200 && /\/visual-designs\/[^/]+\/pages\//.test(entry.path)).map((entry) => entry.path.split("/")[3]));
    assert.equal(thumbnails.size, 38, "Every gallery design should load a thumbnail.");
    assert.deepEqual(traffic.filter((entry) => entry.status === 429), [], "Unexpected API throttling.");
  }
  console.log(`Verified ${edits.length} separate objects through autosave, Save, reload and download: ${out} (${docId})`);
  }
} catch (error) {
  const [page] = browser.contexts().flatMap((context) => context.pages());
  if (page) {
    await page.screenshot({ path: `${out}/browser-failure.png` });
    console.error((await page.locator("body").innerText()).slice(-2000));
  }
  throw error;
} finally {
  if (stage4) writeFileSync(`${out}/traffic.json`, JSON.stringify(traffic, null, 2));
  await browser.close();
  await vite?.close();
  if (previewServer) await new Promise<void>((resolve) => previewServer.httpServer.close(() => resolve()));
  await closeSharedChromiumBrowser();
  server?.close();
}
