import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "test.db");
process.env.BRIEFREADY_ENCRYPTION_KEY =
  "briefready-test-master-encryption-key-32bytes";

const { createApp } = await import("./index.js");
const { closeDbForTest, getDb } = await import("./db.js");

const app = createApp();
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const addr = server.address() as { port: number };
const baseUrl = `http://127.0.0.1:${addr.port}`;

async function registerAndGetToken(email: string, password: string) {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, display_name: email.split("@")[0] }),
  });
  assert.equal(res.status, 201);
  const data = (await res.json()) as { token: string; user: { id: string } };
  return data;
}

test("Phase 1 Real Project Input & Processing Configuration Acceptance Suite", async () => {
  // 1. Fresh DB has zero sample projects
  const userA = await registerAndGetToken("usera@test.local", "password123");
  const initialListRes = await fetch(`${baseUrl}/api/projects`, {
    headers: { Authorization: `Bearer ${userA.token}` },
  });
  assert.equal(initialListRes.status, 200);
  const initialList = (await initialListRes.json()) as { projects: unknown[] };
  assert.equal(initialList.projects.length, 0);

  // 2. Create two projects: one Online (Sarvam) and one Offline (Ollama)
  const secretSarvamKey = "sk-sarvam-super-secret-test-key-987654";
  const onlineRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userA.token}`,
    },
    body: JSON.stringify({
      name: "Alpha Online Project",
      client_name: "Alpha Corp",
      category: "Web App",
      processing_mode: "online",
      sarvam_api_key: secretSarvamKey,
    }),
  });
  assert.equal(onlineRes.status, 201);
  const onlineBody = (await onlineRes.json()) as {
    project: {
      id: string;
      processing_config: {
        processing_mode: string;
        provider: string;
        has_api_key: boolean;
      };
    };
  };
  assert.equal(onlineBody.project.processing_config.processing_mode, "online");
  assert.equal(onlineBody.project.processing_config.provider, "sarvam");
  assert.equal(onlineBody.project.processing_config.has_api_key, true);

  // Confirm API key is NEVER exposed in response JSON and IS encrypted in SQLite
  assert.equal(JSON.stringify(onlineBody).includes(secretSarvamKey), false);
  const rawCfg = getDb()
    .prepare(
      "SELECT encrypted_api_key FROM project_processing_config WHERE project_id = ?"
    )
    .get(onlineBody.project.id) as { encrypted_api_key: string };
  assert.ok(rawCfg.encrypted_api_key);
  assert.notEqual(rawCfg.encrypted_api_key, secretSarvamKey);

  const offlineRes = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userA.token}`,
    },
    body: JSON.stringify({
      name: "Beta Offline Project",
      processing_mode: "offline",
    }),
  });
  assert.equal(offlineRes.status, 201);
  const offlineBody = (await offlineRes.json()) as {
    project: {
      id: string;
      processing_config: {
        processing_mode: string;
        provider: string;
        model_identifier: string;
      };
    };
  };
  assert.equal(
    offlineBody.project.processing_config.processing_mode,
    "offline"
  );
  assert.equal(offlineBody.project.processing_config.provider, "ollama");
  assert.equal(
    offlineBody.project.processing_config.model_identifier,
    "qwen3:8b"
  );

  // 3. Test Offline Ollama connection endpoint against local Ollama
  const testOfflineRes = await fetch(
    `${baseUrl}/api/projects/${offlineBody.project.id}/config/test`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${userA.token}` },
    }
  );
  assert.equal(testOfflineRes.status, 200);
  const testOfflineData = (await testOfflineRes.json()) as {
    test_result: { status: string };
  };
  assert.equal(testOfflineData.test_result.status, "Connected");

  // 4. Add multiple pasted messages to Alpha Online Project
  for (const idx of [1, 2]) {
    const msgRes = await fetch(
      `${baseUrl}/api/projects/${onlineBody.project.id}/sources/message`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${userA.token}`,
        },
        body: JSON.stringify({
          content: `Client message #${idx}: Need login and invoice export.`,
          source_label: `Message ${idx}`,
          sender_name: "Client Contact",
        }),
      }
    );
    assert.equal(msgRes.status, 201);
  }

  // 5. Upload PDF, TXT, DOCX, and PNG inputs
  const form = new FormData();
  form.append(
    "files",
    new Blob(["%PDF-1.4\nSample"], { type: "application/pdf" }),
    "spec.pdf"
  );
  form.append(
    "files",
    new Blob(["Plain text brief"], { type: "text/plain" }),
    "notes.txt"
  );
  form.append(
    "files",
    new Blob(["PK\x03\x04docx"], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
    "scope.docx"
  );
  form.append(
    "files",
    new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }),
    "wireframe.png"
  );

  const uploadRes = await fetch(
    `${baseUrl}/api/projects/${onlineBody.project.id}/sources/upload`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${userA.token}` },
      body: form,
    }
  );
  assert.equal(uploadRes.status, 201);
  const uploadData = (await uploadRes.json()) as {
    sources: Array<{ id: string; source_type: string; has_file: boolean }>;
  };
  assert.equal(uploadData.sources.length, 4);

  // 6. Verify persistence on re-fetch (2 messages + 4 files = 6 sources)
  const sourcesRes = await fetch(
    `${baseUrl}/api/projects/${onlineBody.project.id}/sources`,
    {
      headers: { Authorization: `Bearer ${userA.token}` },
    }
  );
  assert.equal(sourcesRes.status, 200);
  const sourcesList = (await sourcesRes.json()) as {
    sources: Array<{ id: string }>;
  };
  assert.equal(sourcesList.sources.length, 6);

  // 7. Verify original uploaded file can be retrieved
  const fileRes = await fetch(
    `${baseUrl}/api/projects/${onlineBody.project.id}/sources/${uploadData.sources[1].id}/file`,
    {
      headers: { Authorization: `Bearer ${userA.token}` },
    }
  );
  assert.equal(fileRes.status, 200);
  assert.equal(await fileRes.text(), "Plain text brief");

  // 8. Verify deleting a source works
  const delRes = await fetch(
    `${baseUrl}/api/projects/${onlineBody.project.id}/sources/${uploadData.sources[0].id}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${userA.token}` },
    }
  );
  assert.equal(delRes.status, 200);

  // 9. Verify ownership prevents cross-user access
  const userB = await registerAndGetToken("userb@test.local", "password123");
  const crossGet = await fetch(
    `${baseUrl}/api/projects/${onlineBody.project.id}`,
    {
      headers: { Authorization: `Bearer ${userB.token}` },
    }
  );
  assert.equal(crossGet.status, 403);

  const crossSources = await fetch(
    `${baseUrl}/api/projects/${onlineBody.project.id}/sources`,
    {
      headers: { Authorization: `Bearer ${userB.token}` },
    }
  );
  assert.equal(crossSources.status, 403);
});

test.after(() => {
  server.close();
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
