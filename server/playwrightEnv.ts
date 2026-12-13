import fs from "node:fs";
import path from "node:path";

/**
 * Render Native Node builds upload `/opt/render/project/src` from the build
 * container to runtime, whereas `/opt/render/.cache/ms-playwright` stays behind
 * in the build container unless using Docker (`Dockerfile`).
 *
 * When running on Render without a populated external `PLAYWRIGHT_BROWSERS_PATH`
 * directory (and without the default `/opt/render/.cache/ms-playwright` baked
 * into a Docker image), switch Playwright to `0` (package-local browsers inside
 * `node_modules`) BEFORE `playwright` loads.
 */
if (process.env.RENDER === "true") {
  const localBrowsers = path.resolve(process.cwd(), ".playwright");
  const configured = (process.env.PLAYWRIGHT_BROWSERS_PATH || "").trim();
  const defaultCacheDir = "/opt/render/.cache/ms-playwright";
  const dirHasFiles = (dir: string) =>
    dir.length > 0 &&
    dir !== "0" &&
    fs.existsSync(dir) &&
    fs.readdirSync(dir).length > 0;

  const hasPopulatedExternalDir =
    dirHasFiles(configured) ||
    (!configured && dirHasFiles(defaultCacheDir));

  if (!hasPopulatedExternalDir) {
    if (dirHasFiles(localBrowsers)) {
      process.env.PLAYWRIGHT_BROWSERS_PATH = localBrowsers;
    } else {
      process.env.PLAYWRIGHT_BROWSERS_PATH = "0";
    }
  }
}
