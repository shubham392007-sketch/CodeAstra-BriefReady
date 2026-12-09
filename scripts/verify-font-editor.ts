import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import type { Locator, Page } from "playwright";
import { collectFontAliases } from "../src/lib/fontCatalogTypes.js";

export async function verifyFontEditor(page: Page, host: Locator, out: string) {
  const traffic: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/font-catalog/") || path.startsWith("/api/visual-fonts/")) traffic.push(path);
  });
  await page.getByTestId("status-fit-page-btn").click();
  const pages = host.locator("section.fig-page");
  await page.getByLabel("New page type").selectOption("blank");
  await page.getByTestId("sidebar-add-page-btn").click();
  await page.getByTestId("visual-save-btn").click();
  await page.getByTestId("visual-save-status").getByText("Saved", { exact: true }).waitFor();
  await page.reload();
  await host.waitFor();
  await page.getByTestId("status-fit-page-btn").click();
  const blank = page.locator('[data-testid^="sidebar-page-"]').filter({ hasText: "Blank Page" });
  const blankPageIndex = Number((await blank.getAttribute("data-testid"))?.split("-").pop());
  assert.ok(Number.isInteger(blankPageIndex));
  await page.getByTestId("sidebar-page-" + blankPageIndex).click();
  const cases = [
    { name: "EB Garamond", label: "Serif sample", weight: 500, style: "italic" },
    { name: "Roboto", label: "Sans sample", weight: 650 },
    { name: "Caveat", label: "Handwriting sample", weight: 500 },
    { name: "Bebas Neue", label: "Display sample", weight: 400 },
    { name: "JetBrains Mono", label: "Monospace sample", weight: 550 },
    { name: "Recursive", label: "Variation sample", weight: 620, axis: "CASL" },
    { name: "Noto Serif Devanagari", label: "नमस्ते दुनिया", weight: 500 },
  ];
  const ids: string[] = [];
  for (const [i, entry] of cases.entries()) {
    await page.getByTestId("ribbon-tab-insert").click();
    await page.getByTestId("insert-target-page").selectOption(String(blankPageIndex));
    await page.getByTestId("insert-textbox-btn").click();
    const id = await host.locator('[data-selected-element="true"][data-user-element="true"]').last().getAttribute("data-instance-id");
    assert.ok(id);
    ids.push(id);
    const node = host.locator('[data-instance-id="' + id + '"]');
    assert.equal(await pages.nth(blankPageIndex).locator('[data-instance-id="' + id + '"]').count(), 1,
      "Typography samples belong on the added blank page.");
    const properties = page.getByTestId("canva-properties-panel");
    await properties.getByTestId("props-x").fill("60");
    await properties.getByTestId("props-y").fill(String(55 + 40 * i));
    await properties.getByTestId("props-y").press("Tab");
    await properties.getByTestId("props-text-color").fill("#ffffff");
    await properties.getByRole("button", { name: "Edit text", exact: true }).click();
    await node.locator(".ProseMirror").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText(entry.label);
    await page.keyboard.press("Escape");
    await properties.getByRole("button", { name: "Font family", exact: true }).click();
    const picker = page.getByRole("dialog", { name: "Font family catalog", exact: true });
    await picker.getByLabel("Search fonts").fill(entry.name);
    const row = picker.getByTestId("font-results").getByRole("button", { name: new RegExp("^" + entry.name + "(?:\\s|$)") }).first();
    await row.click();
    if (entry.style) await picker.getByLabel("Font style").selectOption(entry.style);
    const weight = picker.getByLabel("Font weight");
    if (await weight.evaluate((node) => node.tagName) === "INPUT") await weight.fill(String(entry.weight));
    else await weight.selectOption(String(entry.weight));
    if (entry.axis) await picker.getByLabel("Font axis " + entry.axis).fill("0.7");
    await picker.getByRole("button", { name: "Apply font", exact: true }).click();
    await picker.waitFor({ state: "hidden" });
    const applied = await node.evaluate((node: HTMLElement) => ({
      family: node.style.fontFamily, weight: node.style.fontWeight, style: node.style.fontStyle,
      variation: node.style.getPropertyValue("font-variation-settings"),
    }));
    assert.equal(collectFontAliases(applied.family).length, 1);
    assert.equal(Number(applied.weight), entry.weight);
    if (entry.style) assert.equal(applied.style, entry.style);
    if (entry.axis) assert.match(applied.variation, /CASL.*0\.7/);
  }
  const mixed = host.locator('[data-instance-id="' + ids[0] + '"]');
  await page.getByTestId("ribbon-tab-home").click();
  await mixed.click({ position: { x: 8, y: 8 } });
  await page.getByTestId("canva-properties-panel").getByRole("button", { name: "Edit text", exact: true }).click();
  const mixedText = mixed.locator(".ProseMirror");
  await mixedText.click({ position: { x: 3, y: 9 } });
  await page.keyboard.press("End");
  await page.keyboard.press("Control+Shift+ArrowLeft");
  await page.waitForFunction((node) => {
    const state = (node as HTMLElement & { editor: import("@tiptap/core").Editor }).editor.state;
    return state.doc.textBetween(state.selection.from, state.selection.to) === "sample";
  }, await mixedText.elementHandle());
  await page.getByRole("button", { name: "Font Family", exact: true }).click();
  const inline = page.getByRole("dialog", { name: "Font Family catalog", exact: true });
  await inline.getByLabel("Search fonts").fill("Roboto");
  await inline.getByTestId("font-results").getByRole("button", { name: /^Roboto\s/ }).first().click();
  await inline.getByLabel("Font weight").fill("650");
  const autosaved = page.waitForResponse((response) => response.ok() &&
    response.request().method() === "PUT" && response.url().includes("/visual-draft"));
  await inline.getByRole("button", { name: "Apply font", exact: true }).click();
  await inline.waitFor({ state: "hidden" });
  await mixed.locator('span[style*="-ofl-roboto"]').filter({ hasText: /^sample$/ }).waitFor();
  await page.keyboard.press("Escape");
  await autosaved;
  await page.getByTestId("visual-save-btn").click();
  await page.getByTestId("visual-save-status").getByText("Saved", { exact: true }).waitFor();
  process.env.BRIEFREADY_FONT_OFFLINE = "true";
  // Interception bypasses the browser HTTP cache on reload.
  await page.route("**/api/visual-fonts/**", (route) => route.continue());
  await page.reload();
  await host.waitFor();
  const fonts = [];
  for (const [i, id] of ids.entries()) {
    const node = host.locator('[data-instance-id="' + id + '"]');
    const entry = cases[i];
    assert.match(await node.textContent() ?? "", new RegExp(entry.label));
    const alias = collectFontAliases(await node.evaluate((element) => getComputedStyle(element).fontFamily))[0];
    assert.ok(alias);
    await page.waitForFunction((family) =>
      Array.from(document.fonts).some((face) => face.family.replace(/["']/g, "") === family && face.status === "loaded"),
    alias);
    const rendered = await node.evaluate(async (node: HTMLElement) => {
      const css = getComputedStyle(node);
      const descriptor = css.fontStyle + " " + css.fontWeight + " 14px " + css.fontFamily;
      const faces = await document.fonts.load(descriptor, node.textContent ?? "");
      return { family: css.fontFamily, weight: css.fontWeight, style: css.fontStyle,
        axes: css.fontVariationSettings, loaded: faces.some((face) => face.status === "loaded") };
    });
    assert.equal(Number(rendered.weight), entry.weight, entry.name);
    assert.equal(rendered.style, entry.style ?? "normal", entry.name);
    if (entry.axis) assert.match(rendered.axes, /CASL.*0\.7/);
    fonts.push(rendered);
  }
  assert.ok(fonts.every((face) => face.loaded));
  await mixed.locator('span[style*="-ofl-roboto"]').waitFor();
  await page.screenshot({ path: out + "/editor-fonts-offline.png" });
  await page.getByTestId("editor-export-btn").click();
  await page.getByTestId("doc-format-card-pdf").click();
  const downloaded = page.waitForEvent("download");
  await page.getByTestId("export-document-btn").click();
  await (await downloaded).saveAs(out + "/google-fonts.pdf");
  writeFileSync(out + "/fonts.json", JSON.stringify({ cases, ids, fonts, traffic }, null, 2));
}
