import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("..", import.meta.url)));
if (Number(process.versions.node.split(".")[0]) < 24)
  throw Error("Install Node 24 or newer with npm");
const npm = process.env.npm_execpath;
if (!npm) throw Error("Run npm run bootstrap from the project root");
process.env.NEXT_TELEMETRY_DISABLED = "1";
function run(...args) {
  const p = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (p.error) throw p.error;
  if (p.status !== 0) process.exit(p.status ?? 1);
}
run("scripts/local.mjs", "--probe");
run(npm, "ci", "--ignore-scripts", "--no-fund");
run(npm, "run", "setup");
run(npm, "run", "build");
run("scripts/local.mjs", "--prepare-keys");
if (!process.argv.includes("--prepare-only")) run("scripts/local.mjs");
