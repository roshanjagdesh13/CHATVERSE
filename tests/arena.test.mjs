import test from "node:test";
import assert from "node:assert/strict";
import { Arena } from "../packages/backend/dist/modules/game/arena.js";
import { suggest } from "../packages/backend/dist/modules/ai/ai.service.js";
test("scene intent and pinning", () => {
  assert.equal(suggest(["That was a football match yesterday"]), undefined);
  assert.equal(suggest(["Let's not play football"]), undefined);
  assert.equal(suggest(["Want to go to the beach?", "Yes!"]), "BEACH");
  assert.equal(suggest(["Let’s play football"]), "FOOTBALL_STADIUM");
  const room = new Arena();
  room.change("BEACH", true);
  room.change("HOUSE", false);
  assert.equal(room.environment, "BEACH");
});
test("bounds, goals, commands and time", () => {
  const room = new Arena("FOOTBALL_STADIUM");
  const start = Date.now();
  room.join({ id: "a" });
  assert.throws(() => room.command("b", "jump"));
  assert.throws(() => room.command("a", "teleport"));
  room.command("a", "kick the ball to the right", start);
  for (let i = 0; i < 50; i++) room.step(start + i * 50);
  assert.deepEqual(room.score, [1, 0]);
  for (let i = 0; i < 100; i++) {
    room.command("a", "run left", start + i * 50);
    room.step(start + i * 50);
  }
  assert.equal(room.players.get("a").x, -9.45);
  assert.throws(() => room.command("a", "kick"));
  assert.throws(() => room.command("a", "restart"));
  room.command("a", "restart", room.end + 1);
  assert.deepEqual(room.score, [0, 0]);
});

test("durable room state restores positions without reviving disconnected players", () => {
  const room = new Arena();
  room.join({ id: "x", username: "first" });
  room.change("HOUSE", true);
  room.command("x", "open door");
  room.players.get("x").z = 3;
  const recovered = Arena.restore(
    "HOUSE",
    JSON.parse(JSON.stringify(room.checkpoint())),
  );
  assert.equal(recovered.players.size, 0);
  assert.ok(recovered.door && recovered.manual);
  recovered.join({ id: "x", username: "current" });
  assert.equal(recovered.players.get("x").z, 3);
  assert.equal(recovered.players.get("x").username, "current");
  assert.equal(Arena.restore("GARDEN", { version: 2 }).door, false);
});

test("world fixtures, seating, lights, car ownership and bounds", () => {
  const room = new Arena("HOUSE");
  room.join({ id: "x" });
  room.join({ id: "y" });
  const x = room.players.get("x");
  x.x = -7;
  x.z = 0.25;
  room.command("x", "up", 10);
  for (let i = 1; i < 7; i++) room.step(10 + i * 50);
  assert.ok(x.z > -0.2);
  room.command("x", "sit on the chair");
  assert.equal(x.z, -1);
  room.command("x", "stand");
  assert.equal(x.seated, false);
  room.command("x", "turn off the lamp");
  assert.equal(room.lit, false);
  room.change("CITY_STREET", true);
  x.x = 0;
  x.z = 1.5;
  room.command("x", "enter car");
  assert.throws(() => room.command("y", "enter car"));
  room.command("x", "right", 200);
  room.step(250);
  assert.ok(room.car.x > 0);
  room.command("x", "exit car");
  assert.equal(room.car.driver, "");
});

import { fixtures, overlaps } from "../packages/shared/dist/fixtures.js";
import { EnvironmentType } from "@prisma/client";
test("ten distinct unobstructed spawns and scene changes across catalog", () => {
  const room = new Arena();
  for (let n = 0; n < 10; n++) room.join({ id: String(n) });
  for (const scene of Object.values(EnvironmentType).filter(
    (s) => s !== "DEFAULT",
  )) {
    room.change(scene, true);
    const all = [...room.players.values()];
    for (const p of all) {
      assert.ok(!fixtures(scene).some((o) => overlaps(o, p.x, p.z)), scene);
      assert.ok(
        !all.some((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < 0.78),
      );
      if (scene === "CITY_STREET")
        assert.ok(Math.abs(p.x) >= 1.8 || Math.abs(p.z - 3) >= 1.1);
    }
  }
});
test("automatic seat routes avoid obstacles in every furnished scene", () => {
  for (const scene of Object.values(EnvironmentType)) {
    const objects = fixtures(scene);
    if (!objects.some((o) => o.kind === "seat")) continue;
    const room = new Arena(scene);
    room.join({ id: "x" });
    const p = room.players.get("x");
    room.command("x", "find seat");
    for (let t = 0; t < 130 && !p.seated; t++) {
      room.step();
      if (!p.seated)
        assert.ok(!objects.some((o) => overlaps(o, p.x, p.z)), scene);
    }
    assert.ok(p.seated, scene);
    room.command("x", "stand");
    assert.ok(!objects.some((o) => overlaps(o, p.x, p.z)), scene);
  }
});
test("driver disconnect releases shared vehicle", () => {
  const room = new Arena("CITY_STREET");
  room.join({ id: "x" });
  room.players.get("x").z = 1.5;
  room.command("x", "enter car");
  room.leave("x");
  assert.equal(room.car.driver, "");
});

test("localized requests, topic conflicts and quoted plans", () => {
  for (const [phrase, scene] of [
    ["Vamos a la playa", "BEACH"],
    ["Juguemos fútbol", "FOOTBALL_STADIUM"],
    ["چلو فٹ بال کھیلیں", "FOOTBALL_STADIUM"],
    ["Chalo ghar chalein", "HOUSE"],
    ["آؤ فلم دیکھیں", "CINEMA"],
    ["Let's play soccer in the stadium", "FOOTBALL_STADIUM"],
  ])
    assert.equal(suggest([phrase]), scene);
  for (const phrase of [
    "Let's go to the beach or cinema",
    'She said "let\'s play football"',
    "Let's discuss football",
    "Chalo kal football",
    "کل چلو ساحل",
    "Let's go to the cinema instead of school",
    "No vamos a la playa",
    "When do we go to school?",
  ])
    assert.equal(suggest([phrase]), undefined);
  assert.equal(suggest(["¿Vamos al cine?", "Sí!"]), "CINEMA");
  assert.equal(suggest(["کیا فٹ بال کھیلیں؟", "ہاں"]), "FOOTBALL_STADIUM");
});
