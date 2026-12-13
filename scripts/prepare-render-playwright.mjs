import fs from "node:fs";
import { execSync } from "node:child_process";

const isRenderNativeBuild =
  process.env.RENDER === "true" &&
  !process.env.VERCEL &&
  process.env.BRIEFREADY_DOCKER_IMAGE !== "1";

if (!isRenderNativeBuild) {
  process.exit(0);
}

async function main() {
  // On Render Native Node builds, only /opt/render/project/src is carried from
  // the build container into the runtime container; /opt/render/.cache is NOT
  // preserved at runtime. Setting PLAYWRIGHT_BROWSERS_PATH=0 stores browsers
  // inside node_modules/playwright-core/.local-browsers so they deploy cleanly.
  const configured = (process.env.PLAYWRIGHT_BROWSERS_PATH || "").trim();
  const cwdPrefix = `${process.cwd().replace(/\\/g, "/")}/`;
  const normalizedConfigured = configured.replace(/\\/g, "/");
  const isWorkspaceScoped =
    configured === "0" || normalizedConfigured.startsWith(cwdPrefix);

  const targetBrowsersPath = isWorkspaceScoped ? configured : "0";
  process.env.PLAYWRIGHT_BROWSERS_PATH = targetBrowsersPath;

  try {
    const { chromium } = await import("playwright");
    const execPath = chromium.executablePath();
    if (execPath && fs.existsSync(execPath)) {
      console.log(
        `[prepare:playwright] Chromium already present inside workspace at ${execPath}`
      );
      return;
    }
  } catch {
    // Proceed to install Chromium into the workspace-scoped path
  }

  console.log(
    `[prepare:playwright] Installing Playwright Chromium with PLAYWRIGHT_BROWSERS_PATH=${targetBrowsersPath}...`
  );
  try {
    execSync("npx playwright install chromium", {
      stdio: "inherit",
      env: {
        ...process.env,
        PLAYWRIGHT_BROWSERS_PATH: targetBrowsersPath,
      },
    });
  } catch (err) {
    console.error(
      "[prepare:playwright] Error installing Playwright Chromium for Render:",
      err instanceof Error ? err.message : String(err)
    );
    process.exit(1);
  }
}

void main();
