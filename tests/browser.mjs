import { TOTP } from "otpauth";
import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
mkdirSync("tmp", { recursive: true });
const file = resolve("tmp", randomUUID() + ".db");
const db = new DatabaseSync(file);
const migrations = "packages/backend/prisma/migrations";
for (const folder of readdirSync(migrations)
  .filter((f) => /^\d/.test(f))
  .sort())
  db.exec(readFileSync(migrations + "/" + folder + "/migration.sql", "utf8"));
const staffId = randomUUID(),
  staffPassword = randomUUID();
db.prepare(
  "INSERT INTO users (id,email,username,password,displayName,updatedAt) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)",
).run(
  staffId,
  "review@example.org",
  "reviewer",
  bcrypt.hashSync(staffPassword, 12),
  "Review team",
);
db.close();
const api = "http://127.0.0.1:3301/api/health",
  web = "http://127.0.0.1:3300";
const servers = [];
let browser;
const errors = [];
try {
  for (const url of [api, web])
    if (await fetch(url).catch(() => false))
      throw Error("Port occupied " + url);
  for (const args of [
    ["packages/backend/dist/main.js"],
    [
      "node_modules/next/dist/bin/next",
      "start",
      "packages/frontend",
      "-H",
      "127.0.0.1",
      "-p",
      "3300",
    ],
  ]) {
    servers.push(
      spawn(process.execPath, args, {
        windowsHide: true,
        stdio: ["ignore", "ignore", "inherit"],
        env: {
          ...process.env,
          CHATVERSE_REVIEWERS: staffId,
          CHATVERSE_MFA_KEY: randomBytes(32).toString("hex"),
          CHATVERSE_MESSAGE_KEY: (randomUUID() + randomUUID()).replaceAll(
            "-",
            "",
          ),
          NODE_ENV: args.length > 1 ? "production" : "test",
          DATABASE_URL: "file:" + file.replaceAll("\\", "/"),
          NEXT_TELEMETRY_DISABLED: "1",
        },
      }),
    );
  }
  for (const url of [api, web])
    for (let i = 0; i < 120; i++) {
      if (
        await fetch(url)
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await wait(250);
    }
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    args: [
      "--disable-extensions",
      "--disable-background-networking",
      "--renderer-process-limit=4",
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--enable-unsafe-swiftshader",
      "--use-angle=swiftshader",
    ],
  });
  async function scan(p, name) {
    const { violations } = await new AxeBuilder({ page: p })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    assert.equal(
      violations.length,
      0,
      JSON.stringify(violations.map((v) => v.id)),
    );
    console.log(
      name,
      "axe",
      violations.map((v) => [v.id, v.nodes.length, v.nodes[0].target]),
    );
    await p.screenshot({ path: "tmp/" + name + ".png" });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "horizontal overflow " + name,
    );
  }
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  async function signup(name, width) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (e) => {
      if (e.type() === "error") console.log(e.text().slice(0, 160));
    });
    await p.goto(web);
    if (width > 800) await scan(p, "home");
    await p.getByText("Create your account").click();
    await p.getByPlaceholder("your@email.com").fill(name + "@example.org");
    await p.getByPlaceholder("username").fill(name);
    await p.getByPlaceholder("Your Name").fill(name);
    await p.locator("input[type=password]").fill(randomUUID());
    if (width < 800) await scan(p, "registration");
    await p.getByRole("checkbox").check();
    await click(p, "Sign Up");
    await p.getByText("@" + name, { exact: true }).waitFor();
    return p;
  }
  const a = await signup("alice", 1366),
    b = await signup("bob", 390);
  await b.evaluate(() => (localStorage.lightWorld = "yes"));
  const focused = process.env.CHATVERSE_SAFETY_ONLY === "1";
  if (!focused) {
    const second = await a.context().newPage();
    let rotations = 0;
    a.context().on("request", (req) => {
      if (req.url().endsWith("/auth/refresh") && req.method() === "POST")
        rotations++;
    });
    for (let pass = 1; pass <= 3; pass++) {
      const cookies = await a.context().cookies();
      for (const name of ["cv2_access", "cv2_refresh"])
        assert.ok(
          cookies.some(
            (c) => c.name === name && c.httpOnly && c.sameSite === "Strict",
          ),
        );
      assert.ok(
        await a.evaluate(
          () =>
            !localStorage.accessToken &&
            !localStorage.refreshToken &&
            !document.cookie.includes("cv2_access"),
        ),
      );
      await a.context().clearCookies({ name: "cv2_access" });
      await Promise.all([a.reload(), second.goto(web + "/dashboard")]);
      for (const tab of [a, second])
        await tab.getByText("@alice", { exact: true }).waitFor();
      console.log("Refresh round", pass, "requests", rotations);
      assert.equal(rotations, pass);
    }
    await second.goto(web + "/security");
    await second.getByText("This session").waitFor();
    await scan(second, "security");
    await second.close();
    console.log("Coordinated renewal verified");
  } else await a.evaluate(() => (localStorage.textFirst = "yes"));
  await a.getByPlaceholder("Find people").fill("bob");
  await click(a, "Search");
  await click(a, "Add friend");
  await click(b, "Accept");
  await click(a, "Friends");
  await click(a, "Chat");
  await a.getByText("Live", { exact: true }).waitFor();
  if (!focused) {
    await b.getByText("Enter shared world").click();
    await b.getByText("Live", { exact: true }).waitFor();
    await a.getByLabel("Message", { exact: true }).fill("Let's play football");
    await click(a, "Send");
    await b.getByText("Let's play football", { exact: true }).first().waitFor();
    await b.waitForFunction(
      () => document.querySelector("select")?.value === "FOOTBALL_STADIUM",
    );
    await b.locator("canvas").waitFor();
    assert.equal(
      await b.locator("canvas").getAttribute("data-quality"),
      "light",
    );
    await a.locator("canvas").waitFor();
    await click(b, "down");
    await scan(a, "desktop");
    await scan(b, "mobile");
    await a.evaluate(() => {
      window.framesDrawn = 0;
      const ctx = document.querySelector("canvas").getContext("webgl2");
      if (ctx) {
        const draw = ctx.drawElementsInstanced.bind(ctx);
        ctx.drawElementsInstanced = (...args) => {
          window.framesDrawn++;
          draw(...args);
        };
      }
    });
    await wait(1800);
    const drawCount = await a.evaluate(() => window.framesDrawn);
    await wait(2500);
    console.log(
      "Idle instanced draw calls over 2.5 seconds",
      (await a.evaluate(() => window.framesDrawn)) - drawCount,
    );
    await click(a, "Join voice (0)");
    await a.getByText("End voice (1)").waitFor();
    await click(b, "Join voice (1)");
    await a.waitForFunction(
      () => document.querySelector("audio")?.currentTime > 0,
    );
    await b.waitForFunction(
      () => document.querySelector("audio")?.currentTime > 0,
    );
    await a.waitForFunction(() => document.querySelector("meter")?.value > 0);
    await click(a, "Mute");
    const hold = a.getByRole("button", { name: "Hold to talk" });
    await hold.focus();
    await a.keyboard.down("Space");
    assert.equal(await hold.getAttribute("aria-pressed"), "true");
    await a.keyboard.up("Space");
    assert.equal(await hold.getAttribute("aria-pressed"), "false");
    await a.waitForFunction(() => document.querySelector("meter")?.value === 0);
    await click(b, "Deafen");
    assert.ok(await b.locator("audio").evaluate((el) => el.muted));
    await click(b, "Listen");
    await click(a, "Unmute");
    const stream = await a.locator("audio").elementHandle();
    await click(a, "Leave world");
    await a.getByText("Enter world", { exact: true }).waitFor();
    await click(a, "Check world");
    await a.getByText(/FOOTBALL STADIUM · 1 in world/).waitFor();
    await b.getByLabel("Send a live cue").selectOption("Please type");
    await a.getByText("bob · Please type").waitFor();
    await click(a, "Enter world");
    await a.getByLabel("World", { exact: true }).waitFor();
    assert.ok(
      await stream.evaluate(
        (el) => el.isConnected && !el.paused && el.srcObject.active,
      ),
    );
    console.log("Voice track survived both mode transitions and live cue");
    await click(a, "End voice (2)");
    console.log("Bidirectional WebRTC synthetic audio passed");
    const input = b.getByLabel("Message", { exact: true });
    await input.fill("Nice match");
    await click(b, "Send");
    await a.locator(".tag").filter({ hasText: "Nice match" }).waitFor();
    await click(b, "Leave world");
    await click(b, "Enter world");
    await b.locator("canvas").waitFor();
    await b.locator(".tag").nth(1).waitFor();
    assert.ok(
      !(await b.locator(".tag").allTextContents()).some((s) =>
        s.includes("Nice match"),
      ),
    );
    await a
      .locator(".tag")
      .filter({ hasText: "Nice match" })
      .waitFor({ state: "hidden" });
    const bubble = b
      .locator("article.bubble")
      .filter({ hasText: "Nice match" });
    await bubble.getByRole("button", { name: "Edit" }).click();
    await input.fill("Great match");
    await click(b, "Send");
    await a
      .locator("article.bubble")
      .filter({ hasText: "Great match" })
      .waitFor();
    await b
      .locator("article.bubble")
      .filter({ hasText: "Great match" })
      .getByRole("button", { name: "👍" })
      .click();
    await a
      .locator("article.bubble")
      .filter({ hasText: "Great match" })
      .getByRole("button", { name: "👍1" })
      .waitFor();
    for (const peer of [a, b])
      assert.ok(
        !(await peer.locator(".tag").allTextContents()).some((s) =>
          /Nice match|Great match/.test(s),
        ),
      );
    console.log("Edit, reaction and stale speech checks passed");
    const choices = await a
      .getByLabel("World", { exact: true })
      .locator("option")
      .evaluateAll((os) => os.map((o) => o.value));
    assert.equal(choices.length, 15);
    for (const world of choices) {
      await a.getByLabel("World", { exact: true }).selectOption(world);
      for (const p of [a, b])
        await p.waitForFunction(
          (w) => document.querySelector("canvas")?.dataset.scene === w,
          world,
        );
      if (world === "HOUSE") {
        await click(a, "find seat");
        await a.getByRole("button", { name: "stand", exact: true }).waitFor();
        await click(a, "stand");
        await click(a, "toggle lamp");
        await b
          .getByRole("button", { name: "toggle lamp", pressed: false })
          .waitFor();
        await click(b, "open door");
        await a.getByRole("button", { name: "close door" }).waitFor();
        await a.screenshot({ path: "tmp/house.png" });
      }
    }
    console.log("All 15 scene meshes, lamp and door synchronized");
    await Promise.all([a.goto(web + "/dashboard"), b.goto(web + "/dashboard")]);
    const third = await signup("cora", 800);
    await a.getByPlaceholder("Find people").fill("cora");
    await click(a, "Search");
    await click(a, "Add friend");
    await click(third, "Accept");
    await click(a, "Friends");
    await a.getByRole("checkbox").nth(1).check();
    await a.getByRole("checkbox").first().check();
    await a.getByPlaceholder("Group name").fill("Weekend");
    await click(a, "Invite to group (2)");
    await a.getByText("Live", { exact: true }).waitFor();
    await click(a, "Leave world");
    await a.getByText("Live", { exact: true }).waitFor();
    await click(third, "Join group");
    await a.locator("nav strong").filter({ hasText: "cora" }).waitFor();
    await b.getByText("Weekend", { exact: true }).waitFor();
    await click(b, "Join group");
    await b.getByText("Group joined").waitFor();
    await b.getByRole("button", { name: /Inbox/ }).click();
    await click(b, "Mark all read");
    await b.getByText("Inbox marked as read").waitFor();
    await scan(b, "inbox");
    console.log("Group invite and inbox verified");
    await a.locator("nav strong").filter({ hasText: "bob" }).waitFor();
    await click(b, "Chats");
    for (const peer of [b, third]) {
      await peer.getByRole("link", { name: /Weekend/ }).click();
      await peer.getByText("Live", { exact: true }).waitFor();
      await click(peer, "Leave world");
      await peer.getByText("Live", { exact: true }).waitFor();
    }
    const peers = [a, b, third];
    for (const [i, peer] of peers.entries()) {
      await click(peer, "Join voice (" + i + ")");
      await peer.getByText("End voice (" + (i + 1) + ")").waitFor();
    }
    await Promise.all(
      peers.map((p) =>
        p.waitForFunction(() => {
          const streams = [...document.querySelectorAll("audio")];
          return (
            streams.length === 2 && streams.every((el) => el.currentTime > 0)
          );
        }),
      ),
    );
    await third.getByText("People and safety").click();
    third.once("dialog", (dialog) => dialog.accept());
    await click(third, "Leave group");
    await third.waitForURL("**/dashboard");
    await a.getByText("End voice (2)").waitFor();
    await a.waitForFunction(
      () =>
        document.querySelectorAll("audio").length === 1 &&
        !document.querySelector("nav strong")?.textContent.includes("cora"),
    );
    await click(a, "End voice (2)");
    await click(b, "End voice (1)");
    console.log(
      "Three-peer synthetic voice, group exit and live roster verified",
    );
    await b.goto(web + "/dashboard");
    await click(b, "Sign out");
    await b.waitForURL("**/login");
    assert.ok(
      !(await b.context().cookies()).some((c) => c.name.startsWith("cv2_")),
    );
    const roomUrl = a.url();
    await a.goto(web + "/security");
    await a.getByLabel(/Start chats without/).check();
    await a.goto(roomUrl);
    await a.getByText("Live", { exact: true }).waitFor();
    await a.getByText("Enter world", { exact: true }).waitFor();
    assert.equal(await a.locator("canvas").count(), 0);
    console.log("Text-first mode persisted without a canvas");
  }
  await a.setViewportSize({ width: 1536, height: 950 });
  await a.getByText("People and safety").click();
  await click(a, "Report");
  await a
    .getByRole("dialog")
    .getByRole("combobox", { name: /Reason/ })
    .selectOption("HARASSMENT");
  await a
    .getByRole("dialog")
    .getByRole("textbox")
    .fill("Fictional review test");
  const screen = async (p, name) => {
    if (process.env.CHATVERSE_SAFETY_CAPTURE !== "1") return;
    mkdirSync("PROJECT_SCREENSHOTS/SAFETY_REVIEW", { recursive: true });
    assert.equal(await p.locator("code").count(), 0);
    assert.ok(
      await p
        .locator("input[type=password]")
        .evaluateAll((xs) => xs.every((x) => !x.value)),
    );
    await p.screenshot({
      path: "PROJECT_SCREENSHOTS/SAFETY_REVIEW/ChatVerse_" + name + ".png",
      fullPage: true,
    });
  };
  await scan(a, "report");
  await screen(a, "Report_Consent");
  await click(a, "Submit report");
  await a.getByText(/Report submitted/).waitFor();
  console.log("Categorized report submitted");
  const mod = await (
    await browser.newContext({
      viewport: { width: 1536, height: 950 },
      deviceScaleFactor: 1.25,
    })
  ).newPage();
  mod.setDefaultTimeout(90000);
  mod.on("pageerror", (err) => errors.push(err.message));
  await mod.goto(web + "/login");
  await mod.getByPlaceholder("your@email.com").fill("review@example.org");
  await mod.locator("input[type=password]").fill(staffPassword);
  await click(mod, "Sign In");
  // This pre-migration reviewer has no age declaration yet.
  await mod.getByLabel("I confirm I am 18 or older").check();
  await click(mod, "Sign In");
  console.log("One-time migrated account declaration verified");
  await mod.getByText("@reviewer", { exact: true }).waitFor();
  await mod.goto(web + "/security");
  await mod.getByLabel("Current password").fill(staffPassword);
  await click(mod, "Set up authenticator");
  const seed = await mod.locator("code").innerText();
  await mod
    .getByLabel("Verification code")
    .fill(new TOTP({ secret: seed }).generate());
  await click(mod, "Verify and enable");
  await click(mod, "I saved it");
  await click(mod, "Review safety reports");
  await mod.getByText(/Fictional review test/).waitFor();
  await scan(mod, "staff");
  await screen(mod, "Safety_Queue");
  await mod.getByLabel("Decision", { exact: true }).selectOption("dismiss");
  await mod.getByLabel("Review rationale").fill("Fictional exercise dismissed");
  await click(mod, "Record decision");
  await mod.getByText("Review recorded.").waitFor();
  console.log("Staff factor enrollment, queue and review verified");
  assert.deepEqual(errors, []);
  console.log(
    focused
      ? "PASS: safety"
      : "PASS: three browser contexts, registration, friends, chat, scene and rejoin",
  );
} finally {
  await browser?.close();
  for (const s of servers)
    if (s.exitCode === null) {
      const done = new Promise((r) => s.once("exit", r));
      s.kill();
      await done;
    }
  unlinkSync(file);
}
