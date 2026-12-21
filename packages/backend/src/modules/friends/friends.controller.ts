import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
  Request,
} from "@nestjs/common";
import { FriendsService } from "./friends.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

@Controller("friends")
@UseGuards(JwtAuthGuard)
export class FriendsController {
  constructor(private friendsService: FriendsService) {}

  @Get()
  async getFriends(@Request() req) {
    return this.friendsService.getFriends(req.user.id);
  }

  @Get("requests")
  async getFriendRequests(@Request() req) {
    return this.friendsService.getFriendRequests(req.user.id);
  }

  @Post("requests")
  async sendFriendRequest(
    @Request() req,
    @Body("receiverId") receiverId: string,
  ) {
    return this.friendsService.sendFriendRequest(req.user.id, receiverId);
  }

  @Post("requests/:id/accept")
  async acceptFriendRequest(@Request() req, @Param("id") requestId: string) {
    return this.friendsService.acceptFriendRequest(requestId, req.user.id);
  }

  @Post("requests/:id/reject")
  async rejectFriendRequest(@Request() req, @Param("id") requestId: string) {
    return this.friendsService.rejectFriendRequest(requestId, req.user.id);
  }

  @Delete(":friendId")
  async removeFriend(@Request() req, @Param("friendId") friendId: string) {
    return this.friendsService.removeFriend(req.user.id, friendId);
  }

  @Post("block")
  async blockUser(
    @Request() req,
    @Body() body: { userId: string; reason?: string },
  ) {
    return this.friendsService.blockUser(req.user.id, body.userId, body.reason);
  }

  @Delete("unblock/:userId")
  async unblockUser(@Request() req, @Param("userId") userId: string) {
    return this.friendsService.unblockUser(req.user.id, userId);
  }

  @Get("blocked")
  async getBlockedUsers(@Request() req) {
    return this.friendsService.getBlockedUsers(req.user.id);
  }
}
