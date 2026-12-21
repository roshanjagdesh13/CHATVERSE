import { Secret, TOTP } from "otpauth";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from "node:crypto";
import {
  ForbiddenException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";

function key() {
  const raw = process.env.CHATVERSE_MFA_KEY;
  if (!/^[a-f0-9]{64}$/i.test(raw || ""))
    throw new ServiceUnavailableException("Authenticator key unavailable");
  return Buffer.from(raw, "hex");
}
export function newFactor(userId: string) {
  const seed = new Secret({ size: 20 }).base32;
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(userId));
  const data = Buffer.concat([cipher.update(seed), cipher.final()]);
  return {
    seed,
    secret: Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64"),
  };
}
export const hashCode = (code: string) =>
  createHash("sha256").update(code).digest("hex");
export async function verifyFactor(
  tx: Prisma.TransactionClient,
  userId: string,
  code: string,
  enroll = false,
) {
  const f = await tx.factor.findUnique({ where: { userId } });
  if (!enroll && !f?.enabled) return;
  const fail = new ForbiddenException(
    "Enter a fresh authenticator or recovery code",
  );
  if (
    !f ||
    f.enabled === enroll ||
    typeof code !== "string" ||
    (!f.enabled && Date.now() - f.issued.getTime() > 600000)
  )
    throw fail;
  if (f.enabled && f.recovery && hashCode(code) === f.recovery) {
    if (
      !(
        await tx.factor.updateMany({
          where: { userId, recovery: f.recovery },
          data: { recovery: null },
        })
      ).count
    )
      throw fail;
    return;
  }
  if (!/^\d{6}$/.test(code)) throw fail;
  const d = Buffer.from(f.secret, "base64"),
    decipher = createDecipheriv("aes-256-gcm", key(), d.subarray(0, 12), {
      authTagLength: 16,
    });
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(d.subarray(12, 28));
  const secret = Buffer.concat([
    decipher.update(d.subarray(28)),
    decipher.final(),
  ]).toString();
  const timestamp = Date.now(),
    delta = new TOTP({ secret }).validate({
      token: code,
      timestamp,
      window: 1,
    });
  if (delta === null) throw fail;
  const counter = Math.floor(timestamp / 30000) + delta;
  if (
    !(
      await tx.factor.updateMany({
        where: { userId, secret: f.secret, counter: { lt: counter } },
        data: { counter, enabled: true },
      })
    ).count
  )
    throw fail;
}
export function device(ua = "") {
  return ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Firefox/")
      ? "Firefox"
      : ua.includes("Chrome/")
        ? "Chrome"
        : ua.includes("Safari/")
          ? "Safari"
          : "Other client";
}
