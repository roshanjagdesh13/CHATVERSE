import { chromium } from "playwright";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";
const web = "http://127.0.0.1:3300",
  url = "http://127.0.0.1:3301/api/";
const dir = mkdtempSync(join(tmpdir(), "cv-private-")),
  file = join(dir, "test.db");
const env = {
  ...process.env,
  DATABASE_URL: "file:" + file.replaceAll("\\", "/"),
  HOST: "127.0.0.1",
  PORT: "3301",
  CORS_ORIGIN: web,
  CHATVERSE_PUBLIC: "0",
  CHATVERSE_LOCAL_HTTP: "1",
  NODE_ENV: "production",
  MAIL_ENABLED: "false",
  NEXT_TELEMETRY_DISABLED: "1",
  TURN_URL: "",
  TURN_SECRET: "",
};
for (const k of [
  "CHATVERSE_MFA_KEY",
  "CHATVERSE_MESSAGE_KEY",
  "JWT_SECRET",
  "JWT_REFRESH_SECRET",
])
  env[k] = randomBytes(32).toString("hex");
let browser, apiServer, website;
const spawnNode = (args) =>
  spawn(process.execPath, args, {
    env,
    windowsHide: true,
    stdio: ["ignore", "ignore", "inherit"],
  });
const start = () => spawnNode(["packages/backend/dist/main.js"]);
async function stop(s) {
  if (s && s.exitCode === null) {
    const done = once(s, "exit");
    s.kill();
    await done;
  }
}
async function ready(s, path) {
  for (let i = 0; i < 180; i++) {
    assert.equal(s.exitCode, null);
    if (
      await fetch(path)
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await wait(300);
  }
  throw Error("Readiness timeout");
}
const password = randomUUID(),
  passphrase = randomUUID(),
  secret = "Secret-" + randomUUID();
async function api(path, user, body, status, method = body ? "POST" : "GET") {
  const response = await fetch(url + path, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + user?.accessToken,
    },
    body: JSON.stringify(body),
  });
  assert.ok(
    status ? response.status === status : response.ok,
    path + " " + response.status,
  );
  return response.json();
}
const errors = [];
async function login(name) {
  const context = await browser.newContext({
    viewport: { width: name === "birch" ? 390 : 1200, height: 900 },
  });
  const p = await context.newPage();
  p.setDefaultTimeout(90000);
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("request", (r) => {
    const body = r.url() + " " + (r.postData() || "");
    if (body.includes(passphrase) || body.includes(secret))
      errors.push("Private text in network request");
  });
  await p.goto(web + "/login");
  await p.evaluate(() => {
    localStorage.textFirst = "yes";
    localStorage.lightWorld = "yes";
  });
  await p.locator("input[type=email]").fill(name + "@example.org");
  await p.locator("input[type=password]").fill(password);
  await p.getByRole("button", { name: "Sign In" }).click();
  await p.waitForURL("**/dashboard");
  return p;
}
const open = async (p, id) => {
  await p.goto(web + "/chat/" + id + "?enter=chat");
  await p.locator(".privacy-toggle").waitFor();
};
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const dialog = (p) => p.getByRole("dialog", { name: "Chat encryption" });
async function setup(p, create, agree = true, restore) {
  await p.locator(".privacy-toggle").click();
  if (restore)
    await dialog(p).locator("input[type=file]").setInputFiles(restore);
  await p.getByLabel("Encryption passphrase").fill(passphrase);
  await click(p, create ? "Create private key" : "Unlock messages");
  await Promise.race([
    dialog(p).getByText("Save protected key").waitFor(),
    dialog(p)
      .getByRole("status")
      .filter({ hasText: /Could not|invalid|unavailable/i })
      .waitFor()
      .then(() => {
        throw Error("Encryption setup failed");
      }),
  ]);
  if (agree) await click(p, "Agree to encrypt this chat");
  await click(dialog(p), "Close");
}
async function verify(p) {
  await p
    .locator(".privacy-toggle")
    .filter({ hasText: "Verify identities" })
    .click();
  const code = await dialog(p).locator("code").innerText();
  await click(p, "All participants match");
  return code;
}
async function send(p, value) {
  await p.getByLabel("Message", { exact: true }).fill(value);
  await click(p, "Send");
}

const visible = (p, value) =>
  p.locator("article p").filter({ hasText: value }).first().waitFor();
try {
  for (const u of [web, url + "health"])
    if (await fetch(u).catch(() => false))
      throw Error("Stop existing services before testing");
  const db = new DatabaseSync(file);
  for (const folder of readdirSync("packages/backend/prisma/migrations")
    .filter((f) => /^\d/.test(f))
    .sort())
    db.exec(
      readFileSync(
        "packages/backend/prisma/migrations/" + folder + "/migration.sql",
        "utf8",
      ),
    );
  db.close();
  apiServer = start();
  website = spawnNode([
    "node_modules/next/dist/bin/next",
    "start",
    "packages/frontend",
    "-H",
    "127.0.0.1",
    "-p",
    "3300",
  ]);
  await Promise.all([ready(apiServer, url + "health"), ready(website, web)]);
  const [a, b, c] = await Promise.all(
    ["ash", "birch", "cedar"].map((username) =>
      api("auth/register", null, {
        adult: true,
        username,
        email: username + "@example.org",
        password,
        displayName: username,
      }),
    ),
  );
  for (const friend of [b, c]) {
    const req = await api("friends/requests", a, {
      receiverId: friend.user.id,
    });
    await api("friends/requests/" + req.id + "/accept", friend, {});
  }
  const base = "messages/conversations/";
  const direct = await api("messages/conversations", a, {
    type: "DIRECT",
    participantIds: [b.user.id],
  });
  const path = base + direct.id + "/messages";
  await api(path, a, { content: "Before privacy" });
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    args: [
      "--disable-extensions",
      "--disable-background-networking",
      "--disable-gpu",
      "--renderer-process-limit=2",
      "--disable-component-update",
      "--disable-background-timer-throttling",
    ],
  });
  const pa = await login("ash"),
    pb = await login("birch");
  console.log("Direct accounts signed in");
  await Promise.all([open(pa, direct.id), open(pb, direct.id)]);
  console.log("Joined room");
  await setup(pa, true);
  console.log("First key ready");
  await setup(pb, true);
  console.log("Second key ready");
  assert.equal(await verify(pa), await verify(pb));
  await visible(pb, "Before privacy");
  await send(pa, secret);
  await visible(pb, secret);
  const records = await api(path, b);
  const packet = records.at(-1);
  assert.ok(
    packet.endToEnd &&
      packet.content.startsWith("cv1:") &&
      !JSON.stringify(records).includes(secret),
  );
  await api(path, c, undefined, 403);
  await api(path, b, { content: "plain", clientId: randomUUID() }, 400);
  await api(base + direct.id + "/encryption", b, { enable: false }, 400);
  await api("messages/identity", b, { chatKey: "substitute" }, 400);
  await pa
    .locator("article")
    .filter({ hasText: secret })
    .getByText("Edit", { exact: true })
    .click();
  await send(pa, secret + "-edited");
  await visible(pb, secret + "-edited");
  const search = pb.getByLabel("Search messages");
  await search.fill(secret);
  await search.press("Enter");
  await visible(pb, secret + "-edited");
  await pa.locator(".privacy-toggle").click();
  const downloaded = pa.waitForEvent("download");
  await click(pa, "Save protected key");
  const backup = join(dir, "recovery.cvkey");
  await (await downloaded).saveAs(backup);
  await pa.context().close();
  console.log(
    "Direct encryption, edit, local search, consent, downgrade and guest checks passed",
  );
  await pb.locator(".privacy-toggle").click();
  const birchDownload = pb.waitForEvent("download");
  await click(pb, "Save protected key");
  await (await birchDownload).saveAs(join(dir, "birch.cvkey"));
  await pb.context().close();

  await stop(apiServer);
  apiServer = start();
  await ready(apiServer, url + "health");
  const ra = await login("ash"),
    rb = await login("birch"),
    rc = await login("cedar");
  await open(ra, direct.id);
  await visible(ra, "Unlock to read");
  await setup(ra, false, false, backup);
  await visible(ra, secret + "-edited");
  await ra.route(/\/messages(?:\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    for (const m of data)
      if (m.endToEnd) m.content = m.content.slice(0, -12) + "AAAAAAAAAAAA";
    await route.fulfill({ response, json: data });
  });
  await ra.getByLabel("Search messages").fill("test");
  await ra.getByLabel("Search messages").fill("");
  await visible(ra, "Cannot verify or decrypt");
  await ra.unrouteAll();
  console.log("Restart, new-device recovery and tamper rejection passed");
  const group = await api("messages/conversations", a, {
    type: "GROUP",
    name: "Team",
    participantIds: [b.user.id, c.user.id],
  });
  const g = base + group.id;
  for (const member of [b, c]) await api(g + "/accept", member, {});
  const members = [ra, rb, rc];
  await Promise.all(members.map((p) => open(p, group.id)));
  await setup(ra, false);
  // Reuse the original protected device identity for Birch through a new browser context.
  await setup(rb, false, true, join(dir, "birch.cvkey"));
  await setup(rc, true);
  const numbers = await Promise.all(members.map(verify));
  assert.equal(new Set(numbers).size, 1);
  await send(ra, secret + "-group");
  await Promise.all(members.map((p) => visible(p, secret + "-group")));
  const prior = (await api(g + "/messages", b)).at(-1);
  await api(g + "/leave", c, {});
  await api(g + "/messages", c, undefined, 403);
  await api(
    g + "/messages",
    a,
    { content: prior.content, clientId: randomUUID() },
    400,
  );
  const changed = await verify(ra);
  assert.notEqual(changed, numbers[0]);
  assert.equal(changed, await verify(rb));
  await send(ra, secret + "-after");
  await visible(rb, secret + "-after");
  assert.deepEqual(errors, []);
  console.log(
    "Three-person encryption, changed safety number, stale roster rejection and remaining-member delivery passed",
  );
} finally {
  await browser?.close();
  await stop(apiServer);
  await stop(website);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
