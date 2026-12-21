import { projection, readable } from "../database/vault";
import { reserved, ROO } from "../roo/dialogue";
import { eraseRoo } from "../roo/rooms";
import { device, newFactor, verifyFactor, hashCode } from "./factor";
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../database/prisma.service";
import * as bcrypt from "bcrypt";
import { randomUUID as uuidv4, createHash } from "node:crypto";
import { safe, check, events } from "../ai/ai.service";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
function passwordPolicy(p: string) {
  check(
    typeof p === "string" && p.length >= 10 && Buffer.byteLength(p) <= 72,
    "Use at least 10 characters and at most 72 bytes",
  );
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async register(
    ua: string,
    data: {
      adult: boolean;
      email: string;
      username: string;
      password: string;
      displayName: string;
    },
  ) {
    check(data.adult === true, "This service is for adults aged 18+ only");
    const email = safe(data.email, 254).toLowerCase(),
      username = safe(data.username, 24).toLowerCase(),
      displayName = safe(data.displayName, 40),
      password = data.password;
    check(
      !/[<>,;:]/.test(email) &&
        /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) &&
        /^[a-z0-9_]{3,24}$/.test(username),
      "Check email and username",
    );
    check(
      !reserved(username) && !reserved(displayName),
      "Reserved system name",
    );
    passwordPolicy(password);

    // Check if user already exists
    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [{ email }, { username }],
      },
    });

    if (existingUser) {
      if (publicMode())
        throw new ConflictException(
          "Choose different registration details or recover your account",
        );
      if (existingUser.email === email) {
        throw new ConflictException("Email already registered");
      }
      if (existingUser.username === username) {
        throw new ConflictException("Username already taken");
      }
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create user
    const user = await this.prisma.user.create({
      data: {
        email,
        username,
        adultConfirmedAt: new Date(),
        password: hashedPassword,
        displayName,
        avatarCustomization: {
          create: {
            skinTone: "#FFD1A1",
            hairStyle: "short",
            hairColor: "#4A3728",
            clothingStyle: "casual",
            clothingColor: "#4A90E2",
            accessories: [],
          },
        },
      },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        avatarUrl: true,
        createdAt: true,
      },
    });

    // Generate tokens
    const tokens = await this.generateTokens(user.id, this.prisma, {
      device: device(ua),
    });

    return {
      user,
      ...tokens,
    };
  }

  async login(
    email: string,
    password: string,
    code?: string,
    ua?: string,
    adult?: boolean,
  ) {
    email = safe(email, 254).toLowerCase();
    check(typeof password === "string" && Buffer.byteLength(password) <= 72);
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        avatarUrl: true,
        adultConfirmedAt: true,
        password: true,
      },
    });

    if (!user || user.id === ROO) {
      if (publicMode()) await bcrypt.hash(password, 12);
      throw new UnauthorizedException("Invalid credentials");
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const { password: _, adultConfirmedAt, ...userWithoutPassword } = user;
    if (!adultConfirmedAt && adult !== true)
      throw new BadRequestException({
        code: "ADULT_CONFIRMATION_REQUIRED",
        message: "Please confirm that you are 18 or older to continue.",
      });

    // Recheck the verified hash before issuing a session in case a reset won the race.
    const tokens = await this.prisma.$transaction(async (tx) => {
      if (
        !(await tx.user.count({
          where: { id: user.id, password: user.password },
        }))
      )
        throw new UnauthorizedException("Invalid credentials");
      await verifyFactor(tx, user.id, code);
      if (!adultConfirmedAt)
        await tx.user.updateMany({
          where: { id: user.id, adultConfirmedAt: null },
          data: { adultConfirmedAt: new Date() },
        });
      await tx.notification.create({
        data: {
          userId: user.id,
          type: "SYSTEM",
          title: "New sign-in",
          message: device(ua) + " signed in. Review sessions in Security.",
        },
      });
      return this.generateTokens(user.id, tx, {
        device: device(ua),
      });
    });
    return {
      user: userWithoutPassword,
      ...tokens,
    };
  }

  async suspended(userId: string) {
    return this.prisma.accountRestriction.count({
      where: {
        userId,
        restrictionType: {
          in: ["TEMPORARY_SUSPENSION", "PERMANENT_SUSPENSION"],
        },
        OR: [{ isPermanent: true }, { expiresAt: { gt: new Date() } }],
      },
    });
  }
  async sessions(userId: string, sid: string) {
    const list = await this.prisma.userSession.findMany({
      where: { userId, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        family: true,
        device: true,
        started: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    const f = await this.prisma.factor.findUnique({ where: { userId } });
    return {
      ...(publicMode()
        ? {
            access: accessStatus(
              await this.prisma.user.findUniqueOrThrow({
                where: { id: userId },
                select: {
                  isVerified: true,
                  adultConfirmedAt: true,
                  adultReviewedUntil: true,
                },
              }),
            ),
            support: process.env.CHATVERSE_SUPPORT,
          }
        : {}),
      staff: !!process.env.CHATVERSE_REVIEWERS?.split(",").includes(userId),
      enabled: !!f?.enabled,
      recovery: !!f?.recovery,
      sessions: list.map(({ id, ...rest }) => ({
        ...rest,
        current: id === sid,
      })),
    };
  }
  async secure(userId: string, sid: string, body: any) {
    const { action, password, code, family } = body;
    if (action === "revoke") {
      check(typeof family === "string" && family.length > 0);
      const other = await this.prisma.$transaction(async (tx) => {
        const row = await tx.userSession.findFirst({
          where: { family, userId, id: { not: sid } },
        });
        check(row, "Session unavailable");
        await tx.userSession.delete({ where: { id: row.id } });
        return row.id;
      });
      events.emit("revoke", userId, other);
      return {};
    }
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    check(
      typeof password === "string" &&
        Buffer.byteLength(password) <= 72 &&
        (await bcrypt.compare(password, u.password)),
      "Check current password",
    );
    const revoked: string[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      check(
        await tx.user.count({
          where: {
            id: userId,
            password: u.password,
            sessions: { some: { id: sid } },
          },
        }),
        "Sign in again",
      );
      const f = await tx.factor.findUnique({ where: { userId } });
      if (action === "close") {
        check(body.confirmation === "DELETE", "Type DELETE to confirm");
        await verifyFactor(tx, userId, code);
        await eraseRoo(tx, userId);
        const memberships = await tx.conversationMember.findMany({
          where: {
            userId,
            status: "ACTIVE",
            role: "OWNER",
            conversation: { type: "GROUP" },
          },
        });
        for (const { conversationId } of memberships) {
          const next = await tx.conversationMember.findFirst({
            where: {
              conversationId,
              userId: { not: userId },
              status: "ACTIVE",
            },
            orderBy: [{ joinedAt: "asc" }, { userId: "asc" }],
          });
          if (next)
            await tx.conversationMember.update({
              where: { id: next.id },
              data: { role: "OWNER" },
            });
        }
        await tx.conversationMember.updateMany({
          where: { invitedBy: userId, status: "PENDING" },
          data: { status: "DECLINED" },
        });
        await tx.conversationMember.updateMany({
          where: { userId },
          data: { status: "LEFT", role: "MEMBER", unreadCount: 0 },
        });
        await tx.messageReaction.deleteMany({ where: { userId } });
        await tx.message.updateMany({
          where: { senderId: userId },
          data: { isDeleted: true, content: "", sealed: false, clientId: null },
        });
        await tx.friend.deleteMany({
          where: { OR: [{ userId }, { friendId: userId }] },
        });
        await tx.friendRequest.deleteMany({
          where: { OR: [{ senderId: userId }, { receiverId: userId }] },
        });
        await tx.blockedUser.deleteMany({ where: { userId } });
        await tx.notification.deleteMany({ where: { userId } });
        await tx.avatarCustomization.deleteMany({ where: { userId } });
        await tx.factor.deleteMany({ where: { userId } });
        await tx.userSession.deleteMany({ where: { userId } });
        await tx.user.update({
          where: { id: userId },
          data: {
            adultConfirmedAt: null,
            adultReviewedUntil: null,
            chatKey: null,
            recipientId: null,
            email: "closed-" + uuidv4() + "@invalid",
            username: "closed_" + uuidv4(),
            password: "!",
            displayName: "Deleted account",
            bio: null,
            avatarUrl: null,
            verificationToken: null,
            verificationExpires: null,
            resetPasswordToken: null,
            resetPasswordExpires: null,
            isVerified: false,
            isOnline: false,
            allowMessages: false,
            allowRequests: false,
            allowInvites: false,
          },
        });
        return { closed: true };
      }
      if (action === "begin") {
        check(!f?.enabled, "Already enabled");
        const { seed, secret } = newFactor(userId);
        await tx.factor.upsert({
          where: { userId },
          create: { userId, secret },
          update: { secret, issued: new Date() },
        });
        return { seed };
      }
      if (action === "export") {
        const profile = await tx.user.findUnique({
          where: { id: userId },
          select: {
            email: true,
            username: true,
            displayName: true,
            bio: true,
            createdAt: true,
            allowRequests: true,
            allowInvites: true,
            allowMessages: true,
            avatarCustomization: true,
          },
        });
        const messages = await tx.message.findMany({
          where: { senderId: userId, isDeleted: false },
          select: {
            ...projection,
            createdAt: true,
            isEdited: true,
            endToEnd: true,
            clientId: true,
          },
          orderBy: { id: "asc" },
          take: 501,
          ...(typeof body.after === "string"
            ? {
                where: {
                  senderId: userId,
                  isDeleted: false,
                  id: { gt: body.after },
                },
              }
            : {}),
        });
        return {
          profile,
          messages: messages
            .slice(0, 500)
            .map(readable)
            .map(
              ({
                id,
                content,
                createdAt,
                isEdited,
                endToEnd,
                clientId,
                conversationId,
                senderId,
              }) => ({
                ...(endToEnd
                  ? { endToEnd, clientId, conversationId, senderId }
                  : {}),
                id,
                content,
                createdAt,
                isEdited,
              }),
            ),
          more: messages.length > 500,
        };
      }
      check(action === "confirm" || action === "disable");
      if (action === "disable") check(f?.enabled);
      await verifyFactor(tx, userId, code, action === "confirm");
      const recovery = uuidv4();
      if (action === "disable") await tx.factor.delete({ where: { userId } });
      else
        await tx.factor.update({
          where: { userId },
          data: { recovery: hashCode(recovery) },
        });
      const where = { userId, id: { not: sid } };
      revoked.push(
        ...(await tx.userSession.findMany({ where, select: { id: true } })).map(
          (s) => s.id,
        ),
      );
      await tx.userSession.deleteMany({ where });
      await tx.notification.create({
        data: {
          userId,
          type: "SYSTEM",
          title: "Account security",
          message:
            action === "confirm"
              ? "Authenticator enabled"
              : "Authenticator disabled",
        },
      });
      return action === "confirm" ? { recovery } : {};
    });
    if (action === "close") events.emit("revoke", userId);
    revoked.forEach((id) => events.emit("revoke", userId, id));
    return result;
  }
  async logout(userId: string, sessionId: string) {
    check(typeof sessionId === "string");
    await this.prisma.userSession.deleteMany({
      where: { userId, id: sessionId },
    });
    events.emit("revoke", userId, sessionId);
    return { message: "Logged out successfully" };
  }

  async refreshTokens(refreshToken: string) {
    try {
      check(typeof refreshToken === "string");
      const payload = this.jwtService.verify(refreshToken, {
        secret: this.configService.get("JWT_REFRESH_SECRET"),
      });

      const session = await this.prisma.userSession.findUnique({
        where: { refreshToken: digest(refreshToken) },
        select: {
          id: true,
          userId: true,
          expiresAt: true,
          family: true,
          device: true,
          started: true,
        },
      });

      if (
        !session ||
        session.id !== payload.sid ||
        session.userId !== payload.sub
      ) {
        throw new UnauthorizedException("Invalid refresh token");
      }

      if (session.expiresAt < new Date()) {
        await this.prisma.userSession.delete({ where: { id: session.id } });
        throw new UnauthorizedException("Refresh token expired");
      }

      const tokens = await this.prisma.$transaction(async (tx) => {
        await tx.userSession.delete({ where: { id: session.id } });
        return this.generateTokens(session.userId, tx, {
          family: session.family,
          device: session.device,
          started: session.started,
        });
      });
      events.emit("revoke", session.userId, session.id);
      return tokens;
    } catch (error) {
      throw new UnauthorizedException("Invalid refresh token");
    }
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { password: true },
    });

    if (!user) {
      throw new UnauthorizedException("User not found");
    }

    passwordPolicy(newPassword);
    check(
      typeof currentPassword === "string" &&
        Buffer.byteLength(currentPassword) <= 72,
    );
    const isPasswordValid = await bcrypt.compare(
      currentPassword,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException("Current password is incorrect");
    }

    const hashedPassword = await bcrypt.hash(newPassword, 12);

    await this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: userId, password: user.password },
        data: {
          password: hashedPassword,
          resetPasswordToken: null,
          resetPasswordExpires: null,
        },
      });
      check(result.count === 1, "Password changed in another session");
      await tx.userSession.deleteMany({ where: { userId } });
    });

    events.emit("revoke", userId);
    return { message: "Password changed successfully" };
  }

  async sendCode(address: string, verify = false) {
    if (process.env.MAIL_ENABLED !== "true")
      throw new BadRequestException(
        "Email delivery is not configured on this server",
      );
    const email = safe(address, 254).toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const message = "If eligible, check your inbox for the code.";
    if (!user || user.id === ROO || (verify && user.isVerified))
      return { message };
    const token = uuidv4();
    const field = verify
      ? {
          verificationToken: digest(token),
          verificationExpires: new Date(Date.now() + 900000),
        }
      : {
          resetPasswordToken: digest(token),
          resetPasswordExpires: new Date(Date.now() + 900000),
        };
    await this.prisma.user.update({ where: { id: user.id }, data: field });
    const { SMTP_HOST, SMTP_USER, SMTP_PASS, EMAIL_FROM, SMTP_PORT } =
      process.env;
    const smtp = require("nodemailer").createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT || 587),
      secure: SMTP_PORT === "465",
      requireTLS: true,
      connectionTimeout: 7000,
      socketTimeout: 10000,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
    try {
      const mail = {
        from: EMAIL_FROM,
        to: { address: email, name: "" },
        subject: verify
          ? "Verify your Chatverse email"
          : "Chatverse password reset",
        text:
          (verify
            ? "Verification code (15 minutes)"
            : "Password reset code (15 minutes)") +
          "\n" +
          token +
          "\nIf you did not request this, ignore this email.",
      };
      if (process.env.BREVO_API_KEY) {
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "api-key": process.env.BREVO_API_KEY,
            "content-type": "application/json",
          },
          redirect: "error",
          signal: AbortSignal.timeout(9000),
          body: JSON.stringify({
            sender: { email: EMAIL_FROM },
            to: [{ email }],
            subject: mail.subject,
            textContent: mail.text,
          }),
        });
        if (!response.ok || !(await response.json()).messageId)
          throw Error("Delivery failed");
      } else await smtp.sendMail(mail);
    } catch {
      if (verify)
        await this.prisma.user.updateMany({
          where: { id: user.id, verificationToken: digest(token) },
          data: { verificationToken: null, verificationExpires: null },
        });
      else
        await this.prisma.user.updateMany({
          where: { id: user.id, resetPasswordToken: digest(token) },
          data: { resetPasswordToken: null, resetPasswordExpires: null },
        });
      counts.mail_errors++;
      console.warn("Mail delivery failed");
      if (!verify) return { message };
      throw new BadRequestException("Could not send email");
    }
    return { message };
  }
  async reset(token: string, password: string) {
    check(typeof token === "string" && token.length === 36);
    passwordPolicy(password);
    const where = {
      resetPasswordToken: digest(token),
      resetPasswordExpires: { gt: new Date() },
    };
    const user = await this.prisma.user.findFirst({
      where,
      select: { id: true },
    });
    check(user, "Invalid or expired code");
    const hash = await bcrypt.hash(password, 12);
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: {
          ...where,
          id: user.id,
          resetPasswordExpires: { gt: new Date() },
        },
        data: {
          password: hash,
          resetPasswordToken: null,
          resetPasswordExpires: null,
        },
      });
      check(result.count === 1, "Code already used");
      await tx.userSession.deleteMany({ where: { userId: user.id } });
    });
    events.emit("revoke", user.id);
    return { message: "Password updated. Sign in again." };
  }
  async verifyEmail(token: string) {
    check(typeof token === "string" && token.length === 36);
    const result = await this.prisma.user.updateMany({
      where: {
        verificationToken: digest(token),
        verificationExpires: { gt: new Date() },
        isVerified: false,
      },
      data: {
        isVerified: true,
        verificationToken: null,
        verificationExpires: null,
      },
    });
    check(result.count === 1, "Invalid or expired verification code");
    return { message: "Email verified successfully" };
  }

  async validateJwtPayload(payload: any) {
    if (
      !payload?.sid ||
      payload.kind !== "access" ||
      typeof payload.sub !== "string"
    )
      throw new UnauthorizedException();
    const user = await this.prisma.user.findFirst({
      where: {
        id: payload.sub,
        sessions: { some: { id: payload.sid, expiresAt: { gt: new Date() } } },
      },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        avatarUrl: true,
        isOnline: true,
        isVerified: true,
        adultConfirmedAt: true,
        adultReviewedUntil: true,
      },
    });
    if (!user || user.id === ROO) throw new UnauthorizedException();
    const { adultConfirmedAt, adultReviewedUntil, isVerified, ...profile } =
      user;
    return { ...profile, access: accessStatus(user) };
  }

  private async generateTokens(
    userId: string,
    db: import("@prisma/client").Prisma.TransactionClient = this.prisma,
    info: { family?: string; device: string; started?: Date } = {
      device: "Browser",
    },
  ) {
    const sid = uuidv4(),
      payload = { sub: userId, sid };

    const accessToken = this.jwtService.sign({ ...payload, kind: "access" });

    const refreshToken = this.jwtService.sign(payload, {
      secret: this.configService.get("JWT_REFRESH_SECRET"),
      expiresIn: "30d",
    });

    // Store refresh token in database
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // 30 days

    await db.userSession.create({
      data: {
        userId,
        id: sid,
        ...info,
        refreshToken: digest(refreshToken),
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
    };
  }
}

import { accessStatus, publicMode, counts } from "../operations";
