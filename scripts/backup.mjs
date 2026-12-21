import { DatabaseSync, backup } from "node:sqlite";
import { existsSync, openSync, closeSync } from "node:fs";
import { resolve } from "node:path";
const [, , source, dest] = process.argv;
if (!source || !dest || !existsSync(source))
  throw Error("Provide source database and new destination file");
const db = new DatabaseSync(resolve(source), { readOnly: true });
try {
  closeSync(openSync(dest, "wx", 0o600));
  await backup(db, resolve(dest));
  const copy = new DatabaseSync(resolve(dest), { readOnly: true });
  try {
    if (
      copy.prepare("pragma integrity_check").get().integrity_check !== "ok" ||
      copy.prepare("pragma foreign_key_check").all().length
    )
      throw Error("Invalid backup");
    console.log("Backup verified");
  } finally {
    copy.close();
  }
} finally {
  db.close();
}
