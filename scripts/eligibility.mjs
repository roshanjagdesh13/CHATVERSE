import { PrismaClient } from "@prisma/client";
const [target, action, days] = process.argv.slice(2);
const actor = process.env.CHATVERSE_OPERATOR;
if (
  !process.env.DATABASE_URL ||
  !actor ||
  !/^[-a-z0-9]{3,64}$/i.test(actor) ||
  !target ||
  target === actor ||
  target === "system-roo" ||
  !["approve", "revoke"].includes(action)
)
  throw Error(
    "Use a privileged operator shell and provide target ID, approve DAYS or revoke",
  );
const approve = action === "approve";
if (approve && (!/^\d+$/.test(days) || Number(days) < 1 || Number(days) > 365))
  throw Error("Enter 1 to 365 days");
const db = new PrismaClient();
try {
  await db.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: target },
      select: { isVerified: true, adultConfirmedAt: true },
    });
    if (approve && (!user.isVerified || !user.adultConfirmedAt))
      throw Error("Verify email and adult declaration first");
    const until = approve
      ? new Date(Date.now() + Number(days) * 86400000)
      : null;
    await tx.user.update({
      where: { id: target },
      data: { adultReviewedUntil: until },
    });
    if (!approve)
      await tx.userSession.deleteMany({ where: { userId: target } });
    await tx.reviewLog.create({
      data: {
        actor,
        target,
        action: approve ? "eligibility-approved" : "eligibility-revoked",
        note: until?.toISOString() || "revoked",
      },
    });
  });
  console.log("Decision recorded");
} finally {
  await db.$disconnect();
}
