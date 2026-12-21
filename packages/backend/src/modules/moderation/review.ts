import type { PrismaClient } from "@prisma/client";
import { check, events } from "../ai/ai.service";
export async function review(
  db: PrismaClient,
  reviewerId: string,
  command: string,
  id: string,
  decision: string,
  notes: string,
) {
  check(
    !!reviewerId &&
      typeof id === "string" &&
      typeof notes === "string" &&
      notes.trim().length >= 4 &&
      notes.length <= 1000 &&
      typeof decision === "string",
  );
  let revoke: string;
  const data = { reviewerId, reviewNotes: notes };
  const result = await db.$transaction(async (tx) => {
    await tx.reviewLog.create({
      data: {
        actor: reviewerId,
        target: id,
        action: command + "." + decision,
        note: notes,
      },
    });
    if (
      command === "report" &&
      ["dismiss", "warn", "mute", "suspend", "ban"].includes(decision)
    ) {
      const report = await tx.report.findUnique({ where: { id } });
      check(
        report &&
          report.reporterId !== reviewerId &&
          report.reportedUserId !== reviewerId,
        "Conflicted reviewer",
      );
      check(
        report.reportedUserId !== "system-roo" || decision === "dismiss",
        "Escalate system behavior to the operator. Only dismissal is available for system accounts.",
      );
      const severe = ["ban", "suspend"].includes(decision);
      if (report.status === "PENDING" && severe) {
        await tx.report.update({
          where: { id, status: "PENDING" },
          data: {
            ...data,
            status: "UNDER_REVIEW",
            reviewNotes: decision + " " + notes,
          },
        });
        return { pending: true };
      }
      if (report.status === "UNDER_REVIEW")
        check(
          report.reviewerId !== reviewerId &&
            (decision === "dismiss" ||
              report.reviewNotes.startsWith(decision + " ")),
          "Independent matching decision required",
        );
      else check(report.status === "PENDING");
      const r = await tx.report.update({
        where: { id, status: report.status },
        data: {
          ...data,
          status: decision === "dismiss" ? "DISMISSED" : "RESOLVED",
          resolvedAt: new Date(),
        },
      });
      if (decision === "dismiss") return;
      if (!r.reportedUserId) throw Error("No user identified");
      const restrictionType = (
        {
          warn: "WARNING",
          mute: "MESSAGE_RESTRICTION",
          suspend: "TEMPORARY_SUSPENSION",
          ban: "PERMANENT_SUSPENSION",
        } as const
      )[decision];
      const restriction = await tx.accountRestriction.create({
        data: {
          restrictionType,
          userId: r.reportedUserId,
          reason: r.reason,
          severity: decision === "warn" ? "LOW" : "HIGH",
          issuedBy: reviewerId,
          isPermanent: decision === "ban",
          expiresAt:
            decision === "ban"
              ? null
              : new Date(
                  Date.now() + (decision === "mute" ? 3600000 : 86400000),
                ),
        },
      });
      if (severe)
        await tx.reviewLog.create({
          data: {
            actor: report.reviewerId,
            target: restriction.id,
            action: "proposed",
            note: id,
          },
        });
      await tx.notification.create({
        data: {
          userId: r.reportedUserId,
          type: "MODERATION_WARNING",
          title: "Safety decision",
          message:
            restrictionType + " · " + r.reason + ". See Safety to appeal.",
        },
      });
      if (decision !== "warn") revoke = r.reportedUserId;
      if (decision !== "warn")
        await tx.userSession.deleteMany({
          where: { userId: r.reportedUserId },
        });
    } else if (command === "appeal" && ["approve", "deny"].includes(decision)) {
      const pending = await tx.appeal.findUnique({
        where: { id },
        include: { restriction: true },
      });
      check(
        pending &&
          pending.userId !== reviewerId &&
          pending.restriction.issuedBy !== reviewerId &&
          !(await tx.reviewLog.count({
            where: {
              actor: reviewerId,
              target: pending.restrictionId,
              action: "proposed",
            },
          })),
        "Independent review required",
      );
      const a = await tx.appeal.update({
        where: { id, status: "PENDING" },
        data: {
          ...data,
          resolvedAt: new Date(),
          status: decision === "approve" ? "APPROVED" : "DENIED",
        },
      });
      await tx.notification.create({
        data: {
          userId: a.userId,
          type: "SYSTEM",
          title: "Appeal reviewed",
          message: a.status + " · " + pending.restriction.reason,
        },
      });
      if (decision === "approve")
        await tx.accountRestriction.update({
          where: { id: a.restrictionId, userId: a.userId },
          data: { expiresAt: new Date(), isPermanent: false },
        });
    } else check(false, "Unknown decision");
  });

  if (revoke) events.emit("revoke", revoke);
  return result || { saved: true };
}
