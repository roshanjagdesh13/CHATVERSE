import test from "node:test";
import { readable } from "../packages/backend/dist/modules/database/vault.js";
import { randomBytes } from "node:crypto";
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
  "private conversation through two real clients, third-party denial and session rotation",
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
    const port = 31000 + Math.floor(Math.random() * 5000),
      url = "http://127.0.0.1:" + port;
    const copy = file + ".recovery";
    process.env.CHATVERSE_MESSAGE_KEY = randomBytes(32).toString("hex");
    const launch = (database) =>
      spawn(process.execPath, ["packages/backend/dist/main.js"], {
        env: {
          ...process.env,
          NODE_ENV: "production",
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
      b = await signup("bob"),
      c = await signup("cora");
    const origin = "http://127.0.0.1:3300";
    const browserPost = (route, headers, body = {}) =>
      fetch(url + "/api/auth/" + route, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin,
          "X-Chatverse": "1",
          ...headers,
        },
        body: JSON.stringify(body),
      });
    const login = await browserPost(
      "login",
      {},
      { email: "bob@example.org", password },
    );
    assert.equal(login.status, 200);
    const response = await login.json();
    assert.ok(
      response.revision && !response.accessToken && !response.refreshToken,
    );
    const cookies = login.headers.getSetCookie();
    assert.equal(cookies.length, 2);
    assert.ok(cookies.every((c) => c.includes("Secure")));
    assert.ok(
      cookies.every(
        (c) => c.includes("HttpOnly") && c.includes("SameSite=Strict"),
      ),
    );
    const cookie = cookies.map((c) => c.split(";")[0]).join("; ");
    assert.equal(
      (
        await browserPost("refresh", {
          cookie,
          origin: "https://untrusted.invalid",
        })
      ).status,
      403,
    );
    assert.equal(
      (await browserPost("refresh", { cookie, "X-Chatverse": "" })).status,
      403,
    );
    assert.equal((await browserPost("logout", { cookie })).status, 200);
    assert.equal((await browserPost("refresh", { cookie })).status, 401);
    assert.equal((await api("users/me", b)).id, b.user.id);
    await api("users/me", null, undefined, 401);
    assert.equal((await api("users/search?q=BOB", a))[0].id, b.user.id);
    const request = await api("friends/requests", a, { receiverId: b.user.id });
    await api("friends/requests/" + request.id + "/accept", c, {}, 400);
    await api("friends/requests/" + request.id + "/accept", b, {});
    const create = () =>
      api("messages/conversations", a, {
        participantIds: [b.user.id],
        type: "DIRECT",
      });
    const { id } = await create();
    assert.equal((await create()).id, id);
    const path = "messages/conversations/" + id + "/messages";
    await api(path, c, undefined, 403);
    async function connect(u) {
      const socket = io(url, {
        auth: { token: u.accessToken },
        transports: ["websocket"],
        reconnection: false,
      });
      sockets.push(socket);
      return new Promise((res, rej) => {
        socket.on("connect", () => res(socket));
        socket.on("connect_error", rej);
      });
    }
    const [one, two, outsider] = await Promise.all([a, b, c].map(connect));
    const join = (s) =>
      s.timeout(6000).emitWithAck("conversation:join", { conversationId: id });
    assert.ok((await join(outsider)).error);
    assert.ok((await join(one)).ok);
    assert.ok((await join(two)).ok);
    const event = (socket, name, predicate = () => true) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("Missing " + name)), 5000);
        function cb(m) {
          if (predicate(m)) {
            clearTimeout(timer);
            socket.off(name, cb);
            resolve(m);
          }
        }
        socket.on(name, cb);
      });
    const light = event(two, "state", (state) => state.lit === false);
    await api("game/command", a, {
      worldInstanceId: id,
      text: "turn off lamp",
    });
    assert.equal((await light).lit, false);
    const delivery = event(two, "message:new"),
      scene = event(two, "state", (s) => s.environment === "FOOTBALL_STADIUM");
    const outbound = { content: "Let's play football", clientId: randomUUID() };
    const msg = await api(path, a, outbound);
    assert.equal((await api(path, a, outbound)).id, msg.id);
    const proof = {
      reportedContentType: "MESSAGE",
      reportedContentId: msg.id,
      reportedUserId: a.user.id,
      reason: "OTHER",
      excerpt: outbound.content,
    };
    await api("moderation/reports", c, proof, 400);
    await api(
      "moderation/reports",
      b,
      { ...proof, excerpt: "not what they wrote" },
      400,
    );
    const saved = await api("moderation/reports", b, proof);
    assert.equal(JSON.parse(saved.description).message, outbound.content);
    assert.equal((await api(path, b)).length, 1);
    await api(path, a, { ...outbound, content: "different" }, 400);
    assert.equal((await delivery).id, msg.id);
    assert.equal((await scene).players.length, 2);
    const movement = event(one, "state", (s) =>
      s.players.some((p) => p.id === b.user.id && p.z > 1),
    );
    two.emit("command", "run down");
    await movement;
    const goal = event(two, "state", (s) => s.score[0] === 1);
    one.emit("command", "kick right");
    await goal;
    for (const socket of [one, two])
      assert.ok(
        (await socket.timeout(6000).emitWithAck("conversation:leave", {})).ok,
      );
    const restored = event(two, "state", (s) => s.score[0] === 1);
    assert.ok((await join(two)).ok);
    assert.equal((await restored).goals.length, 1);
    assert.ok((await join(one)).ok);
    let received = 0,
      active = 0;
    const count = () => received++,
      countPeer = () => active++;
    one.on("state", count);
    two.on("state", countPeer);
    assert.ok(
      (
        await one.timeout(5000).emitWithAck("conversation:join", {
          conversationId: id,
          world: false,
        })
      ).ok,
    );
    received = 0;
    active = 0;
    assert.ok((await one.timeout(5000).emitWithAck("command", "kick")).error);
    assert.ok((await one.timeout(5000).emitWithAck("cue", "Ready")).ok);
    assert.ok((await one.timeout(5000).emitWithAck("cue", "Ready")).error);
    for (let i = 0; i < 5; i++) {
      two.emit("command", "left");
      await wait(150);
    }
    console.log("Snapshot counts", { received, active });
    assert.equal(received, 0);
    assert.ok(active >= 5);
    one.off("state", count);
    two.off("state", countPeer);
    assert.ok((await join(one)).ok);
    const reactionUpdate = new Promise((resolve) =>
      one.once("message:new", (_, updating) => resolve(updating)),
    );
    await api("messages/" + msg.id + "/reactions", b, { emoji: "👍" });
    assert.equal(await reactionUpdate, true);
    await api("messages/" + msg.id, a, { content: "great match" }, 200, "PUT");
    assert.equal((await api(path + "?q=great", b))[0].reactions.length, 1);
    await api("messages/" + msg.id, b, undefined, 404, "DELETE");
    await api("messages/" + msg.id, a, undefined, 200, "DELETE");
    assert.equal((await api(path, b)).length, 0);
    const concurrent = await api(path, b, { content: "Before deletion" });
    const route = "messages/" + concurrent.id;
    const writes = await Promise.allSettled([
      api(route, b, undefined, 200, "DELETE"),
      api(route, b, { content: "After edit" }, 200, "PUT"),
      api(route + "/reactions", a, { emoji: "👍" }),
    ]);
    assert.equal(writes[0].status, "fulfilled");
    for (const result of writes.slice(1))
      if (result.status === "rejected")
        assert.match(result.reason.message, /404/);
    assert.equal((await api(path, a)).length, 0);
    await api(route, b, { content: "No resurrection" }, 404, "PUT");
    await api(path, a, { type: "VIDEO", content: "unscanned" }, 400);
    await api(path, a, { content: "https://example.org" }, 403);
    const [warning] = await api("moderation/restrictions/me", a);
    await api(
      "moderation/appeals",
      b,
      { restrictionId: warning.id, reason: "test" },
      400,
    );
    const appeal = await api("moderation/appeals", a, {
      restrictionId: warning.id,
      reason: "test",
    });
    const report = await api("moderation/reports", b, {
      reportedUserId: a.user.id,
      reportedContentType: "USER",
      reason: "SPAM",
    });
    const review = (...args) =>
      runFile(process.execPath, ["scripts/review.mjs", ...args], {
        env: {
          ...process.env,
          DATABASE_URL: "file:" + file.replaceAll("\\", "/"),
          REVIEWER_ID: "test-reviewer",
        },
      });
    await review("appeal", appeal.id, "approve", "Test appeal");
    assert.equal((await api("moderation/restrictions/me", a)).length, 0);
    await review("report", report.id, "warn", "Test warning");
    assert.equal((await api("moderation/restrictions/me", a)).length, 1);
    const denied = await outsider.timeout(3000).emitWithAck("command", "kick");
    assert.ok(denied.error);
    const invite = await api("friends/requests", a, { receiverId: c.user.id });
    await api("friends/requests/" + invite.id + "/accept", c, {});
    await api("messages/conversations/" + id + "/leave", a, {}, 400);
    const temporary = await api("messages/conversations", a, {
      type: "GROUP",
      name: "Temporary",
      participantIds: [b.user.id],
    });
    const tempPath = "messages/conversations/" + temporary.id;
    const extra = await connect(a);
    assert.ok(
      (
        await extra
          .timeout(5000)
          .emitWithAck("conversation:join", { conversationId: temporary.id })
      ).ok,
    );
    const roster = event(extra, "roster");
    await api(tempPath + "/accept", b, {});
    await roster;
    const ended = event(extra, "membership:ended");
    await api(tempPath + "/leave", a, {});
    assert.equal(await ended, temporary.id);
    assert.equal((await api(tempPath, b)).members[0].role, "OWNER");
    await api(tempPath, a, undefined, 403);
    assert.ok(
      (
        await extra
          .timeout(5000)
          .emitWithAck("conversation:join", { conversationId: temporary.id })
      ).error,
    );
    const group = await api("messages/conversations", a, {
      participantIds: [b.user.id, c.user.id],
      name: "Team",
      type: "GROUP",
    });
    const thread = "messages/conversations/" + group.id;
    await api(thread, c, undefined, 403);
    const incoming = await api("messages/inbox", b);
    assert.equal(incoming.invites[0].conversationId, group.id);
    await api(thread + "/accept", a, {}, 400);
    await Promise.all([b, c].map((user) => api(thread + "/accept", user, {})));
    await api(thread + "/accept", b, {}, 400);
    assert.equal((await api(thread, c)).members.length, 3);
    await api(thread + "/messages", c, { content: "Ready?" });
    assert.equal((await api(thread + "/messages", b))[0].content, "Ready?");
    await api(thread + "/read", b, {});
    assert.equal(
      (await api(thread, b)).members.find((m) => m.userId === b.user.id)
        .unreadCount,
      0,
    );
    const groupWorld = await api("worlds/GARDEN/join", c, {
      conversationId: group.id,
    });
    await api("worlds/GARDEN/join", b, { conversationId: group.id });
    const groupInstance = "worlds/instances/" + groupWorld.id;
    assert.equal((await api(groupInstance, c)).participants.length, 2);
    const catalog = await api("worlds", c);
    assert.equal(catalog.length, 15);
    const inst = await api("worlds/GARDEN/join", a, { conversationId: id });
    await api("worlds/instances/" + inst.id, c, undefined, 404);
    await api("worlds/GARDEN/join", c, { conversationId: id }, 403);
    await api(
      "users/me/avatar",
      c,
      {
        hairStyle: "long",
        skinTone: "#c09667",
        clothingColor: "#ccbbff",
        hairColor: "#443322",
      },
      200,
      "PUT",
    );
    assert.equal(
      (await api("users/me", c)).avatarCustomization.hairStyle,
      "long",
    );
    const disconnected = event(outsider, "disconnect");
    await api("users/me/profile", c, { allowMessages: false }, 200, "PUT");
    await disconnected;
    assert.equal(outsider.connected, false);
    await api(thread + "/messages", b, { content: "Can you hear me?" }, 201);
    await api("users/me/profile", c, { allowMessages: true }, 200, "PUT");
    await api(
      "users/me/profile",
      a,
      { displayName: { set: "invalid" } },
      400,
      "PUT",
    );
    await api(
      "moderation/reports",
      a,
      {
        reportedUserId: c.user.id,
        reportedContentType: "BEHAVIOR",
        reportedContentId: id,
        reason: "OTHER",
      },
      400,
    );
    const key = randomUUID();
    const sends = await Promise.all(
      Array.from({ length: 6 }, () =>
        api(thread + "/messages", b, {
          clientId: key,
          content: "One delivery",
        }),
      ),
    );
    assert.equal(new Set(sends.map((m) => m.id)).size, 1);
    const idList = [];
    for (let i = 0; i < 12; i++)
      idList.push(
        (await api(thread + "/messages", b, { content: "batch " + i })).id,
      );
    const page = await api(thread + "/messages?limit=6", a);
    const prev = await api(
      thread + "/messages?limit=6&before=" + page[0].id,
      a,
    );
    assert.deepEqual(
      [...prev, ...page].map((m) => m.id),
      idList,
    );
    assert.equal(
      (await api("messages/inbox", a)).notifications.filter(
        (n) => n.title === "New message" && n.data.conversationId === group.id,
      ).length,
      15,
    );
    await api("messages/inbox/read", a, {});
    assert.ok(
      (await api("messages/inbox", a)).notifications.every((n) => n.isRead),
    );
    if (process.env.CHATVERSE_LOAD === "1") {
      const seed = new DatabaseSync(file);
      const stmt = seed.prepare(
        "INSERT INTO messages(id,conversationId,senderId,content,createdAt,updatedAt) VALUES (?,?,?,?,?,?)",
      );
      seed.exec("BEGIN");
      for (let i = 0; i < 10000; i++)
        stmt.run(
          randomUUID(),
          id,
          a.user.id,
          "History " + i,
          1700000000000 + i,
          1700000000000 + i,
        );
      seed.exec("COMMIT");
      const plan = seed
        .prepare(
          "EXPLAIN QUERY PLAN SELECT id FROM messages WHERE conversationId=? AND isDeleted=0 ORDER BY createdAt DESC,id DESC LIMIT 50",
        )
        .all(id);
      assert.ok(plan.some((row) => row.detail.includes("INDEX")));
      t.diagnostic(plan.map((row) => row.detail).join(", "));
      seed.close();
      const seen = new Set();
      let cursor = "";
      for (let page = 0; page < 10; page++) {
        const rows = await api(path + "?limit=100" + cursor, b);
        assert.equal(rows.length, 100);
        for (const row of rows) {
          assert.ok(!seen.has(row.id));
          seen.add(row.id);
        }
        cursor = "&before=" + rows[0].id;
      }
      t.diagnostic("1000 history items across 10 pages without duplicates");
    }
    const samples = [];
    for (let i = 0; i < 5; i++)
      await Promise.all(
        Array.from({ length: 10 }, async () => {
          const start = performance.now();
          await api(path, b);
          samples.push(performance.now() - start);
        }),
      );
    samples.sort((x, y) => x - y);
    t.diagnostic(
      "50 authenticated reads at concurrency 10, median " +
        samples[24].toFixed(1) +
        " ms, p95 " +
        samples[47].toFixed(1) +
        " ms",
    );

    await api(path, a, { content: "https://example.org" }, 403);
    await api(path, a, { content: "hello" }, 403);
    const simultaneous = await Promise.allSettled([
      api("friends/block", b, { userId: a.user.id }),
      api(path, b, { content: "race" }),
    ]);
    assert.equal(simultaneous[0].status, "fulfilled");
    if (simultaneous[1].status === "rejected")
      assert.match(simultaneous[1].reason.message, /403/);
    await api(thread, b, undefined, 403);
    await api(groupInstance, b, undefined, 403);
    assert.deepEqual(
      (await api(groupInstance, c)).participants.map((p) => p.userId),
      [c.user.id],
    );
    assert.equal(
      (await api("worlds/instances", c)).find((w) => w.id === groupWorld.id)
        .participants.length,
      1,
    );
    await api(thread + "/messages", c, { content: "Group still open" });
    assert.equal((await api(thread, c)).members.length, 2);
    await api(path, a, { content: "hello" }, 403);
    await api(path, b, undefined, 403);
    await api("auth/refresh", null, { refreshToken: c.refreshToken });
    await api("auth/refresh", null, { refreshToken: c.refreshToken }, 401);
    await api("users/me", c, undefined, 401);
    const live = await connect(
      await api("auth/login", null, { email: "cora@example.org", password }),
    );
    const joinGroup = (s) =>
      s
        .timeout(7000)
        .emitWithAck("conversation:join", { conversationId: group.id });
    assert.ok((await joinGroup(live)).ok);
    assert.ok((await live.timeout(7000).emitWithAck("scene", "HOUSE")).ok);
    await runFile(process.execPath, ["scripts/backup.mjs", file, copy]);
    const restore = new DatabaseSync(copy);
    const restoredRows = restore
      .prepare(
        "SELECT id,content,senderId,conversationId,sealed FROM messages WHERE conversationId=? AND isDeleted=0",
      )
      .all(group.id);
    assert.equal(
      restoredRows.filter((row) => row.content === "Group still open").length,
      0,
    );
    assert.equal(
      restoredRows.filter(
        (row) => row.sealed && readable(row).content === "Group still open",
      ).length,
      1,
    );
    restore.close();
    const local = new DatabaseSync(file);
    const token = randomUUID(),
      hash = createHash("sha256").update(token).digest("hex");
    local
      .prepare(
        "UPDATE users SET verificationToken=?,verificationExpires=0,resetPasswordToken=?,resetPasswordExpires=? WHERE id=?",
      )
      .run(hash, hash, Date.now() + 600000, c.user.id);
    await api("auth/verify-email", null, { token }, 400);
    local
      .prepare("UPDATE users SET verificationExpires=? WHERE id=?")
      .run(Date.now() + 600000, c.user.id);
    local.close();
    const uses = await Promise.all(
      [1, 2].map(() => browserPost("verify-email", {}, { token })),
    );
    assert.deepEqual(uses.map((r) => r.status).sort(), [200, 400]);
    await api("auth/verify-email", null, { token }, 400);
    const next = randomUUID();
    await api("auth/reset", null, { token, password: next });
    await api("auth/reset", null, { token, password: next }, 400);
    const signed = await api("auth/login", null, {
      email: "cora@example.org",
      password: next,
    });
    await api("auth/logout", signed, { refreshToken: signed.refreshToken });
    await api("users/me", signed, undefined, 401);
    const change = await api("auth/login", null, {
      email: "cora@example.org",
      password: next,
    });
    const other = await api("auth/login", null, {
      email: "cora@example.org",
      password: next,
    });
    await api("auth/change-password", change, {
      currentPassword: next,
      newPassword: randomUUID(),
    });
    await api("users/me", change, undefined, 401);
    await api("users/me", other, undefined, 401);
    const exit = new Promise((resolve) => server.once("exit", resolve));
    server.kill();
    await exit;
    server = launch(copy);
    await ready();
    const recovered = await api("auth/login", null, {
      email: "cora@example.org",
      password,
    });
    assert.equal((await api("users/me", recovered)).isOnline, false);
    const recoveredMessages = await api(thread + "/messages", recovered);
    assert.ok(recoveredMessages.some((m) => m.content === "Group still open"));
    const peer = await connect(recovered);
    const restoredState = event(
      peer,
      "state",
      (m) => m.environment === "HOUSE" && m.manual,
    );
    assert.ok((await joinGroup(peer)).ok);
    assert.equal((await restoredState).players.length, 1);
    t.diagnostic(
      "Fresh production-mode process restored a live backup, pinned house and group history without stale presence",
    );
  },
);
