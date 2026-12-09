import { execFile } from "node:child_process";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-p6-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "phase6.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-phase6-test-master-key-32bytes";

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

test("Phase 6 Security: Headers, Cross-Origin Guard, Ownership Isolation, Secret Redaction & Upload Validation", async () => {
  // User A
  const regA = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      display_name: "User A",
      email: "usera@briefready.local",
      password: "Password123!",
    }),
  });
  assert.equal(regA.status, 201);
  assert.equal(regA.headers.get("x-content-type-options"), "nosniff");
  assert.equal(regA.headers.get("x-frame-options"), "DENY");
  const { token: tokenA } = (await regA.json()) as { token: string };

  // User B
  const regB = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      display_name: "User B",
      email: "userb@briefready.local",
      password: "Password123!",
    }),
  });
  assert.equal(regB.status, 201);
  const { token: tokenB } = (await regB.json()) as { token: string };

  // Cross-origin mutating request blocked
  const evilOriginRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://evil.example.com",
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({ name: "Evil", processing_mode: "offline" }),
  });
  assert.equal(evilOriginRes.status, 403);

  // User A creates Online project with a key; response never exposes encrypted_api_key or raw key
  const createOnline = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({
      name: "Secret Online Project",
      processing_mode: "online",
      sarvam_api_key: "sk-secret-value-never-leak",
    }),
  });
  assert.equal(createOnline.status, 201);
  const createText = await createOnline.text();
  assert.ok(!createText.includes("sk-secret-value-never-leak"));
  assert.ok(!createText.includes("encrypted_api_key"));
  const { project } = JSON.parse(createText) as { project: { id: string } };

  // User B cannot read User A's project, sources, analysis, or brief
  for (const pathSuffix of ["", "/sources", "/analysis/latest", "/brief"]) {
    const crossRes = await fetch(
      `${baseUrl}/api/projects/${project.id}${pathSuffix}`,
      { headers: { Authorization: `Bearer ${tokenB}` } }
    );
    assert.equal(crossRes.status, 403);
  }

  // Disallowed file extension (.exe) rejected
  const fd = new FormData();
  fd.append(
    "files",
    new Blob([Buffer.from("MZ...")], { type: "application/octet-stream" }),
    "payload.exe"
  );
  const badUpload = await fetch(
    `${baseUrl}/api/projects/${project.id}/sources/upload`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
      body: fd,
    }
  );
  assert.equal(badUpload.status, 400);
});

test(
  "Phase 6 Integration Matrix: Mixed Offline Inputs (Message + TXT + PDF + DOCX), Background Job Polling, Failed Online Isolation & Export",
  { skip: process.env.RUN_LIVE_OLLAMA_TESTS !== "1", timeout: 360000 },
  async () => {
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        display_name: "Matrix Tester",
        email: "matrix@briefready.local",
        password: "Password123!",
      }),
    });
    const { token } = (await regRes.json()) as { token: string };

    // Create Offline project
    const projRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Phase 6 Mixed Matrix",
        client_name: "Apex Corp",
        category: "SaaS Platform",
        processing_mode: "offline",
        model_identifier: "qwen3:8b",
      }),
    });
    assert.equal(projRes.status, 201);
    const { project } = (await projRes.json()) as { project: { id: string } };

    // 1. Pasted message
    const msgRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/sources/message`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          source_label: "WhatsApp Thread",
          content: "Build a client portal with role-based login. Launch date is TBD.",
        }),
      }
    );
    assert.equal(msgRes.status, 201);

    // 2. TXT file
    const txtFd = new FormData();
    txtFd.append(
      "files",
      new Blob(["Admin users must export monthly billing CSV reports."], {
        type: "text/plain",
      }),
      "notes.txt"
    );
    const txtRes = await fetch(
      `${baseUrl}/api/projects/${project.id}/sources/upload`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: txtFd,
      }
    );
    assert.equal(txtRes.status, 201);

    // 3. Real PDF + DOCX via Python
    const pdfPath = path.join(tmpDir, "spec.pdf");
    const docxPath = path.join(tmpDir, "scope.docx");
    await execFileAsync("python", [
      "-c",
      `import fitz; from docx import Document
doc = fitz.open(); p = doc.new_page(); p.insert_text((72,72), "PDF Requirement: Include two-factor email verification.")
doc.save(r"${pdfPath}"); doc.close()
d = Document(); d.add_paragraph("DOCX Requirement: Support dark mode and mobile responsive views.")
d.save(r"${docxPath}")`,
    ]);

    const pdfFd = new FormData();
    pdfFd.append(
      "files",
      new Blob([fs.readFileSync(pdfPath)], { type: "application/pdf" }),
      "spec.pdf"
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/projects/${project.id}/sources/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: pdfFd,
        })
      ).status,
      201
    );

    const docxFd = new FormData();
    docxFd.append(
      "files",
      new Blob([fs.readFileSync(docxPath)], {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      "scope.docx"
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/projects/${project.id}/sources/upload`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: docxFd,
        })
      ).status,
      201
    );

    const settled = await waitForSourcesSettled(project.id, token, 4);
    assert.equal(settled.length, 4);

    // Start async background analysis job & verify duplicate job prevention
    const start1 = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/run`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ async: true }),
      }
    );
    assert.equal(start1.status, 202);
    const { job } = (await start1.json()) as { job: { id: string } };

    const startDup = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/run`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ async: true }),
      }
    );
    assert.equal(startDup.status, 200);
    const dupJson = (await startDup.json()) as { duplicate: boolean };
    assert.equal(dupJson.duplicate, true);

    // Poll until completed
    let finalResult: {
      requirements: unknown[];
      clarifications: unknown[];
    } | null = null;
    for (let i = 0; i < 300; i++) {
      const pollRes = await fetch(
        `${baseUrl}/api/projects/${project.id}/analysis/jobs/${job.id}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const pollJson = (await pollRes.json()) as {
        job: { status: string; error_message?: string };
        result: { requirements: unknown[]; clarifications: unknown[] } | null;
      };
      if (pollJson.job.status === "completed") {
        finalResult = pollJson.result;
        break;
      }
      if (pollJson.job.status === "failed") {
        throw new Error(pollJson.job.error_message || "Background job failed");
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    assert.ok(finalResult, "Background job must complete");
    assert.ok(finalResult.requirements.length >= 1);

    // Export Markdown & PDF from real saved brief
    for (const format of ["md", "pdf"] as const) {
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
      assert.equal(expRes.status, 201);
    }

    // Provider isolation check: switching to Online Mode with an invalid Sarvam key must fail cleanly
    // without falling back to Ollama or destroying the previous valid analysis
    const cfgRes = await fetch(`${baseUrl}/api/projects/${project.id}/config`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        processing_mode: "online",
        sarvam_api_key: "sk-invalid-key-isolation-test",
      }),
    });
    assert.equal(cfgRes.status, 200);

    const failOnlineRes = await fetch(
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
    assert.equal(failOnlineRes.status, 400);
    const failOnlineText = await failOnlineRes.text();
    assert.match(failOnlineText, /Sarvam|401|403|invalid/i);

    // Previous valid analysis & brief remain intact
    const stillValid = await fetch(
      `${baseUrl}/api/projects/${project.id}/analysis/latest`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    assert.equal(stillValid.status, 200);
    const stillJson = (await stillValid.json()) as {
      result: { requirements: unknown[] } | null;
    };
    assert.ok((stillJson.result?.requirements.length ?? 0) >= 1);
  }
);

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
