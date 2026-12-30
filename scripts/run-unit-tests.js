import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";

const files = [
  "admin-access.test.js",
  "api-public.test.js",
  "avatar-upload.test.js",
  "delete-player.test.js",
  "email-registration.test.js",
  "player-stats.test.js",
  "rename-player.test.js",
  "reports-api.test.js",
];
const args = [
  ...(process.argv.includes("--coverage") ? ["--experimental-test-coverage"] : []),
  "--test",
  ...files.map((file) => path.join("tests", file)),
];
const result = spawnSync(process.execPath, args, { stdio: "inherit" });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
