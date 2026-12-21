import {
  validateDeployment,
  instrumentation,
  publicMode,
  WindowLimit,
} from "./modules/operations";
import { iceConfig } from "./modules/gateway/ice";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module";
import { ConfigService } from "@nestjs/config";

import { PrismaService } from "./modules/database/prisma.service";
async function bootstrap() {
  validateDeployment();
  if (process.env.NODE_ENV !== "production") {
    process.env.JWT_SECRET = require("crypto").randomBytes(48).toString("hex");
    process.env.JWT_REFRESH_SECRET = require("crypto")
      .randomBytes(48)
      .toString("hex");
  } else if (
    [process.env.JWT_SECRET, process.env.JWT_REFRESH_SECRET].some(
      (v) => !v || v.length < 32,
    ) ||
    process.env.JWT_SECRET === process.env.JWT_REFRESH_SECRET
  )
    throw Error("Configure independent JWT secrets");
  if (
    process.env.MAIL_ENABLED === "true" &&
    !process.env.BREVO_API_KEY &&
    ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "EMAIL_FROM"].some(
      (k) => !process.env[k],
    )
  )
    throw Error("Missing SMTP configuration");
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  app.useBodyParser("json", { limit: "24kb", inflate: false });

  app.disable("x-powered-by");
  if (publicMode()) app.set("trust proxy", 1);
  app.use(instrumentation());
  iceConfig();
  const configService = app.get(ConfigService);
  const port = configService.get("PORT") || 3301;
  const corsOrigin =
    configService.get("CORS_ORIGIN") || "http://127.0.0.1:3300";

  const buckets = new WindowLimit();
  setInterval(() => buckets.prune(), 60000).unref();
  app.enableShutdownHooks();
  app.enableCors({
    origin: corsOrigin,
    credentials: true,
    exposedHeaders: ["X-Search-Before", "Retry-After"],
  });
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const usesCookies = /(?:^|;\s*)cv2_(access|refresh)=/.test(
      req.headers.cookie || "",
    );
    if (
      req.path !== "/api/health" &&
      (origin || usesCookies || req.headers["x-chatverse"]) &&
      (req.headers["x-chatverse"] !== "1" ||
        !(
          origin === corsOrigin ||
          (!origin &&
            req.method === "GET" &&
            req.headers["sec-fetch-site"] === "same-origin")
        ))
    ) {
      return res.status(403).json({ message: "Untrusted browser request" });
    }
    if (
      ["POST", "PUT", "PATCH"].includes(req.method) &&
      (!req.body || Array.isArray(req.body))
    )
      return res.status(400).json({ message: "Expected a JSON object" });
    if (
      req.body &&
      Object.entries(req.body).some(
        ([key, value]) =>
          value !== null &&
          typeof value === "object" &&
          !(
            key === "participantIds" &&
            Array.isArray(value) &&
            value.every((id) => typeof id === "string")
          ),
      )
    )
      return res.status(400).json({ message: "Unsupported request structure" });
    const started = Date.now();
    res.on("finish", () => {
      if (res.statusCode >= 400 || Date.now() - started > 1000)
        console.warn(
          JSON.stringify({
            method: req.method,
            status: res.statusCode,
            ms: Date.now() - started,
          }),
        );
    });

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const auth =
      /^\/api\/auth\/(login|register|forgot|reset|verification|verify-email|security|change-password)/i.test(
        req.path,
      );
    const key =
        req.ip +
        (auth && req.path.toLowerCase().includes("/security")
          ? "security"
          : auth),
      retry = buckets.take(key, auth ? 15 : 600, 60000);
    if (retry)
      return res
        .set("Retry-After", String(retry))
        .status(429)
        .json({ message: "Too many requests. Try again in a minute." });
    next();
  });
  app
    .getHttpAdapter()
    .get("/api/live", (_req, res: import("express").Response) =>
      res.json({ status: "alive" }),
    );
  app
    .getHttpAdapter()
    .get("/api/health", async (_req, res: import("express").Response) => {
      try {
        await app.get(PrismaService).$queryRaw`SELECT 1 FROM users LIMIT 1`;
        res.json({ status: "ok" });
      } catch {
        res.status(503).json({ status: "unavailable" });
      }
    });

  // Enable validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Global prefix
  app.setGlobalPrefix("api");

  await app.listen(port, process.env.HOST || "127.0.0.1");
  console.log(`🚀 CHATVERSE Backend running on: http://127.0.0.1:${port}/api`);
}

bootstrap();
