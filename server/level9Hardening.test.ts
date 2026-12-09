import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { closeDbForTest, getDb } from "./db.js";
import { createApp } from "./index.js";
import {
  sanitizeVisualCss,
  sanitizeVisualHtml,
} from "./documents/visualDocumentService.js";
import { resetTemplateSeedFlagForTest } from "./documents/templatesRegistry.js";
import { closeSharedChromiumBrowser } from "./documents/visualTemplateRenderer.js";

async function registerAndLogin(
  baseUrl: string,
  email: string,
  name: string
): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password: "Password123!",
      displayName: name,
    }),
  });
  assert.equal(res.status, 201, `Expected 201 registering ${email}`);
  const sc = res.headers.get("set-cookie");
  assert.ok(sc, "Expected Set-Cookie on register");
  return sc.split(";")[0];
}

test("Level 9 Hardening: Parser-based Sanitization, Auth Isolation, Asset Protection, Preview Config Freshness & Migrations", async () => {
  const tmpDb = path.join(
    os.tmpdir(),
    `briefready-l9-hardening-${Date.now()}.sqlite`
  );
  process.env.BRIEFREADY_DB_PATH = tmpDb;
  closeDbForTest();
  resetTemplateSeedFlagForTest();

  const app = createApp();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Verify migrations 008–011 applied cleanly on fresh isolated DB
    const db = getDb();
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{ name: string }>;
    const tableNames = new Set(tables.map((t) => t.name));
    for (const expected of [
      "documents",
      "document_drafts",
      "document_versions",
      "file_assets",
      "visual_design_presets",
      "custom_visual_templates",
      "document_exports",
    ]) {
      assert.ok(tableNames.has(expected), `Expected table ${expected} to exist`);
    }

    // 2. Verify parser-based HTML & CSS sanitization
    const dirtyHtml = `
      <section class="fig-page" data-page-id="pg_1" onclick="alert(1)">
        <script>alert('xss')</script>
        <scr<script>ipt>alert('nested')</script>
        <iframe src="https://evil.example/frame"></iframe>
        <svg viewBox="0 0 100 100">
          <foreignObject><script>alert(2)</script></foreignObject>
          <path d="M0 0 L10 10" fill="#18181B" />
          <use href="https://evil.example/sprite.svg#x" />
        </svg>
        <p style="color:#18181B; background:url(https://evil.example/track.png); behavior:url(x.htc);">
          <strong>Safe Bold</strong>
          <a href="javascript:alert(3)">Bad Link</a>
          <a href="https://briefready.app/docs">Good Link</a>
        </p>
        <img src="https://evil.example/leak.png" onerror="alert(4)" />
        <img src="data:image/png;base64,iVBORw0KGgo=" alt="Safe PNG" />
      </section>
    `;
    const cleanHtml = sanitizeVisualHtml(dirtyHtml);
    assert.ok(!/<script/i.test(cleanHtml), "Script tags must be stripped");
    assert.ok(!/<iframe/i.test(cleanHtml), "Iframe tags must be stripped");
    assert.ok(!/<foreignObject/i.test(cleanHtml), "foreignObject must be stripped");
    assert.ok(!/onclick|onerror/i.test(cleanHtml), "Event handlers must be stripped");
    assert.ok(!/javascript:/i.test(cleanHtml), "javascript: URI must be blocked");
    assert.ok(!/https:\/\/evil\.example\/track\.png/i.test(cleanHtml), "External CSS url() must be stripped");
    assert.ok(!/https:\/\/evil\.example\/leak\.png/i.test(cleanHtml), "External img src must be blocked");
    assert.ok(cleanHtml.includes("<strong>Safe Bold</strong>"), "Safe formatting preserved");
    assert.ok(cleanHtml.includes('href="https://briefready.app/docs"'), "Safe navigational link preserved");
    assert.ok(cleanHtml.includes('src="data:image/png;base64,iVBORw0KGgo="'), "Safe base64 PNG preserved");

    const dirtyCss = `
      @import url("https://evil.example/evil.css");
      .a { color: #18181B; width: ex/*bypass*/pression(alert(1)); background: url(https://evil.example/bg.png); }
      .b { \\65xpression(alert(2)); behavior: url(x.htc); }
    `;
    const cleanCss = sanitizeVisualCss(dirtyCss);
    assert.ok(!/@import/i.test(cleanCss), "@import must be stripped");
    assert.ok(!/expression\s*\(/i.test(cleanCss), "Obfuscated expression() must be stripped");
    assert.ok(!/https:\/\/evil\.example/i.test(cleanCss), "External CSS url() must be removed");
    assert.ok(cleanCss.includes("color: #18181B"), "Valid CSS preserved");

    // 3. Two isolated users (User A and User B)
    const cookieA = await registerAndLogin(baseUrl, "usera@l9.test", "User A");
    const cookieB = await registerAndLogin(baseUrl, "userb@l9.test", "User B");
    assert.ok(cookieA && cookieB, "Both users should have session cookies");
    assert.notEqual(cookieA, cookieB, "Users must have distinct sessions");

    // Seed Project A for User A
    const projRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({
        name: "Alpha L9 Project",
        client_name: "Alpha Corp",
        category: "Web App",
        description: "Alpha scope",
        processing_mode: "offline",
      }),
    });
    assert.equal(projRes.status, 201);
    const { project: projA } = (await projRes.json()) as { project: { id: string } };

    // Preview Project A and check X-Content-Hash + X-Preview-Config-Hash
    const arrangement = {
      projectId: projA.id,
      selectedSectionIds: [],
      sectionOrder: [],
      includeRequirements: true,
      includeClarifications: true,
      includeChecklist: true,
      includeEvidence: true,
      includeStatistics: true,
    };
    const prevRes = await fetch(
      `${baseUrl}/api/visual-designs/fig_white_paper_template/project-preview.pdf`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieA },
        body: JSON.stringify({ projectId: projA.id, arrangement }),
      }
    );
    assert.equal(prevRes.status, 200);
    assert.equal(prevRes.headers.get("cache-control"), "private, no-store");
    const contentHash = prevRes.headers.get("x-content-hash");
    const configHash = prevRes.headers.get("x-preview-config-hash");
    assert.ok(contentHash && contentHash.length >= 16, "X-Content-Hash present");
    assert.ok(configHash && configHash.length >= 16, "X-Preview-Config-Hash present");

    // Stale config hash (e.g. customization changed after preview) must be rejected with 409
    const staleCreate = await fetch(`${baseUrl}/api/visual-documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({
        projectId: projA.id,
        designId: "fig_white_paper_template",
        title: "Alpha Doc",
        arrangement,
        customization: { accentColor: "#2563EB" },
        expectedContentHash: contentHash,
        expectedConfigHash: configHash,
      }),
    });
    assert.equal(staleCreate.status, 409, "Mismatched configHash must return 409 PREVIEW_STALE");

    // Matching hashes succeed (201)
    const createRes = await fetch(`${baseUrl}/api/visual-documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({
        projectId: projA.id,
        designId: "fig_white_paper_template",
        title: "Alpha Doc",
        arrangement,
        expectedContentHash: contentHash,
        expectedConfigHash: configHash,
        idempotencyKey: "l9_idem_1",
      }),
    });
    assert.equal(createRes.status, 201);
    const { document: docA } = (await createRes.json()) as {
      document: { id: string };
    };

    // Upload a valid 1x1 PNG asset for User A
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64"
    );
    const form = new FormData();
    form.append("file", new Blob([pngBytes], { type: "image/png" }), "pixel.png");
    const upRes = await fetch(`${baseUrl}/api/documents/${docA.id}/visual-assets`, {
      method: "POST",
      headers: { Cookie: cookieA },
      body: form,
    });
    assert.equal(upRes.status, 201);
    const { assetId: assetA } = (await upRes.json()) as { assetId: string };

    // Reject spoofed non-image upload
    const badForm = new FormData();
    badForm.append(
      "file",
      new Blob([Buffer.from("<script>alert(1)</script>")], { type: "image/png" }),
      "fake.png"
    );
    const badUp = await fetch(`${baseUrl}/api/documents/${docA.id}/visual-assets`, {
      method: "POST",
      headers: { Cookie: cookieA },
      body: badForm,
    });
    assert.equal(badUp.status, 422, "Spoofed image magic bytes must be rejected");

    // Check Cache-Control on GET /api/assets/:assetId
    const getAssetA = await fetch(`${baseUrl}/api/assets/${assetA}`, {
      headers: { Cookie: cookieA },
    });
    assert.equal(getAssetA.status, 200);
    assert.equal(getAssetA.headers.get("cache-control"), "private, no-store");
    assert.equal(getAssetA.headers.get("x-content-type-options"), "nosniff");

    // User B creates their own project & document, then tries to reference User A's assetA
    const projBRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieB },
      body: JSON.stringify({
        name: "Beta Project",
        category: "Mobile",
        processing_mode: "offline",
      }),
    });
    assert.equal(projBRes.status, 201);
    const { project: projB } = (await projBRes.json()) as { project: { id: string } };
    const arrB = { ...arrangement, projectId: projB.id };
    const prevB = await fetch(
      `${baseUrl}/api/visual-designs/fig_white_paper_template/project-preview.pdf`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieB },
        body: JSON.stringify({ projectId: projB.id, arrangement: arrB }),
      }
    );
    assert.equal(prevB.status, 200);
    const createB = await fetch(`${baseUrl}/api/visual-documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieB },
      body: JSON.stringify({
        projectId: projB.id,
        designId: "fig_white_paper_template",
        title: "Beta Doc",
        arrangement: arrB,
        expectedContentHash: prevB.headers.get("x-content-hash"),
        expectedConfigHash: prevB.headers.get("x-preview-config-hash"),
      }),
    });
    assert.equal(createB.status, 201);
    const { document: docB } = (await createB.json()) as {
      document: { id: string; draft?: { revisionCounter?: number } };
    };

    // User B tries to access User A's asset, document, and inject assetA into docB
    const getAssetB = await fetch(`${baseUrl}/api/assets/${assetA}`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(getAssetB.status, 403, "User B must not read User A's asset");

    const getDocB = await fetch(`${baseUrl}/api/documents/${docA.id}`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(getDocB.status, 403, "User B must not read User A's document");

    const crossAssetRef = await fetch(
      `${baseUrl}/api/documents/${docB.id}/visual-draft`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", Cookie: cookieB },
        body: JSON.stringify({
          baseDraftRevision: docB.draft?.revisionCounter ?? 1,
          skipPdfRender: true,
          operations: [
            {
              op: "insert",
              pageIndex: 0,
              instanceId: "img_steal_1",
              elementKind: "image",
              assetId: assetA,
              geometry: { x: 40, y: 40, width: 100, height: 100 },
            },
          ],
        }),
      }
    );
    assert.equal(
      crossAssetRef.status,
      403,
      "Cross-owner assetId reference in visual-draft must be rejected with 403"
    );

    // 4. Production auth must fail closed when Supabase config is missing
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "production";
      const prodMe = await fetch(`${baseUrl}/api/auth/me`);
      assert.ok(
        prodMe.status === 401 || prodMe.status === 503,
        `Production /api/auth/me must fail closed (401/503), got ${prodMe.status}`
      );
      assert.equal(
        prodMe.headers.get("set-cookie"),
        null,
        "Production fail-closed must never issue a guest session cookie"
      );

      const prodProjects = await fetch(`${baseUrl}/api/projects`);
      assert.ok(
        prodProjects.status === 401 || prodProjects.status === 503,
        `Production protected route must fail closed (401/503), got ${prodProjects.status}`
      );
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }

    // Verify in a fresh process with NODE_ENV=production and empty Supabase env vars
    const failClosedCheck = execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "-e",
        `import { isProductionAuthMisconfigured, isLocalGuestModePermitted } from "./server/auth.ts";
         if (!isProductionAuthMisconfigured()) process.exit(11);
         if (isLocalGuestModePermitted()) process.exit(12);`,
      ],
      {
        env: {
          ...process.env,
          NODE_ENV: "production",
          SUPABASE_URL: "",
          SUPABASE_ANON_KEY: "",
          SUPABASE_PUBLISHABLE_KEY: "",
          SUPABASE_SERVICE_ROLE_KEY: "",
          SUPABASE_SECRET_KEY: "",
        },
        encoding: "utf8",
      }
    );
    assert.equal(typeof failClosedCheck, "string");
  } finally {
    await closeSharedChromiumBrowser();
    server.closeAllConnections?.();
    server.close();
    closeDbForTest();
    try {
      fs.unlinkSync(tmpDb);
    } catch {
      // ignore
    }
  }
});
