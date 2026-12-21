import { readKey, readMessage } from "openpgp";
import { check } from "../ai/ai.service";
import { createHash } from "node:crypto";
type Room = {
  id: string;
  endToEnd: boolean;
  members: {
    userId: string;
    user: { chatKey: string | null; recipientId: string | null };
  }[];
};
function decode(value: string, max: number) {
  check(typeof value === "string" && value.length > 0 && value.length <= max);
  const data = Buffer.from(value, "base64");
  check(data.toString("base64") === value);
  return data;
}
export async function registration(chatKey: string) {
  try {
    const key = await readKey({ binaryKey: decode(chatKey, 2048) });
    check(
      !key.isPrivate() &&
        Buffer.from(key.write()).toString("base64") === chatKey,
    );
    check(
      key.getFingerprint().length === 64 &&
        key.getAlgorithmInfo().algorithm === "ed25519" &&
        key.subkeys.length === 1,
    );
    await key.verifyPrimaryKey();
    const sub = await key.getEncryptionKey();
    check(sub.getAlgorithmInfo().algorithm === "x25519");
    return sub.getKeyID().toHex();
  } catch {
    check(false, "Invalid protected identity");
  }
}
export function audience(room: Room) {
  const list = room.members
    .map((m) => [m.userId, m.user.chatKey])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return createHash("sha256")
    .update(JSON.stringify([room.id, list]))
    .digest("hex");
}
export async function validatePacket(room: Room, content: string) {
  try {
    check(
      typeof content === "string" &&
        content.startsWith("cv1:" + audience(room) + ":"),
    );
    const packet = await readMessage({
      binaryMessage: decode(content.slice(69), 20000),
    });
    const ids = packet
      .getEncryptionKeyIDs()
      .map((k) => k.toHex())
      .sort();
    check(
      ids.length === room.members.length &&
        packet.packets.length === ids.length + 1,
    );
    check(
      JSON.stringify(ids) ===
        JSON.stringify(room.members.map((m) => m.user.recipientId).sort()),
    );
    check(
      packet.packets.every(
        (p, i) => (p.constructor as any).tag === (i === ids.length ? 18 : 1),
      ),
    );
  } catch {
    check(
      false,
      "Encrypted message or membership changed. Refresh the conversation.",
    );
  }
}
