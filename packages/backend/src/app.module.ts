import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./modules/auth/auth.module";
import { UsersModule } from "./modules/users/users.module";
import { FriendsModule } from "./modules/friends/friends.module";
import { MessagesModule } from "./modules/messages/messages.module";
import { WorldsModule } from "./modules/worlds/worlds.module";
import { GameModule } from "./modules/game/game.module";
import { AiModule } from "./modules/ai/ai.module";
import { ModerationModule } from "./modules/moderation/moderation.module";
import { DatabaseModule } from "./modules/database/database.module";
import { GatewayModule } from "./modules/gateway/gateway.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ".env",
    }),
    DatabaseModule,
    AuthModule,
    UsersModule,
    FriendsModule,
    MessagesModule,
    WorldsModule,
    GameModule,
    AiModule,
    ModerationModule,
    GatewayModule,
  ],
})
export class AppModule {}
