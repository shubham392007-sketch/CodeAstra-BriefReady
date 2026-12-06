import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-p4-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "phase4.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-phase4-test-master-key-32bytes";

const { createApp } = await import("./index.js");
const { closeDbForTest } = await import("./db.js");

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

async function waitForSourcesSettled(
  projectId: string,
  token: string,
  expectedCount: number
) {
  for (let i = 0; i < 120; i++) {
    const res = await fetch(`${baseUrl}/api/projects/${projectId}/sources`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      sources: Array<{ id: string; processing_status: string }>;
    };
    const active = data.sources.filter((s) =>
      ["Queued", "Extracting", "Normalizing", "Indexing"].includes(
        s.processing_status
      )
    );
    if (data.sources.length === expectedCount && active.length === 0) {
      return data.sources;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Timed out waiting for sources to finish processing");
}

test(
  "Phase 4 End-to-End: Workspace Inspector edits, revision history, classification sync, Clarifications & canonical progress counts",
  { timeout: 180000 },
  async () => {
    // 1. Sign up and create an Offline project
    const signupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        display_name: "Phase 4 Tester",
        email: "phase4@briefready.local",
        password: "Password123!",
      }),
    });
    assert.equal(signupRes.status, 201);
    const { token } = (await signupRes.json()) as { token: string };

    const createProjRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Clinic Booking Portal",
        client_name: "Dr. Verma",
        category: "Web App",
        description: "Patient appointment and billing portal",
        processing_mode: "offline",
        model_identifier: "qwen3:8b",
      }),
    });
    assert.equal(createProjRes.status, 201);
    const { project } = (await createProjRes.json()) as {
      project: { id: string; name: string };
    };

    // 2. Add a pasted client message source
    const pasteRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/sources/message`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_label: "Client WhatsApp Brief",
          content:
            "Patients need an online booking calendar with email reminders. Payment method and exact launch deadline are TBD. The admin portal should also export monthly CSV invoices.",
        }),
      }
    );
    assert.equal(pasteRes.status, 201);
    await waitForSourcesSettled(project.id, token, 1);

    // 3. Run AI Requirement Analysis
    const runRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/run`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      }
    );
    assert.equal(runRes.status, 201);
    const { result: runData } = (await runRes.json()) as {
      result: {
        analysis: { id: string; version_number: number };
        requirements: Array<{
          id: string;
          req_code: string;
          title: string;
          description: string;
          status: string;
          priority: string;
          evidence: Array<{ source_id: string; exact_quote: string }>;
          original_llm: { title: string; status: string } | null;
        }>;
        clarifications: Array<{
          id: string;
          requirement_id: string | null;
          status: string;
          question: string;
        }>;
        progress_counts: {
          total_requirements: number;
          confirmed: number;
          unclear: number;
          missing: number;
          conflicting: number;
          reviewed: number;
          open_clarifications: number;
          addressed_clarifications: number;
        };
      };
    };

    assert.equal(runData.analysis.version_number, 1);
    assert.ok(runData.requirements.length >= 1, "Expected >= 1 requirement");
    assert.equal(
      runData.progress_counts.total_requirements,
      runData.requirements.length
    );

    const targetReq = runData.requirements[0];
    assert.ok(targetReq.original_llm, "original_llm snapshot must be stored");
    const originalTitle = targetReq.original_llm!.title;
    const originalStatus = targetReq.original_llm!.status;

    // 4. Edit requirement title, description, priority, note, and mark reviewed
    const editedTitle = `${targetReq.title} (Verified Scope)`;
    const patchRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/requirements/${targetReq.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: editedTitle,
          description: `${targetReq.description}\nConfirmed scope detail.`,
          priority: "high",
          freelancer_note: "Checked directly with Dr. Verma.",
          reviewed: true,
          user_approved: true,
        }),
      }
    );
    assert.equal(patchRes.status, 200);
    const patchData = (await patchRes.json()) as {
      requirement: {
        id: string;
        title: string;
        manually_edited: boolean;
        reviewed: boolean;
        user_approved: boolean;
        original_llm: { title: string; status: string } | null;
      };
      progress_counts: { reviewed: number };
    };
    assert.equal(patchData.requirement.title, editedTitle);
    assert.equal(patchData.requirement.manually_edited, true);
    assert.equal(patchData.requirement.reviewed, true);
    assert.equal(patchData.requirement.user_approved, true);
    assert.equal(patchData.requirement.original_llm?.title, originalTitle);
    assert.ok(patchData.progress_counts.reviewed >= 1);

    // 5. Verify revision history was recorded
    const revRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/requirements/${targetReq.id}/revisions`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    assert.equal(revRes.status, 200);
    const revData = (await revRes.json()) as {
      revisions: Array<{
        changed_fields: string[];
        previous_values: Record<string, unknown>;
        new_values: Record<string, unknown>;
      }>;
    };
    assert.ok(revData.revisions.length >= 1, "Revision must be recorded");
    assert.ok(revData.revisions[0].changed_fields.includes("title"));
    assert.equal(revData.revisions[0].new_values.title, editedTitle);

    // 6. Manual classification change -> syncs clarifications & progress_counts
    const demoteRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/requirements/${targetReq.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: "unclear",
        }),
      }
    );
    assert.equal(demoteRes.status, 200);
    const demoteData = (await demoteRes.json()) as {
      requirement: {
        status: string;
        original_llm: { status: string } | null;
      };
      clarifications: Array<{
        id: string;
        requirement_id: string | null;
        status: string;
      }>;
      progress_counts: { unclear: number; open_clarifications: number };
    };
    assert.equal(demoteData.requirement.status, "unclear");
    assert.equal(demoteData.requirement.original_llm?.status, originalStatus);
    const linkedClar = demoteData.clarifications.find(
      (c) => c.requirement_id === targetReq.id
    );
    assert.ok(linkedClar, "Clarification must exist for unclear requirement");
    assert.equal(linkedClar.status, "open");
    assert.ok(demoteData.progress_counts.unclear >= 1);
    assert.ok(demoteData.progress_counts.open_clarifications >= 1);

    // 7. Clarification Centre actions: edit question, set client_reply, mark resolved, then reopen
    const clarPatch1 = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${linkedClar.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          user_edited_question: "Which payment gateway should be integrated?",
          priority: "high",
          client_reply: "Use Razorpay for INR payments.",
          status: "resolved",
        }),
      }
    );
    assert.equal(clarPatch1.status, 200);
    const clarData1 = (await clarPatch1.json()) as {
      clarification: {
        user_edited_question: string | null;
        client_reply: string | null;
        status: string;
      };
      progress_counts: {
        open_clarifications: number;
        addressed_clarifications: number;
      };
    };
    assert.equal(
      clarData1.clarification.user_edited_question,
      "Which payment gateway should be integrated?"
    );
    assert.equal(
      clarData1.clarification.client_reply,
      "Use Razorpay for INR payments."
    );
    assert.equal(clarData1.clarification.status, "resolved");
    assert.ok(clarData1.progress_counts.addressed_clarifications >= 1);

    // Reopen clarification
    const clarPatch2 = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${linkedClar.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: "open" }),
      }
    );
    assert.equal(clarPatch2.status, 200);
    const clarData2 = (await clarPatch2.json()) as {
      clarification: { status: string };
      progress_counts: { open_clarifications: number };
    };
    assert.equal(clarData2.clarification.status, "open");
    assert.ok(clarData2.progress_counts.open_clarifications >= 1);

    // 8. Reject requirement -> resolves linked open clarification
    const rejectRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/requirements/${targetReq.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rejected: true }),
      }
    );
    assert.equal(rejectRes.status, 200);
    const rejectData = (await rejectRes.json()) as {
      requirement: { rejected: boolean };
      clarifications: Array<{
        id: string;
        requirement_id: string | null;
        status: string;
      }>;
    };
    assert.equal(rejectData.requirement.rejected, true);
    const resolvedAfterReject = rejectData.clarifications.find(
      (c) => c.id === linkedClar.id
    );
    assert.equal(resolvedAfterReject?.status, "resolved");

    // 9. Re-fetch project, project list, and latest analysis to verify persistence & zero sample data
    const [projRes, listRes, latestRes] = await Promise.all([
      fetch(`${baseUrl}/api/projects/${project.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${baseUrl}/api/projects`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
      fetch(`${baseUrl}/api/projects/${project.id}/analysis/latest`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);

    assert.equal(projRes.status, 200);
    assert.equal(listRes.status, 200);
    assert.equal(latestRes.status, 200);

    const projJson = (await projRes.json()) as {
      project: { progress_counts: { total_requirements: number } };
    };
    const listJson = (await listRes.json()) as {
      projects: Array<{ name: string; progress_counts: { total_requirements: number } }>;
    };
    const latestJson = (await latestRes.json()) as {
      result: {
        requirements: Array<{ id: string; title: string; rejected: boolean }>;
        progress_counts: { total_requirements: number };
      };
    };

    assert.equal(
      projJson.project.progress_counts.total_requirements,
      latestJson.result.progress_counts.total_requirements
    );
    assert.equal(listJson.projects.length, 1);
    assert.equal(listJson.projects[0].name, "Clinic Booking Portal");
    const serializedAll = JSON.stringify({ projJson, listJson, latestJson });
    assert.ok(!serializedAll.includes("Bakery Website"));
    assert.ok(!serializedAll.includes("Riya's Artisan Bakehouse"));
    assert.ok(!serializedAll.includes("Aarav Mehta"));
    const persistedTarget = latestJson.result.requirements.find(
      (r) => r.id === targetReq.id
    );
    assert.equal(persistedTarget?.title, editedTitle);
    assert.equal(persistedTarget?.rejected, true);
  }
);

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
