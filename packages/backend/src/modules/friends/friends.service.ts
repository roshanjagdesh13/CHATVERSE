import { events, check } from "../ai/ai.service";
import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class FriendsService {
  constructor(private prisma: PrismaService) {}

  async getFriends(userId: string) {
    const friends = await this.prisma.friend.findMany({
      where: { userId },
      include: {
        friend: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
            isOnline: true,
            lastSeen: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return friends.map((f) => ({
      id: f.id,
      userId: f.userId,
      friendId: f.friendId,
      friend: f.friend,
      createdAt: f.createdAt,
    }));
  }

  async getFriendRequests(userId: string) {
    const received = await this.prisma.friendRequest.findMany({
      where: {
        receiverId: userId,
        status: "PENDING",
      },
      include: {
        sender: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const sent = await this.prisma.friendRequest.findMany({
      where: {
        senderId: userId,
        status: "PENDING",
      },
      include: {
        receiver: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return {
      received,
      sent,
    };
  }

  async sendFriendRequest(senderId: string, receiverId: string) {
    check(typeof receiverId === "string");
    if (senderId === receiverId) {
      throw new BadRequestException("Cannot send friend request to yourself");
    }

    // Check if already friends
    const existingFriendship = await this.prisma.friend.findFirst({
      where: {
        OR: [
          { userId: senderId, friendId: receiverId },
          { userId: receiverId, friendId: senderId },
        ],
      },
    });

    if (existingFriendship) {
      throw new ConflictException("Already friends");
    }

    // Check if blocked
    const isBlocked = await this.prisma.blockedUser.findFirst({
      where: {
        OR: [
          { userId: senderId, blockedUserId: receiverId },
          { userId: receiverId, blockedUserId: senderId },
        ],
      },
    });

    if (isBlocked) {
      throw new BadRequestException("Cannot send friend request");
    }

    // Check if request already exists
    const existingRequest = await this.prisma.friendRequest.findFirst({
      where: {
        OR: [
          { senderId, receiverId, status: "PENDING" },
          { senderId: receiverId, receiverId: senderId, status: "PENDING" },
        ],
      },
    });

    if (existingRequest) {
      if (existingRequest.senderId === receiverId) {
        // The other user already sent a request, auto-accept
        return this.acceptFriendRequest(existingRequest.id, senderId);
      }
      throw new ConflictException("Friend request already sent");
    }

    // Check if receiver exists
    const receiver = await this.prisma.user.findUnique({
      where: { id: receiverId },
    });

    if (!receiver?.allowRequests) {
      throw new NotFoundException("User not found");
    }

    const request = await this.prisma.friendRequest.upsert({
      where: { senderId_receiverId: { senderId, receiverId } },
      update: { status: "PENDING" },
      create: {
        senderId,
        receiverId,
        status: "PENDING",
      },
      include: {
        sender: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
          },
        },
        receiver: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
          },
        },
      },
    });

    events.emit("notify", [receiverId, senderId]);
    return request;
  }

  async acceptFriendRequest(requestId: string, userId: string) {
    const request = await this.prisma.friendRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      throw new NotFoundException("Friend request not found");
    }

    if (request.receiverId !== userId) {
      throw new BadRequestException("Cannot accept this friend request");
    }

    if (request.status !== "PENDING") {
      throw new BadRequestException("Friend request already processed");
    }

    // Update request status
    await this.prisma.$transaction([
      this.prisma.friendRequest.update({
        where: { id: requestId, status: "PENDING" },
        data: { status: "ACCEPTED" },
      }),
      this.prisma.friend.createMany({
        data: [
          { userId: request.senderId, friendId: request.receiverId },
          { userId: request.receiverId, friendId: request.senderId },
        ],
      }),
    ]);
    events.emit("notify", [userId, request.senderId]);
    return { message: "Friend request accepted" };
  }

  async rejectFriendRequest(requestId: string, userId: string) {
    const request = await this.prisma.friendRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      throw new NotFoundException("Friend request not found");
    }

    if (request.receiverId !== userId) {
      throw new BadRequestException("Cannot reject this friend request");
    }

    if (request.status !== "PENDING") {
      throw new BadRequestException("Friend request already processed");
    }

    await this.prisma.friendRequest.update({
      where: { id: requestId, status: "PENDING" },
      data: { status: "REJECTED" },
    });

    return { message: "Friend request rejected" };
  }

  async removeFriend(userId: string, friendId: string) {
    const friendship = await this.prisma.friend.findFirst({
      where: {
        OR: [
          { userId, friendId },
          { userId: friendId, friendId: userId },
        ],
      },
    });

    if (!friendship) {
      throw new NotFoundException("Friendship not found");
    }

    // Remove bidirectional friendship
    await this.prisma.friend.deleteMany({
      where: {
        OR: [
          { userId, friendId },
          { userId: friendId, friendId: userId },
        ],
      },
    });

    events.emit("revoke", userId);
    events.emit("revoke", friendId);
    return { message: "Friend removed" };
  }

  async blockUser(userId: string, blockedUserId: string, reason?: string) {
    check(
      blockedUserId !== "system-roo" &&
        typeof blockedUserId === "string" &&
        (!reason || typeof reason === "string"),
    );
    if (userId === blockedUserId) {
      throw new BadRequestException("Cannot block yourself");
    }

    // Check if already blocked
    const existing = await this.prisma.blockedUser.findUnique({
      where: {
        userId_blockedUserId: {
          userId,
          blockedUserId,
        },
      },
    });

    if (existing) {
      throw new ConflictException("User already blocked");
    }

    const { blocked, affected } = await this.prisma.$transaction(async (tx) => {
      const shared = {
        userId,
        conversation: {
          type: "GROUP" as const,
          members: { some: { userId: blockedUserId, status: "ACTIVE" } },
        },
      };
      const affected = await tx.conversationMember.findMany({
        where: {
          userId,
          status: "ACTIVE",
          conversation: {
            members: { some: { userId: blockedUserId, status: "ACTIVE" } },
          },
        },
        select: {
          conversationId: true,
          conversation: { select: { type: true } },
        },
      });
      await tx.conversationMember.updateMany({
        where: { ...shared, status: "ACTIVE" },
        data: { status: "PAUSED", unreadCount: 0 },
      });
      for (const [recipient, inviter] of [
        [userId, blockedUserId],
        [blockedUserId, userId],
      ]) {
        await tx.conversationMember.updateMany({
          where: { userId: recipient, status: "PENDING", invitedBy: inviter },
          data: { status: "DECLINED" },
        });
      }
      // Remove friendship if exists
      await tx.friend.deleteMany({
        where: {
          OR: [
            { userId, friendId: blockedUserId },
            { userId: blockedUserId, friendId: userId },
          ],
        },
      });

      // Cancel pending friend requests
      await tx.friendRequest.updateMany({
        where: {
          OR: [
            { senderId: userId, receiverId: blockedUserId },
            { senderId: blockedUserId, receiverId: userId },
          ],
          status: "PENDING",
        },
        data: { status: "CANCELLED" },
      });

      const blocked = await tx.blockedUser.create({
        data: {
          userId,
          blockedUserId,
          reason,
        },
        include: {
          blockedUser: {
            select: {
              id: true,
              username: true,
              displayName: true,
            },
          },
        },
      });

      return { blocked, affected };
    });
    for (const { conversationId, conversation } of affected) {
      events.emit("removeMember", conversationId, userId);
      if (conversation.type === "DIRECT")
        events.emit("removeMember", conversationId, blockedUserId);
      else events.emit("roster", conversationId);
    }
    events.emit("notify", [userId, blockedUserId]);
    return blocked;
  }

  async unblockUser(userId: string, blockedUserId: string) {
    const blocked = await this.prisma.blockedUser.findUnique({
      where: {
        userId_blockedUserId: {
          userId,
          blockedUserId,
        },
      },
    });

    if (!blocked) {
      throw new NotFoundException("User not blocked");
    }

    await this.prisma.blockedUser.delete({
      where: {
        userId_blockedUserId: {
          userId,
          blockedUserId,
        },
      },
    });

    return { message: "User unblocked" };
  }

  async getBlockedUsers(userId: string) {
    const blocked = await this.prisma.blockedUser.findMany({
      where: { userId },
      include: {
        blockedUser: {
          select: {
            id: true,
            username: true,
            displayName: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return blocked;
  }
}
