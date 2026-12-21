import assert from "node:assert/strict";
import { spawnSync, fork } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
const temp = mkdtempSync(join(tmpdir(), "cv-restart-"));
const env = {
  ...process.env,
  DATABASE_URL: "file:" + join(temp, "acceptance.db").replaceAll("\\", "/"),
  MAIL_ENABLED: "false",
  TURN_URL: "",
  TURN_SECRET: "",
};
let service;
const run = (...args) =>
  assert.equal(
    spawnSync(process.execPath, args, {
      windowsHide: true,
      env,
      stdio: "inherit",
    }).status,
    0,
  );
async function start() {
  run("scripts/local.mjs", "--probe");
  service = fork("scripts/local.mjs", [], {
    env,
    windowsHide: true,
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  for (let i = 0; i < 200; i++) {
    assert.equal(service.exitCode, null);
    if (
      (await fetch("http://127.0.0.1:3300/login")
        .then((r) => r.ok)
        .catch(() => false)) &&
      (await fetch("http://127.0.0.1:3301/api/health")
        .then((r) => r.ok)
        .catch(() => false))
    )
      return;
    await wait(500);
  }
  throw Error("Application did not start");
}
async function stop() {
  if (service?.connected) {
    const exit = once(service, "exit");
    service.send("shutdown");
    assert.equal((await exit)[0], 0);
  }
}
async function api(path, user, data) {
  const response = await fetch("http://127.0.0.1:3301/api/" + path, {
    method: data ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + user?.accessToken,
    },
    body: JSON.stringify(data),
  });
  assert.ok(response.ok, path + " " + response.status);
  return response.json();
}
try {
  run("scripts/setup.mjs", "--migrate-only");
  await start();
  const password = randomUUID();
  const create = (username) =>
    api("auth/register", null, {
      username,
      displayName: username,
      email: username + "@example.org",
      password,
      adult: true,
    });
  const a = await create("river"),
    b = await create("ocean");
  const request = await api("friends/requests", a, { receiverId: b.user.id });
  await api("friends/requests/" + request.id + "/accept", b, {});
  const room = await api("messages/conversations", a, {
    type: "DIRECT",
    participantIds: [b.user.id],
  });
  const path = "messages/conversations/" + room.id + "/messages";
  const text = randomUUID();
  await api(path, a, { content: text });
  assert.equal((await api(path, b))[0].content, text);
  await stop();
  await start();
  const current = await api("auth/login", null, {
    email: "ocean@example.org",
    password,
  });
  assert.equal((await api(path, current))[0].content, text);
  const roo = await api("messages/roo", current, {
    action: "start",
    mode: "chat",
    level: "beginner",
  });
  const talk = "messages/conversations/" + roo.id + "/messages";
  await api(talk, current, { content: "Football tips" });
  assert.match((await api(talk, current)).at(-1).content, /blue/);
  console.log(
    "PASS launcher, registration, messaging, restart, login, persistent history and Roo",
  );
} finally {
  await stop();
  rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
}
