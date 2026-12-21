import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Request,
} from "@nestjs/common";
import { ModerationService } from "./moderation.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

@Controller("moderation")
@UseGuards(JwtAuthGuard)
export class ModerationController {
  constructor(private moderationService: ModerationService) {}

  @Post("review")
  review(@Request() req) {
    return this.moderationService.staff(req.user.id, req.body);
  }
  @Post("reports")
  async createReport(@Request() req, @Body() body: any) {
    return this.moderationService.createReport(req.user.id, body);
  }

  @Get("restrictions/me")
  async getMyRestrictions(@Request() req) {
    return this.moderationService.getUserRestrictions(req.user.id);
  }

  @Post("appeals")
  async createAppeal(
    @Request() req,
    @Body() body: { restrictionId: string; reason: string },
  ) {
    return this.moderationService.createAppeal(
      req.user.id,
      body.restrictionId,
      body.reason,
    );
  }
}
