import { MessagesModule } from "../messages/messages.module";
import { Module } from "@nestjs/common";
import { WorldsService } from "./worlds.service";
import { WorldsController } from "./worlds.controller";

@Module({
  imports: [MessagesModule],
  controllers: [WorldsController],
  providers: [WorldsService],
  exports: [WorldsService],
})
export class WorldsModule {}
