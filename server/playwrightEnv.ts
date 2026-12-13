import fs from "node:fs";
import path from "node:path";

/**
 * Render Native Node builds upload `/opt/render/project/src` from the build
 * container to runtime, whereas `/opt/render/.cache/ms-playwright` stays behind
 * in the build container unless using Docker (`Dockerfile`).
 *
 * When running on Render Native Node without a populated external
 * `PLAYWRIGHT_BROWSERS_PATH` directory, switch Playwright to `0`
 * (package-local browsers inside `node_modules`) BEFORE `playwright` loads.
 */
if (process.env.RENDER === "true") {
  const localBrowsers = path.resolve(process.cwd(), ".playwright");
  const configured = (process.env.PLAYWRIGHT_BROWSERS_PATH || "").trim();
  const configuredHasFiles =
    configured.length > 0 &&
    configured !== "0" &&
    fs.existsSync(configured) &&
    fs.readdirSync(configured).length > 0;

  if (!configuredHasFiles && !fs.existsSync("/.dockerenv")) {
    if (fs.existsSync(localBrowsers) && fs.readdirSync(localBrowsers).length > 0) {
      process.env.PLAYWRIGHT_BROWSERS_PATH = localBrowsers;
    } else {
      process.env.PLAYWRIGHT_BROWSERS_PATH = "0";
    }
  }
}
