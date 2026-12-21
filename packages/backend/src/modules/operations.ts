import { createHash, timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { monitorEventLoopDelay } from "node:perf_hooks";

export const publicMode = () => process.env.CHATVERSE_PUBLIC === "1";
export function accessStatus(
  user: {
    isVerified: boolean;
    adultConfirmedAt: Date | null;
    adultReviewedUntil: Date | null;
  },
  now = Date.now(),
) {
  if (!publicMode()) return "active";
  if (!user.isVerified) return "email";
  if (
    !user.adultConfirmedAt ||
    !user.adultReviewedUntil ||
    user.adultReviewedUntil.getTime() <= now
  )
    return "review";
  return "active";
}
export function validateDeployment(env = process.env) {
  const local = ["127.0.0.1", "localhost", "::1"];
  const origin = new URL(env.CORS_ORIGIN || "http://127.0.0.1:3300");
  if (env.CHATVERSE_PUBLIC !== "1") {
    if (
      !local.includes(env.HOST || "127.0.0.1") ||
      !local.includes(origin.hostname)
    )
      throw Error("Remote listeners require the public deployment profile");
    return;
  }
  if (
    env.NODE_ENV !== "production" ||
    !env.CORS_ORIGIN ||
    origin.protocol !== "https:" ||
    origin.origin !== env.CORS_ORIGIN ||
    local.includes(origin.hostname) ||
    !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(origin.hostname)
  )
    throw Error(
      "Public mode requires a canonical HTTPS origin and production runtime",
    );
  const keys = [
    env.JWT_SECRET,
    env.JWT_REFRESH_SECRET,
    env.CHATVERSE_MFA_KEY,
    env.CHATVERSE_MESSAGE_KEY,
    env.CHATVERSE_METRICS_TOKEN,
    env.TURN_SECRET,
  ];
  if (
    keys.some((k) => !k || k.length < 32 || new Set(k).size < 10) ||
    new Set(keys.map((k) => k?.toLowerCase())).size !== keys.length ||
    ![env.CHATVERSE_MFA_KEY, env.CHATVERSE_MESSAGE_KEY].every((k) =>
      /^[a-f0-9]{64}$/i.test(k || ""),
    )
  )
    throw Error(
      "Configure separate random signing, message, authenticator, metrics and relay keys",
    );
  if (
    env.MAIL_ENABLED !== "true" ||
    !env.TURN_URL ||
    !env.EMAIL_FROM?.includes("@") ||
    (env.BREVO_API_KEY
      ? env.BREVO_API_KEY.trim().length < 20
      : !env.SMTP_HOST ||
        !env.SMTP_USER ||
        !env.SMTP_PASS ||
        !/^\d+$/.test(env.SMTP_PORT || "") ||
        Number(env.SMTP_PORT) < 1 ||
        Number(env.SMTP_PORT) > 65535)
  )
    throw Error("Configure TLS email and relay delivery");
  const ids = new Set(
    (env.CHATVERSE_REVIEWERS || "")
      .split(",")
      .filter((id) => /^[a-z0-9-]{10,64}$/i.test(id)),
  );
  if (ids.size < 3 || ids.size !== env.CHATVERSE_REVIEWERS.split(",").length)
    throw Error("Configure two reviewers and a separate appeal reviewer");
  if (!env.CHATVERSE_SUPPORT?.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/))
    throw Error("Configure a support email");
}
const hash = (s: string) => createHash("sha256").update(s).digest();
export class WindowLimit {
  private nextPrune = 0;
  private store = new Map<string, { end: number; count: number }>();
  constructor(private size = 20000) {}
  take(key: string, limit: number, duration: number, now = Date.now()) {
    let item = this.store.get(key);
    if (!item || item.end <= now) {
      if (this.store.size >= this.size && this.nextPrune <= now) {
        this.prune(now);
        this.nextPrune = now + 1000;
      }
      if (!item && this.store.size >= this.size)
        return Math.ceil(duration / 1000);
      item = { end: now + duration, count: 0 };
      this.store.set(key, item);
    }
    return ++item.count > limit
      ? Math.max(1, Math.ceil((item.end - now) / 1000))
      : 0;
  }
  prune(now = Date.now()) {
    for (const [k, v] of this.store) if (v.end <= now) this.store.delete(k);
  }
}
export const counts = {
  requests: 0,
  errors: 0,
  limited: 0,
  slow: 0,
  socket_connections: 0,
  world_save_errors: 0,
  mail_errors: 0,
};
export function instrumentation() {
  const limits = new WindowLimit();
  const lag = monitorEventLoopDelay({ resolution: 50 });
  lag.enable();
  let lagMs = 0;
  setInterval(() => {
    limits.prune();
    lagMs = lag.percentile(99) / 1e6;
    lag.reset();
  }, 30000).unref();
  return (req: Request, res: Response, next: NextFunction) => {
    const started = performance.now();
    res.on("finish", () => {
      counts.requests++;
      if (res.statusCode >= 500) counts.errors++;
      if (res.statusCode === 429) counts.limited++;
      if (performance.now() - started >= 1000) counts.slow++;
    });
    if (req.path === "/internal/metrics") {
      const key = process.env.CHATVERSE_METRICS_TOKEN;
      if (
        !key ||
        key.length < 32 ||
        !timingSafeEqual(
          hash(req.headers.authorization || ""),
          hash("Bearer " + key),
        )
      )
        return res.sendStatus(404);
      const stats = {
        ...counts,
        uptime_seconds: Math.floor(process.uptime()),
        rss_bytes: process.memoryUsage().rss,
        loop_p99_ms: lagMs,
      };
      return res
        .set("Cache-Control", "no-store")
        .type("text/plain")
        .send(
          Object.entries(stats)
            .map(([k, v]) => "chatverse_" + k + " " + v + "\n")
            .join(""),
        );
    }
    // Supplement the address limit with bounded account buckets. Never retain raw identifiers.
    const match =
      /^\/api\/auth\/(login|forgot|verification|reset|verify-email)\/?$/i.exec(
        req.path,
      );
    if (match && req.method === "POST") {
      const action = match[1].toLowerCase();
      const input =
        req.body?.email ||
        req.headers.authorization ||
        req.headers.cookie ||
        req.ip ||
        "";
      const key = hash(
        action + "|" + String(input).trim().toLowerCase(),
      ).toString("hex");
      const retry = limits.take(
        key,
        ["forgot", "verification"].includes(action) ? 3 : 12,
        60000,
      );
      if (retry)
        return res
          .set("Retry-After", String(retry))
          .status(429)
          .json({ message: "Please wait before trying again." });
    }
    next();
  };
}
