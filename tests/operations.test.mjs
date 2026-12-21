import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { spawn, execFileSync } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";
import { once } from "node:events";
import { io } from "socket.io-client";
import { PrismaClient } from "@prisma/client";
import ops from "../packages/backend/dist/modules/operations.js";
import vault from "../packages/backend/dist/modules/database/vault.js";
import roo from "../packages/backend/dist/modules/roo/dialogue.js";
const key = () => randomBytes(32).toString("hex");
const profile = {
  ...process.env,
  NODE_ENV: "production",
  HOST: "127.0.0.1",
  CORS_ORIGIN: "https://chat.example.org",
  CHATVERSE_PUBLIC: "1",
  CHATVERSE_REVIEWERS: [randomUUID(), randomUUID(), randomUUID()].join(","),
  CHATVERSE_SUPPORT: "staff@example.org",
  MAIL_ENABLED: "true",
  BREVO_API_KEY: "",
  SMTP_HOST: "mail.invalid",
  SMTP_USER: "test",
  SMTP_PASS: key(),
  SMTP_PORT: "587",
  EMAIL_FROM: "test@example.org",
  TURN_URL: "turns:relay.example.org:5349",
  ...Object.fromEntries(
    [
      "JWT_SECRET",
      "JWT_REFRESH_SECRET",
      "TURN_SECRET",
      "CHATVERSE_MFA_KEY",
      "CHATVERSE_MESSAGE_KEY",
      "CHATVERSE_METRICS_TOKEN",
      "CHATVERSE_BACKUP_KEY",
    ].map((k) => [k, key()]),
  ),
};
const cli = (env, name, ...args) =>
  execFileSync(process.execPath, ["scripts/" + name + ".mjs", ...args], {
    env,
    windowsHide: true,
    stdio: "pipe",
    timeout: 30000,
  });
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "cv-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}
test("Public startup rejects incomplete deployments and limits expire", () => {
  cli(profile, "preflight");
  cli(
    { ...profile, SMTP_HOST: "", SMTP_PASS: "", BREVO_API_KEY: key() },
    "preflight",
  );
  for (const field of [
    "CHATVERSE_MFA_KEY",
    "CHATVERSE_REVIEWERS",
    "SMTP_PASS",
    "TURN_URL",
    "CHATVERSE_SUPPORT",
    "CHATVERSE_METRICS_TOKEN",
  ])
    assert.throws(() => ops.validateDeployment({ ...profile, [field]: "" }));
  assert.throws(() =>
    ops.validateDeployment({
      ...profile,
      JWT_SECRET: profile.JWT_REFRESH_SECRET,
    }),
  );
  assert.throws(() => ops.validateDeployment({ HOST: "0.0.0.0" }));
  const w = new ops.WindowLimit(1);
  assert.equal(w.take("a", 1, 2000, 0), 0);
  assert.equal(w.take("a", 1, 2000, 500), 2);
  assert.equal(w.take("b", 1, 2000, 900), 2);
  assert.equal(w.take("b", 1, 2000, 2000), 0);
});
test("Sealed records reject substitution, bit changes and wrong keys", () => {
  process.env.CHATVERSE_MESSAGE_KEY = key();
  const row = vault.message("room", "author", "🔒سلام");
  assert.equal(vault.readable(row).content, "🔒سلام");
  assert.throws(
    () =>
      vault.readable({ ...row, content: Buffer.alloc(24).toString("base64") }),
    /Invalid protected record/,
  );
  for (const field of ["conversationId", "senderId", "id", "content"])
    assert.throws(() => vault.readable({ ...row, [field]: randomUUID() }));
  process.env.CHATVERSE_MESSAGE_KEY = key();
  assert.throws(() => vault.readable(row));
});
test("Roo keeps puzzle context and offers solo practice", () => {
  const history = [{ senderId: roo.ROO, content: "Try this one ◇ 14 + 9" }];
  assert.match(roo.reply("hint", history), /14 \+ 9/);
  assert.match(roo.reply("respuesta", history), /= 23/);
  assert.match(roo.reply("no friends", []), /Beginner/);
  assert.match(roo.reply("مشق", []), /حرکت/);
});
test("Recovery round trip never overwrites a target or publishes unauthenticated data", (t) => {
  const dir = temp(t),
    src = join(dir, "test.db"),
    arc = src + ".cv",
    dest = src + ".new";
  const db = new DatabaseSync(src);
  db.exec(
    "create table sample(name text);insert into sample values('example-content')",
  );
  db.close();
  cli(profile, "recovery", "save", src, arc);
  const data = readFileSync(arc);
  assert.ok(!data.includes("example-content"));
  assert.throws(() => cli(profile, "recovery", "save", src, arc));
  assert.throws(() =>
    cli(
      { ...profile, CHATVERSE_BACKUP_KEY: key() },
      "recovery",
      "restore",
      arc,
      dest,
    ),
  );
  assert.ok(!existsSync(dest));
  cli(profile, "recovery", "restore", arc, dest);
  const restored = new DatabaseSync(dest, { readOnly: true });
  assert.equal(
    restored.prepare("select name from sample").get().name,
    "example-content",
  );
  restored.close();
  assert.throws(() => cli(profile, "recovery", "restore", arc, dest));
  data[52] ^= 1;
  writeFileSync(arc, data);
  assert.throws(() => cli(profile, "recovery", "restore", arc, dest + "2"));
  assert.ok(!existsSync(dest + "2"));
});
test(
  "Public HTTP and socket gates, reviewer expiration, revocation, metrics and legacy migration",
  { timeout: 120000 },
  async (t) => {
    const file = join(temp(t), "test.db");
    const sql = new DatabaseSync(file);
    const migrations = "packages/backend/prisma/migrations";
    for (const dir of readdirSync(migrations)
      .filter((x) => /^\d/.test(x))
      .sort())
      sql.exec(readFileSync(join(migrations, dir, "migration.sql"), "utf8"));
    sql.close();
    const env = {
      ...profile,
      PORT: String(48000 + Math.floor(Math.random() * 1500)),
      DATABASE_URL: "file:" + file.replaceAll("\\", "/"),
      CHATVERSE_OPERATOR: "test-operator",
    };
    const url = "http://127.0.0.1:" + env.PORT;
    const db = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
    const server = spawn(process.execPath, ["packages/backend/dist/main.js"], {
      env,
      stdio: ["ignore", "ignore", "inherit"],
      windowsHide: true,
    });
    let socket;
    try {
      for (let i = 0; i < 150; i++) {
        if (
          await fetch(url + "/api/health")
            .then((r) => r.ok)
            .catch(() => false)
        )
          break;
        await pause(200);
      }
      const metrics = url + "/internal/metrics";
      assert.equal((await fetch(metrics)).status, 404);
      const result = await fetch(metrics, {
        headers: { authorization: "Bearer " + env.CHATVERSE_METRICS_TOKEN },
      });
      assert.match(await result.text(), /chatverse_requests \d+/);
      const r = await fetch(url + "/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "tester@example.org",
          username: "tester",
          displayName: "Tester",
          password: randomUUID(),
          adult: true,
        }),
      });
      assert.ok(r.ok);
      const { accessToken } = await r.json();
      const target = (
        await db.user.findUniqueOrThrow({ where: { username: "tester" } })
      ).id;
      const get = (path) =>
        fetch(url + "/api/" + path, {
          headers: { authorization: "Bearer " + accessToken },
        });
      const state = async () =>
        (await (await get("auth/sessions")).json()).access;
      assert.equal(await state(), "email");
      assert.equal((await get("messages/conversations")).status, 403);
      const connect = () =>
        io(url, {
          auth: { token: accessToken },
          transports: ["websocket"],
          reconnection: false,
        });
      socket = connect();
      await once(socket, "connect_error");
      socket.disconnect();
      assert.throws(() => cli(env, "eligibility", target, "approve", "7"));
      await db.user.update({
        where: { id: target },
        data: { isVerified: true },
      });
      assert.equal(await state(), "review");
      cli(env, "eligibility", target, "approve", "7");
      assert.equal(await state(), "active");
      assert.equal((await get("messages/conversations")).status, 200);
      socket = connect();
      await once(socket, "connect");
      socket.disconnect();
      const searchRoom = await db.conversation.create({
        data: { type: "DIRECT", members: { create: { userId: target } } },
      });
      process.env.CHATVERSE_MESSAGE_KEY = env.CHATVERSE_MESSAGE_KEY;
      const data = Array.from({ length: 504 }, (_, i) => ({
        ...vault.message(searchRoom.id, target, i < 3 ? "needle" : "other"),
        createdAt: new Date(1700000000000 + i),
      }));
      for (let i = 0; i < data.length; i += 50)
        await db.message.createMany({ data: data.slice(i, i + 50) });
      const path =
        "messages/conversations/" +
        searchRoom.id +
        "/messages?q=needle&limit=2";
      let page = await get(path);
      assert.deepEqual(await page.json(), []);
      const cursor = () => page.headers.get("x-search-before");
      assert.equal(cursor(), data[4].id);
      page = await get(path + "&before=" + cursor());
      assert.deepEqual(
        (await page.json()).map((m) => m.id),
        [data[1].id, data[2].id],
      );
      page = await get(path + "&before=" + cursor());
      assert.deepEqual(
        (await page.json()).map((m) => m.id),
        [data[0].id],
      );
      assert.equal(cursor(), null);
      const users = Array.from({ length: 12 }, () => connect());
      try {
        await Promise.all(users.map((s) => once(s, "connect")));
        const times = [];
        for (let i = 0; i < 4; i++)
          await Promise.all(
            users.map(async () => {
              const start = performance.now();
              const r = await get(
                "messages/conversations/" +
                  searchRoom.id +
                  "/messages?limit=50",
              );
              assert.equal((await r.json()).length, 50);
              times.push(performance.now() - start);
            }),
          );
        t.diagnostic(
          "12 simultaneous sockets on one test account, 48 encrypted reads p95 " +
            times.sort((a, b) => a - b)[45].toFixed(1) +
            " ms",
        );
      } finally {
        users.forEach((s) => s.disconnect());
      }
      await db.user.update({
        where: { id: target },
        data: { adultReviewedUntil: new Date(0) },
      });
      assert.equal(await state(), "review");
      cli(env, "eligibility", target, "revoke");
      assert.equal((await get("auth/sessions")).status, 401);
      assert.equal(await db.reviewLog.count({ where: { target } }), 2);
      const room = await db.conversation.create({ data: { type: "DIRECT" } });
      const row = await db.message.create({
        data: {
          conversationId: room.id,
          senderId: target,
          content: "old content",
        },
      });
      cli(env, "seal-history");
      cli(env, "seal-history");
      process.env.CHATVERSE_MESSAGE_KEY = env.CHATVERSE_MESSAGE_KEY;
      const saved = await db.message.findUniqueOrThrow({
        where: { id: row.id },
      });
      assert.ok(saved.sealed);
      assert.equal(saved.updatedAt.getTime(), row.updatedAt.getTime());
      assert.equal(vault.readable(saved).content, row.content);
      assert.throws(() =>
        cli({ ...env, CHATVERSE_MESSAGE_KEY: key() }, "seal-history"),
      );
    } finally {
      socket?.disconnect();
      if (server.exitCode === null) {
        const done = once(server, "exit");
        server.kill();
        await done;
      }
      await db.$disconnect();
    }
  },
);
