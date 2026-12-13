import fs from "node:fs";
import { execSync } from "node:child_process";

const isRender = process.env.RENDER === "true" && !process.env.VERCEL;
if (!isRender) {
  process.exit(0);
}

async function main() {
  try {
    const { chromium } = await import("playwright");
    const execPath = chromium.executablePath();
    if (execPath && fs.existsSync(execPath)) {
      console.log(`[prepare:playwright] Chromium already present at ${execPath}`);
      return;
    }
  } catch {
    // Proceed to install chromium below
  }

  console.log("[prepare:playwright] Installing Playwright Chromium for Render...");
  try {
    execSync("npx playwright install chromium", { stdio: "inherit" });
  } catch (err) {
    console.warn(
      "[prepare:playwright] Warning: automatic Chromium install failed:",
      err instanceof Error ? err.message : String(err)
    );
  }
}

void main();
