import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import type { Locator, Page } from "playwright";

const tabs = ["home", "insert", "layout", "review", "view"];
const panels = ["pages", "text", "elements", "graphics", "uploads", "layers"];

export async function verifyEditorRefinement(page: Page, host: Locator, out: string) {
  const output = (name: string) => page.screenshot({ path: out + "/" + name + ".png" });
  const surface = page.locator('[data-precision-surface="true"]').first();
  const state = () => surface.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const paper = node.querySelector('[data-testid="visual-edit-surface"]')?.shadowRoot?.querySelector("section.fig-page");
    const paperRect = paper?.getBoundingClientRect();
    return {
      height: rect.height, width: rect.width, left: rect.left, top: rect.top, scrollTop: node.scrollTop,
      visiblePaperHeight: paperRect ? Math.min(rect.bottom, paperRect.bottom) - Math.max(rect.top, paperRect.top) : 0,
      paperWidth: paperRect?.width ?? 0, pageWidth: document.documentElement.scrollWidth,
      zoom: document.querySelector('[data-testid="status-zoom-percent"]')?.textContent,
      page: document.querySelector('[data-testid="status-page-indicator"]')?.textContent,
    };
  });
  const measurements = [];
  for (const [width, height] of [[1280, 720], [1366, 768], [1507, 872], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.getByTestId("ribbon-tab-home").click();
    await page.getByTestId("status-fit-page-btn").click();
    await page.getByRole("link", { name: "Dashboard", exact: true }).first().waitFor();
    await page.waitForFunction(() => !!document.querySelector('[data-testid="status-zoom-percent"]')?.textContent);
    const fitted = await state();
    assert.ok(fitted.height / height >= .73, JSON.stringify({ width, height, fitted }));
    assert.ok(fitted.pageWidth <= width, JSON.stringify(fitted));
    assert.ok(fitted.paperWidth <= fitted.width, JSON.stringify(fitted));
    for (const tab of tabs.slice(1)) {
      await page.getByTestId("ribbon-tab-" + tab).click();
      assert.deepEqual(await state(), fitted, "Switching ribbons shifted the canvas");
    }
    await page.getByTestId("status-fit-width-btn").click();
    const fitWidth = await state();
    assert.ok(fitWidth.paperWidth <= fitWidth.width + 1 && fitWidth.paperWidth / fitWidth.width > .91, JSON.stringify(fitWidth));
    await page.getByTestId("status-fit-page-btn").click();
    await output("viewport-" + width);
    measurements.push({ width, height, fitPage: fitted, fitWidth });
  }
  writeFileSync(out + "/responsive.json", JSON.stringify(measurements, null, 2));
  await page.setViewportSize({ width: 1507, height: 872 });
  await page.getByTestId("status-fit-page-btn").click();
  const navigation = page.getByRole("link", { name: "Dashboard", exact: true }).first();
  await page.getByTestId("ribbon-tab-view").click();
  await page.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
  await page.getByTestId("view-focus-mode-btn").click();
  await page.getByRole("button", { name: "Expand sidebar", exact: true }).waitFor();
  await navigation.waitFor();
  await page.getByTestId("exit-focus-mode-btn").click();
  await page.getByRole("button", { name: "Expand sidebar", exact: true }).click();
  await page.setViewportSize({ width: 1000, height: 720 });
  await page.getByRole("button", { name: "Document actions and info" }).click();
  const actions = page.locator('[data-ribbon-popover="true"]').filter({ hasText: "Version History" });
  await actions.getByRole("button", { name: "Preview", exact: true }).waitFor();
  const actionBox = await actions.boundingBox();
  assert.ok(actionBox && actionBox.x >= 0 && actionBox.x + actionBox.width <= 1000);
  await page.keyboard.press("Escape");
  await actions.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1507, height: 872 });
  for (const tab of tabs) {
    await page.getByTestId("ribbon-tab-" + tab).click();
    await output("ribbon-" + tab);
  }
  for (const panel of panels) {
    await page.getByTestId("sidebar-tab-" + panel).click();
    const drawer = page.getByTestId("editor-panel-" + panel);
    await drawer.waitFor();
    if (panel === "graphics") await drawer.locator('[data-testid^="graphic-"]').first().waitFor();
    if (panel === "pages") await drawer.getByTestId("page-thumb-live").first().waitFor();
    await output("library-" + panel);
  }

  await page.getByTestId("ribbon-tab-insert").click();
  await page.getByTestId("insert-textbox-btn").click();
  const props = page.getByTestId("canva-properties-panel");
  const selected = host.locator('[data-selected-element="true"][data-user-element="true"]').last();
  const textId = await selected.getAttribute("data-instance-id");
  assert.ok(textId);
  await props.getByTestId("props-x").fill("52");
  await props.getByTestId("props-y").fill("75");
  await props.getByTestId("props-y").press("Tab");
  await props.getByTestId("props-text-color").fill("#ffffff");
  await props.getByRole("button", { name: "Edit text", exact: true }).click();
  const textbox = host.locator(`[data-instance-id="${textId}"]`);
  await textbox.locator(".ProseMirror").click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("Stage 8 editing proof");
  await page.keyboard.press("Escape");
  await props.getByRole("button", { name: "Font family", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Font family catalog" });
  await picker.getByLabel("Search fonts").fill("Bebas Neue");
  await picker.getByTestId("font-results").getByRole("button", { name: /^Bebas Neue/ }).first().click();
  await picker.getByTestId("font-results").locator('span[style*="br-font-preview-"]').first().waitFor();
  await output("font-picker");
  const autosave = page.waitForResponse((response) => {
    const request = response.request();
    return response.ok() && request.method() === "PUT" && response.url().endsWith("/visual-draft") &&
      request.postDataJSON().skipPdfRender === true && Boolean(request.postData()?.includes("-bebasneue"));
  });
  await picker.getByRole("button", { name: "Apply font" }).click();
  await picker.waitFor({ state: "hidden" });
  await autosave;
  assert.match(await textbox.evaluate((node: HTMLElement) => node.style.fontFamily), /-bebasneue/);
  await output("properties-text");

  await page.getByTestId("sidebar-tab-graphics").click();
  const graphics = page.getByTestId("editor-panel-graphics");
  await graphics.getByTestId("panel-search").fill("camera");
  await graphics.getByTestId("graphic-lucide:camera").click();
  const graphicId = await selected.getAttribute("data-instance-id");
  assert.ok(graphicId);
  await host.locator(`[data-instance-id="${graphicId}"] svg`).waitFor();
  await output("properties-vector");

  await page.getByTestId("ribbon-tab-layout").click();
  assert.equal(await selected.getAttribute("data-instance-id"), graphicId);
  await page.getByTestId("layout-add-blank-page-btn").click();
  const blank = host.locator('section[data-page-name="Blank Page"]');
  await blank.waitFor();
  const blankId = await blank.getAttribute("data-page-id");
  assert.ok(blankId);
  assert.equal(await blank.locator("[data-fig-node-id]").count(), 0);
  const paper = page.getByLabel("Page background");
  const pageUpdate = (field: string) => page.waitForResponse((response) => {
    if (response.request().method() !== "PUT" || !response.url().endsWith("/visual-draft")) return false;
    return (response.request().postDataJSON().pageOperations ?? []).some((op: Record<string, unknown>) =>
      op.targetPageId === blankId && op[field] !== undefined);
  });
  const colorUpdate = pageUpdate("backgroundColor");
  await paper.fill("#f6e7cf");
  await page.getByRole("button", { name: "Apply paper color", exact: true }).click();
  const colorResult = await colorUpdate;
  assert.equal(colorResult.status(), 200, await colorResult.text());
  const colorOperation = colorResult.request().postDataJSON().pageOperations[0];
  assert.equal(colorOperation.backgroundColor, "#f6e7cf", JSON.stringify(colorOperation));
  const savedColor = (await colorResult.json()).document.draft.nativeJson.editablePages
    .find((item: { pageId: string }) => item.pageId === blankId)?.backgroundColor;
  assert.equal(savedColor, "#f6e7cf");
  await page.waitForFunction((id) => {
    const node = document.querySelector('[data-testid="visual-edit-surface"]')?.shadowRoot
      ?.querySelector<HTMLElement>(`[data-page-id="${id}"]`);
    return node?.style.backgroundColor === "rgb(246, 231, 207)";
  }, blankId);
  const sizeUpdate = pageUpdate("widthPx");
  await page.getByTestId("layout-page-orientation").selectOption("landscape");
  const sizeResult = await sizeUpdate;
  assert.equal(sizeResult.status(), 200, await sizeResult.text());
  await page.waitForFunction((id) => {
    const node = document.querySelector('[data-testid="visual-edit-surface"]')?.shadowRoot
      ?.querySelector<HTMLElement>(`[data-page-id="${id}"]`);
    return !!node && node.offsetWidth > node.offsetHeight;
  }, blankId);
  await page.getByTestId("visual-save-btn").click();
  await page.getByTestId("visual-save-status").getByText("Saved", { exact: true }).waitFor();
  await page.reload();
  await host.waitFor();
  assert.equal(await blank.getAttribute("data-page-id"), blankId);
  assert.equal(await blank.locator("[data-fig-node-id]").count(), 0);
  await page.waitForFunction((id) => {
    const node = document.querySelector('[data-testid="visual-edit-surface"]')?.shadowRoot
      ?.querySelector<HTMLElement>(`[data-page-id="${id}"]`);
    return node?.style.backgroundColor === "rgb(246, 231, 207)";
  }, blankId);
  assert.match(await textbox.textContent() ?? "", /Stage 8 editing proof/);
  await host.locator(`[data-instance-id="${graphicId}"] svg`).waitFor();
  await page.getByTestId("sidebar-tab-pages").click();
  await page.locator('[data-testid^="sidebar-page-"]').filter({ hasText: "Blank Page" }).click();
  await page.getByTestId("status-fit-page-btn").click();
  await page.waitForFunction((id) => {
    const surface = document.querySelector('[data-precision-surface="true"]');
    const blank = surface?.querySelector('[data-testid="visual-edit-surface"]')?.shadowRoot
      ?.querySelector(`[data-page-id="${id}"]`);
    return !!surface && !!blank && Math.abs(blank.getBoundingClientRect().top - surface.getBoundingClientRect().top) < 28;
  }, blankId);
  await output("blank-after-reload");
  await page.getByTestId("editor-export-btn").click();
  await page.getByTestId("doc-format-card-pdf").click();
  const download = page.waitForEvent("download");
  await page.getByTestId("export-document-btn").click();
  await (await download).saveAs(out + "/editor-refinement.pdf");
  await page.goto(new URL("/app/documents", page.url()).href);
  await page.getByRole("heading", { name: /document studio/i }).first().waitFor();
  await page.getByRole("link", { name: "Browse Templates", exact: true }).first().waitFor();
  await page.getByText("Editorial browser verification", { exact: true }).last().waitFor();
  await output("reference-document-studio");
  writeFileSync(out + "/verification.json", JSON.stringify({ measurements, blankId, textId, graphicId }, null, 2));
  return { blankId };
}
