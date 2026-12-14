import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  FREELANCER_GUIDE_SECTIONS,
  FREELANCER_GUIDE_STEPS,
  FREELANCER_WELCOME_MESSAGE,
  findBestGuideStepForPath,
} from "../src/components/guide/freelancer-guide/freelancerGuideData.ts";
import {
  buildGuideAuthAckKey,
  buildGuideProgressKey,
  clearAuthAttentionAck,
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

test("Freelancer Guide includes all 13 sections, 25 complete steps, 4 learning levels, and freelancer-only screenshots", () => {
  assert.equal(
    FREELANCER_WELCOME_MESSAGE,
    "Welcome to BriefReady. Learn how to transform client conversations and documents into structured project requirements and professional briefs."
  );
  assert.equal(FREELANCER_GUIDE_SECTIONS.length, 13);
  assert.equal(FREELANCER_GUIDE_STEPS.length, 25);

  const sectionIds = new Set(FREELANCER_GUIDE_SECTIONS.map((s) => s.id));
  const seenStepIds = new Set<string>();
  const seenLevels = new Set<string>();

  for (const step of FREELANCER_GUIDE_STEPS) {
    assert.ok(!seenStepIds.has(step.id), `Duplicate step id: ${step.id}`);
    seenStepIds.add(step.id);
    assert.ok(sectionIds.has(step.sectionId), `Unknown sectionId: ${step.sectionId}`);
    seenLevels.add(step.level);

    assert.ok(
      step.screenshotUrl.startsWith("/guide-screenshots/freelancer/"),
      `Freelancer step ${step.id} must use freelancer-only directory: ${step.screenshotUrl}`
    );

    if (step.practiceAction) {
      assert.ok(
        step.practiceAction.targetPath.startsWith("/app"),
        `Freelancer practiceAction leaked non-freelancer route: ${step.practiceAction.targetPath}`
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

    assert.ok(step.annotations.length >= 1, `Missing annotations on ${step.id}`);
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

  for (const lvl of GUIDE_LEARNING_LEVELS) {
    assert.ok(seenLevels.has(lvl.id), `Missing learning level ${lvl.id} in Freelancer Guide`);
  }
});

test("findBestGuideStepForPath resolves all freelancer routes accurately", () => {
  assert.equal(findBestGuideStepForPath("/app/dashboard"), 0);
  assert.equal(findBestGuideStepForPath("/app/projects"), 2);
  assert.equal(findBestGuideStepForPath("/app/history"), 3);
  assert.equal(findBestGuideStepForPath("/app/projects/prj_123"), 4);
  assert.equal(findBestGuideStepForPath("/app/workspace/prj_123"), 5);
  assert.equal(findBestGuideStepForPath("/app/clarifications/prj_123"), 7);
  assert.equal(findBestGuideStepForPath("/app/brief/prj_123"), 8);
  assert.equal(findBestGuideStepForPath("/app/projects/prj_123/documents"), 10);
  assert.equal(findBestGuideStepForPath("/app/templates"), 12);
  assert.equal(findBestGuideStepForPath("/app/templates/new"), 14);
  assert.equal(findBestGuideStepForPath("/app/pdf-editor"), 15);
  assert.equal(findBestGuideStepForPath("/app/pdf-editor/doc_abc"), 16);
  assert.equal(findBestGuideStepForPath("/app/exports"), 17);
  assert.equal(findBestGuideStepForPath("/app/versions"), 18);
  assert.equal(findBestGuideStepForPath("/app/documents/doc_abc/versions"), 18);
  assert.equal(findBestGuideStepForPath("/app/marketplace"), 19);
  assert.equal(findBestGuideStepForPath("/app/marketplace/mkt_123"), 20);
  assert.equal(findBestGuideStepForPath("/app/messages"), 21);
  assert.equal(findBestGuideStepForPath("/app/profile"), 22);
  assert.equal(findBestGuideStepForPath("/app/team"), 23);
  assert.equal(findBestGuideStepForPath("/app/settings"), 24);
});

test("guideStorage isolates progress per user and role and deduplicates session auth attention", () => {
  installMockWindowStorage();

  assert.equal(
    buildGuideProgressKey("freelancer", "user-a"),
    "briefready_guide_progress_v1:freelancer:user-a"
  );
  assert.equal(
    buildGuideAuthAckKey("freelancer", "user-a"),
    "briefready_guide_auth_ack_v1:freelancer:user-a"
  );

  const pA = createDefaultGuideProgress("freelancer", "user-a");
  pA.currentStepIndex = 7;
  pA.completedStepIds = ["step-01-dashboard", "step-08-clarification-centre"];
  pA.isCompleted = true;
  saveGuideProgress(pA);

  const loadedA = loadGuideProgress("freelancer", "user-a", 25);
  assert.equal(loadedA.currentStepIndex, 7);
  assert.equal(loadedA.isCompleted, true);
  assert.deepEqual(loadedA.completedStepIds, [
    "step-01-dashboard",
    "step-08-clarification-centre",
  ]);

  const loadedB = loadGuideProgress("freelancer", "user-b", 25);
  assert.equal(loadedB.currentStepIndex, 0);
  assert.equal(loadedB.isCompleted, false);

  const loadedClient = loadGuideProgress("client", "user-a", 15);
  assert.equal(loadedClient.currentStepIndex, 0);
  assert.equal(loadedClient.isCompleted, false);

  saveAuthAttentionAck("freelancer", "user-a", {
    sessionKey: "tok_123",
    signInNonce: 1,
    dismissed: true,
  });
  const ack = loadAuthAttentionAck("freelancer", "user-a");
  assert.deepEqual(ack, {
    sessionKey: "tok_123",
    signInNonce: 1,
    dismissed: true,
  });
  clearAuthAttentionAck("freelancer", "user-a");
  assert.equal(loadAuthAttentionAck("freelancer", "user-a"), null);

  delete (globalThis as Record<string, unknown>).window;
});
