import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = process.env.GUIDE_CAPTURE_BASE_URL || "http://localhost:5173";
const EMAIL = process.env.GUIDE_CAPTURE_EMAIL || "";
const PASSWORD = process.env.GUIDE_CAPTURE_PASSWORD || "";
const OUT_DIR = path.resolve("public", "guide-screenshots");
const INVENTORY_PATH = path.resolve("scripts", "guide-screen-inventory.json");

if (!EMAIL || !PASSWORD) {
  console.error(
    "Missing GUIDE_CAPTURE_EMAIL or GUIDE_CAPTURE_PASSWORD environment variables."
  );
  process.exit(1);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

async function gotoScreen(page, url, waitForText) {
  await page.goto(url, { waitUntil: "load", timeout: 45000 });
  if (waitForText) {
    await page
      .waitForFunction(
        (needle) => {
          const main = document.querySelector("main") || document.body;
          return (main.textContent || "")
            .toLowerCase()
            .includes(needle.toLowerCase());
        },
        waitForText,
        { timeout: 25000 }
      )
      .catch(() => {});
  } else {
    await page.waitForSelector("main h1, h1", { timeout: 20000 }).catch(() => {});
  }
  await page.waitForTimeout(700);
}

async function sanitizeDom(page) {
  await page.evaluate(() => {
    const replacements = [
      [/Rajveer\s+Labde/gi, "Alex Rivera"],
      [/Pranit\s+Mali/gi, "Jordan Patel"],
      [/Shubham\s+[A-Za-z]+/gi, "Alex Rivera"],
      [/Adwait\s+Umredkar/gi, "Samir Verma"],
      [/Qubec_185/gi, "Taylor Lin"],
      [/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, "alex.rivera@briefready.demo"],
      [
        /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
        "usr_demo_account",
      ],
    ];

    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      null
    );
    const nodes = [];
    let cur = walker.nextNode();
    while (cur) {
      nodes.push(cur);
      cur = walker.nextNode();
    }
    for (const node of nodes) {
      let text = node.nodeValue || "";
      let changed = false;
      for (const [pattern, replacement] of replacements) {
        if (pattern.test(text)) {
          text = text.replace(pattern, replacement);
          changed = true;
        }
      }
      const trimmed = text.trim();
      if (trimmed === "RL" || trimmed === "SP") {
        text = "AR";
        changed = true;
      }
      if (changed) {
        node.nodeValue = text;
      }
    }

    document.querySelectorAll("input, textarea").forEach((el) => {
      const input = el;
      if (input.type === "password") return;
      let val = input.value || "";
      for (const [pattern, replacement] of replacements) {
        if (pattern.test(val)) {
          val = val.replace(pattern, replacement);
        }
      }
      if (val !== input.value) {
        input.value = val;
      }
    });
  });
}

async function measureBoxes(page, queries) {
  return page.evaluate((items) => {
    const vw = window.innerWidth || 1440;
    const vh = window.innerHeight || 900;
    const results = {};
    for (const item of items) {
      const root =
        item.scope === "header"
          ? document.querySelector("header") || document.body
          : item.scope === "dialog"
            ? document.querySelector("[role='dialog']") || document.body
            : document.querySelector("main") || document.body;

      let el = null;
      if (item.selector) {
        try {
          const all = Array.from(root.querySelectorAll(item.selector));
          el =
            all.find((candidate) => {
              const r = candidate.getBoundingClientRect();
              if (r.width <= 0 || r.height <= 0) return false;
              if (r.top < 0 || r.bottom > vh) return false;
              if (!item.text) return true;
              return (candidate.textContent || "")
                .toLowerCase()
                .includes(item.text.toLowerCase());
            }) || null;
        } catch {
          el = null;
        }
      }
      if (!el && item.text) {
        const candidates = Array.from(
          root.querySelectorAll(
            "button, a, h1, h2, h3, p, input, select, textarea, [role='tab'], span, label"
          )
        );
        el =
          candidates.find((candidate) => {
            const r = candidate.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return false;
            if (r.top < 0 || r.bottom > vh) return false;
            return (candidate.textContent || "")
              .trim()
              .toLowerCase()
              .includes(item.text.toLowerCase());
          }) || null;
      }
      if (!el) {
        results[item.id] = null;
        continue;
      }
      const rect = el.getBoundingClientRect();
      results[item.id] = {
        xPct: Number((((rect.left + rect.width / 2) / vw) * 100).toFixed(2)),
        yPct: Number((((rect.top + rect.height / 2) / vh) * 100).toFixed(2)),
        wPct: Number(((rect.width / vw) * 100).toFixed(2)),
        hPct: Number(((rect.height / vh) * 100).toFixed(2)),
      };
    }
    return results;
  }, queries);
}

async function captureStep(page, fileName, routeLabel, boxesSpec) {
  await page.waitForTimeout(350);
  await sanitizeDom(page);
  const measured = await measureBoxes(page, boxesSpec || []);
  const outPath = path.join(OUT_DIR, fileName);
  await page.screenshot({
    path: outPath,
    type: "jpeg",
    quality: 84,
  });
  const stats = fs.statSync(outPath);
  console.log(`Captured ${fileName} (${stats.size} bytes) <- ${routeLabel}`);
  return {
    fileName,
    routeLabel,
    url: page.url(),
    bytes: stats.size,
    measured,
  };
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
});
const page = await context.newPage();

await page.goto(`${BASE_URL}/login`, { waitUntil: "load" });
await page.locator('input[type="email"]').fill(EMAIL);
await page.locator('input[type="password"]').fill(PASSWORD);
await page.locator('button[type="submit"]').click();
await page.waitForURL(/\/app\//, { timeout: 30000 });
await page.waitForSelector("main h1, h1", { timeout: 20000 });
await page.waitForTimeout(1400);

const sessionInfo = await page.evaluate(async () => {
  const tokenKey = Object.keys(localStorage).find((k) =>
    k.includes("-auth-token")
  );
  const raw = tokenKey ? JSON.parse(localStorage.getItem(tokenKey) || "{}") : {};
  const token = raw.access_token || raw?.currentSession?.access_token || "";
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const [projRes, docsRes, mktRes] = await Promise.all([
    fetch("/api/projects", { headers }).then((r) => r.json()).catch(() => ({ projects: [] })),
    fetch("/api/documents", { headers }).then((r) => r.json()).catch(() => ({ documents: [] })),
    fetch("/api/marketplace/listings", { headers }).then((r) => r.json()).catch(() => ({ listings: [] })),
  ]);
  const projects = projRes.projects || [];
  const primaryProject =
    projects.find((p) => (p.source_count || 0) >= 3) || projects[0] || null;
  const docs = docsRes.documents || [];
  const visualDoc =
    docs.find(
      (d) => d.draft?.nativeJson?.format === "briefready_visual_document"
    ) ||
    docs[0] ||
    null;
  const listing = (mktRes.listings || [])[0] || null;
  return {
    projectId: primaryProject?.id || "",
    docId: visualDoc?.id || "",
    listingId: listing?.id || "",
  };
});

console.log("Discovered live resources:", sessionInfo);
const pid = sessionInfo.projectId;
const did = sessionInfo.docId;
const lid = sessionInfo.listingId;

const inventory = [];

// 01: Project Dashboard
await gotoScreen(page, `${BASE_URL}/app/dashboard`, "WORKSPACE");
inventory.push(
  await captureStep(page, "01-dashboard.jpg", "/app/dashboard", [
    { id: "helpTrigger", scope: "header", selector: "button[aria-label*='guide'], button[aria-label*='BriefReady']" },
    { id: "createProjectBtn", text: "CREATE PROJECT" },
    { id: "searchProjects", selector: "input[placeholder*='Search']" },
    { id: "workspaceBtn", selector: "a, button", text: "WORKSPACE" },
  ])
);

// 02: Create Project Modal
await page.getByRole("button", { name: /create project/i }).first().click();
await page.waitForSelector("[role='dialog']", { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(350);
inventory.push(
  await captureStep(page, "02-create-project-modal.jpg", "/app/dashboard (Create Project Modal)", [
    { id: "onlineOption", scope: "dialog", text: "Online" },
    { id: "offlineOption", scope: "dialog", text: "Offline" },
    { id: "submitCreate", scope: "dialog", selector: "button[type='submit'], button", text: "Create" },
  ])
);
await page.keyboard.press("Escape");
await page.waitForTimeout(200);
const closeBtn = page.locator("div[role='dialog'] button[aria-label*='Close'], div[role='dialog'] button:has-text('Cancel')").first();
if (await closeBtn.isVisible().catch(() => false)) {
  await closeBtn.click();
}

// 03: All Projects
await gotoScreen(page, `${BASE_URL}/app/projects`, "OPEN PROJECT");
inventory.push(
  await captureStep(page, "03-all-projects.jpg", "/app/projects", [
    { id: "newProjectBtn", text: "NEW PROJECT" },
    { id: "searchInput", selector: "input[placeholder*='Search']" },
    { id: "sortSelect", selector: "select" },
    { id: "openProjectBtn", text: "OPEN PROJECT" },
  ])
);

// 04: Analysis History
await gotoScreen(page, `${BASE_URL}/app/history`, "OPEN WORKSPACE");
inventory.push(
  await captureStep(page, "04-analysis-history.jpg", "/app/history", [
    { id: "firstOpenWorkspace", text: "OPEN WORKSPACE" },
  ])
);

if (pid) {
  // 05: Project Overview
  await gotoScreen(page, `${BASE_URL}/app/projects/${pid}`, "SOURCE VIEWER");
  inventory.push(
    await captureStep(page, "05-project-overview.jpg", `/app/projects/${pid}`, [
      { id: "nextWorkspaceBtn", text: "NEXT: REQUIREMENT WORKSPACE" },
      { id: "onlineCard", text: "ONLINE MODE" },
      { id: "offlineCard", text: "OFFLINE" },
      { id: "sourceViewerBtn", text: "SOURCE VIEWER" },
    ])
  );

  // 06: Requirement Workspace — Evidence Collection
  await gotoScreen(page, `${BASE_URL}/app/workspace/${pid}`, "PASTE MESSAGE");
  inventory.push(
    await captureStep(page, "06-requirement-workspace-sources.jpg", `/app/workspace/${pid}`, [
      { id: "pasteTab", text: "PASTE MESSAGE" },
      { id: "uploadTab", text: "UPLOAD DOCUMENTS" },
      { id: "reRunBtn", text: "RE-RUN AI ANALYSIS" },
      { id: "addMessageBtn", text: "ADD MESSAGE" },
    ])
  );

  // 07: Requirement Workspace — Upload + Inspector
  const uploadTabBtn = page.getByRole("button", { name: /upload documents/i }).first();
  if (await uploadTabBtn.isVisible().catch(() => false)) {
    await uploadTabBtn.click();
    await page.waitForTimeout(250);
  }
  await page.evaluate(() => window.scrollTo(0, 420));
  inventory.push(
    await captureStep(page, "07-requirement-inspector.jpg", `/app/workspace/${pid} (Inspector)`, [
      { id: "firstReqCard", selector: "button", text: "REQ-01" },
      { id: "markReviewedBtn", selector: "button", text: "Reviewed" },
      { id: "acceptBtn", selector: "button", text: "Accept" },
      { id: "nextClarificationsBtn", selector: "a, button", text: "NEXT: CLARIFICATIONS" },
    ])
  );

  // 08: Clarification Centre
  await gotoScreen(page, `${BASE_URL}/app/clarifications/${pid}`, "COPY ALL QUESTIONS");
  inventory.push(
    await captureStep(page, "08-clarification-centre.jpg", `/app/clarifications/${pid}`, [
      { id: "copyAllBtn", text: "COPY ALL QUESTIONS" },
      { id: "recordResponseBtn", selector: "button", text: "RECORD RESPONSE" },
      { id: "nextBriefBtn", selector: "a, button", text: "NEXT: BRIEF STUDIO" },
      { id: "searchFilter", selector: "input[placeholder*='Search']" },
    ])
  );

  // 09: Brief Studio
  await gotoScreen(page, `${BASE_URL}/app/brief/${pid}`, "EVIDENCE INSPECTOR");
  inventory.push(
    await captureStep(page, "09-brief-studio.jpg", `/app/brief/${pid}`, [
      { id: "saveBriefBtn", selector: "button", text: "SAVE BRIEF" },
      { id: "generateDocBtn", selector: "button", text: "GENERATE DOCUMENT" },
      { id: "evidenceInspector", text: "EVIDENCE INSPECTOR" },
      { id: "addSectionBtn", selector: "button", text: "ADD SECTION" },
    ])
  );

  // 10: Brief Studio — Preview
  const briefPreviewBtn = page.getByRole("button", { name: /preview/i }).first();
  if (await briefPreviewBtn.isVisible().catch(() => false)) {
    await briefPreviewBtn.click();
    await page.waitForTimeout(450);
  }
  inventory.push(
    await captureStep(page, "10-brief-preview.jpg", `/app/brief/${pid} (Preview)`, [
      { id: "pdfExportBtn", selector: "button", text: "PDF" },
      { id: "shareChatBtn", selector: "button", text: "Share Brief via Chat" },
      { id: "nextExportCentre", selector: "a, button", text: "NEXT: EXPORT CENTRE" },
    ])
  );

  // 11: Document Studio
  await gotoScreen(page, `${BASE_URL}/app/projects/${pid}/documents`, "OPEN");
  inventory.push(
    await captureStep(page, "11-document-studio.jpg", `/app/projects/${pid}/documents`, [
      { id: "createDocBtn", selector: "button", text: "CREATE DOCUMENT" },
      { id: "browseTemplatesBtn", selector: "a, button", text: "BROWSE TEMPLATES" },
      { id: "importDocBtn", selector: "label, button", text: "IMPORT" },
      { id: "openDocBtn", selector: "button", text: "OPEN" },
    ])
  );

  // 12: Create Document Wizard
  const createDocBtn = page.getByRole("button", { name: /create document/i }).first();
  if (await createDocBtn.isVisible().catch(() => false)) {
    await createDocBtn.click();
    await page.waitForSelector("[role='dialog']", { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(550);
  }
  inventory.push(
    await captureStep(page, "12-create-document-wizard.jpg", "/app/documents (Create Document Wizard)", [
      { id: "wizardStep1", scope: "dialog", text: "1. Project" },
      { id: "wizardNext", scope: "dialog", selector: "button", text: "Next" },
    ])
  );
  await page.keyboard.press("Escape");
  const wizClose = page.locator("div[role='dialog'] button[aria-label*='Close'], div[role='dialog'] button:has-text('Cancel')").first();
  if (await wizClose.isVisible().catch(() => false)) {
    await wizClose.click();
  }
}

// 13: Template Gallery — Featured Design
await gotoScreen(page, `${BASE_URL}/app/templates`, "FEATURED DESIGN");
inventory.push(
  await captureStep(page, "13-template-gallery-featured.jpg", "/app/templates", [
    { id: "createTemplateBtn", text: "CREATE TEMPLATE" },
    { id: "featuredPreviewBtn", selector: "button", text: "PREVIEW" },
    { id: "featuredCustomizeBtn", selector: "button", text: "CUSTOMIZE" },
    { id: "featuredSelectBtn", selector: "button", text: "SELECT DESIGN" },
  ])
);

// 14: Template Gallery — Full Collection
await page.evaluate(() => window.scrollTo(0, 560));
inventory.push(
  await captureStep(page, "14-template-gallery-collection.jpg", "/app/templates (All Designs)", [
    { id: "allVisualDesigns", text: "ALL VISUAL DESIGNS" },
    { id: "cardPreviewBtn", selector: "button", text: "PREVIEW" },
    { id: "cardSelectBtn", selector: "button", text: "SELECT DESIGN" },
  ])
);

// 15: Custom Template Designer
await gotoScreen(page, `${BASE_URL}/app/templates/new`, "Save");
inventory.push(
  await captureStep(page, "15-template-designer.jpg", "/app/templates/new", [
    { id: "saveTemplateBtn", selector: "button", text: "Save" },
  ])
);

// 16: Advanced PDF Editor Library
await gotoScreen(page, pid ? `${BASE_URL}/app/pdf-editor/${pid}` : `${BASE_URL}/app/pdf-editor`, "Drop a PDF here");
inventory.push(
  await captureStep(page, "16-pdf-editor-library.jpg", "/app/pdf-editor", [
    { id: "uploadPdfDropzone", text: "Drop a PDF here" },
    { id: "visualDocsSection", text: "BRIEFREADY VISUAL DOCUMENTS" },
  ])
);

// 17: Advanced PDF Editor Workspace
if (did) {
  await gotoScreen(page, `${BASE_URL}/app/pdf-editor/${did}`, "Insert");
  await page.waitForTimeout(900);
  inventory.push(
    await captureStep(page, "17-advanced-pdf-editor.jpg", `/app/pdf-editor/${did}`, [
      { id: "insertTab", selector: "button", text: "Insert" },
      { id: "saveBtn", selector: "button", text: "SAVE" },
      { id: "exportBtn", selector: "button", text: "EXPORT" },
      { id: "previewToggle", selector: "button", text: "Preview" },
    ])
  );
}

// 18: Export Centre
await gotoScreen(page, `${BASE_URL}/app/exports`, "PDF DOCUMENT");
inventory.push(
  await captureStep(page, "18-export-centre.jpg", "/app/exports", [
    { id: "docExportTab", selector: "button", text: "DOCUMENT EXPORT" },
    { id: "dataExportTab", selector: "button", text: "PROJECT DATA EXPORT" },
    { id: "zipBundleTab", selector: "button", text: "ZIP BUNDLE" },
    { id: "pdfFormatCard", selector: "button", text: "PDF DOCUMENT" },
  ])
);

// 19: Version History
await gotoScreen(page, did ? `${BASE_URL}/app/documents/${did}/versions` : `${BASE_URL}/app/versions`, "RESTORE");
inventory.push(
  await captureStep(page, "19-version-history.jpg", "/app/versions", [
    { id: "openAdvancedEditorBtn", selector: "button", text: "OPEN IN ADVANCED EDITOR" },
    { id: "restoreBtn", selector: "button", text: "RESTORE" },
    { id: "compareTab", selector: "button", text: "COMPARE VERSIONS" },
    { id: "exportBtn", selector: "button", text: "EXPORT" },
  ])
);

// 20: Marketplace
await gotoScreen(page, `${BASE_URL}/app/marketplace`, "POST A PROJECT");
inventory.push(
  await captureStep(page, "20-marketplace.jpg", "/app/marketplace", [
    { id: "postProjectBtn", selector: "button, a", text: "POST A PROJECT" },
    { id: "myListingsTab", selector: "button", text: "MY LISTINGS" },
    { id: "myApplicationsTab", selector: "button", text: "MY APPLICATIONS" },
    { id: "searchListings", selector: "input[placeholder*='Search']" },
  ])
);

// 21: Marketplace Listing Detail
if (lid) {
  await gotoScreen(page, `${BASE_URL}/app/marketplace/${lid}`, "Back to marketplace");
  inventory.push(
    await captureStep(page, "21-marketplace-listing-detail.jpg", `/app/marketplace/${lid}`, [
      { id: "backBtn", selector: "a, button", text: "Back to marketplace" },
    ])
  );
}

// 22: Messages Workspace
await gotoScreen(page, `${BASE_URL}/app/messages`, "Messages");
inventory.push(
  await captureStep(page, "22-messages.jpg", "/app/messages", [
    { id: "messagesHeading", selector: "h1" },
  ])
);

// 23: My Freelancer Profile
await gotoScreen(page, `${BASE_URL}/app/profile`, "PROFILE PREVIEW");
inventory.push(
  await captureStep(page, "23-freelancer-profile.jpg", "/app/profile", [
    { id: "profilePreview", text: "PROFILE PREVIEW" },
    { id: "headlineInput", selector: "input" },
  ])
);

// 24: Collaboration & Members
await gotoScreen(page, `${BASE_URL}/app/team`, "TEAM MEMBERS");
inventory.push(
  await captureStep(page, "24-collaboration-members.jpg", "/app/team", [
    { id: "inviteMemberBtn", selector: "button", text: "INVITE MEMBER" },
    { id: "membersTable", text: "TEAM MEMBERS" },
  ])
);

// 25: Settings & Preferences
await gotoScreen(page, `${BASE_URL}/app/settings`, "FREELANCER PROFILE");
inventory.push(
  await captureStep(page, "25-settings-preferences.jpg", "/app/settings", [
    { id: "profileTab", selector: "button", text: "PROFILE" },
    { id: "aiPrefsTab", selector: "button", text: "AI PREFERENCES" },
    { id: "saveChangesBtn", selector: "button", text: "SAVE CHANGES" },
  ])
);

fs.writeFileSync(INVENTORY_PATH, JSON.stringify(inventory, null, 2), "utf8");
console.log(`Saved inventory with ${inventory.length} screenshots to ${INVENTORY_PATH}`);

await browser.close();
