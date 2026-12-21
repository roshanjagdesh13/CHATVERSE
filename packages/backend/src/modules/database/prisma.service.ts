import { Injectable, OnModuleInit, OnModuleDestroy } from "@nestjs/common";
import { verifyVault } from "./vault";
import { PrismaClient } from "@prisma/client";

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const url = process.env.DATABASE_URL || "file:./dev.db";
    // SQLite has a single writer. Queue concurrent transactions before acquiring a file lock.
    super({
      log: ["warn"],
      datasourceUrl: url.includes("connection_limit=")
        ? url
        : url +
          (url.includes("?") ? "&" : "?") +
          "connection_limit=1&socket_timeout=15",
      transactionOptions: { maxWait: 12000, timeout: 10000 },
    });
  }

  async onModuleInit() {
    await this.$connect();
    await verifyVault(this);
    await this.user.updateMany({
      where: { isOnline: true },
      data: { isOnline: false },
    });
    console.log("✅ Database connected");
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
