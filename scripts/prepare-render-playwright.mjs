import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const isRender = process.env.RENDER === "true" && !process.env.VERCEL;
if (!isRender) {
  process.exit(0);
}

async function main() {
  // Check if Playwright already has a usable browser in a system/Docker cache
  try {
    const { chromium } = await import("playwright");
    const execPath = chromium.executablePath();
    if (execPath && fs.existsSync(execPath)) {
      console.log(`[prepare:playwright] Chromium already present at ${execPath}`);
      return;
    }
  } catch {
    // Proceed to install into project-local .playwright directory
  }

  // Install into `<cwd>/.playwright` so Render's build upload carries the
  // headless Chromium binary into the runtime container.
  const browsersDir = path.resolve(process.cwd(), ".playwright");
  fs.mkdirSync(browsersDir, { recursive: true });
  console.log(`[prepare:playwright] Installing Playwright chromium-headless-shell into ${browsersDir}...`);
  try {
    execSync("npx playwright install --only-shell chromium", {
      stdio: "inherit",
      env: {
        ...process.env,
        PLAYWRIGHT_BROWSERS_PATH: browsersDir,
      },
    });
  } catch (err) {
    console.warn(
      "[prepare:playwright] Warning: automatic Chromium install failed:",
      err instanceof Error ? err.message : String(err)
    );
  }
}

void main();
