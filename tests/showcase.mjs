import { verifyRoo } from "./roo-browser.mjs";
import { chromium } from "playwright";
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
          HOST: "127.0.0.1",
          CORS_ORIGIN: web,
          MAIL_ENABLED: "false",
          TURN_URL: "",
          TURN_SECRET: "",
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
  const frames = new Set([
    "Welcome",
    "Main_Dashboard",
    "Avatar_and_Privacy",
    "Session_Security",
    "Group_Invitation",
    "Direct_Messages",
    "Garden_Greeting",
    "Live_Voice",
    "Voice_In_Text_Mode",
    "Chat_to_Football",
    "First_Goal",
    "Group_Management",
    "Cruise_Ship",
    "Arcade_Close_Up",
    "City_Drive",
    "Find_a_Seat",
    "Three_Friends_at_the_Beach",
    "Mobile_Dashboard",
    "Mobile_Shared_Garden",
    "Tablet_Beach",
    "Opponent_Search",
    "Roo_Conversation",
    "Mobile_Roo",
    "Roo_Practice",
    "Roo_Beacon_Dash",
    "Roo_At_Home",
    "Friends_Match",
  ]);
  const base = resolve("tmp", "captures");
  mkdirSync(base, { recursive: true });
  async function page(width = 1536, height = 864, deviceScaleFactor = 1.25) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor,
      locale: "en-US",
      hasTouch: width < 1200,
      isMobile: width < 800,
    });
    const p = await context.newPage();
    p.setDefaultTimeout(90000);
    p.on("pageerror", (e) => errors.push(e.message));
    return p;
  }
  const shot = async (p, folder, name, delay = 650) => {
    if (!frames.has(name)) return;
    const path = resolve(base, name + ".png");
    await p.mouse.move(2, 2);
    await p.evaluate(() => document.fonts.ready);
    await wait(delay);
    // Both players may see the pitch before the socket finishes joining.
    // Bound the wait and still reject an alert, overflow or filled password.
    await p.waitForFunction(
      () =>
        !document.body.innerText.includes("Opening your space") &&
        !document.body.innerText.includes("Reconnecting") &&
        !document.querySelector("[role=alert]"),
      undefined,
      { timeout: 10000 },
    );
    assert.ok(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth + 1 &&
          !document.querySelector("[role=alert]") &&
          !document.querySelector("input[type=password]")?.value &&
          !document.body.innerText.includes("Opening your space") &&
          !document.body.innerText.includes("Reconnecting"),
      ),
      "Unready frame " + name,
    );
    if (await p.locator(".stage").count()) {
      await p.locator("canvas[data-scene]").waitFor();
      await p.locator(".stage .tag").first().waitFor();
    }
    await p.screenshot({
      path,
      fullPage:
        name === "Opponent_Search" ||
        name === "Group_Invitation" ||
        folder === 3 ||
        folder === 2 ||
        name.includes("Dashboard"),
      timeout: 90000,
    });
    console.log("Captured", name);
  };
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  async function request(account, route, body, method = "POST") {
    const headers = { "Content-Type": "application/json" };
    if (account) headers.Authorization = "Bearer " + account.accessToken;
    const r = await fetch("http://127.0.0.1:3301/api/" + route, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw Error(route + " returned " + r.status);
    return r.json();
  }
  const password = randomUUID();
  async function seed(
    username,
    displayName,
    bio,
    clothingColor,
    hairStyle,
    skinTone,
    hairColor,
  ) {
    const email = username + "@example.org";
    const u = await request(null, "auth/register", {
      adult: true,
      username,
      email,
      password,
      displayName,
    });
    await request(u, "users/me/profile", { bio, displayName }, "PUT");
    await request(
      u,
      "users/me/avatar",
      { clothingColor, hairStyle, skinTone, hairColor },
      "PUT",
    );
    return { ...u, email, username };
  }
  const maya = await seed(
    "maya_demo",
    "Maya Chen",
    "Voxel builder and weekend striker.",
    "#8345ec",
    "long",
    "#f1b787",
    "#352038",
  );
  const kai = await seed(
    "kai_demo",
    "Kai Rivera",
    "Music, pickup games and good coffee.",
    "#ff6938",
    "cap",
    "#b36b47",
    "#282139",
  );
  const lina = await seed(
    "lina_demo",
    "Lina Park",
    "I collect movie nights and beach sunsets.",
    "#008a86",
    "short",
    "#ffcd99",
    "#512940",
  );
  const sami = await seed(
    "sami_demo",
    "Sami Noor",
    "Always up for a game.",
    "#2182ec",
    "short",
    "#c47f53",
    "#382624",
  );
  const make = async (u, others, name) =>
    request(u, "messages/conversations", {
      participantIds: others.map((p) => p.user.id),
      type: name ? "GROUP" : "DIRECT",
      name,
    });
  const accept = (u, room) =>
    request(u, "messages/conversations/" + room.id + "/accept", {});
  const say = (u, room, content) =>
    request(u, "messages/conversations/" + room.id + "/messages", {
      content,
      clientId: randomUUID(),
    });
  for (const friend of [kai, lina, sami]) {
    const req = await request(maya, "friends/requests", {
      receiverId: friend.user.id,
    });
    await request(friend, "friends/requests/" + req.id + "/accept", {});
  }
  const direct = await make(maya, [kai]);
  const group = await make(maya, [kai, lina], "Weekend Explorers");
  await accept(kai, group);
  await accept(lina, group);
  const club = await make(maya, [lina, sami], "Cinema Club");
  await accept(lina, club);
  await accept(sami, club);
  await say(lina, club, "I picked a space adventure for Friday.");
  await say(
    sami,
    await make(maya, [sami]),
    "Rematch tomorrow? First to three!",
  );
  await say(
    lina,
    await make(maya, [lina]),
    "Meet me by the palms after class.",
  );
  for (const [u, line] of [
    [maya, "Got time for a little exploring?"],
    [kai, "Always. Where do we start?"],
    [maya, "Meet me by the trees."],
  ])
    await say(u, direct, line);
  for (const [u, line] of [
    [maya, "Everyone here for the weekend tour?"],
    [lina, "Here! I brought the playlist."],
    [kai, "I vote for a match before sunset."],
    [maya, "Perfect. Pick a team!"],
  ])
    await say(u, group, line);
  await make(kai, [maya], "Sunday League");
  const login = async (p, u) => {
    await p.goto(web + "/login");
    await p.getByPlaceholder("your@email.com").fill(u.email);
    await p.locator("input[type=password]").fill(password);
    await click(p, "Sign In");
    await p.getByText("@" + u.username, { exact: true }).waitFor();
  };
  const scene = (p, id) =>
    p.locator('canvas[data-scene="' + id + '"]').waitFor();
  async function enter(p, room) {
    await p.goto(web + "/chat/" + room.id);
    await p.getByText("Live", { exact: true }).waitFor();
    await p.locator("canvas[data-scene]").waitFor();
  }
  async function send(p, line) {
    await p.getByLabel("Message", { exact: true }).fill(line);
    await click(p, "Send");
    await p.getByLabel("Message", { exact: true }).evaluate((el) => el.blur());
    if (!line.startsWith("/"))
      await p
        .locator(".log p")
        .getByText(line, { exact: true })
        .last()
        .waitFor();
  }
  const a = await page(),
    b = await page(920, 720, 1);
  const part = process.argv.includes("--roo")
    ? "roo"
    : process.env.CAPTURE_PART || "all";
  const capture = (key) => part === "all" || part.split(",").includes(key);
  if (capture("core")) {
    await a.goto(web);
    await shot(a, 2, "Welcome");
    await a.goto(web + "/register");
    await shot(a, 2, "Create_Account");
    await a.goto(web + "/login");
    await shot(a, 2, "Sign_In");
  }
  await login(b, kai);
  await login(a, maya);
  if (capture("core")) {
    await a.getByText("Sunday League", { exact: true }).waitFor();
    await shot(a, 4, "Group_Invitation");
    await click(a, "Join group");
    await a.getByText("Group joined").waitFor();
    await click(a, "Chats");
    await shot(a, 3, "Main_Dashboard");
    await click(a, "Profile");
    await a
      .locator("input[name=bio]")
      .fill("Voxel builder and weekend striker.");
    await a.locator("input[name=invites]").uncheck();
    await click(a, "Save profile");
    await a.getByText("Saved", { exact: true }).waitFor();
    await a.reload();
    await click(a, "Profile");
    assert.equal(await a.locator("input[name=invites]").isChecked(), false);
    await shot(a, 3, "Avatar_and_Privacy");
    await click(a, "Safety");
    await shot(a, 3, "Account_Safety");
    await click(a, "Friends");
    await a.getByRole("checkbox").nth(0).check();
    await a.getByRole("checkbox").nth(1).check();
    await a.getByPlaceholder("Group name").fill("After School Arcade");
    await shot(a, 4, "Choose_Group_Members");
    await a.getByRole("button", { name: /Inbox/ }).click();
    await shot(a, 3, "Persistent_Inbox");
    await click(a, "Chats");
    await a.getByPlaceholder("Find people").fill("kai_demo");
    await click(a, "Search");
    await a.getByRole("button", { name: /Kai Rivera/ }).click();
    await a.getByText(kai.user.displayName, { exact: true }).first().waitFor();
    await a.getByText("Music, pickup games and good coffee.").waitFor();
    await shot(a, 3, "Friend_Profile");
    await a.goto(web + "/security");
    await a.getByText("This session").waitFor();
    await shot(a, 3, "Session_Security");
    await a.goto(web + "/dashboard");
  }
  const orbit = async (p, dx, scroll) => {
    const box = await p.locator("canvas").boundingBox();
    const x = box.x + box.width * 0.48,
      y = box.y + box.height * 0.49;
    await p.mouse.move(x, y);
    if (dx) {
      await p.mouse.down();
      await p.mouse.move(x - dx, y, { steps: 4 });
      await p.mouse.up();
    }
    if (scroll) await p.mouse.wheel(0, scroll);
    await wait(700);
  };
  async function clearNotice(p) {
    const button = p.locator("[role=alert] button");
    await button.waitFor({ state: "hidden", timeout: 12000 });
  }
  async function together(room) {
    await enter(a, room);
    await enter(b, room);
    await a.locator(".tag").nth(1).waitFor();
    await clearNotice(a);
  }
  async function pick(name) {
    await a.getByLabel("World", { exact: true }).selectOption(name);
    await Promise.all([scene(a, name), scene(b, name)]);
    await wait(450);
  }
  if (capture("play")) {
    await together(direct);
    await send(b, "I see you! Love the purple shirt.");
    await a.locator("article.bubble").nth(3).waitFor();
    await a
      .locator("article.bubble")
      .last()
      .getByRole("button", { name: "❤️" })
      .click();
    await a
      .locator("article.bubble")
      .last()
      .getByRole("button", { pressed: true })
      .waitFor();
    await a.waitForFunction(() => {
      const [first, second] = Array.from(
        document.querySelectorAll(".tag"),
        (el) => el.getBoundingClientRect(),
      );
      return (
        first &&
        second &&
        (first.bottom <= second.top ||
          second.bottom <= first.top ||
          first.right <= second.left ||
          second.right <= first.left)
      );
    });
    await shot(a, 4, "Direct_Messages");
    await click(a, "Leave world");
    await a.getByText("Live", { exact: true }).waitFor();
    await a.locator("article.bubble").nth(3).waitFor();
    await shot(a, 4, "Conversation_Focus");
    await click(a, "Enter world");
    await a.locator(".tag").nth(1).waitFor();
    await clearNotice(b);
    assert.ok(
      !(await a.locator(".tag").allTextContents()).some((s) =>
        s.includes("purple shirt"),
      ),
    );
    await orbit(a, 22, -380);
    await click(a, "wave");
    await shot(a, 6, "Garden_Greeting", 220);
    await click(a, "Join voice (0)");
    await click(b, "Join voice (1)");
    for (const caller of [a, b])
      await caller.waitForFunction(
        () => document.querySelector("audio")?.currentTime > 0,
      );
    await a.waitForFunction(() => document.querySelector("meter")?.value > 0);
    await shot(a, 8, "Live_Voice");
    await click(a, "Mute");
    const button = a.getByRole("button", { name: "Hold to talk" });
    await button.focus();
    await a.keyboard.down("Space");
    await a.waitForFunction(() => document.querySelector("meter")?.value > 0);
    await shot(a, 8, "Keyboard_Hold_to_Talk", 100);
    await a.keyboard.up("Space");
    await a.waitForFunction(() => document.querySelector("meter")?.value === 0);
    const stream = await a.locator("audio").elementHandle();
    await click(a, "Leave world");
    await a.getByText("Enter world", { exact: true }).waitFor();
    await b.getByLabel("Send a live cue").selectOption("Please type");
    await a.getByText("kai_demo · Please type").waitFor();
    await shot(a, 10, "Voice_In_Text_Mode");
    await click(a, "Enter world");
    await a.getByLabel("World", { exact: true }).waitFor();
    assert.ok(
      await stream.evaluate(
        (el) => el.isConnected && !el.paused && el.srcObject.active,
      ),
    );
    console.log("Voice track survived both mode transitions and live cue");
    await click(a, "End voice (2)");
    await click(b, "End voice (1)");
    await send(a, "Let's play football");
    await Promise.all([
      scene(a, "FOOTBALL_STADIUM"),
      scene(b, "FOOTBALL_STADIUM"),
    ]);
    await orbit(a, -22, 880);
    await shot(a, 10, "Chat_to_Football", 5000);
    await send(b, "/run down");
    await wait(1000);
    await send(a, "/kick right");
    await b.locator(".overlay b").filter({ hasText: "1 : 0" }).waitFor();
    await a.locator(".overlay b").filter({ hasText: "1 : 0" }).waitFor();
    await shot(a, 7, "First_Goal", 70);
    await b.goto(web + "/dashboard");
    await a.reload();
    await a.locator(".overlay b").filter({ hasText: "1 : 0" }).waitFor();
    await enter(b, direct);
    await a.locator(".tag").nth(1).waitFor();
    await clearNotice(a);
    await a.getByText("People and safety").click();
    await a.setViewportSize({ width: 1536, height: 1080 });
    await shot(a, 10, "Recovered_Match_Timeline");
    await a.setViewportSize({ width: 1536, height: 864 });
    await together(group);
    await shot(a, 4, "Weekend_Group_Chat");
    await a.getByText("People and safety").click();
    await a.setViewportSize({ width: 1536, height: 990 });
    await shot(a, 4, "Group_Management");
    await a.setViewportSize({ width: 1536, height: 864 });
    await a.getByText("People and safety").click();
  }
  if (capture("worlds") || capture("drive") || capture("arcade")) {
    await together(group);
    await send(b, "/run right");
    await wait(750);
    await send(b, "/walk down");
    await wait(950);
    const worlds = await a
      .getByLabel("World", { exact: true })
      .locator("option")
      .evaluateAll((os) => os.map((o) => o.value));
    assert.equal(worlds.length, 15);
    let angle = 0,
      zoom = 18;
    const view = async (x, z) => {
      await orbit(a, x - angle, (z - zoom) * 100);
      angle = x;
      zoom = z;
    };
    const views = {
      AIRPLANE: [-25, 19],
      AIRPORT: [23, 19],
      BEACH: [-32, 20],
      CINEMA: [15, 16],
      CITY_STREET: [-37, 16],
      CRUISE_SHIP: [33, 19],
      FOOTBALL_STADIUM: [0, 22],
      GAMING_ARENA: [15, 16],
      GARDEN: [-18, 18],
      HOUSE: [25, 17],
      OFFICE: [-30, 19],
      RESTAURANT: [22, 17],
      SCHOOL: [22, 17],
      SHOPPING_MALL: [-24, 18],
      WATER_PARK: [22, 19],
    };
    const sceneNames = worlds.filter((x) => x !== "HOUSE").concat("HOUSE");
    for (const id of sceneNames) {
      if (
        process.env.FROM_CITY === "1" &&
        sceneNames.indexOf(id) < sceneNames.indexOf("CITY_STREET")
      )
        continue;
      if (
        !capture("worlds") &&
        !(capture("drive") && id === "CITY_STREET") &&
        !(capture("arcade") && id === "GAMING_ARENA")
      )
        continue;
      if (
        ![
          "BEACH",
          "CITY_STREET",
          "CRUISE_SHIP",
          "GAMING_ARENA",
          "HOUSE",
        ].includes(id)
      )
        continue;
      await pick(id);
      await view(...views[id]);
      await shot(
        a,
        5,
        id.toLowerCase().replace(/(^|_)[a-z]/g, (m) => m.toUpperCase()),
      );
      if (id === "GAMING_ARENA") {
        await view(53, 13);
        await click(a, "wave");
        await shot(a, 7, "Arcade_Close_Up", 200);
      }
      if (id === "BEACH") {
        await view(86, 15);
        await send(b, "/dance");
        await shot(a, 6, "Beach_Dance", 120);
      }
      if (id === "CITY_STREET") {
        const state = () =>
          request(maya, "game/state/" + group.id, undefined, "GET");
        const player = async () =>
          (await state()).players.find((p) => p.id === maya.user.id);
        await click(a, "right");
        await wait(900);
        for (let i = 0; i < 4; i++) {
          const me = await player();
          if (Math.hypot(me.x, me.z - 3) < 2) break;
          await click(a, "down");
          await wait(800);
        }
        const me = await player();
        console.log("Vehicle approach", me.x, me.z);
        assert.ok(Math.hypot(me.x, me.z - 3) < 2);
        await click(a, "enter car");
        await a.getByRole("button", { name: "exit car" }).waitFor();
        await view(58, 14);
        await click(a, "right");
        await wait(1000);
        await shot(a, 6, "City_Drive");
        await click(a, "left");
        await wait(800);
        await click(a, "exit car");
        await a.getByRole("button", { name: "enter car" }).waitFor();
        await wait(800);
        await click(a, "left");
        await wait(850);
      }
    }
    if (capture("worlds")) {
      await click(b, "open door");
      await a.getByRole("button", { name: "close door" }).waitFor();
      await click(a, "find seat");
      await a.getByRole("button", { name: "stand", exact: true }).waitFor();
      await view(-18, 15);
      await shot(a, 6, "Find_a_Seat");
      await click(b, "toggle lamp");
      await a
        .getByRole("button", { name: "toggle lamp", pressed: false })
        .waitFor();
      await view(-30, 19);
      await shot(a, 10, "Shared_Door_and_Lamp");
    }
  }
  if (capture("social") || capture("drive")) {
    await together(group);
    await pick("BEACH");
    const guest = await page(860, 680, 1);
    await login(guest, lina);
    await enter(guest, group);
    await a.locator(".tag").nth(2).waitFor();
    await clearNotice(a);
    await send(guest, "/run left");
    await wait(1000);
    await send(guest, "/walk down");
    await wait(900);
    await orbit(a, -20, -370);
    await send(b, "/dance");
    await click(a, "wave");
    await shot(a, 6, "Three_Friends_at_the_Beach", 150);
    await guest.context().close();
  }
  if (capture("mobileHome") && !capture("responsive")) {
    const mobile = await page(412, 915, 2.625);
    await login(mobile, maya);
    await shot(mobile, 9, "Mobile_Dashboard");
    await mobile.context().close();
  }
  if (capture("responsive")) {
    await a.goto(web + "/dashboard");
    if (!capture("play"))
      await say(kai, direct, "I see you! Love the purple shirt.");
    await enter(b, direct);
    await b.getByLabel("World", { exact: true }).selectOption("GARDEN");
    await scene(b, "GARDEN");
    const mobile = await page(412, 915, 2.625);
    await mobile.goto(web);
    await shot(mobile, 9, "Mobile_Welcome");
    await login(mobile, maya);
    await shot(mobile, 9, "Mobile_Dashboard");
    await enter(mobile, direct);
    await mobile.locator(".tag").nth(1).waitFor();
    await mobile.getByPlaceholder("Search messages").fill("purple");
    await click(mobile, "Search");
    await mobile.locator(".bubble").nth(1).waitFor({ state: "hidden" });
    await shot(mobile, 9, "Mobile_Shared_Garden");
    await mobile.getByPlaceholder("Search messages").fill("");
    await click(mobile, "Leave world");
    await mobile.locator("article.bubble").nth(3).waitFor();
    await shot(mobile, 9, "Mobile_Conversation");
    await mobile.context().close();
    const tablet = await page(1180, 900, 2);
    await login(tablet, maya);
    await enter(tablet, direct);
    await tablet.locator(".tag").nth(1).waitFor();
    await b.getByLabel("World", { exact: true }).selectOption("BEACH");
    await scene(tablet, "BEACH");
    await shot(tablet, 9, "Tablet_Beach", 1300);
    await tablet.context().close();
  }
  if (capture("roo"))
    await verifyRoo({ web, a, b, page, login, maya, click, shot, send, scene });
  assert.deepEqual(errors, []);
  console.log("Local capture complete", part);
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
