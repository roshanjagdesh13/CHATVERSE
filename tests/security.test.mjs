import { TOTP } from "otpauth";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
// Allow socket heartbeats and HTTP keep-alive close events while the operator CLI is running.
const runFile = promisify(execFile);
import { readdirSync, existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, mkdirSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { io } from "socket.io-client";
test(
  "age gate, session control, encrypted TOTP, one-use recovery and review quorum",
  { timeout: 240000 },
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
    const port = 38000 + Math.floor(Math.random() * 5000),
      url = "http://127.0.0.1:" + port;
    const copy = file + ".recovery";
    const launch = (database) =>
      spawn(process.execPath, ["packages/backend/dist/main.js"], {
        env: {
          ...process.env,
          NODE_ENV: "production",
          CHATVERSE_MFA_KEY: "12".repeat(32),
          CHATVERSE_REVIEWERS: process.env.TEST_STAFF_IDS || "",
          JWT_SECRET: randomUUID() + randomUUID(),
          JWT_REFRESH_SECRET: randomUUID() + randomUUID(),
          MAIL_ENABLED: "false",
          TURN_URL: "",
          TURN_SECRET: "",
          CORS_ORIGIN: "http://127.0.0.1:3300",
          PORT: String(port),
          DATABASE_URL: "file:" + database.replaceAll("\\", "/"),
        },
        stdio: ["ignore", "ignore", "inherit"],
        windowsHide: true,
      });
    let server = launch(file);
    const sockets = [];
    t.after(async () => {
      sockets.forEach((s) => s.disconnect());
      if (server.exitCode === null) {
        const done = new Promise((r) => server.once("exit", r));
        server.kill();
        await done;
      }
      unlinkSync(file);
      if (existsSync(copy)) unlinkSync(copy);
    });
    async function ready() {
      for (let i = 0; i < 300; i++) {
        if (server.exitCode !== null) throw Error("API exited");
        if (
          await fetch(url + "/api/health")
            .then((r) => r.ok)
            .catch(() => false)
        )
          return;
        await wait(200);
      }
      throw Error("Server startup timeout");
    }
    await ready();
    async function api(
      path,
      user,
      body,
      status,
      method = body ? "POST" : "GET",
    ) {
      const r = await fetch(url + "/api/" + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + user?.accessToken,
        },
        body: JSON.stringify(body),
      }).catch((cause) => {
        throw new Error("Request failed at " + method + " " + path, { cause });
      });
      const x = await r.json();
      assert.ok(
        status ? r.status === status : r.ok,
        path + " " + r.status + " " + (x.message || ""),
      );
      return x;
    }
    const password = randomUUID(),
      signup = (username) =>
        api("auth/register", null, {
          adult: true,
          username,
          email: username + "@example.org",
          password,
          displayName: username,
        });

    const a = await signup("alice"),
      b = await signup("bobby"),
      c = await signup("cora"),
      d = await signup("danny");
    await api(
      "auth/register",
      null,
      {
        email: "kid@example.org",
        username: "kid",
        password,
        displayName: "Kid",
      },
      400,
    );
    const login = (user, code, status) =>
      api(
        "auth/login",
        null,
        { email: user.user.email, password, code },
        status,
      );
    const other = await login(a);
    const sessions = async (user) =>
      (await api("auth/sessions", user)).sessions;
    const list = await sessions(a);
    assert.equal(list.length, 2);
    assert.equal(JSON.stringify(list).includes("refreshToken"), false);
    const family = list.find((s) => !s.current).family;
    const secure = (user, action, args = {}, status) =>
      api("auth/security", user, { password, action, ...args }, status);
    await secure(b, "revoke", { family }, 400);
    await secure(a, "revoke", { family });
    await api("users/me", other, undefined, 401);
    await api("moderation/review", a, { command: "queue" }, 403);
    const { seed } = await secure(a, "begin");
    const code = new TOTP({ secret: seed }).generate();
    const { recovery } = await secure(a, "confirm", { code });
    const sql = new DatabaseSync(file);
    const row = sql.prepare("select * from Factor").get();
    assert.ok(
      !JSON.stringify(row).includes(seed) &&
        !JSON.stringify(row).includes(recovery),
    );
    sql.close();
    await login(a, code, 403);
    const fresh = await login(a, recovery);
    await login(a, recovery, 403);
    assert.equal((await api("auth/sessions", fresh)).recovery, false);
    const report = await api("moderation/reports", b, {
      reportedUserId: c.user.id,
      reportedContentType: "USER",
      reason: "HARASSMENT",
    });
    const stop = new Promise((r) => server.once("exit", r));
    server.kill();
    await stop;
    process.env.TEST_STAFF_IDS = a.user.id;
    server = launch(file);
    await ready();
    const admin = await login(
      a,
      new TOTP({ secret: seed }).generate({ timestamp: Date.now() + 30000 }),
    );
    const queue = await api("moderation/review", admin, { command: "queue" });
    assert.equal(queue.reports[0].id, report.id);
    assert.equal(queue.reports[0].reporterId, undefined);
    const decision = {
      command: "report",
      id: report.id,
      decision: "suspend",
      notes: "Verified test evidence",
    };
    assert.ok((await api("moderation/review", admin, decision)).pending);
    await api("moderation/review", admin, decision, 400);
    const cli = (...args) =>
      runFile(process.execPath, ["scripts/review.mjs", ...args], {
        env: {
          ...process.env,
          DATABASE_URL: "file:" + file.replaceAll("\\", "/"),
          REVIEWER_ID: d.user.id,
        },
      });
    await cli("report", report.id, "suspend", "Verified independently");
    const limited = await login(c);
    await api("friends", limited, undefined, 403);
    const [limit] = await api("moderation/restrictions/me", limited);
    const appeal = await api("moderation/appeals", limited, {
      restrictionId: limit.id,
      reason: "Please review",
    });
    assert.ok(appeal.id);
    await api(
      "moderation/review",
      admin,
      {
        command: "appeal",
        id: appeal.id,
        decision: "deny",
        notes: "Conflict test",
      },
      400,
    );
    const user = await signup("exporter");
    const data = await secure(user, "export");
    assert.equal(data.profile.username, "exporter");
    assert.equal(data.profile.password, undefined);
    await secure(user, "close", { confirmation: "oops" }, 400);
    await secure(user, "close", { confirmation: "DELETE" });
    await api("users/me", user, undefined, 401);
    await login(user, undefined, 401);
    const audit = new DatabaseSync(file);
    assert.throws(() => audit.exec("DELETE FROM ReviewLog"), /Immutable/);
    audit.close();
  },
);
