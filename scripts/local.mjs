import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const web = "http://127.0.0.1:3300";
const health = "http://127.0.0.1:3301/api/health";
async function ready() {
  try {
    const [api, site] = await Promise.all(
      [health, web].map((url) =>
        fetch(url, { signal: AbortSignal.timeout(3500), redirect: "error" }),
      ),
    );
    return (
      api.ok &&
      site.ok &&
      (await api.json()).status === "ok" &&
      (await site.text()).includes("Chatverse")
    );
  } catch {
    return false;
  }
}
async function probe() {
  if (await ready()) {
    console.log("Chatverse already running at " + web);
    return 2;
  }
  for (const port of [3300, 3301]) {
    const server = createServer();
    try {
      server.listen(port, "127.0.0.1");
      await once(server, "listening");
    } catch {
      console.error(
        "Loopback port " + port + " unavailable. No process was terminated.",
      );
      return 1;
    }
    await new Promise((resolve) => server.close(resolve));
  }
  return 0;
}
if (process.argv.includes("--probe")) {
  process.exitCode = await probe();
} else {
  const envFile = "packages/backend/.env";
  const config = existsSync(envFile)
    ? parseEnv(readFileSync(envFile, "utf8"))
    : {};
  if (!config.CHATVERSE_MFA_KEY)
    throw Error("Restore the local MFA key before launching");
  const keys = [
    "CHATVERSE_LOCAL_ACCESS",
    "CHATVERSE_LOCAL_REFRESH",
    "CHATVERSE_MESSAGE_KEY",
  ];
  const missing = keys.filter((k) => !(k in config));
  if (missing.includes("CHATVERSE_MESSAGE_KEY")) {
    const { DatabaseSync } = await import("node:sqlite");
    const { resolve } = await import("node:path");
    const url =
      process.env.DATABASE_URL || config.DATABASE_URL || "file:./dev.db";
    const db = new DatabaseSync(
      resolve("packages/backend/prisma", url.slice(5).split("?")[0]),
      { readOnly: true },
    );
    try {
      if (
        db.prepare("select id from VaultCheck limit 1").get() ||
        db.prepare("select id from messages where sealed=1 limit 1").get()
      )
        throw Error(
          "Restore the original CHATVERSE_MESSAGE_KEY before launching",
        );
    } finally {
      db.close();
    }
  }
  if (missing.length) {
    const { randomBytes } = await import("node:crypto");
    appendFileSync(
      envFile,
      "\n" +
        missing
          .map((k) => k + "=" + (config[k] = randomBytes(32).toString("hex")))
          .join("\n") +
        "\n",
      { mode: 0o600, flush: true },
    );
  }
  if (keys.some((k) => !/^[0-9a-f]{64}$/i.test(config[k])))
    throw Error("Invalid local keys");
  if (process.argv.includes("--prepare-keys")) process.exit(0);
  const services = [];
  let stopping = false;
  function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    if (process.connected) process.disconnect();
    process.exitCode = code;
    for (const child of services)
      if (child.exitCode === null && !child.signalCode) child.kill();
  }
  if (process.send)
    process.on("message", (message) => {
      if (message === "shutdown") stop();
    });
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.on(signal, () => stop());
  function run(args, env, cwd) {
    const child = spawn(process.execPath, args, {
      env: { ...process.env, ...env },
      cwd,
      stdio: "inherit",
      windowsHide: true,
    });
    services.push(child);
    child.once("error", (e) => {
      console.error(e.message);
      stop(1);
    });
    child.once("exit", () => stop(1));
  }
  run(
    ["dist/main.js"],
    {
      NODE_ENV: "production",
      CHATVERSE_LOCAL_HTTP: "1",
      CHATVERSE_PUBLIC: "0",
      JWT_SECRET: config.CHATVERSE_LOCAL_ACCESS,
      JWT_REFRESH_SECRET: config.CHATVERSE_LOCAL_REFRESH,
      CHATVERSE_MESSAGE_KEY: config.CHATVERSE_MESSAGE_KEY,
      CHATVERSE_MFA_KEY: config.CHATVERSE_MFA_KEY,
      DATABASE_URL:
        process.env.DATABASE_URL || config.DATABASE_URL || "file:./dev.db",
      HOST: "127.0.0.1",
      PORT: "3301",
      CORS_ORIGIN: web,
    },
    "packages/backend",
  );
  run(
    [
      "node_modules/next/dist/bin/next",
      "start",
      "packages/frontend",
      "-H",
      "127.0.0.1",
      "-p",
      "3300",
    ],
    { NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" },
    ".",
  );
  const until = Date.now() + 120000;
  while (!stopping) {
    if (await ready()) {
      console.log("Chatverse ready at " + web + "  |  Ctrl+C to stop");
      if (process.argv.includes("--open") && process.platform === "win32") {
        const open = spawn(
          "rundll32.exe",
          ["url.dll,FileProtocolHandler", web],
          {
            windowsHide: true,
            stdio: "ignore",
          },
        );
        open.on("error", () =>
          console.warn("Open " + web + " in your browser."),
        );
        open.unref();
      }
      break;
    }
    if (Date.now() > until) {
      console.error("Local services did not respond in time.");
      stop(1);
      break;
    }
    await pause(500);
  }
}
