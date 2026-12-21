import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";

test(
  "All HTTP routes handle guest requests without issuing sessions or disclosing records",
  { timeout: 120000 },
  async (t) => {
    mkdirSync("tmp", { recursive: true });
    const file = resolve("tmp", randomUUID() + ".db");
    const db = new DatabaseSync(file);
    const migrations = "packages/backend/prisma/migrations";
    for (const folder of readdirSync(migrations)
      .filter((f) => /^\d/.test(f))
      .sort())
      db.exec(
        readFileSync(migrations + "/" + folder + "/migration.sql", "utf8"),
      );
    db.close();
    const port = 49500 + Math.floor(Math.random() * 5000);
    const server = spawn(process.execPath, ["packages/backend/dist/main.js"], {
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: String(port),
        NODE_ENV: "production",
        JWT_SECRET: randomUUID(),
        JWT_REFRESH_SECRET: randomUUID(),
        MAIL_ENABLED: "false",
        TURN_SECRET: "",
        TURN_URL: "",
        DATABASE_URL: "file:" + file.replaceAll("\\", "/"),
      },
    });
    t.after(async () => {
      if (server.exitCode === null) {
        const done = once(server, "exit");
        server.kill();
        await done;
      }
      rmSync(file);
    });
    const url = "http://127.0.0.1:" + port + "/api/";
    for (let i = 0; i < 300; i++) {
      assert.equal(server.exitCode, null);
      if (
        await fetch(url + "health")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await wait(200);
    }
    const publicInputs = new Set([
      "auth/register",
      "auth/login",
      "auth/forgot",
      "auth/reset",
      "auth/verify-email",
      "auth/refresh",
    ]);
    const src = "packages/backend/src/modules";
    let n = 0;
    for (const f of readdirSync(src, { recursive: true }).filter((x) =>
      x.endsWith(".controller.ts"),
    )) {
      const text = readFileSync(resolve(src, f), "utf8");
      const prefix = text.match(/@Controller\("([^"]+)"\)/)[1];
      for (const [, verb, sub = ""] of text.matchAll(
        /@(Get|Post|Put|Delete|Patch)\((?:"([^"]*)")?\)/g,
      )) {
        const path = [prefix, sub.replace(/:\w+/g, "sample")]
          .filter(Boolean)
          .join("/");
        const method = verb.toUpperCase();
        const r = await fetch(url + path, {
          method,
          headers: { "Content-Type": "application/json" },
          body: ["POST", "PUT", "PATCH"].includes(method) ? "{}" : undefined,
        });
        assert.equal(r.headers.get("set-cookie"), null, path);
        const result = await r.json();
        assert.equal(
          r.status,
          publicInputs.has(path) && path !== "auth/refresh" ? 400 : 401,
          method + " " + path + " " + r.status,
        );
        assert.ok(!result.accessToken && !result.user && !result.refreshToken);
        n++;
      }
    }
    assert.equal(n, 57);
    t.diagnostic(n + " controller routes checked plus health");
  },
);
