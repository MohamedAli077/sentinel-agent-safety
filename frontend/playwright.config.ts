import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";
// Uses an installed browser. Set PW_CHANNEL=chrome (or "" after `npx playwright install chromium`) to change it.
const db = join(tmpdir(), `sentinel-e2e-${process.env.PW_RUN ??= String(Date.now())}.db`).replaceAll("\\", "/");
const py = process.platform === "win32" ? ".venv\\Scripts\\python.exe" : ".venv/bin/python";
export default defineConfig({
  testDir: "e2e", workers: 1, timeout: 45_000, reporter: "list",
  use: { baseURL: "http://127.0.0.1:8011", channel: process.env.PW_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined), viewport: { width: 1440, height: 900 } },
  webServer: { command: `${py} -m uvicorn sentinel.api:app --port 8011`, cwd: "../backend", url: "http://127.0.0.1:8011/api/meta", env: { SENTINEL_DATABASE_URL: `sqlite:///${db}` } },
});
