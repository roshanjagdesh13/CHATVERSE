import { ForbiddenException } from "@nestjs/common";
import { projection, readable } from "../database/vault";
import { review } from "./review";
import { check } from "../ai/ai.service";
import { ReportReason, ReportContentType } from "@prisma/client";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class ModerationService {
  constructor(private prisma: PrismaService) {}

  async staff(actor: string, body: any) {
    const db = this.prisma;
    if (
      !process.env.CHATVERSE_REVIEWERS?.split(",").includes(actor) ||
      !(await db.factor.count({ where: { userId: actor, enabled: true } }))
    )
      throw new ForbiddenException();
    if (body.command !== "queue")
      return review(
        db,
        actor,
        body.command,
        body.id,
        body.decision,
        body.notes,
      );
    const where = {
      status: { in: ["PENDING" as const, "UNDER_REVIEW" as const] },
      reporterId: { not: actor },
      reportedUserId: { not: actor },
    };
    const counts = await db.report.groupBy({ by: ["status"], _count: true });
    const orderBy = { createdAt: "asc" as const };
    await db.reviewLog.create({
      data: { actor, action: "queue", target: "inbox", note: "Queue opened" },
    });
    const reports = await db.report.findMany({
      where,
      orderBy,
      take: 50,
      select: {
        id: true,
        reason: true,
        description: true,
        reportedContentType: true,
        reportedUserId: true,
        status: true,
        reviewNotes: true,
        createdAt: true,
      },
    });
    const priority = await db.report.findMany({
      where: { ...where, reason: "CHILD_SAFETY" },
      orderBy,
      take: 50,
      select: {
        id: true,
        reason: true,
        description: true,
        reportedContentType: true,
        reportedUserId: true,
        status: true,
        reviewNotes: true,
        createdAt: true,
      },
    });
    const appeals = await db.appeal.findMany({
      where: { status: "PENDING", userId: { not: actor } },
      take: 50,
      orderBy,
      select: {
        id: true,
        reason: true,
        createdAt: true,
        restriction: { select: { reason: true, restrictionType: true } },
      },
    });
    return {
      counts,
      reports: [
        ...new Map([...priority, ...reports].map((r) => [r.id, r])).values(),
      ].map(({ description, reportedUserId, ...rest }) => {
        const r = { ...rest, system: reportedUserId === "system-roo" };
        try {
          const fields = JSON.parse(description || "{}");
          return { ...r, statement: fields.statement, excerpt: fields.message };
        } catch {
          return { ...r, statement: description };
        }
      }),
      appeals,
      actions: await db.reviewLog.count(),
    };
  }
  async createReport(reporterId: string, data: any) {
    check(
      typeof data.reportedUserId === "string" &&
        reporterId !== data.reportedUserId &&
        Object.values(ReportReason).includes(data.reason) &&
        Object.values(ReportContentType).includes(data.reportedContentType) &&
        (data.description === undefined ||
          (typeof data.description === "string" &&
            data.description.length <= 1000)),
    );
    check(await this.prisma.user.count({ where: { id: data.reportedUserId } }));
    let excerpt: string | undefined;
    check(data.excerpt === undefined || data.reportedContentType === "MESSAGE");
    check(
      data.reportedContentType !== "MESSAGE" ||
        typeof data.reportedContentId === "string",
    );
    if (data.reportedContentId !== undefined) {
      check(typeof data.reportedContentId === "string");
      const ids = [reporterId, data.reportedUserId];
      if (data.reportedContentType === "BEHAVIOR") {
        check(
          (await this.prisma.conversationMember.count({
            where: {
              conversationId: data.reportedContentId,
              userId: { in: ids },
              status: "ACTIVE",
            },
          })) === 2,
        );
      } else if (data.reportedContentType === "MESSAGE") {
        const message = await this.prisma.message.findFirst({
          where: {
            id: data.reportedContentId,
            senderId: data.reportedUserId,
            conversation: {
              members: { some: { userId: reporterId, status: "ACTIVE" } },
            },
          },
          select: { ...projection, isDeleted: true, endToEnd: true },
        });
        check(message && !message.isDeleted);
        if (data.excerpt !== undefined) {
          check(
            !message.endToEnd && data.excerpt === readable(message).content,
            "The message changed. Review the latest text.",
          );
          excerpt = data.excerpt;
        }
      } else check(data.reportedContentId === data.reportedUserId);
    }
    const recent = await this.prisma.report.count({
      where: { reporterId, createdAt: { gt: new Date(Date.now() - 60000) } },
    });
    check(recent < 10, "Too many reports. Please wait a minute.");
    const report = await this.prisma.report.create({
      data: {
        reporterId,
        reportedUserId: data.reportedUserId,
        reportedContentId: data.reportedContentId,
        reportedContentType: data.reportedContentType,
        reason: data.reason,
        description: JSON.stringify({
          statement: data.description || "",
          message: excerpt,
        }),
        status: "PENDING",
      },
    });

    return report;
  }

  async getUserRestrictions(userId: string) {
    const restrictions = await this.prisma.accountRestriction.findMany({
      where: {
        userId,
        OR: [{ isPermanent: true }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: "desc" },
    });

    return restrictions;
  }

  async createAppeal(userId: string, restrictionId: string, reason: string) {
    check(
      typeof reason === "string" &&
        reason.trim() &&
        reason.length <= 1000 &&
        typeof restrictionId === "string" &&
        (await this.prisma.accountRestriction.count({
          where: {
            userId,
            id: restrictionId,
            appeals: { none: { status: "PENDING" } },
          },
        })),
    );
    const appeal = await this.prisma.appeal.create({
      data: {
        userId,
        restrictionId,
        reason,
        status: "PENDING",
      },
    });

    return appeal;
  }
}
