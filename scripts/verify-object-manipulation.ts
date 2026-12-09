import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import type { Locator, Page } from "playwright";

const geometry = (object: Locator) => object.evaluate((node: HTMLElement) => ({
  x: Number.parseFloat(node.style.left),
  y: Number.parseFloat(node.style.top),
  w: Number.parseFloat(node.style.width),
  h: Number.parseFloat(node.style.height || node.style.minHeight),
  z: Number.parseInt(node.style.zIndex, 10),
  transform: node.style.transform,
}));

async function eventually(read: () => Promise<boolean>, details: string) {
  for (let i = 0; i < 40; i++) {
    if (await read()) return;
    await new Promise((resolve) => setTimeout(resolve, 75));
  }
  assert.fail(details);
}

export async function verifyObjectManipulation(page: Page, host: Locator, out: string) {
  const sheet = host.locator("section.fig-page").first();
  await sheet.waitFor();
  await page.getByTestId("status-fit-page-btn").click();
  const titleId = await sheet.locator('[data-editable="true"][data-instance-id]').evaluateAll((nodes) =>
    nodes.filter((node) => node.textContent?.trim() && node.getBoundingClientRect().height > 1)
      .sort((a, b) => (b.textContent?.length ?? 0) - (a.textContent?.length ?? 0))[0]?.getAttribute("data-instance-id"));
  assert.ok(titleId);
  const title = sheet.locator(`[data-instance-id="${titleId}"]`);
  let editedText = await title.textContent();
  await title.click();
  const original = await geometry(title);
  assert.ok(Number.isFinite(original.x));
  const set = async (name: string, value: number) => {
    await page.getByTestId(`props-${name}`).fill(String(value));
    await page.getByTestId(`props-${name}`).press("Tab");
  };
  const undo = () => page.getByTestId("visual-undo-btn").click();
  const redo = () => page.getByTestId("visual-redo-btn").click();
  const drag = async (object: Locator, dx: number, dy: number) => {
    await object.scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const box = await object.boundingBox();
    assert.ok(box);
    const scale = await canvasScale();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down({ button: "left" });
    await page.keyboard.down("Alt");
    await page.mouse.move(x + dx * scale, y + dy * scale, { steps: 8 });
    await page.mouse.up({ button: "left" });
    await page.keyboard.up("Alt");
  };
  const canvasScale = () => sheet.evaluate((node: HTMLElement) => {
    const canvas = node.querySelector<HTMLElement>("[data-canvas-surface]") ?? node;
    return canvas.getBoundingClientRect().width / canvas.offsetWidth;
  });
  await drag(title, 28, -23);
  const dragged = await geometry(title);
  assert.ok(Math.abs(dragged.x - original.x - 28) <= 2, JSON.stringify({ original, dragged }));
  assert.ok(Math.abs(dragged.y - original.y + 23) <= 2);
  await undo();
  await eventually(async () => (await geometry(title)).x === original.x, "Undo drag");
  await redo();
  await eventually(async () => (await geometry(title)).x === dragged.x, "Redo drag");
  await set("x", 76);
  await set("y", 90);
  await set("w", 260);
  await set("rot", 17);
  assert.equal((await geometry(title)).transform, "rotate(17deg)");
  await undo();
  await eventually(async () => (await geometry(title)).transform === "", "Undo rotation");
  await redo();
  await eventually(async () => (await geometry(title)).transform === "rotate(17deg)", "Redo rotation");
  await page.getByTestId("props-lock-btn").click();
  await drag(title, 25, 16);
  assert.equal((await geometry(title)).x, 76);
  await undo();
  await eventually(async () => (await title.getAttribute("data-locked")) === "false", "Undo lock");
  await redo();
  await eventually(async () => (await title.getAttribute("data-locked")) === "true", "Redo lock");
  await page.getByTestId("props-lock-btn").click();
  await page.getByRole("button", { name: "Edit text", exact: true }).click();
  const textEditor = title.locator(".ProseMirror");
  await textEditor.waitFor();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText(" STAGE5");
  await page.keyboard.press("Escape");
  editedText = await title.textContent();
  assert.ok(editedText?.includes("STAGE5"));
  assert.equal(await sheet.locator('[data-editable="true"]').filter({ hasText: "STAGE5" }).count(), 1);

  await page.getByTestId("ribbon-tab-insert").click();
  await page.getByTestId("insert-shapes-dropdown").click();
  await page.getByTestId("insert-shape-rect").click();
  const selectedShape = sheet.locator('[data-user-element="true"][data-element-kind="shape"][data-selected-element="true"]');
  const shapeId = await selectedShape.getAttribute("data-instance-id");
  assert.ok(shapeId);
  const shape = sheet.locator(`[data-instance-id="${shapeId}"]`);
  await set("x", 125);
  await set("y", 101);
  await set("w", 110);
  await set("h", 80);
  await page.getByTestId("props-layer-back").click();
  assert.ok((await geometry(shape)).z < (await geometry(title)).z);
  await page.getByTestId("props-layer-front").click();
  assert.ok((await geometry(shape)).z > (await geometry(title)).z);
  const front = (await geometry(shape)).z;
  await page.getByTestId("props-layer-backward").click();
  assert.equal((await geometry(shape)).z, front - 1);
  await page.getByTestId("props-layer-forward").click();
  assert.equal((await geometry(shape)).z, front);
  await undo();
  await eventually(async () => (await geometry(shape)).z === front - 1, "Undo stacking order");
  await redo();
  await eventually(async () => (await geometry(shape)).z === front, "Redo stacking order");

  await set("x", 360);
  await title.click();
  await shape.click({ modifiers: ["Shift"] });
  await page.getByRole("button", { name: "Group", exact: true }).last().click();
  const group = await title.getAttribute("data-group-id");
  assert.ok(group);
  assert.equal(await shape.getAttribute("data-group-id"), group);
  await drag(shape, 12, 8);
  assert.ok(Math.abs((await geometry(shape)).x - 372) <= 2);
  assert.ok(Math.abs((await geometry(title)).x - 88) <= 2);
  await undo();
  await eventually(async () => (await geometry(shape)).x === 360 && (await geometry(title)).x === 76, "Undo grouped drag");
  await page.keyboard.press("ArrowRight");
  assert.equal((await geometry(shape)).x, 361);
  assert.equal((await geometry(title)).x, 77);
  await undo();
  await eventually(async () => (await geometry(shape)).x === 360 && (await geometry(title)).x === 76, "Undo group nudge");
  await redo();
  await eventually(async () => (await geometry(shape)).x === 361 && (await geometry(title)).x === 77, "Redo group nudge");
  await page.getByRole("button", { name: "Ungroup", exact: true }).click();
  assert.equal(await title.getAttribute("data-group-id"), null);
  await undo();
  await eventually(async () => (await title.getAttribute("data-group-id")) === group, "Undo ungroup");
  await redo();
  await eventually(async () => (await title.getAttribute("data-group-id")) === null, "Redo ungroup");
  await page.getByTestId("props-align-top").click();
  assert.equal((await geometry(title)).y, (await geometry(shape)).y);

  await shape.click();
  await page.getByTestId("status-zoom-out-btn").click();
  const resized = await geometry(shape);
  const handle = shape.locator('[data-resize-dir="se"]');
  await drag(handle, 20, 13);
  assert.ok(Math.abs((await geometry(shape)).w - resized.w - 20) <= 2);
  assert.ok(Math.abs((await geometry(shape)).h - resized.h - 13) <= 2);
  await undo();
  await eventually(async () => (await geometry(shape)).w === resized.w, "Undo resize");
  await redo();
  await eventually(async () => (await geometry(shape)).w > resized.w, "Redo resize");

  const beyondRight = await sheet.evaluate((node: HTMLElement) =>
    (node.querySelector<HTMLElement>(":scope > .fig-canvas") ?? node).offsetWidth - 8);
  await set("x", beyondRight);
  await eventually(async () => (await shape.getAttribute("data-overflow")) === "true", "Clipped shape must show a non-blocking overflow warning");
  await undo();
  await eventually(async () => (await geometry(shape)).x < beyondRight, "Undo clipped position");

  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  const copies = sheet.locator('[data-user-element="true"][data-element-kind="shape"]');
  assert.equal(await copies.count(), 2);
  await page.keyboard.press("Delete");
  assert.equal(await copies.count(), 1);
  await undo();
  await eventually(async () => (await copies.count()) === 2, "Undo delete");
  await redo();
  await eventually(async () => (await copies.count()) === 1, "Redo delete");

  // Three temporary peer objects for equal-gap distribution, marquee selection, and batch delete.
  const temporary: Locator[] = [];
  for (const x of [24, 124, 314]) {
    await shape.click();
    await page.getByTestId("props-duplicate-btn").click();
    const id = await sheet.locator('[data-selected-element="true"][data-element-kind="shape"]').getAttribute("data-instance-id");
    assert.ok(id);
    temporary.push(sheet.locator(`[data-instance-id="${id}"]`));
    await set("x", x);
    await set("y", 555);
    await set("w", 58);
    await set("h", 37);
  }
  await temporary[0].click();
  await temporary[1].click({ modifiers: ["Shift"] });
  await temporary[2].click({ modifiers: ["Shift"] });
  await page.getByRole("button", { name: "Distribute H", exact: true }).click();
  assert.ok(Math.abs((await geometry(temporary[1])).x - 169) <= 1);
  await undo();
  await eventually(async () => (await geometry(temporary[1])).x === 124, "Undo distribution");
  await redo();
  await eventually(async () => Math.abs((await geometry(temporary[1])).x - 169) <= 1, "Redo distribution");
  await page.keyboard.press("Escape");
  const canvas = sheet.locator(":scope > .fig-canvas");
  const region = await canvas.count() ? canvas : sheet;
  const viewport = await region.boundingBox();
  assert.ok(viewport);
  const units = await canvasScale();
  await page.mouse.move(viewport.x + units * 15, viewport.y + units * 545);
  await page.mouse.down();
  await page.mouse.move(viewport.x + units * 380, viewport.y + units * 610, { steps: 12 });
  await page.mouse.up();
  for (const item of temporary) assert.equal(await item.getAttribute("data-selected-element"), "true");
  assert.equal(await sheet.locator('[data-selected-element="true"]').count(), temporary.length);
  await page.keyboard.press("Delete");
  assert.equal(await copies.count(), 1);
  await undo();
  await eventually(async () => (await copies.count()) === 4, "Undo batch delete");
  await redo();
  await eventually(async () => (await copies.count()) === 1, "Redo batch delete");
  const landscape = await sheet.evaluate((node) => node.clientWidth > node.clientHeight);
  await shape.click();
  await set("x", landscape ? 640 : 125);
  await set("y", 101);
  await set("rot", -12);
  await page.getByTestId("props-layer-back").click();
  const autosave = page.waitForResponse((response) => response.url().includes("/visual-draft") && response.request().method() === "PUT" && response.ok());
  await page.keyboard.press("ArrowDown");
  await autosave;
  assert.equal((await geometry(shape)).x, landscape ? 640 : 125);
  if (landscape) {
    await title.click();
    await page.getByTestId("canva-properties-panel").getByText("Template object", { exact: true }).waitFor();
    await eventually(async () => Number(await page.getByTestId("props-x").inputValue()) === Math.round((await geometry(title)).x), "Title geometry is displayed in the properties panel");
    await set("x", 600);
    await eventually(async () => (await geometry(title)).x === 600, "Landscape title moved to x=600");
  }
  const beforeReload = { title: await geometry(title), shape: await geometry(shape) };
  await page.getByTestId("visual-save-btn").click();
  await page.getByTestId("visual-save-status").getByText("Saved", { exact: true }).waitFor();
  await page.reload();
  await shape.waitFor();
  const afterReload = { title: await geometry(title), shape: await geometry(shape) };
  assert.deepEqual(afterReload, beforeReload);
  assert.equal(await title.textContent(), editedText);
  await page.getByTestId("status-fit-page-btn").click();
  await sheet.screenshot({ path: out + "/saved-canvas.png" });
  await page.screenshot({ path: out + "/editor-after-reload.png" });
  const canvasSize = await sheet.evaluate((node: HTMLElement) => {
    const surface = node.querySelector<HTMLElement>(":scope > .fig-canvas") ?? node;
    const style = getComputedStyle(surface);
    return { width: Number.parseFloat(style.width), height: Number.parseFloat(style.height) };
  });
  writeFileSync(out + "/geometry.json", JSON.stringify({ landscape, canvasSize, titleId, shapeId, text: editedText, ...afterReload }, null, 2));
  await page.getByTestId("editor-export-btn").click();
  await page.getByTestId("doc-format-card-pdf").click();
  const download = page.waitForEvent("download");
  await page.getByTestId("export-document-btn").click();
  await (await download).saveAs(out + "/manipulated.pdf");
  console.log("Verified canvas manipulation", out, afterReload);
}
