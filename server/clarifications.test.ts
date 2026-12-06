import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-clar-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "clarifications.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-clar-test-master-key-32bytes";

const { createApp } = await import("./index.js");
const { getDb, closeDbForTest } = await import("./db.js");

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

test(
  "Clarification Centre End-to-End: lifecycle statuses, validation, snapshots, response recording, apply-proposal, revisions, progress counts & cross-user isolation",
  async () => {
    try {
      // 1. Register User A & User B
      const regA = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: "Freelancer A",
          email: "freelancera@briefready.local",
          password: "Password123!",
        }),
      });
      assert.equal(regA.status, 201);
      const { token: tokenA } = (await regA.json()) as { token: string };

      const regB = await fetch(`${baseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: "Freelancer B",
          email: "freelancerb@briefready.local",
          password: "Password123!",
        }),
      });
      assert.equal(regB.status, 201);
      const { token: tokenB } = (await regB.json()) as { token: string };

      // 2. Create Project for User A
      const projRes = await fetch(`${baseUrl}/api/projects`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({
          name: "Sweet Crumbs Bakery",
          client_name: "Anita Sharma",
          category: "Website",
          description: "Bakery storefront & menu",
          processing_mode: "offline",
          model_identifier: "qwen3:8b",
        }),
      });
      assert.equal(projRes.status, 201);
      const { project } = (await projRes.json()) as {
        project: { id: string };
      };

      // 3. Seed an analysis, requirement, and clarification directly in SQLite
      const db = getDb();
      const now = new Date().toISOString();
      const analysisId = "anl_test_clar_1";
      const reqId = "req_test_clar_1";
      const clarId = "clr_test_clar_1";

      db.prepare(
        `INSERT INTO analyses (id, project_id, version_number, provider, model_identifier, summary, created_at)
         VALUES (?, ?, 1, 'ollama', 'qwen3:8b', 'Initial test analysis', ?)`
      ).run(analysisId, project.id, now);

      db.prepare(
        `INSERT INTO requirements (
          id, analysis_id, project_id, req_code, title, description, category,
          status, priority, evidence_json, clarification_needed, clarification_question,
          created_at, updated_at
        ) VALUES (?, ?, ?, 'REQ-01', 'Hosting Provider', 'Specify hosting provider.', 'Infrastructure',
                  'missing', 'medium', '[]', 1, 'Specify the hosting provider or platform.', ?, ?)`
      ).run(reqId, analysisId, project.id, now, now);

      db.prepare(
        `INSERT INTO clarifications (
          id, analysis_id, project_id, requirement_id, req_code, title, req_status,
          priority, question, rationale, status, workflow_status, freelancer_review_status,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'REQ-01', 'Hosting Provider', 'missing',
                  'medium', 'Specify the hosting provider or platform.',
                  'Website may not be functional without hosting.', 'open', 'open', 'not_reviewed', ?, ?)`
      ).run(clarId, analysisId, project.id, reqId, now, now);

      // 4. Verify initial GET /analysis/latest returns workflow_status='open' and progress_counts
      const initialGet = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/latest`,
        { headers: { Authorization: `Bearer ${tokenA}` } }
      );
      assert.equal(initialGet.status, 200);
      const { result: initialData } = (await initialGet.json()) as {
        result: {
          clarifications: Array<{
            id: string;
            workflow_status: string;
            freelancer_review_status: string;
            question: string;
          }>;
          progress_counts: {
            open_clarifications: number;
            addressed_clarifications: number;
          };
        };
      };
      assert.equal(initialData.clarifications.length, 1);
      assert.equal(initialData.clarifications[0].workflow_status, "open");
      assert.equal(initialData.progress_counts.open_clarifications, 1);
      assert.equal(initialData.progress_counts.addressed_clarifications, 0);

      // 5. Reject empty user_edited_question (400)
      const emptyQRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenA}`,
          },
          body: JSON.stringify({ user_edited_question: "   " }),
        }
      );
      assert.equal(emptyQRes.status, 400);

      // 6. Edit question & preserve original AI question
      const editQRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenA}`,
          },
          body: JSON.stringify({
            user_edited_question:
              "Do you already have a hosting provider (e.g., Vercel, Hostinger) or should we provision one?",
            priority: "high",
          }),
        }
      );
      assert.equal(editQRes.status, 200);
      const editQData = (await editQRes.json()) as {
        clarification: {
          question: string;
          user_edited_question: string;
          priority: string;
        };
      };
      assert.equal(
        editQData.clarification.question,
        "Specify the hosting provider or platform."
      );
      assert.equal(
        editQData.clarification.user_edited_question,
        "Do you already have a hosting provider (e.g., Vercel, Hostinger) or should we provision one?"
      );
      assert.equal(editQData.clarification.priority, "high");

      // 7. Transition workflow_status: ready_to_send -> sent, verify sent_question_snapshot is captured
      const readyRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenA}`,
          },
          body: JSON.stringify({ workflow_status: "ready_to_send" }),
        }
      );
      assert.equal(readyRes.status, 200);

      const sentRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenA}`,
          },
          body: JSON.stringify({ workflow_status: "sent" }),
        }
      );
      assert.equal(sentRes.status, 200);
      const sentData = (await sentRes.json()) as {
        clarification: {
          workflow_status: string;
          sent_question_snapshot: string;
        };
      };
      assert.equal(sentData.clarification.workflow_status, "sent");
      assert.equal(
        sentData.clarification.sent_question_snapshot,
        "Do you already have a hosting provider (e.g., Vercel, Hostinger) or should we provision one?"
      );

      // 8. Reject record_response=true with empty client_reply (400)
      const emptyReplyRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenA}`,
          },
          body: JSON.stringify({ client_reply: "  ", record_response: true }),
        }
      );
      assert.equal(emptyReplyRes.status, 400);

      // 9. Reject analyze-response before any reply is recorded (400)
      const noReplyAnalyzeRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}/analyze-response`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${tokenA}` },
        }
      );
      assert.equal(noReplyAnalyzeRes.status, 400);

      // 10. Record actual client response -> workflow_status='response_received', still counts as open (not auto-resolved)
      const recordRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenA}`,
          },
          body: JSON.stringify({
            client_reply:
              "We already have a Hostinger Business plan and want to deploy there.",
            record_response: true,
          }),
        }
      );
      assert.equal(recordRes.status, 200);
      const recordData = (await recordRes.json()) as {
        clarification: {
          workflow_status: string;
          client_reply: string;
          response_recorded_at: string | null;
          response_recorded_by: string | null;
        };
        progress_counts: {
          open_clarifications: number;
          addressed_clarifications: number;
        };
      };
      assert.equal(
        recordData.clarification.workflow_status,
        "response_received"
      );
      assert.ok(recordData.clarification.response_recorded_at);
      assert.ok(recordData.clarification.response_recorded_by);
      assert.equal(recordData.progress_counts.open_clarifications, 1);
      assert.equal(recordData.progress_counts.addressed_clarifications, 0);

      // 11. Apply proposal to linked requirement -> updates requirement, attaches client_reply as evidence, resolves clarification, logs revisions
      const applyRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}/apply-proposal`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenA}`,
          },
          body: JSON.stringify({
            title: "Hosting Provider (Hostinger Business)",
            description:
              "Deploy the Sweet Crumbs website to the client's existing Hostinger Business plan.",
            status: "confirmed",
            resolve_clarification: true,
          }),
        }
      );
      assert.equal(applyRes.status, 200);
      const applyData = (await applyRes.json()) as {
        clarification: {
          status: string;
          workflow_status: string;
          resolved_at: string | null;
        };
        requirement: {
          title: string;
          description: string;
          status: string;
          evidence_json: string;
        };
        progress_counts: {
          confirmed: number;
          missing: number;
          open_clarifications: number;
          addressed_clarifications: number;
        };
      };
      assert.equal(applyData.clarification.status, "resolved");
      assert.equal(applyData.clarification.workflow_status, "resolved");
      assert.ok(applyData.clarification.resolved_at);
      assert.equal(
        applyData.requirement.title,
        "Hosting Provider (Hostinger Business)"
      );
      assert.equal(applyData.requirement.status, "confirmed");
      const reqEvidence = JSON.parse(
        applyData.requirement.evidence_json
      ) as Array<{ exact_quote: string; source_id: string }>;
      assert.ok(
        reqEvidence.some((e) => e.exact_quote.includes("Hostinger Business plan"))
      );
      assert.equal(applyData.progress_counts.confirmed, 1);
      assert.equal(applyData.progress_counts.missing, 0);
      assert.equal(applyData.progress_counts.open_clarifications, 0);
      assert.equal(applyData.progress_counts.addressed_clarifications, 1);

      // Verify requirement_revisions row was recorded
      const reqRevRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/requirements/${reqId}/revisions`,
        { headers: { Authorization: `Bearer ${tokenA}` } }
      );
      assert.equal(reqRevRes.status, 200);
      const reqRevData = (await reqRevRes.json()) as {
        revisions: Array<{ id: string }>;
      };
      assert.ok(reqRevData.revisions.length >= 1);

      // 12. Reopen clarification -> keeps client_reply history and increments open_clarifications
      const reopenRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenA}`,
          },
          body: JSON.stringify({ workflow_status: "open" }),
        }
      );
      assert.equal(reopenRes.status, 200);
      const reopenData = (await reopenRes.json()) as {
        clarification: {
          status: string;
          workflow_status: string;
          client_reply: string;
        };
        progress_counts: {
          open_clarifications: number;
          addressed_clarifications: number;
        };
      };
      assert.equal(reopenData.clarification.status, "open");
      assert.equal(reopenData.clarification.workflow_status, "open");
      assert.equal(
        reopenData.clarification.client_reply,
        "We already have a Hostinger Business plan and want to deploy there."
      );
      assert.equal(reopenData.progress_counts.open_clarifications, 1);
      assert.equal(reopenData.progress_counts.addressed_clarifications, 0);

      // 13. Verify clarification_revisions audit trail
      const clarRevRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}/revisions`,
        { headers: { Authorization: `Bearer ${tokenA}` } }
      );
      assert.equal(clarRevRes.status, 200);
      const clarRevData = (await clarRevRes.json()) as {
        original_question: string;
        sent_question_snapshot: string;
        revisions: Array<{ action: string }>;
      };
      assert.equal(
        clarRevData.original_question,
        "Specify the hosting provider or platform."
      );
      assert.equal(
        clarRevData.sent_question_snapshot,
        "Do you already have a hosting provider (e.g., Vercel, Hostinger) or should we provision one?"
      );
      assert.ok(clarRevData.revisions.length >= 5);

      // 14. Cross-user isolation: User B gets 403 on User A's clarification endpoints
      const forbiddenPatch = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenB}`,
          },
          body: JSON.stringify({ workflow_status: "resolved" }),
        }
      );
      assert.equal(forbiddenPatch.status, 403);

      const forbiddenRev = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}/revisions`,
        { headers: { Authorization: `Bearer ${tokenB}` } }
      );
      assert.equal(forbiddenRev.status, 403);

      const forbiddenAnalyze = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}/analyze-response`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${tokenB}` },
        }
      );
      assert.equal(forbiddenAnalyze.status, 403);

      const forbiddenApply = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/clarifications/${clarId}/apply-proposal`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${tokenB}`,
          },
          body: JSON.stringify({ title: "Hack" }),
        }
      );
      assert.equal(forbiddenApply.status, 403);
    } finally {
      server.close();
      closeDbForTest();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
);
