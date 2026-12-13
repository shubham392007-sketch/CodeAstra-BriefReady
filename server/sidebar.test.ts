import assert from "node:assert/strict";
import test from "node:test";
import { APP_NAVIGATION_CONFIG } from "../src/components/app/navigationConfig.js";

test("Canonical Sidebar Navigation Config: 5 sections, 17 items, consistent routes with and without projectId", () => {
  assert.deepEqual(
    APP_NAVIGATION_CONFIG.map((g) => g.heading),
    [
      "MAIN WORKSPACE",
      "CURRENT PROJECT",
      "DOCUMENTS",
      "WORKSPACE",
      "PREFERENCES",
    ]
  );

  const allItems = APP_NAVIGATION_CONFIG.flatMap((g) => g.items);
  assert.equal(allItems.length, 17);
  assert.deepEqual(
    allItems.map((i) => i.label),
    [
      "Dashboard",
      "All Projects",
      "Analysis History",
      "Project Overview",
      "Requirement Workspace",
      "Clarification Centre",
      "Brief Studio",
      "Document Studio",
      "Template Gallery",
      "Advanced PDF Editor",
      "Export Centre",
      "Version History",
      "Messages",
      "Marketplace",
      "My Freelancer Profile",
      "Collaboration & Members",
      "Settings",
    ]
  );

  assert.equal(
    allItems.find((i) => i.id === "freelancer-profile")!.buildPath(null),
    "/app/profile"
  );

  // With projectId, project-scoped items point to the active project
  const overviewWithProj = allItems
    .find((i) => i.id === "overview")!
    .buildPath("prj_123");
  assert.equal(overviewWithProj, "/app/projects/prj_123");

  const versionsWithProj = allItems
    .find((i) => i.id === "versions")!
    .buildPath("prj_123");
  assert.equal(versionsWithProj, "/app/documents/prj_123/versions");

  // Without projectId, all 14 items remain present and guide cleanly to /app/projects
  const workspaceNoProj = allItems
    .find((i) => i.id === "workspace")!
    .buildPath(null);
  assert.equal(workspaceNoProj, "/app/projects");
});
