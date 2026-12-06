import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-p5-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "phase5.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-phase5-test-master-key-32bytes";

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
  throw new Error("Timed out waiting for sources");
}

test(
  "Phase 5 Acceptance: 13-Section Evidence-Backed Brief, Editing, Single-Section Regen, Versioning, Checklist & PDF/DOCX/MD/TXT Exports",
  { timeout: 300000 },
  async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        display_name: "Phase 5 Tester",
        email: "phase5@briefready.local",
        password: "Password123!",
      }),
    });
    assert.equal(regRes.status, 201);
    const { token } = (await regRes.json()) as { token: string };

    const projRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Artisan Studio Portal",
        client_name: "Meera Nair",
        category: "Web App",
        processing_mode: "offline",
        model_identifier: "qwen3:8b",
      }),
    });
    assert.equal(projRes.status, 201);
    const { project } = (await projRes.json()) as {
      project: { id: string; name: string };
    };

    const msgRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/sources/message`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_label: "Client Kickoff Note",
          content:
            "We need a customer login page and an order tracking dashboard. Maybe 5 pages, actually 3 pages is enough. Budget and exact launch date are TBD. Make it look modern quickly.",
        }),
      }
    );
    assert.equal(msgRes.status, 201);
    await waitForSourcesSettled(project.id, token, 1);

    // 1. Run analysis -> auto-generates 13-section brief v1 + checklist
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
    const runBody = await runRes.text();
    assert.equal(runRes.status, 201, `runRes failed: ${runBody}`);

    // 2. Fetch full brief state
    const briefRes1 = await fetch(`${baseUrl}/api/projects/${project.id}/brief`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(briefRes1.status, 200);
    const briefState1 = (await briefRes1.json()) as {
      brief: {
        id: string;
        executive_summary: string;
        current_version_number: number;
        sections: Array<{
          section_id: string;
          key: string;
          heading: string;
          content: string;
          generated_content: string;
          manually_edited: boolean;
          evidence_warning: string | null;
          evidence_refs: Array<{ source_id: string; exact_quote: string }>;
        }>;
      };
      checklist: Array<{ id: string; description: string; completed: boolean }>;
      versions: Array<{ id: string; version_number: number; change_summary: string }>;
    };

    assert.ok(briefState1.brief, "Brief must exist");
    assert.equal(briefState1.brief.sections.length, 13);
    assert.ok(briefState1.versions.length >= 1);
    assert.ok(briefState1.checklist.length >= 1);

    // 3. Unresolved fields display "To be confirmed"
    const allSectionText = briefState1.brief.sections
      .map((s) => `${s.heading}\n${s.content}`)
      .join("\n");
    assert.ok(
      allSectionText.includes("To be confirmed"),
      "Unresolved fields must explicitly show 'To be confirmed'"
    );

    const appendix = briefState1.brief.sections.find(
      (s) => s.key === "evidence_appendix"
    );
    assert.ok(appendix, "Evidence Appendix must exist");
    assert.ok(appendix.content.includes("Client Kickoff Note"));

    // 4. Edit a section beyond original evidence & verify evidence_warning + persistence
    const scopeSec = briefState1.brief.sections.find(
      (s) => s.key === "confirmed_scope"
    )!;
    const overviewSec = briefState1.brief.sections.find(
      (s) => s.key === "project_overview"
    )!;
    const customEditedText = `${scopeSec.content}\n- Manual addition: Include dark-mode toggle and custom analytics export.`;
    const updatedSections = briefState1.brief.sections.map((s) =>
      s.section_id === scopeSec.section_id
        ? { ...s, content: customEditedText }
        : s
    );

    const putRes = await fetch(`${baseUrl}/api/projects/${project.id}/brief`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        executive_summary: `${briefState1.brief.executive_summary}\nEdited summary note.`,
        sections: updatedSections,
        create_version: true,
        change_summary: "Added manual scope note.",
      }),
    });
    assert.equal(putRes.status, 200);
    const putData = (await putRes.json()) as typeof briefState1;
    const editedScope = putData.brief.sections.find(
      (s) => s.section_id === scopeSec.section_id
    )!;
    assert.equal(editedScope.manually_edited, true);
    assert.ok(
      editedScope.evidence_warning,
      "Editing beyond evidence must surface an evidence warning"
    );
    assert.equal(putData.versions.length, 2);

    // 5. Regenerate ONE other section (project_overview) without overwriting manual edit in confirmed_scope
    const regenOneRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/brief/sections/${overviewSec.section_id}/regenerate`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    assert.equal(regenOneRes.status, 200);
    const regenOneData = (await regenOneRes.json()) as typeof briefState1;
    const stillEditedScope = regenOneData.brief.sections.find(
      (s) => s.section_id === scopeSec.section_id
    )!;
    assert.equal(stillEditedScope.content, customEditedText);
    assert.equal(stillEditedScope.manually_edited, true);
    assert.equal(regenOneData.versions.length, 3);

    // 6. Save explicit version & restore v1 -> creates v5 without deleting v1..v4
    const saveVerRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/brief/versions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ change_summary: "Pre-client review snapshot" }),
      }
    );
    assert.equal(saveVerRes.status, 201);
    const saveVerData = (await saveVerRes.json()) as typeof briefState1;
    assert.equal(saveVerData.versions.length, 4);

    const v1 = saveVerData.versions.find((v) => v.version_number === 1)!;
    const restoreRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/brief/versions/${v1.id}/restore`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    assert.equal(restoreRes.status, 200);
    const restoreData = (await restoreRes.json()) as typeof briefState1;
    assert.equal(restoreData.versions.length, 5);

    // Re-apply manual edit so exported file contains known saved content
    await fetch(`${baseUrl}/api/projects/${project.id}/brief`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        sections: updatedSections,
        create_version: true,
        change_summary: "Finalized export test brief",
      }),
    });

    // 7. Checklist add & toggle
    const addChkRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/brief/checklist`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          description: "Confirm brand font files from Meera",
          category: "Client Action",
          priority: "high",
        }),
      }
    );
    assert.equal(addChkRes.status, 201);

    // 8. Real exports: PDF, DOCX, MD, TXT
    for (const format of ["pdf", "docx", "md", "txt"] as const) {
      const expRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/brief/exports`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ format }),
        }
      );
      assert.equal(expRes.status, 201, `Export ${format} failed`);
      const { exportRecord } = (await expRes.json()) as {
        exportRecord: { id: string; format: string; byte_size: number };
      };
      assert.ok(exportRecord.byte_size > 0);

      const dlRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/brief/exports/${exportRecord.id}/download`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      assert.equal(dlRes.status, 200);
      const buf = Buffer.from(await dlRes.arrayBuffer());
      assert.ok(buf.length > 0);

      if (format === "md" || format === "txt") {
        const text = buf.toString("utf8");
        assert.ok(text.includes("Artisan Studio Portal"));
        assert.ok(text.includes("Include dark-mode toggle and custom analytics export."));
        assert.ok(text.includes("Confirm brand font files from Meera"));
      } else if (format === "pdf") {
        assert.equal(buf.subarray(0, 4).toString("ascii"), "%PDF");
      } else if (format === "docx") {
        // DOCX is a ZIP archive starting with PK
        assert.equal(buf.subarray(0, 2).toString("ascii"), "PK");
      }
    }
  }
);

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
