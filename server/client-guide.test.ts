import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import express from "express";
import { requireClient, requireFreelancer } from "../server/auth.ts";
import {
  CLIENT_GUIDE_SECTIONS,
  CLIENT_GUIDE_STEPS,
  CLIENT_WELCOME_MESSAGE,
  findBestClientGuideStepForPath,
} from "../src/components/guide/client-guide/clientGuideData.ts";
import {
  buildGuideAuthAckKey,
  buildGuideProgressKey,
  createDefaultGuideProgress,
  loadAuthAttentionAck,
  loadGuideProgress,
  saveAuthAttentionAck,
  saveGuideProgress,
} from "../src/components/guide/shared/guideStorage.ts";
import { GUIDE_LEARNING_LEVELS } from "../src/components/guide/shared/guideTypes.ts";

function installMockWindowStorage() {
  const createStore = () => {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, String(v));
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => map.clear(),
    };
  };
  (globalThis as Record<string, unknown>).window = {
    localStorage: createStore(),
    sessionStorage: createStore(),
  };
}

test("Client Guide includes all 13 sections, 15 complete steps, 4 learning levels, and client-only screenshots", () => {
  assert.equal(
    CLIENT_WELCOME_MESSAGE,
    "Welcome to BriefReady. Learn how to discover talented freelancers, publish opportunities and manage your collaborations."
  );
  assert.equal(CLIENT_GUIDE_SECTIONS.length, 13);
  assert.equal(CLIENT_GUIDE_STEPS.length, 15);

  const sectionIds = new Set(CLIENT_GUIDE_SECTIONS.map((s) => s.id));
  const coveredSections = new Set<string>();
  const seenStepIds = new Set<string>();
  const seenLevels = new Set<string>();

  for (const step of CLIENT_GUIDE_STEPS) {
    assert.ok(!seenStepIds.has(step.id), `Duplicate client step id: ${step.id}`);
    seenStepIds.add(step.id);
    assert.ok(sectionIds.has(step.sectionId), `Unknown client sectionId: ${step.sectionId}`);
    coveredSections.add(step.sectionId);
    seenLevels.add(step.level);

    assert.ok(
      step.screenshotUrl.startsWith("/guide-screenshots/client/"),
      `Client step ${step.id} must use client-only directory: ${step.screenshotUrl}`
    );

    if (step.practiceAction) {
      assert.ok(
        step.practiceAction.targetPath.startsWith("/client"),
        `Client practiceAction leaked non-client route: ${step.practiceAction.targetPath}`
      );
    }
    for (const prefix of step.routePrefixes) {
      assert.ok(
        prefix.startsWith("/client"),
        `Client routePrefix leaked non-client route: ${prefix}`
      );
    }

    assert.ok(step.title.trim().length > 0);
    assert.ok(step.whatThisScreenIs.trim().length > 10);
    assert.ok(step.whyYouNeedIt.trim().length > 10);
    assert.ok(step.keyControls.length >= 1);
    assert.ok(step.howToUseSteps.length >= 2);
    assert.ok(step.prerequisites.length >= 1);
    assert.ok(step.whatHappensAfter.trim().length > 10);
    assert.ok(step.expectedResult.trim().length > 10);
    assert.ok(step.commonMistakes.length >= 1);
    assert.ok(step.nextRecommendedAction.trim().length > 5);

    assert.ok(step.annotations.length >= 1);
    for (const ann of step.annotations) {
      assert.ok(ann.xPct >= 0 && ann.xPct <= 100);
      assert.ok(ann.yPct >= 0 && ann.yPct <= 100);
      assert.ok(ann.wPct > 0 && ann.wPct <= 100);
      assert.ok(ann.hPct > 0 && ann.hPct <= 100);
    }

    const diskPath = path.resolve("public", step.screenshotUrl.replace(/^\/+/, ""));
    assert.ok(fs.existsSync(diskPath), `Missing screenshot file for ${step.id}: ${diskPath}`);
    assert.ok(fs.statSync(diskPath).size > 10_000);
  }

  for (const s of CLIENT_GUIDE_SECTIONS) {
    assert.ok(coveredSections.has(s.id), `Section ${s.id} has no assigned client steps`);
  }
  for (const lvl of GUIDE_LEARNING_LEVELS) {
    assert.ok(seenLevels.has(lvl.id), `Missing learning level ${lvl.id} in Client Guide`);
  }
});

test("Client and Freelancer guide folders never cross-import each other", () => {
  const clientFiles = [
    "src/components/guide/client-guide/ClientGuideContext.tsx",
    "src/components/guide/client-guide/ClientGuideWindow.tsx",
    "src/components/guide/client-guide/ClientHelpTrigger.tsx",
    "src/components/guide/client-guide/clientGuideData.ts",
  ];
  for (const file of clientFiles) {
    const content = fs.readFileSync(path.resolve(file), "utf8");
    assert.ok(
      !content.includes("freelancer-guide") && !content.includes("FREELANCER_GUIDE"),
      `Client guide file ${file} must not import freelancer guide modules`
    );
  }

  const freelancerFiles = [
    "src/components/guide/freelancer-guide/FreelancerGuideContext.tsx",
    "src/components/guide/freelancer-guide/FreelancerGuideWindow.tsx",
    "src/components/guide/freelancer-guide/FreelancerHelpTrigger.tsx",
    "src/components/guide/freelancer-guide/freelancerGuideData.ts",
  ];
  for (const file of freelancerFiles) {
    const content = fs.readFileSync(path.resolve(file), "utf8");
    assert.ok(
      !content.includes("client-guide") && !content.includes("CLIENT_GUIDE"),
      `Freelancer guide file ${file} must not import client guide modules`
    );
  }
});

test("findBestClientGuideStepForPath maps all client routes including nested details accurately", () => {
  assert.equal(findBestClientGuideStepForPath("/client"), 0);
  assert.equal(findBestClientGuideStepForPath("/client/dashboard"), 0);
  assert.equal(findBestClientGuideStepForPath("/client/marketplace"), 2);
  assert.equal(findBestClientGuideStepForPath("/client/freelancers/usr_123"), 3);
  assert.equal(findBestClientGuideStepForPath("/client/opportunities/new"), 4);
  assert.equal(findBestClientGuideStepForPath("/client/opportunities/opp_123/edit"), 4);
  assert.equal(findBestClientGuideStepForPath("/client/opportunities"), 6);
  assert.equal(findBestClientGuideStepForPath("/client/opportunities/opp_123"), 6);
  assert.equal(findBestClientGuideStepForPath("/client/applications"), 7);
  assert.equal(findBestClientGuideStepForPath("/client/applications/app_123"), 7);
  assert.equal(findBestClientGuideStepForPath("/client/shortlisted"), 8);
  assert.equal(findBestClientGuideStepForPath("/client/conversations"), 9);
  assert.equal(findBestClientGuideStepForPath("/client/conversations/conv_123"), 10);
  assert.equal(findBestClientGuideStepForPath("/client/projects"), 11);
  assert.equal(findBestClientGuideStepForPath("/client/projects/cprj_123"), 11);
  assert.equal(findBestClientGuideStepForPath("/client/profile"), 12);
  assert.equal(findBestClientGuideStepForPath("/client/settings"), 13);
});

test("Client guide progress and auth-attention ack stay isolated per user and from Freelancer guide", () => {
  installMockWindowStorage();

  assert.equal(
    buildGuideProgressKey("client", "cli-1"),
    "briefready_guide_progress_v1:client:cli-1"
  );
  assert.equal(
    buildGuideAuthAckKey("client", "cli-1"),
    "briefready_guide_auth_ack_v1:client:cli-1"
  );

  const clientProg = createDefaultGuideProgress("client", "cli-1");
  clientProg.currentStepIndex = 5;
  clientProg.completedStepIds = ["client-step-01-welcome-dashboard"];
  saveGuideProgress(clientProg);

  const freelancerView = loadGuideProgress("freelancer", "cli-1", 25);
  assert.equal(freelancerView.currentStepIndex, 0);
  assert.deepEqual(freelancerView.completedStepIds, []);

  const clientTwo = loadGuideProgress("client", "cli-2", 15);
  assert.equal(clientTwo.currentStepIndex, 0);

  saveAuthAttentionAck("client", "cli-1", {
    sessionKey: "tok_cli",
    signInNonce: 2,
    dismissed: true,
  });
  assert.equal(loadAuthAttentionAck("freelancer", "cli-1"), null);
  assert.equal(loadAuthAttentionAck("client", "cli-1")?.dismissed, true);

  delete (globalThis as Record<string, unknown>).window;
});

test("Backend role guards enforce strict 403 isolation between Freelancer and Client guide endpoints", async () => {
  const app = express();
  app.use(express.json());

  app.get(
    "/api/guide/freelancer/progress",
    (req, _res, next) => {
      const roleHeader = req.headers["x-test-role"];
      if (roleHeader === "client" || roleHeader === "freelancer") {
        req.user = {
          id: "usr-role-check",
          email: "role@briefready.demo",
          displayName: "Role Check",
          avatarUrl: null,
          role: roleHeader,
          accountType: roleHeader,
        };
      }
      next();
    },
    requireFreelancer,
    (_req, res) => res.json({ ok: true, role: "freelancer" })
  );

  app.get(
    "/api/guide/client/progress",
    (req, _res, next) => {
      const roleHeader = req.headers["x-test-role"];
      if (roleHeader === "client" || roleHeader === "freelancer") {
        req.user = {
          id: "usr-role-check",
          email: "role@briefready.demo",
          displayName: "Role Check",
          avatarUrl: null,
          role: roleHeader,
          accountType: roleHeader,
        };
      }
      next();
    },
    requireClient,
    (_req, res) => res.json({ ok: true, role: "client" })
  );

  const server = await new Promise<import("node:http").Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    const addr = server.address() as import("node:net").AddressInfo;
    const base = `http://127.0.0.1:${addr.port}`;

    const r1 = await fetch(`${base}/api/guide/freelancer/progress`, {
      headers: { "x-test-role": "client" },
    });
    assert.equal(r1.status, 403);

    const r2 = await fetch(`${base}/api/guide/client/progress`, {
      headers: { "x-test-role": "freelancer" },
    });
    assert.equal(r2.status, 403);

    const r3 = await fetch(`${base}/api/guide/freelancer/progress`, {
      headers: { "x-test-role": "freelancer" },
    });
    assert.equal(r3.status, 200);

    const r4 = await fetch(`${base}/api/guide/client/progress`, {
      headers: { "x-test-role": "client" },
    });
    assert.equal(r4.status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
