import "../playwrightEnv.js";
import fs from "node:fs";
import { chromium, type Browser } from "playwright";

/**
 * Launches headless Chromium using the environment resolved by `playwrightEnv.ts`
 * prior to Playwright initialization.
 */
export async function launchChromiumBrowser(): Promise<Browser> {
  const isLinuxContainer =
    process.platform === "linux" &&
    (process.env.RENDER === "true" || fs.existsSync("/.dockerenv"));

  return chromium.launch(
    isLinuxContainer
      ? {
          headless: true,
          args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
        }
      : { headless: true }
  );
}
