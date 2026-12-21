import { Module } from "@nestjs/common";
import { ChatGateway } from "./chat.gateway";
import { AuthModule } from "../auth/auth.module";
import { UsersModule } from "../users/users.module";
import { MessagesModule } from "../messages/messages.module";
import { WorldsModule } from "../worlds/worlds.module";
import { GameModule } from "../game/game.module";

@Module({
  imports: [AuthModule, UsersModule, MessagesModule, WorldsModule, GameModule],
  providers: [ChatGateway],
})
export class GatewayModule {}
