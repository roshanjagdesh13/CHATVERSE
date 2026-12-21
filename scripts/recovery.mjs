import { DatabaseSync, backup } from "node:sqlite";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { pipeline } from "node:stream/promises";
import {
  mkdtempSync,
  rmSync,
  createReadStream,
  createWriteStream,
  openSync,
  closeSync,
  readSync,
  appendFileSync,
  fstatSync,
  linkSync,
} from "node:fs";
import { resolve, dirname, join } from "node:path";

const [, , mode, source, destination] = process.argv;
const key = process.env.CHATVERSE_BACKUP_KEY;
if (
  !/^[a-f\d]{64}$/i.test(key || "") ||
  [process.env.CHATVERSE_MESSAGE_KEY, process.env.CHATVERSE_MFA_KEY].some(
    (v) => v?.toLowerCase() === key.toLowerCase(),
  )
)
  throw Error("Provide an independent CHATVERSE_BACKUP_KEY");
if (!["save", "restore"].includes(mode) || !source || !destination)
  throw Error("Use save source.db archive or restore archive new.db");
function check(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    if (
      db.prepare("pragma integrity_check").get().integrity_check !== "ok" ||
      db.prepare("pragma foreign_key_check").get()
    )
      throw Error("Database check failed");
  } finally {
    db.close();
  }
}
const temp = mkdtempSync(join(dirname(resolve(destination)), ".cv-"));
const snapshot = join(temp, "database");
const archive = join(temp, "archive");
const magic = Buffer.from("CV01");
const output = (path) => createWriteStream(path, { flags: "wx", mode: 0o600 });
try {
  if (mode === "save") {
    const db = new DatabaseSync(resolve(source), { readOnly: true });
    try {
      closeSync(openSync(snapshot, "wx", 0o600));
      await backup(db, snapshot);
    } finally {
      db.close();
    }
    check(snapshot);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
    cipher.setAAD(magic);
    const file = output(archive);
    file.write(Buffer.concat([magic, iv]));
    await pipeline(createReadStream(snapshot), cipher, file);
    appendFileSync(archive, cipher.getAuthTag(), { flush: true });
    linkSync(archive, destination);
  } else {
    const fd = openSync(source, "r");
    try {
      const length = fstatSync(fd).size;
      const head = Buffer.alloc(16),
        tag = Buffer.alloc(16);
      if (
        length <= 32 ||
        readSync(fd, head, 0, 16, 0) !== 16 ||
        !head.subarray(0, 4).equals(magic) ||
        readSync(fd, tag, 0, 16, length - 16) !== 16
      )
        throw Error("Invalid archive");
      const decipher = createDecipheriv(
        "aes-256-gcm",
        Buffer.from(key, "hex"),
        head.subarray(4),
      );
      decipher.setAAD(magic);
      decipher.setAuthTag(tag);
      await pipeline(
        createReadStream(source, {
          fd,
          autoClose: false,
          start: 16,
          end: length - 17,
        }),
        decipher,
        output(snapshot),
      );
      check(snapshot);
      linkSync(snapshot, destination);
    } finally {
      closeSync(fd);
    }
  }
  console.log(mode + " complete");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
