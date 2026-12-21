import {
  Controller,
  Res,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
} from "@nestjs/common";
import { MessagesService } from "./messages.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";

@Controller("messages")
@UseGuards(JwtAuthGuard)
export class MessagesController {
  constructor(private messagesService: MessagesService) {}

  @Get("identity")
  identity(@Request() req) {
    return this.messagesService.identity(req.user.id);
  }
  @Post("identity")
  registerIdentity(@Request() req) {
    return this.messagesService.registerIdentity(req.user.id, req.body);
  }
  @Post("conversations/:id/encryption")
  consent(@Request() req, @Param("id") id: string) {
    return this.messagesService.consent(id, req.user.id, req.body.enable);
  }
  @Post("roo")
  manage(@Request() req) {
    return this.messagesService.manageRoo(req.user.id, req.body);
  }
  @Get("inbox")
  inbox(@Request() req) {
    return this.messagesService.inbox(req.user.id);
  }
  @Post("inbox/read")
  readInbox(@Request() req) {
    return this.messagesService.markNotifications(req.user.id);
  }
  @Post("conversations/:id/accept")
  accept(@Request() req, @Param("id") id: string) {
    return this.messagesService.respond(id, req.user.id, true);
  }
  @Post("conversations/:id/leave")
  leave(@Request() req, @Param("id") id: string) {
    return this.messagesService.leaveGroup(id, req.user.id);
  }
  @Post("conversations/:id/decline")
  decline(@Request() req, @Param("id") id: string) {
    return this.messagesService.respond(id, req.user.id, false);
  }
  @Get("conversations")
  async getConversations(@Request() req) {
    return this.messagesService.getConversations(req.user.id);
  }

  @Get("conversations/:id")
  async getConversation(@Request() req, @Param("id") conversationId: string) {
    return this.messagesService.getConversation(conversationId, req.user.id);
  }

  @Post("conversations")
  async createConversation(
    @Request() req,
    @Body()
    body: { participantIds: string[]; type: "DIRECT" | "GROUP"; name?: string },
  ) {
    return this.messagesService.createConversation(
      req.user.id,
      body.participantIds,
      body.type,
      body.name,
    );
  }

  @Get("conversations/:id/messages")
  async getMessages(
    @Request() req,
    @Param("id") conversationId: string,
    @Res({ passthrough: true }) res: import("express").Response,
    @Query("limit") limit?: string,
    @Query("before") before?: string,
    @Query("q") q?: string,
  ) {
    const limitNum = limit ? parseInt(limit, 10) : 50;
    return this.messagesService.getMessages(
      conversationId,
      req.user.id,
      limitNum,
      before,
      q,
      (cursor) => res.setHeader("X-Search-Before", cursor),
    );
  }

  @Post("conversations/:id/messages")
  async sendMessage(
    @Request() req,
    @Param("id") conversationId: string,
    @Body()
    body: {
      content: string;
      clientId?: string;
      type?: "TEXT" | "IMAGE" | "VIDEO" | "AUDIO" | "FILE";
    },
  ) {
    return this.messagesService.sendMessage(
      conversationId,
      req.user.id,
      body.content,
      body.type,
      body.clientId,
      req.body.scene,
    );
  }

  @Post("conversations/:id/read")
  async markAsRead(@Request() req, @Param("id") conversationId: string) {
    return this.messagesService.markAsRead(conversationId, req.user.id);
  }

  @Put(":id")
  async editMessage(
    @Request() req,
    @Param("id") messageId: string,
    @Body("content") content: string,
  ) {
    return this.messagesService.editMessage(messageId, req.user.id, content);
  }

  @Delete(":id")
  async deleteMessage(@Request() req, @Param("id") messageId: string) {
    return this.messagesService.deleteMessage(messageId, req.user.id);
  }

  @Post(":id/reactions")
  async addReaction(
    @Request() req,
    @Param("id") messageId: string,
    @Body("emoji") emoji: string,
  ) {
    return this.messagesService.addReaction(messageId, req.user.id, emoji);
  }

  @Delete(":id/reactions/:emoji")
  async removeReaction(
    @Request() req,
    @Param("id") messageId: string,
    @Param("emoji") emoji: string,
  ) {
    return this.messagesService.removeReaction(messageId, req.user.id, emoji);
  }
}
