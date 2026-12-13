import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { NATIVE_ELEMENTS, chartSvg } from "../src/components/documents/nativeElements.js";
import { sanitizeVisualHtml } from "./documents/visualDocumentService.js";

test("pinned Iconify collections include notices and contain one stored body per exact asset", () => {
  const root = "public/design-library/";
  const catalog = JSON.parse(readFileSync(root + "index.json", "utf8"));
  assert.deepEqual(Object.keys(catalog.sources), ["lucide", "tabler", "ph", "material-symbols", "bi", "ri", "heroicons", "briefready-report"]);
  const stored = new Set<string>();
  const bodies = new Set<string>();
  const shards = new Map<string, Record<string, [string, string]>>();
  for (const [id, shard, , , aliases] of catalog.index) {
    assert.ok(!stored.has(id), id);
    stored.add(id);
    if (!shards.has(shard)) shards.set(shard, JSON.parse(readFileSync(root + shard, "utf8")));
    const [viewBox, body] = shards.get(shard)![id];
    assert.ok(!bodies.has(viewBox + body), id);
    bodies.add(viewBox + body);
    assert.ok(aliases.length);
  }
  assert.equal(stored.size, Object.values(catalog.sources).reduce<number>((n, collection: any) => n + collection.stats.unique, 0));
  for (const id of Object.keys(catalog.sources)) assert.ok(readFileSync(root + id + "-LICENSE.txt", "utf8").length > 500);
});

test("native assets retain channel, chart, source, gradient, pattern and mask metadata during sanitization", () => {
  const graphic = '<svg data-source-id="ph:example" data-source-license="MIT"><defs><linearGradient id="shade"><stop offset="1" stop-color="#fff"/></linearGradient><pattern id="grid" patternUnits="userSpaceOnUse"/></defs><path data-vector-fill="fill-0" fill="url(#shade)" stroke="none"/><path fill="url(https://example.org/asset.svg#paint)" onload="alert(1)"/><foreignObject>unsafe</foreignObject><script>alert(1)</script><use href="https://example.org/asset.svg"/></svg>';
  const clean = sanitizeVisualHtml(graphic);
  assert.match(clean, /data-source-id="ph:example"/);
  assert.match(clean, /data-vector-fill="fill-0"/);
  assert.match(clean, /fill="url\(#shade\)" stroke="none"/);
  assert.match(clean, /patternUnits="userSpaceOnUse"/i);
  assert.doesNotMatch(clean, /example\.org|onload|script|foreignobject|alert/i);
  const svg = chartSvg({ type: "donut", values: [73, 27], labels: ["Discovery", "Build"], palette: ["#123456", "#663388"] });
  const saved = sanitizeVisualHtml(svg);
  assert.match(saved, /data-chart="[^"]+"/);
  assert.match(saved, /mask="url\(#donut-cut\)"/);
  assert.match(saved, /Discovery 73/);
  assert.match(saved, /font-size="10"[^>]*text-anchor="start"/);
  assert.equal(new Set(NATIVE_ELEMENTS.map((item) => item.id)).size, NATIVE_ELEMENTS.length);
  assert.ok(NATIVE_ELEMENTS.find((item) => item.id === "photo-grid-3-office")?.parts?.every((part) =>
    part.kind === "image" && part.styleProps?.frameMask === "rounded"));
});
