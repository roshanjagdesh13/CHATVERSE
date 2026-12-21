import ops from "../packages/backend/dist/modules/operations.js";
import ice from "../packages/backend/dist/modules/gateway/ice.js";
import { PrismaClient } from "@prisma/client";
import nodemailer from "nodemailer";
import tls from "node:tls";
import { once } from "node:events";
const e = process.env;
if (e.CHATVERSE_PUBLIC !== "1")
  throw Error("Preflight requires the public profile");
ops.validateDeployment();
ice.iceConfig();
console.log("Public configuration passed");
if (process.argv.includes("--live")) {
  if (!e.DATABASE_URL) throw Error("Specify the database");
  const db = new PrismaClient();
  try {
    for (const userId of e.CHATVERSE_REVIEWERS.split(",")) {
      const user = await db.user.findUnique({ where: { id: userId } });
      if (
        !user ||
        ops.accessStatus(user) !== "active" ||
        !(await db.factor.count({ where: { userId, enabled: true } }))
      )
        throw Error("Reviewer eligibility or MFA missing");
    }
  } finally {
    await db.$disconnect();
  }
  if (e.BREVO_API_KEY) {
    const check = await fetch("https://api.brevo.com/v3/account", {
      headers: { "api-key": e.BREVO_API_KEY },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    await check.body?.cancel();
    if (!check.ok) throw Error("HTTPS mail authentication failed");
  } else
    await nodemailer
      .createTransport({
        host: e.SMTP_HOST,
        port: Number(e.SMTP_PORT),
        secure: e.SMTP_PORT === "465",
        requireTLS: true,
        auth: { user: e.SMTP_USER, pass: e.SMTP_PASS },
        connectionTimeout: 8000,
        socketTimeout: 12000,
      })
      .verify();
  const [host, port] = e.TURN_URL.slice(6).split("?")[0].split(":");
  const socket = tls.connect({
    host,
    servername: host,
    port: port ? Number(port) : 5349,
  });
  socket.setTimeout(10000, () => socket.destroy(Error("Relay timeout")));
  try {
    await once(socket, "secureConnect");
  } finally {
    socket.destroy();
  }
  const response = await fetch(e.CORS_ORIGIN + "/api/health", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok || (await response.json()).status !== "ok")
    throw Error("Public health check failed");
  console.log(
    "Reviewer, mail authentication, relay TLS and HTTPS probes passed. Still test delivery and a relayed call.",
  );
}
