import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import type { PrismaClient } from "@prisma/client";

type Identity = { id: string; conversationId: string; senderId: string };
type Row = Identity & { content: string; sealed: boolean };
const context = (m: Identity) =>
  JSON.stringify(["chatverse.message.v1", m.id, m.conversationId, m.senderId]);
function secret() {
  const k = process.env.CHATVERSE_MESSAGE_KEY;
  if (!k || !/^[a-f0-9]{64}$/i.test(k))
    throw Error(
      "A 32-byte CHATVERSE_MESSAGE_KEY is required to read protected history",
    );
  return Buffer.from(k, "hex");
}
function encrypt(text: string, aad: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret(), nonce);
  cipher.setAAD(Buffer.from(aad));
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString("base64");
}
function decrypt(encoded: string, aad: string) {
  const raw = Buffer.from(encoded, "base64");
  if (raw.length < 28 || raw.toString("base64") !== encoded)
    throw Error("Invalid protected record");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    secret(),
    raw.subarray(0, 12),
    { authTagLength: 16 },
  );
  cipher.setAAD(Buffer.from(aad));
  cipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([
    cipher.update(raw.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
export function fields(m: Identity, content: string) {
  const sealed = !!process.env.CHATVERSE_MESSAGE_KEY;
  return { sealed, content: sealed ? encrypt(content, context(m)) : content };
}
export function message(
  conversationId: string,
  senderId: string,
  text: string,
) {
  const m = { id: randomUUID(), conversationId, senderId };
  return { ...m, ...fields(m, text) };
}
export function readable<T extends Row>(row: T) {
  const { sealed, ...rest } = row;
  return {
    ...rest,
    content: sealed ? decrypt(row.content, context(row)) : row.content,
  };
}
export const projection = {
  id: true,
  content: true,
  sealed: true,
  conversationId: true,
  senderId: true,
} as const;
export async function verifyVault(db: PrismaClient) {
  const check = await db.vaultCheck.findUnique({ where: { id: 1 } });
  const m = await db.message.findFirst({
    where: { sealed: true },
    select: projection,
  });
  if (check && decrypt(check.proof, "vault-check") !== "ok")
    throw Error("Incorrect message key");
  if (m) readable(m);
  if (process.env.CHATVERSE_MESSAGE_KEY && !check)
    await db.vaultCheck.create({
      data: { id: 1, proof: encrypt("ok", "vault-check") },
    });
}
