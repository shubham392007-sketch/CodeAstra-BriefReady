import fs from "node:fs";
import path from "node:path";

/**
 * Render Native Node builds upload `/opt/render/project/src` from the build
 * container to runtime, whereas `/opt/render/.cache/ms-playwright` stays behind
 * in the build container unless using Docker (`Dockerfile`).
 * Ensure Playwright resolves `<cwd>/.playwright` when present on Render.
 */
if (process.env.RENDER === "true") {
  const localBrowsers = path.resolve(process.cwd(), ".playwright");
  const configured = (process.env.PLAYWRIGHT_BROWSERS_PATH || "").trim();
  const configuredHasFiles =
    configured.length > 0 &&
    fs.existsSync(configured) &&
    fs.readdirSync(configured).length > 0;

  if (!configuredHasFiles && fs.existsSync(localBrowsers)) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = localBrowsers;
  }
}
