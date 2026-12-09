import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-p2-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "phase2.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-phase2-test-master-key-32bytes";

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
  let lastSnapshot: unknown[] = [];
  for (let i = 0; i < 240; i++) {
    const res = await fetch(`${baseUrl}/api/projects/${projectId}/sources`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      sources: Array<{
        id: string;
        source_label: string;
        source_type: string;
        processing_status: string;
        error_status: string | null;
      }>;
    };
    lastSnapshot = data.sources;
    const active = data.sources.filter((s) =>
      ["Queued", "Extracting", "Normalizing", "Indexing"].includes(
        s.processing_status
      )
    );
    if (data.sources.length === expectedCount && active.length === 0) {
      return data.sources;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(
    `Timed out waiting for Phase 2 extraction jobs to settle: ${JSON.stringify(
      lastSnapshot
    )}`
  );
}

test("Phase 2 Document Intelligence, Evidence Extraction & RAG Acceptance Suite", async () => {
  // Generate real multi-page PDF, DOCX, and 2 PNG screenshots in tmpDir
  const fixturesDir = path.join(tmpDir, "fixtures");
  fs.mkdirSync(fixturesDir, { recursive: true });
  execFileSync("python", [
    "-c",
    `
import os, fitz, docx
from PIL import Image, ImageDraw

out = r"${fixturesDir.replace(/\\/g, "\\\\")}"

# 1. Multi-page PDF (2 pages)
pdf = fitz.open()
p1 = pdf.new_page()
p1.insert_text((72, 72), "Page One: Customer authentication must support OTP login.")
p2 = pdf.new_page()
p2.insert_text((72, 72), "Page Two: Online checkout requires UPI and card support.")
pdf.save(os.path.join(out, "multi.pdf"))
pdf.close()

# 2. DOCX with heading, paragraph, and table
d = docx.Document()
d.add_heading("Project Scope", level=1)
d.add_paragraph("Deliver a responsive storefront with menu filtering.")
t = d.add_table(rows=2, cols=2)
t.cell(0, 0).text = "Milestone"
t.cell(0, 1).text = "Target"
t.cell(1, 0).text = "Beta"
t.cell(1, 1).text = "Week 3"
d.save(os.path.join(out, "scope.docx"))

# 3. Two PNG screenshots with clear text
for idx, text in enumerate(["SCREENSHOT ONE: LOGIN", "SCREENSHOT TWO: CART"], start=1):
    img = Image.new("RGB", (480, 140), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((24, 52), text, fill=(0, 0, 0))
    img.save(os.path.join(out, f"shot{idx}.png"))
`,
  ]);

  // Register user
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "p2@test.local",
      password: "password123",
      display_name: "Phase 2 Tester",
    }),
  });
  assert.equal(regRes.status, 201);
  const { token } = (await regRes.json()) as { token: string };

  // Create Offline Project A
  const projARes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: "Project A Offline",
      processing_mode: "offline",
    }),
  });
  assert.equal(projARes.status, 201);
  const projA = ((await projARes.json()) as { project: { id: string } }).project;

  // Create Isolated Project B Offline
  const projBRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: "Project B Isolated",
      processing_mode: "offline",
    }),
  });
  const projB = ((await projBRes.json()) as { project: { id: string } }).project;

  // Add 1 pasted message to Project A
  const msgBody = "Exact client message: Need festival pre-orders.\nSecond line preserved.";
  const msgRes = await fetch(`${baseUrl}/api/projects/${projA.id}/sources/message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      content: msgBody,
      source_label: "Client WhatsApp",
      sender_name: "Client",
    }),
  });
  assert.equal(msgRes.status, 201);

  // Add 1 isolated message to Project B
  await fetch(`${baseUrl}/api/projects/${projB.id}/sources/message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      content: "Project B secret: Helicopter booking portal.",
      source_label: "Project B Msg",
    }),
  });

  // Upload multi-page PDF, DOCX, TXT, and 2 PNG screenshots to Project A
  const form = new FormData();
  form.append(
    "files",
    new Blob([fs.readFileSync(path.join(fixturesDir, "multi.pdf"))], {
      type: "application/pdf",
    }),
    "multi.pdf"
  );
  form.append(
    "files",
    new Blob([fs.readFileSync(path.join(fixturesDir, "scope.docx"))], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
    "scope.docx"
  );
  form.append(
    "files",
    new Blob(["Line 1: Domain setup required.\n\nLine 3: SSL certificate needed."], {
      type: "text/plain",
    }),
    "domain.txt"
  );
  form.append(
    "files",
    new Blob([fs.readFileSync(path.join(fixturesDir, "shot1.png"))], {
      type: "image/png",
    }),
    "shot1.png"
  );
  form.append(
    "files",
    new Blob([fs.readFileSync(path.join(fixturesDir, "shot2.png"))], {
      type: "image/png",
    }),
    "shot2.png"
  );

  const upRes = await fetch(`${baseUrl}/api/projects/${projA.id}/sources/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  assert.equal(upRes.status, 201);

  const settledA = await waitForSourcesSettled(projA.id, token, 6);
  await waitForSourcesSettled(projB.id, token, 1);

  // Verify PDF page references & evidence units
  const pdfSrc = settledA.find((s) => s.source_label === "multi.pdf")!;
  assert.ok(pdfSrc);
  assert.ok(
    pdfSrc.processing_status === "Completed" ||
      pdfSrc.processing_status === "Partially Completed"
  );

  const pdfDetailsRes = await fetch(
    `${baseUrl}/api/projects/${projA.id}/sources/${pdfSrc.id}/details`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const pdfDetails = (await pdfDetailsRes.json()) as {
    blocks: Array<{ id: string; page_number: number | null; content: string }>;
    evidence: Array<{ id: string; block_id: string; exact_quote: string }>;
  };
  assert.ok(pdfDetails.blocks.some((b) => b.page_number === 1));
  assert.ok(pdfDetails.blocks.some((b) => b.page_number === 2));
  assert.ok(pdfDetails.evidence.length >= 2);
  assert.ok(
    pdfDetails.evidence.every((ev) =>
      pdfDetails.blocks.some((b) => b.id === ev.block_id)
    )
  );

  // Verify Project A RAG retrieval finds UPI/checkout and NEVER leaks Project B's "Helicopter"
  const ragARes = await fetch(`${baseUrl}/api/projects/${projA.id}/rag/search`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query: "UPI checkout" }),
  });
  const ragA = (await ragARes.json()) as {
    results: Array<{
      source_id: string;
      chunk_text: string;
      evidence_ids: string[];
    }>;
  };
  assert.ok(ragA.results.length > 0);
  assert.ok(ragA.results[0].evidence_ids.length > 0);

  const leakCheckRes = await fetch(
    `${baseUrl}/api/projects/${projA.id}/rag/search`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query: "Helicopter booking" }),
    }
  );
  const leakCheck = (await leakCheckRes.json()) as {
    results: Array<{ chunk_text: string }>;
  };
  assert.equal(
    leakCheck.results.some((r) => r.chunk_text.includes("Helicopter")),
    false
  );

  // Verify deleting PDF removes its searchable index entries
  const delPdf = await fetch(
    `${baseUrl}/api/projects/${projA.id}/sources/${pdfSrc.id}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  assert.equal(delPdf.status, 200);

  const postDeleteRagRes = await fetch(
    `${baseUrl}/api/projects/${projA.id}/rag/search`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query: "UPI checkout" }),
    }
  );
  const postDeleteRag = (await postDeleteRagRes.json()) as {
    results: Array<{ source_id: string }>;
  };
  assert.equal(
    postDeleteRag.results.some((r) => r.source_id === pdfSrc.id),
    false
  );

  // Verify Online Mode without Sarvam key fails cleanly without falling back to Ollama
  const prevSarvamKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  try {
    const onlineNoKeyRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Online No Key Project",
        processing_mode: "online",
      }),
    });
    const onlineProj = ((await onlineNoKeyRes.json()) as {
      project: { id: string };
    }).project;
    const onlineUpForm = new FormData();
    onlineUpForm.append(
      "files",
      new Blob([fs.readFileSync(path.join(fixturesDir, "multi.pdf"))], {
        type: "application/pdf",
      }),
      "multi.pdf"
    );
    await fetch(`${baseUrl}/api/projects/${onlineProj.id}/sources/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: onlineUpForm,
    });
    const settledOnline = await waitForSourcesSettled(onlineProj.id, token, 1);
    assert.equal(settledOnline[0].processing_status, "Failed");
    assert.ok(
      settledOnline[0].error_status?.includes("Sarvam API subscription key")
    );
  } finally {
    if (prevSarvamKey !== undefined) {
      process.env.SARVAM_API_KEY = prevSarvamKey;
    }
  }

  // Targeted status semantics coverage:
  // 1. Invalid/corrupted PDF extraction -> Failed
  const badPdfForm = new FormData();
  badPdfForm.append(
    "files",
    new Blob([Buffer.from("NOT_A_VALID_PDF_FILE")], { type: "application/pdf" }),
    "corrupt.pdf"
  );
  const badRes = await fetch(`${baseUrl}/api/projects/${projA.id}/sources/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: badPdfForm,
  });
  assert.equal(badRes.status, 201);
  const settledBad = await waitForSourcesSettled(projA.id, token, 6);
  const corruptRow = settledBad.find((s) => s.source_label === "corrupt.pdf");
  assert.ok(corruptRow);
  assert.equal(corruptRow.processing_status, "Failed");

  // 2. Provider unavailable during analysis (unreachable Ollama URL) -> 400/502 failure, never silent fallback
  const badCfgProjRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: "Unavailable Provider Project",
      processing_mode: "offline",
      ollama_base_url: "http://127.0.0.1:19999",
    }),
  });
  assert.equal(badCfgProjRes.status, 201);
  const badCfgProj = ((await badCfgProjRes.json()) as { project: { id: string } }).project;
  await fetch(`${baseUrl}/api/projects/${badCfgProj.id}/sources/message`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      source_label: "Msg",
      content: "User login required.",
    }),
  });
  await waitForSourcesSettled(badCfgProj.id, token, 1);
  const failAnalysisRes = await fetch(
    `${baseUrl}/api/projects/${badCfgProj.id}/analysis/run`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({}),
    }
  );
  assert.ok(failAnalysisRes.status >= 400, "Unavailable provider must fail cleanly");
});

test.after(() => {
  server.closeAllConnections?.();
  server.close();
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
