import { existsSync, openSync, closeSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
const file = "packages/backend/.env";
if (
  !existsSync(file) &&
  !process.argv.includes("--migrate-only") &&
  existsSync(
    resolve(
      "packages/backend/prisma",
      (process.env.DATABASE_URL || "file:./dev.db").slice(5).split("?")[0],
    ),
  )
) {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(
    resolve(
      "packages/backend/prisma",
      (process.env.DATABASE_URL || "file:./dev.db").slice(5).split("?")[0],
    ),
    { readOnly: true },
  );
  try {
    for (const table of ["VaultCheck", "Factor"]) {
      if (
        db
          .prepare(
            "select name from sqlite_master where type='table' and name=?",
          )
          .get(table) &&
        db.prepare("select 1 from " + table + " limit 1").get()
      )
        throw Error("Restore packages/backend/.env before continuing");
    }
  } finally {
    db.close();
  }
}
if (!process.argv.includes("--migrate-only") && !existsSync(file))
  writeFileSync(
    file,
    "CHATVERSE_MFA_KEY=" + randomBytes(32).toString("hex") + "\n",
    { flag: "wx", mode: 0o600 },
  );
const url =
  process.env.DATABASE_URL ||
  (existsSync(file) && parseEnv(readFileSync(file, "utf8")).DATABASE_URL) ||
  "file:./dev.db";
if (!url.startsWith("file:")) throw Error("SQLite DATABASE_URL required");
const path = resolve("packages/backend/prisma", url.slice(5).split("?")[0]);
closeSync(openSync(path, "a", 0o600));
const steps = process.argv.includes("--migrate-only")
  ? [["migrate", "deploy"]]
  : [["generate"], ["migrate", "deploy"]];
for (const args of steps) {
  const p = spawnSync(
    process.execPath,
    [
      "node_modules/prisma/build/index.js",
      ...args,
      "--schema",
      "packages/backend/prisma/schema.prisma",
    ],
    { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } },
  );
  if (p.status !== 0) process.exit(p.status || 1);
}
