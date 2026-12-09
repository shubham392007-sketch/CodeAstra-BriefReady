import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { enqueuePreviewRender } from "./documents/previewRenderQueue.js";
import { createApp } from "./index.js";

test("preview jobs share in-flight work, prioritize interactive work, and drop abandoned queued work", async () => {
  const held = Promise.withResolvers<string>();
  const cancelled = new AbortController();
  let invocations = 0;
  const first = enqueuePreviewRender("thumbnail", () => {
    invocations++;
    return held.promise;
  }, true);
  const duplicate = enqueuePreviewRender("thumbnail", async () => {
    assert.fail("Identical render should join the existing job");
  }, true);
  const obsolete = enqueuePreviewRender("obsolete", async () => {
    assert.fail("Abandoned render should never start");
  }, true, cancelled.signal);
  cancelled.abort();
  await assert.rejects(obsolete, { name: "AbortError" });
  const interactive = enqueuePreviewRender("interactive", async () => "interactive", false);
  assert.equal(await interactive, "interactive");
  held.resolve("thumbnail");
  assert.deepEqual(await Promise.all([first, duplicate]), ["thumbnail", "thumbnail"]);
  assert.equal(invocations, 1);
});

test("preview throttling leaves the general API available and recovers after Retry-After", async () => {
  process.env.BRIEFREADY_DISABLE_CLOUD_SYNC = "true";
  const server = createApp({ apiLimit: 2, windowMs: 1000 }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const preview = () => fetch(`${base}/api/visual-designs/fixture/preview.pdf`);
  try {
    // Unauthorized traffic is metered before authentication and cannot render.
    assert.equal((await preview()).status, 401);
    assert.equal((await preview()).status, 401);
    const limited = await preview();
    assert.equal(limited.status, 429);
    const retryAfter = Number(limited.headers.get("Retry-After"));
    assert.equal(retryAfter, 1);
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
    await delay(retryAfter * 1000);
    assert.equal((await preview()).status, 401);
  } finally {
    server.close();
    await once(server, "close");
  }
});
