import { spawn, spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

const e = process.env;
if (
  e.RAILWAY_VOLUME_MOUNT_PATH !== "/data" ||
  !readFileSync("/proc/self/mountinfo", "utf8")
    .split("\n")
    .some((row) => row.split(" ")[4] === "/data")
)
  throw Error("Mount a dedicated persistent Railway volume at /data");
if (
  !e.RAILWAY_PUBLIC_DOMAIN ||
  !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(e.RAILWAY_PUBLIC_DOMAIN) ||
  !e.BREVO_API_KEY
)
  throw Error("Configure the public domain and HTTPS email");
if (!/^\d+$/.test(e.PORT) || [3300, 3301].includes(Number(e.PORT)))
  throw Error("Configure PORT=8080");
const env = {
  ...e,
  CHATVERSE_PUBLIC: "1",
  NODE_ENV: "production",
  MAIL_ENABLED: "true",
  CORS_ORIGIN: "https://" + e.RAILWAY_PUBLIC_DOMAIN,
  HOST: "127.0.0.1",
  PORT: "3301",
  DATABASE_URL: "file:/data/chatverse.db",
};
const node = { uid: 1000, gid: 1000 };
const run = (args) => {
  if (
    spawnSync(process.execPath, args, { ...node, env, stdio: "inherit" })
      .status !== 0
  )
    throw Error("Deployment initialization failed");
};
if (!statSync("/data").isDirectory()) throw Error("Invalid storage");
run(["scripts/preflight.mjs"]);
run(["scripts/setup.mjs", "--migrate-only"]);
const children = new Set();
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
}
for (const sig of ["SIGTERM", "SIGINT"]) process.once(sig, () => stop(0));
function service(bin, args, settings) {
  const child = spawn(bin, args, { ...node, env: settings, stdio: "inherit" });
  children.add(child);
  child.once("error", () => stop(1));
  child.once("exit", () => {
    children.delete(child);
    stop(1);
  });
}
const minimal = {
  PATH: e.PATH,
  HOME: "/tmp",
  NODE_ENV: "production",
  NEXT_TELEMETRY_DISABLED: "1",
};
service(process.execPath, ["packages/backend/dist/main.js"], env);
service(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "packages/frontend",
    "-H",
    "127.0.0.1",
    "-p",
    "3300",
  ],
  minimal,
);
for (let i = 0; !stopping; i++) {
  if (i === 150) {
    stop(1);
    break;
  }
  try {
    const ok = await Promise.all(
      ["3301/api/health", "3300/"].map(
        async (p) =>
          (
            await fetch("http://127.0.0.1:" + p, {
              signal: AbortSignal.timeout(1500),
            })
          ).ok,
      ),
    );
    if (ok.every(Boolean) && !stopping) {
      service(
        "caddy",
        [
          "run",
          "--config",
          "/app/scripts/railway.Caddyfile",
          "--adapter",
          "caddyfile",
        ],
        { ...minimal, PORT: e.PORT, DOMAIN: e.RAILWAY_PUBLIC_DOMAIN },
      );
      break;
    }
  } catch {}
  await wait(500);
}
