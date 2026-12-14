import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  CLIENT_GUIDE_SECTIONS,
  CLIENT_GUIDE_STEPS,
  findBestClientGuideStepForPath,
} from "../src/components/guide/clientGuideData.ts";
import {
  buildGuideAuthAckKey,
  buildGuideProgressKey,
  createDefaultGuideProgress,
  loadAuthAttentionAck,
  loadGuideProgress,
  saveAuthAttentionAck,
  saveGuideProgress,
} from "../src/components/guide/guideStorage.ts";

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

test("Client Guide includes all 13 required sections, complete steps, valid coordinates, and real screenshot assets", () => {
  assert.equal(CLIENT_GUIDE_SECTIONS.length, 13);
  assert.equal(CLIENT_GUIDE_STEPS.length, 15);

  const sectionIds = new Set(CLIENT_GUIDE_SECTIONS.map((s) => s.id));
  const coveredSections = new Set<string>();
  const seenStepIds = new Set<string>();

  for (const step of CLIENT_GUIDE_STEPS) {
    assert.ok(!seenStepIds.has(step.id), `Duplicate client step id: ${step.id}`);
    seenStepIds.add(step.id);
    assert.ok(sectionIds.has(step.sectionId), `Unknown client sectionId: ${step.sectionId}`);
    coveredSections.add(step.sectionId);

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

    // Role isolation: client practice actions must never target freelancer /app routes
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

    assert.ok(step.annotations.length >= 1, `Missing annotations on ${step.id}`);
    for (const ann of step.annotations) {
      assert.ok(ann.xPct >= 0 && ann.xPct <= 100, `Invalid xPct on ${step.id}.${ann.id}`);
      assert.ok(ann.yPct >= 0 && ann.yPct <= 100, `Invalid yPct on ${step.id}.${ann.id}`);
      assert.ok(ann.wPct > 0 && ann.wPct <= 100, `Invalid wPct on ${step.id}.${ann.id}`);
      assert.ok(ann.hPct > 0 && ann.hPct <= 100, `Invalid hPct on ${step.id}.${ann.id}`);
    }

    const diskPath = path.resolve("public", step.screenshotUrl.replace(/^\/+/, ""));
    assert.ok(fs.existsSync(diskPath), `Missing screenshot file for ${step.id}: ${diskPath}`);
    assert.ok(
      fs.statSync(diskPath).size > 10_000,
      `Screenshot file looks unexpectedly small for ${step.id}`
    );
  }

  for (const s of CLIENT_GUIDE_SECTIONS) {
    assert.ok(coveredSections.has(s.id), `Section ${s.id} has no assigned client steps`);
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
  clientProg.isCompleted = false;
  saveGuideProgress(clientProg);

  // Same user under freelancer role does not inherit client progress
  const freelancerView = loadGuideProgress("freelancer", "cli-1", 25);
  assert.equal(freelancerView.currentStepIndex, 0);
  assert.deepEqual(freelancerView.completedStepIds, []);

  // Different client user does not inherit cli-1 progress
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
