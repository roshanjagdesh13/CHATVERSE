import type { PrivateKey } from "openpgp";
import { unsafePattern } from "@chatverse/shared/dist/intent";

export type Participant = {
  userId: string;
  consent: boolean;
  user: { username: string; chatKey: string | null };
};
type Wire = {
  id: string;
  senderId: string;
  sender: { chatKey?: string };
  content: string;
  clientId?: string;
  isEdited: boolean;
  isDeleted: boolean;
  endToEnd?: boolean;
  locked?: boolean;
};
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const decode = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
const config = { v6Keys: true, aeadProtect: true };
const storage = (me: string) => "cv:protected:" + me;
export function keyFile(me: string) {
  return localStorage.getItem(storage(me)) || "";
}
export function remember(me: string, value: string) {
  localStorage.setItem(storage(me), value);
}
export async function setup(passphrase: string) {
  const pgp = await import("openpgp");
  if (passphrase.trim().length < 16) throw Error("Use at least 16 characters");
  const pair = await pgp.generateKey({
    type: "curve25519",
    userIDs: [{ name: "ChatVerse" }],
    passphrase,
    format: "binary",
    config,
  });
  return { file: encode(pair.privateKey), chatKey: encode(pair.publicKey) };
}
export async function unlock(
  file: string,
  passphrase: string,
  expected: string,
) {
  const pgp = await import("openpgp");
  if (file.length > 4096) throw Error("Invalid key");
  const protectedKey = await pgp.readPrivateKey({ binaryKey: decode(file) });
  if (
    protectedKey.isDecrypted() ||
    encode(protectedKey.toPublic().write()) !== expected
  )
    throw Error("Identity mismatch");
  return pgp.decryptKey({ privateKey: protectedKey, passphrase });
}
export async function safety(room: string, people: Participant[]) {
  const list = people
    .map((m) => [m.userId, m.user.chatKey || ""])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const bytes = new TextEncoder().encode(JSON.stringify([room, list]));
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
}
export const pin = (room: string, me: string) =>
  "cv:audience:" + room + ":" + me;
export const protectedRoom = (room: string, me: string) =>
  "cv:encrypted:" + room + ":" + me;
export async function seal(
  room: string,
  me: string,
  people: Participant[],
  key: PrivateKey,
  text: string,
  ref: string,
) {
  const pgp = await import("openpgp");
  const roster = await safety(room, people);
  if (
    !key ||
    localStorage.getItem(pin(room, me)) !== roster ||
    people.find((p) => p.userId === me)?.user.chatKey !==
      encode(key.toPublic().write())
  )
    throw Error("Check identities before sending");
  if (
    text.length > 2000 ||
    !text.trim() ||
    unsafePattern.test(text.normalize("NFKC").replace(/\p{Cf}/gu, ""))
  )
    throw Error("Unsafe content");
  const recipients = await Promise.all(
    people.map((p) => pgp.readKey({ binaryKey: decode(p.user.chatKey!) })),
  );
  const message = await pgp.createMessage({
    text: JSON.stringify(["cv1", room, me, roster, ref, text.trim()]),
  });
  const result = await pgp.encrypt({
    message,
    signingKeys: key,
    encryptionKeys: recipients,
    format: "binary",
    config,
  });
  return "cv1:" + roster + ":" + encode(result);
}
export async function reveal<T extends Wire>(
  room: string,
  m: T,
  key?: PrivateKey,
): Promise<T> {
  if (m.isDeleted || !m.endToEnd) return m;
  try {
    if (!key || !m.sender.chatKey) throw Error();
    const expected = localStorage.getItem("cv:peer:" + room + ":" + m.senderId);
    if (expected && m.sender.chatKey !== expected)
      throw Error("Signing identity changed");
    const pgp = await import("openpgp");
    const [tag, roster, payload, ...rest] = m.content.split(":");
    if (rest.length) throw Error();
    const result = await pgp.decrypt({
      message: await pgp.readMessage({ binaryMessage: decode(payload) }),
      decryptionKeys: key,
      verificationKeys: await pgp.readKey({
        binaryKey: decode(m.sender.chatKey),
      }),
      expectSigned: true,
    });
    await result.signatures[0].verified;
    const [version, id, sender, hash, ref, text] = JSON.parse(result.data);
    if (
      tag !== "cv1" ||
      version !== tag ||
      room !== id ||
      sender !== m.senderId ||
      hash !== roster ||
      ref !== (m.isEdited ? "edit:" + m.id : "send:" + m.clientId) ||
      typeof text !== "string" ||
      text.length > 2000
    )
      throw Error();
    return { ...m, content: text, locked: false };
  } catch {
    return {
      ...m,
      locked: true,
      content: key
        ? "Cannot verify or decrypt this message."
        : "Unlock to read this encrypted message.",
    };
  }
}
