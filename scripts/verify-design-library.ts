import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import type { Locator, Page } from "playwright";

export async function verifyDesignLibrary(page: Page, host: Locator, out: string) {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/design-library/")) requests.push(new URL(request.url()).pathname);
  });
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
    .filter((entry) => entry.name.includes("/design-library/")).length), 0);
  await page.getByTestId("status-fit-page-btn").click();
  await page.getByTestId("sidebar-tab-graphics").click();
  const panel = page.getByTestId("editor-panel-graphics");
  const collection = panel.getByLabel("Graphics collection");
  await collection.locator('option[value="lucide"]').waitFor({ state: "attached" });
  await collection.selectOption("lucide");
  const viewport = panel.getByTestId("graphics-viewport");
  await viewport.locator('[data-testid^="graphic-"]').first().waitFor();
  assert.ok(await viewport.locator('[data-testid^="graphic-"]').count() < 90);
  await viewport.evaluate((node) => { node.scrollTop = 3200; });
  await viewport.evaluate((node) => { node.scrollTop = 6400; });
  await panel.getByTestId("panel-search").fill("camera");
  const card = panel.getByTestId("graphic-lucide:camera");
  await card.waitFor();
  await panel.getByRole("button", { name: "Favourite camera", exact: true }).click();
  await panel.getByRole("button", { name: /^favourites$/i }).click();
  await card.click();
  const selected = () => host.locator('[data-selected-element="true"][data-user-element="true"]');
  const selectedId = async () => {
    const id = await selected().last().getAttribute("data-instance-id");
    assert.ok(id);
    return id;
  };
  const object = (id: string) => host.locator('[data-instance-id="' + id + '"]');
  const camera = await selectedId();
  const props = page.getByTestId("canva-properties-panel");
  const color = async (testId: string, value: string) => {
    await props.getByTestId(testId).evaluate((node: HTMLInputElement, next) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(node, next);
      node.dispatchEvent(new Event("input", { bubbles: true }));
      node.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
  };
  const place = async (x: number, y: number) => {
    await props.getByTestId("props-x").fill(String(x));
    await props.getByTestId("props-y").fill(String(y));
    await props.getByTestId("props-y").press("Tab");
  };
  await object(camera).locator('svg[data-source-id="lucide:camera"]').waitFor();
  await place(36, 88);
  const stroke = props.locator('[data-testid^="props-vector-stroke-"]').filter({ visible: true });
  const paint = (await stroke.first().getAttribute("data-testid"))!;
  await color(paint, "#c020d0");
  await object(camera).locator('[stroke="#c020d0"]').first().waitFor();
  await props.getByLabel("Line style").selectOption("dashed");
  await props.getByTestId("props-flip-x").click();
  await page.getByTestId("visual-undo-btn").click();
  await object(camera).locator('svg[data-flip-x="false"],svg:not([data-flip-x])').waitFor();
  await page.getByTestId("visual-redo-btn").click();
  await object(camera).locator('svg[data-flip-x="true"]').waitFor();
  await panel.getByRole("button", { name: /^recent$/i }).click();
  await card.waitFor();
  const browsing = await page.evaluate(() => {
    const entries = performance.getEntriesByType("resource").filter((entry) => entry.name.includes("/design-library/")) as PerformanceResourceTiming[];
    return { transferredBytes: entries.reduce((total, entry) => total + entry.transferSize, 0),
      renderedThumbnails: document.querySelectorAll('[data-testid^="graphic-"]').length };
  });
  await panel.screenshot({ path: out + "/catalog.png" });

  await page.getByTestId("sidebar-tab-elements").click();
  const elements = page.getByTestId("editor-panel-elements");
  const insert = async (id: string, search: string) => {
    await elements.getByTestId("panel-search").fill(search);
    await elements.getByTestId("element-" + id).click();
  };
  await insert("hexagon-office", "hexagon");
  const shape = await selectedId();
  await place(108, 88);
  const fills = props.locator('[data-testid^="props-vector-fill-"]');
  await color((await fills.first().getAttribute("data-testid"))!, "#3a6620");
  await object(shape).locator('polygon[fill="#3a6620"]').waitFor();
  assert.ok(await object(shape).locator('polygon[stroke]:not([stroke="#3a6620"])').count());

  await insert("gradient-office", "gradient");
  const gradient = await selectedId();
  await place(365, 88);
  const stop = props.locator('[data-testid^="props-vector-stop-color-"]').first();
  await color((await stop.getAttribute("data-testid"))!, "#fe695a");
  await object(gradient).locator('stop[stop-color="#fe695a"]').waitFor({ state: "attached" });

  await insert("frame-office", "rounded photo frame");
  const frame = await selectedId();
  await place(365, 223);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAABQAAAAMCAIAAADtbgqsAAAAGUlEQVR4nGN0nriPgVzARLbOUc2jmmmuGQCfQQGqEMFZuQAAAABJRU5ErkJggg==", "base64");
  await props.locator('input[type="file"]').setInputFiles({ name: "frame.png", mimeType: "image/png", buffer: png });
  await object(frame).locator('img[style*="clip-path"]').waitFor();
  assert.equal(await object(frame).locator("img").evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth)), 20);

  await insert("flowchart-3-office", "flowchart 3");
  await page.getByRole("button", { name: "Ungroup", exact: true }).waitFor();
  for (let n = 0; n < 9; n++) await page.keyboard.press("Shift+ArrowDown");
  await page.getByRole("button", { name: "Ungroup", exact: true }).click();
  const step = host.locator('[data-user-element][data-editable="true"]').filter({ hasText: "Step 2" });
  assert.equal(await step.getAttribute("data-group-id"), null);
  await page.keyboard.press("Escape");
  await step.dblclick();
  await step.locator(".ProseMirror").waitFor();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText(" Review");
  await page.keyboard.press("Escape");
  assert.match(await step.textContent() ?? "", /Review/);

  await insert("bar-chart-office", "bar chart");
  const chart = await selectedId();
  await place(36, 490);
  await props.getByTestId("chart-label-0").fill("Discovery");
  await props.getByTestId("chart-value-0").fill("73");
  await props.getByTestId("chart-value-0").press("Tab");
  const saved = page.waitForResponse((response) => response.url().includes("/visual-draft") && response.ok());
  await saved;
  await page.getByTestId("visual-save-btn").click();
  await page.getByTestId("visual-save-status").getByText("Saved", { exact: true }).waitFor();
  await page.reload();
  await object(camera).locator('svg[data-flip-x="true"] [stroke="#c020d0"][stroke-dasharray="8 5"]').first().waitFor();
  await object(shape).locator('polygon[fill="#3a6620"]').waitFor();
  await object(gradient).locator('stop[stop-color="#fe695a"]').waitFor({ state: "attached" });
  await object(frame).locator('img[style*="clip-path"]').waitFor();
  const series = JSON.parse((await object(chart).locator("svg").getAttribute("data-chart"))!);
  assert.equal(series.labels[0], "Discovery");
  assert.equal(series.values[0], 73);
  assert.match(await step.textContent() ?? "", /Review/);
  await page.screenshot({ path: out + "/editor-after-reload.png" });
  await page.getByTestId("editor-export-btn").click();
  await page.getByTestId("doc-format-card-pdf").click();
  const download = page.waitForEvent("download");
  await page.getByTestId("export-document-btn").click();
  await (await download).saveAs(out + "/graphics.pdf");
  const unique = new Set(requests);
  assert.ok(requests.length < 40, "Catalog browsing generated too many requests: " + requests.length);
  assert.equal(unique.size, requests.length);
  writeFileSync(out + "/verification.json", JSON.stringify({ camera, shape, gradient, frame, chart, requests, browsing, chartSeries: series }, null, 2));
}
