// Offline housekeeping of expired authentication material only.
// Explicit database path, dry run by default. No changes to reports, history or audit records.
import { DatabaseSync } from "node:sqlite";
import { existsSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
export function maintain(path, apply = false, now = Date.now()) {
  if (!path || !existsSync(path))
    throw Error("Supply an existing upgrade SQLite path");
  const db = new DatabaseSync(realpathSync(path), { readOnly: !apply });
  try {
    db.exec(apply ? "BEGIN IMMEDIATE" : "BEGIN");
    const plan = [
      ["expiredSessions", "user_sessions", "expiresAt <= ?", now],
      [
        "unconfirmedFactors",
        "Factor",
        "enabled=0 AND issued <= ?",
        now - 600000,
      ],
      [
        "expiredResets",
        "users",
        "resetPasswordExpires <= ?",
        now,
        "resetPasswordToken=NULL, resetPasswordExpires=NULL",
      ],
      [
        "expiredVerifications",
        "users",
        "verificationExpires <= ?",
        now,
        "verificationToken=NULL, verificationExpires=NULL",
      ],
    ];
    const result = { applied: apply };
    for (const [name, table, where, end, fields] of plan) {
      const condition =
        " WHERE " +
        where.replace(
          /(\w+) <=/,
          (_, key) =>
            "(CASE WHEN typeof(" +
            key +
            ")='text' THEN unixepoch(" +
            key +
            ")*1000 ELSE " +
            key +
            " END) <=",
        );
      result[name] = db
        .prepare("SELECT count(*) AS n FROM " + table + condition)
        .get(end).n;
      if (apply)
        db.prepare(
          (fields
            ? "UPDATE " + table + " SET " + fields
            : "DELETE FROM " + table) + condition,
        ).run(end);
    }
    db.exec("COMMIT");
    return result;
  } finally {
    db.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (
    process.argv.length > 4 ||
    (process.argv[3] && process.argv[3] !== "--apply")
  )
    throw Error("Expected a database path and optional --apply");
  console.log(maintain(process.argv[2], process.argv[3] === "--apply"));
}
