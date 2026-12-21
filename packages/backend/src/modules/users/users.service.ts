import { ROO, reserved } from "../roo/dialogue";
import { safe, check, events } from "../ai/ai.service";
import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        avatarUrl: true,
        bio: true,
        isOnline: true,
        lastSeen: true,
        isVerified: true,
        allowRequests: true,
        allowInvites: true,
        allowMessages: true,
        avatarCustomization: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    return user;
  }

  async getUserProfile(userId: string, requesterId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatarUrl: true,
        bio: true,
        isOnline: true,
        lastSeen: true,
        createdAt: true,
        _count: {
          select: { friends: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    // Check friendship status
    const friendship = await this.prisma.friend.findFirst({
      where: {
        OR: [
          { userId: requesterId, friendId: userId },
          { userId, friendId: requesterId },
        ],
      },
    });

    const pendingRequest = await this.prisma.friendRequest.findFirst({
      where: {
        OR: [
          { senderId: requesterId, receiverId: userId, status: "PENDING" },
          { senderId: userId, receiverId: requesterId, status: "PENDING" },
        ],
      },
    });

    const isBlocked = await this.prisma.blockedUser.findFirst({
      where: {
        OR: [
          { userId: requesterId, blockedUserId: userId },
          { userId, blockedUserId: requesterId },
        ],
      },
    });

    if (isBlocked) throw new NotFoundException();
    return {
      ...user,
      friendsCount: user._count.friends,
      isFriend: !!friendship,
      isPending: !!pendingRequest,
      isBlocked: !!isBlocked,
    };
  }

  async searchUsers(query: string, requesterId: string, limit: number = 20) {
    check(
      typeof query === "string" &&
        query.trim().length > 0 &&
        query.length <= 50 &&
        limit > 0 &&
        limit <= 50,
    );
    const users = await this.prisma.user.findMany({
      where: {
        id: { not: ROO },
        NOT: {
          username: { startsWith: "closed_" },
          email: { endsWith: "@invalid" },
        },
        blockedBy: { none: { userId: requesterId } },
        blockedUsers: { none: { blockedUserId: requesterId } },
        AND: [
          {
            OR: [
              { username: { contains: query } },
              { displayName: { contains: query } },
            ],
          },
          { id: { not: requesterId } },
        ],
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatarUrl: true,
        isOnline: true,
      },
      take: limit,
    });

    return users;
  }

  async updateProfile(userId: string, data: any) {
    if (data.displayName)
      check(
        typeof data.displayName === "string" && !reserved(data.displayName),
        "Reserved system name",
      );
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.displayName && { displayName: safe(data.displayName, 40) }),
        ...(data.bio !== undefined && {
          bio: data.bio === "" ? "" : safe(data.bio, 200),
        }),
        ...(typeof data.allowInvites === "boolean" && {
          allowInvites: data.allowInvites,
        }),
        ...(typeof data.allowRequests === "boolean" && {
          allowRequests: data.allowRequests,
        }),
        ...(typeof data.allowMessages === "boolean" && {
          allowMessages: data.allowMessages,
        }),
      },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        avatarUrl: true,
        bio: true,
        updatedAt: true,
      },
    });

    if (data.allowMessages === false) events.emit("revoke", userId);
    return user;
  }

  async updateAvatar(userId: string, avatarData: any) {
    const { skinTone, hairColor, clothingColor, hairStyle } = avatarData;
    check(
      [skinTone, hairColor, clothingColor].every(
        (c) => typeof c === "string" && /^#[a-f0-9]{6}$/i.test(c),
      ) && ["short", "long", "cap"].includes(hairStyle),
    );
    const avatar = await this.prisma.avatarCustomization.update({
      where: { userId },
      data: { skinTone, hairColor, clothingColor, hairStyle },
    });

    return avatar;
  }

  async getUserStatus(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        isOnline: true,
        lastSeen: true,
      },
    });

    if (!user) throw new NotFoundException();
    return {
      userId: user.id,
      isOnline: user.isOnline,
      lastSeen: user.lastSeen,
    };
  }

  async setUserOnline(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { isOnline: true, lastSeen: new Date() },
    });
  }

  async setUserOffline(userId: string) {
    await this.prisma.user.update({
      where: { id: userId },
      data: { isOnline: false, lastSeen: new Date() },
    });
  }
}
