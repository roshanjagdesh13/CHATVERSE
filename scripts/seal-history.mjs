import { PrismaClient } from "@prisma/client";
import vault from "../packages/backend/dist/modules/database/vault.js";
if (!process.env.DATABASE_URL || !process.env.CHATVERSE_MESSAGE_KEY)
  throw Error("Specify the database and message key");
const db = new PrismaClient();
try {
  await vault.verifyVault(db);
  let total = 0;
  for (;;) {
    const count = await db.$transaction(
      async (tx) => {
        const rows = await tx.message.findMany({
          where: { sealed: false, isDeleted: false },
          take: 100,
          select: { ...vault.projection, updatedAt: true },
        });
        for (const row of rows) {
          const data = vault.fields(row, row.content);
          if (vault.readable({ ...row, ...data }).content !== row.content)
            throw Error("Verification failed");
          await tx.message.update({
            where: { id: row.id, sealed: false, content: row.content },
            data: { ...data, updatedAt: row.updatedAt },
          });
        }
        return rows.length;
      },
      { timeout: 30000 },
    );
    if (!count) break;
    total += count;
  }
  console.log("Protected messages", total);
} finally {
  await db.$disconnect();
}
