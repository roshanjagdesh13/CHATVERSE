import {
  Controller,
  Get,
  Put,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
} from "@nestjs/common";
import { UsersService } from "./users.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

@Controller("users")
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get("me")
  async getMe(@Request() req) {
    return this.usersService.getMe(req.user.id);
  }

  @Get("search")
  async searchUsers(
    @Request() req,
    @Query("q") query: string,
    @Query("limit") limit?: string,
  ) {
    const limitNum = limit ? parseInt(limit, 10) : 20;
    return this.usersService.searchUsers(query, req.user.id, limitNum);
  }

  @Get(":id")
  async getUserProfile(@Request() req, @Param("id") userId: string) {
    return this.usersService.getUserProfile(userId, req.user.id);
  }

  @Get(":id/status")
  async getUserStatus(@Request() req, @Param("id") userId: string) {
    await this.usersService.getUserProfile(userId, req.user.id);
    return this.usersService.getUserStatus(userId);
  }

  @Put("me/profile")
  async updateProfile(
    @Request() req,
    @Body() body: { displayName?: string; bio?: string; avatarUrl?: string },
  ) {
    return this.usersService.updateProfile(req.user.id, body);
  }

  @Put("me/avatar")
  async updateAvatar(@Request() req, @Body() avatarData: any) {
    return this.usersService.updateAvatar(req.user.id, avatarData);
  }
}
