import { maintain } from "../scripts/retention.mjs";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
test("retention previews counts and removes only expired authentication data", () => {
  mkdirSync("tmp", { recursive: true });
  const file = "tmp/" + randomUUID() + ".db",
    db = new DatabaseSync(file);
  try {
    const migrations = "packages/backend/prisma/migrations";
    for (const dir of readdirSync(migrations)
      .filter((d) => /^\d/.test(d))
      .sort())
      db.exec(readFileSync(migrations + "/" + dir + "/migration.sql", "utf8"));
    const now = Date.now();
    for (const id of ["old", "active"]) {
      const past = id === "old";
      db.prepare(
        "INSERT INTO users(id,email,username,password,displayName,updatedAt,resetPasswordToken,resetPasswordExpires,verificationToken,verificationExpires) VALUES (?,?,?,?,?,CURRENT_TIMESTAMP,'digest',?,'digest',?)",
      ).run(
        id,
        id,
        id,
        "hash",
        id,
        now + (past ? -1 : 1000),
        now + (past ? -1 : 1000),
      );
      db.prepare(
        "INSERT INTO user_sessions(id,userId,refreshToken,family,expiresAt) VALUES(?,?,?,?,?)",
      ).run(id, id, id, id, now + (past ? -1 : 1000));
      db.prepare(
        "INSERT INTO Factor(userId,secret,enabled,issued) VALUES(?,?,?,?)",
      ).run(id, "opaque", Number(!past), now - 700000);
    }
    const preview = maintain(file, false, now);
    assert.deepEqual(preview, {
      applied: false,
      expiredSessions: 1,
      unconfirmedFactors: 1,
      expiredResets: 1,
      expiredVerifications: 1,
    });
    assert.deepEqual(maintain(file, true, now), { ...preview, applied: true });
    assert.equal(
      db.prepare("SELECT userId FROM Factor").get().userId,
      "active",
    );
    assert.equal(
      db.prepare("SELECT userId FROM user_sessions").get().userId,
      "active",
    );
    assert.equal(
      db
        .prepare("SELECT id FROM users WHERE resetPasswordToken IS NOT NULL")
        .get().id,
      "active",
    );
    assert.equal(maintain(file, false, now).expiredResets, 0);
  } finally {
    db.close();
    unlinkSync(file);
  }
});
