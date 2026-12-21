import { review } from "../packages/backend/dist/modules/moderation/review.js";
// Local operator tool. Run with access to the database only on a trusted host.
import { PrismaClient } from "@prisma/client";
if (!process.env.DATABASE_URL) throw Error("Set DATABASE_URL explicitly");
const db = new PrismaClient();
const [command, id, decision, notes] = process.argv.slice(2);
try {
  if (command === "list") {
    const where = { status: { in: ["PENDING","UNDER_REVIEW"] } },
      orderBy = { createdAt: "asc" };
    console.log(
      JSON.stringify(
        {
          reports: await db.report.findMany({ where, orderBy, take: 50 }),
          appeals: await db.appeal.findMany({
            where,
            orderBy,
            take: 50,
            include: { restriction: true },
          }),
        },
        null,
        2,
      ),
    );
  } else {
    const reviewerId = process.env.REVIEWER_ID;
    if (!reviewerId || !id || !notes || notes.length > 1000)
      throw Error("Provide REVIEWER_ID and a review note");
    console.log(await review(db, reviewerId, command, id, decision, notes));
  }
} finally {
  await db.$disconnect();
}
