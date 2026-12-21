import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  Request,
} from "@nestjs/common";
import { WorldsService } from "./worlds.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

@Controller("worlds")
@UseGuards(JwtAuthGuard)
export class WorldsController {
  constructor(private worldsService: WorldsService) {}

  @Get()
  async getWorlds() {
    return this.worldsService.getWorlds();
  }

  @Get("instances")
  async getWorldInstances(@Request() req) {
    return this.worldsService.getUserWorldInstances(req.user.id);
  }

  @Get("instances/:id")
  async getWorldInstance(@Request() req, @Param("id") instanceId: string) {
    return this.worldsService.getWorldInstance(instanceId, req.user.id);
  }

  @Get(":id")
  async getWorld(@Param("id") worldId: string) {
    return this.worldsService.getWorld(worldId);
  }
  @Post(":id/join")
  async joinWorld(
    @Request() req,
    @Param("id") worldId: string,
    @Body("conversationId") conversationId?: string,
  ) {
    return this.worldsService.joinOrCreateInstance(
      worldId,
      req.user.id,
      conversationId,
    );
  }
}
