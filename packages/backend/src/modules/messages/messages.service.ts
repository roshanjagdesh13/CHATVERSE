import { fields, message, readable, projection } from "../database/vault";
import { ROO, reply, sensitive } from "../roo/dialogue";
import { manage, matchFriends, throttle } from "../roo/rooms";
import type { Prisma } from "@prisma/client";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { check, safe, events, suggest } from "../ai/ai.service";
import { registration, validatePacket } from "./encryption";
import { EnvironmentType } from "@prisma/client";
const profile = {
  id: true,
  username: true,
  displayName: true,
  isOnline: true,
  allowMessages: true,
  avatarCustomization: true,
};
const members = {
  where: { status: "ACTIVE" },
  include: {
    user: { select: { ...profile, chatKey: true, recipientId: true } },
  },
};
const include = {
  sender: { select: { ...profile, chatKey: true } },
  reactions: true,
};
@Injectable()
export class MessagesService {
  constructor(private db: PrismaService) {}
  async identity(userId: string) {
    const { chatKey } = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { chatKey: true },
    });
    return { chatKey };
  }
  async registerIdentity(userId: string, { chatKey }: { chatKey: string }) {
    check(
      !(await this.db.user.count({
        where: { id: userId, chatKey: { not: null } },
      })),
      "Identity already registered",
    );
    const recipientId = await registration(chatKey);
    return this.db.$transaction(async (tx) => {
      const changed = await tx.user.updateMany({
        where: { id: userId, chatKey: null, adultConfirmedAt: { not: null } },
        data: { chatKey, recipientId },
      });
      check(changed.count === 1, "Identity already registered or unavailable");

      return { ok: true };
    });
  }
  async consent(id: string, userId: string, enable: boolean) {
    check(typeof enable === "boolean");
    const result = await this.db.$transaction(async (tx) => {
      const room = await this.canPost(id, userId, tx);
      check(
        !room.rooOwnerId && !room.endToEnd && room.members.length >= 2,
        "Encryption unavailable or already enabled",
      );
      check(
        !(await tx.conversationMember.count({
          where: { conversationId: id, status: { in: ["PENDING", "PAUSED"] } },
        })),
        "Resolve outstanding invitations first",
      );
      check(
        room.members.find((m) => m.userId === userId)?.user.chatKey,
        "Set up encryption first",
      );
      await tx.conversationMember.update({
        where: { conversationId_userId: { conversationId: id, userId } },
        data: { consent: enable },
      });
      const active =
        enable &&
        room.members.every(
          (m) => m.userId === userId || (m.consent && m.user.chatKey),
        );
      if (active)
        await tx.conversation.update({
          where: { id },
          data: { endToEnd: true },
        });
      return { active };
    });
    events.emit("roster", id);
    return result;
  }
  manageRoo(id: string, body: any) {
    return manage(this.db, id, body);
  }
  match(user: string, others: string[], game: string) {
    return matchFriends(this.db, user, others, game);
  }
  async permitted(ids: string[], db: Prisma.TransactionClient = this.db) {
    if (
      await db.blockedUser.count({
        where: { userId: { in: ids }, blockedUserId: { in: ids } },
      })
    )
      throw new ForbiddenException("Conversation unavailable due to a block");
  }
  async getConversation(
    id: string,
    userId: string,
    db: Prisma.TransactionClient = this.db,
  ) {
    check(typeof id === "string");
    const room = await db.conversation.findFirst({
      where: { id, members: { some: { userId, status: "ACTIVE" } } },
      include: { members },
    });
    if (!room) throw new ForbiddenException("Private conversation");
    await this.permitted(
      room.members.map((m) => m.userId),
      db,
    );
    return room;
  }
  async getConversations(userId: string) {
    const blocked = await this.db.blockedUser.findMany({
      where: { OR: [{ userId }, { blockedUserId: userId }] },
    });
    const excluded = blocked.map((x) =>
      x.userId === userId ? x.blockedUserId : x.userId,
    );
    const rooms = await this.db.conversation.findMany({
      where: {
        rooEnded: false,
        members: {
          some: { userId, status: "ACTIVE" },
          none: { status: "ACTIVE", userId: { in: excluded } },
        },
      },
      orderBy: { updatedAt: "desc" },
      include: {
        members,
        messages: {
          where: { isDeleted: false },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });
    return rooms.map((room) => ({
      ...room,
      messages: room.messages.map(readable),
    }));
  }
  async createConversation(
    userId: string,
    participantIds: string[],
    type: "DIRECT" | "GROUP",
    name?: string,
  ) {
    check(
      Array.isArray(participantIds) &&
        participantIds.every((x) => typeof x === "string") &&
        participantIds.length > 0 &&
        participantIds.length <= 9,
    );
    const ids = [userId, ...participantIds];
    check(
      new Set(ids).size === ids.length &&
        (type === "GROUP" || (type === "DIRECT" && ids.length === 2)),
    );
    const room = await this.db.$transaction(async (tx) => {
      await this.permitted(ids, tx);
      if (
        (await tx.friend.count({
          where: {
            userId,
            friendId: { in: participantIds },
            friend: {
              allowMessages: true,
              ...(type === "GROUP" ? { allowInvites: true } : {}),
            },
          },
        })) !== participantIds.length
      )
        throw new ForbiddenException("Choose friends who allow messages");
      const directKey = type === "DIRECT" ? ids.slice().sort().join(":") : null;
      const data = {
        type,
        directKey,
        name: directKey ? null : safe(name, 50),
        members: {
          create: ids.map((id) => ({
            userId: id,
            status: type === "GROUP" && id !== userId ? "PENDING" : "ACTIVE",
            invitedBy: type === "GROUP" && id !== userId ? userId : null,
            role: id === userId ? ("OWNER" as const) : ("MEMBER" as const),
          })),
        },
      };
      if (directKey)
        return tx.conversation.upsert({
          where: { directKey },
          create: data,
          update: {},
        });
      const created = await tx.conversation.create({ data });
      await tx.notification.createMany({
        data: participantIds.map((id) => ({
          userId: id,
          type: "WORLD_INVITATION",
          title: "Group invitation",
          message: data.name,
          data: { conversationId: created.id },
        })),
      });
      return created;
    });
    events.emit("notify", ids);
    return room;
  }
  async inbox(userId: string) {
    const [invites, notifications] = await Promise.all([
      this.db.conversationMember.findMany({
        where: { userId, status: { in: ["PENDING", "PAUSED"] } },
        select: {
          conversationId: true,
          status: true,
          conversation: { select: { name: true } },
        },
        orderBy: { joinedAt: "desc" },
      }),
      this.db.notification.findMany({
        where: { userId },
        take: 50,
        orderBy: { createdAt: "desc" },
      }),
    ]);
    return { invites, notifications };
  }
  async markNotifications(userId: string) {
    await this.db.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    events.emit("notify", [userId]);
    return { ok: true };
  }
  async respond(conversationId: string, userId: string, accept: boolean) {
    const recipients = await this.db.$transaction(async (tx) => {
      const where = { conversationId_userId: { conversationId, userId } };
      const member = await tx.conversationMember.findUnique({
        where,
        include: { conversation: { include: { members } } },
      });
      check(
        member &&
          member.conversation.type === "GROUP" &&
          ["PENDING", "PAUSED"].includes(member.status),
        "Invitation unavailable",
      );
      const active = member.conversation.members.map((x) => x.userId);
      if (accept) {
        check(
          !member.conversation.endToEnd || member.consent,
          "Encryption consent required",
        );
        await this.permitted([...active, userId], tx);
        const user = await tx.user.findUnique({ where: { id: userId } });
        check(user.allowMessages, "Enable messaging first");
        if (member.status === "PENDING") {
          check(
            user.allowInvites &&
              active.includes(member.invitedBy) &&
              (await tx.friend.count({
                where: { userId, friendId: member.invitedBy },
              })),
            "Invitation unavailable",
          );
        }
      }
      await tx.conversationMember.update({
        where,
        data: {
          status: accept ? "ACTIVE" : "DECLINED",
          joinedAt: new Date(),
          unreadCount: 0,
        },
      });
      return [...active, userId];
    });
    if (accept) events.emit("roster", conversationId);
    events.emit("notify", recipients);
    return { ok: true };
  }
  async leaveGroup(conversationId: string, userId: string) {
    const recipients = await this.db.$transaction(async (tx) => {
      const room = await this.getConversation(conversationId, userId, tx);
      check(room.type === "GROUP", "Only groups support leaving");
      const remaining = room.members
        .filter((m) => m.userId !== userId)
        .sort(
          (a, b) =>
            a.joinedAt.getTime() - b.joinedAt.getTime() ||
            a.userId.localeCompare(b.userId),
        );
      const member = room.members.find((m) => m.userId === userId);
      await tx.conversationMember.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { status: "LEFT", role: "MEMBER", unreadCount: 0 },
      });
      if (member.role === "OWNER" && remaining.length) {
        await tx.conversationMember.update({
          where: {
            conversationId_userId: {
              conversationId,
              userId: remaining[0].userId,
            },
          },
          data: { role: "OWNER" },
        });
      }
      await tx.conversationMember.updateMany({
        where: { conversationId, status: "PENDING", invitedBy: userId },
        data: { status: "DECLINED" },
      });
      return [userId, ...remaining.map((m) => m.userId)];
    });
    events.emit("removeMember", conversationId, userId);
    events.emit("roster", conversationId);
    events.emit("notify", recipients);
    return { ok: true };
  }
  async canPost(
    id: string,
    userId: string,
    db: Prisma.TransactionClient = this.db,
  ) {
    const room = await this.getConversation(id, userId, db);
    if (room.rooEnded || (room.rooOwnerId && room.rooOwnerId !== userId))
      throw new ForbiddenException("Conversation ended");
    const others = room.members
      .map((m) => m.userId)
      .filter((u) => u !== userId);
    if (!room.members.find((x) => x.userId === userId)?.user.allowMessages)
      throw new ForbiddenException("Enable messages in your profile");
    if (
      (room.type === "DIRECT" &&
        room.members.some((m) => !m.user.allowMessages)) ||
      (room.type === "DIRECT" &&
        !room.rooOwnerId &&
        !(await db.friend.count({
          where: { userId, friendId: others[0] },
        })))
    )
      throw new ForbiddenException("Messaging unavailable");
    if (
      await db.accountRestriction.count({
        where: {
          userId,
          restrictionType: { not: "WARNING" },
          OR: [
            { isPermanent: true },
            { expiresAt: null },
            { expiresAt: { gt: new Date() } },
          ],
        },
      })
    )
      throw new ForbiddenException("Account restricted");
    return room;
  }
  async moderate(userId: string, text: string) {
    try {
      return safe(text);
    } catch (e) {
      if (e instanceof ForbiddenException) {
        const repeated = await this.db.accountRestriction.count({
          where: {
            userId,
            appeals: { none: { status: "APPROVED" } },
            createdAt: { gt: new Date(Date.now() - 86400000) },
          },
        });
        await this.db.accountRestriction.create({
          data: {
            userId,
            restrictionType: repeated ? "MESSAGE_RESTRICTION" : "WARNING",
            reason: e.message,
            severity: "LOW",
            expiresAt: new Date(Date.now() + (repeated ? 600000 : 86400000)),
          },
        });
        if (repeated) events.emit("revoke", userId);
      }
      throw e;
    }
  }
  async sendMessage(
    conversationId: string,
    senderId: string,
    content: string,
    type: string = "TEXT",
    clientId?: string,
    sceneHint?: string,
  ) {
    check(type === "TEXT", "Media is disabled until scanning is configured");
    if (clientId !== undefined)
      check(
        typeof clientId === "string" && /^[a-zA-Z0-9_-]{12,80}$/.test(clientId),
      );
    const initial = await this.canPost(conversationId, senderId);
    if (initial.rooOwnerId) {
      throttle(senderId);
      check(
        typeof content === "string" &&
          content.length <= 2000 &&
          !sensitive(content),
        "Keep credentials and contact details out of Roo chat",
      );
    }
    if (initial.endToEnd) {
      check(
        !!clientId &&
          (!sceneHint ||
            Object.values(EnvironmentType).includes(
              sceneHint as EnvironmentType,
            )),
      );
    } else {
      check(
        typeof content === "string" && !content.startsWith("cv1:"),
        "Refresh encryption settings",
      );
      content = await this.moderate(senderId, content);
    }
    const { msg, recipients, answer } = await this.db.$transaction(
      async (tx) => {
        const room = await this.canPost(conversationId, senderId, tx);
        check(
          room.endToEnd === initial.endToEnd,
          "Refresh encryption settings",
        );
        if (room.endToEnd) await validatePacket(room, content);
        if (clientId) {
          const prior = await tx.message.findUnique({
            where: { senderId_clientId: { senderId, clientId } },
            include,
          });
          if (prior) {
            check(
              prior.conversationId === conversationId &&
                readable(prior).content === content,
              "Message key reused",
            );
            return { msg: readable(prior), recipients: null, answer: null };
          }
        }
        const previous =
          room.rooOwnerId && !room.rooMuted
            ? await tx.message.findMany({
                where: { conversationId, isDeleted: false },
                orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                take: 8,
                select: projection,
              })
            : [];
        const msg = readable(
          await tx.message.create({
            data: {
              ...message(conversationId, senderId, content),
              clientId,
              endToEnd: room.endToEnd,
            },
            include,
          }),
        );
        await tx.conversation.update({
          where: { id: conversationId },
          data: { updatedAt: new Date() },
        });
        if (room.rooOwnerId) {
          const answer = room.rooMuted
            ? null
            : readable(
                await tx.message.create({
                  data: {
                    ...message(
                      conversationId,
                      ROO,
                      reply(content, previous.map(readable)),
                    ),
                    createdAt: new Date(msg.createdAt.getTime() + 1),
                  },
                  include,
                }),
              );
          return { msg, answer, recipients: [senderId] };
        }
        const recipients = room.members
          .filter((x) => x.userId !== senderId && x.user.allowMessages)
          .map((x) => x.userId);
        if (recipients.length) {
          await tx.conversationMember.updateMany({
            where: { conversationId, userId: { in: recipients } },
            data: { unreadCount: { increment: 1 } },
          });
          await tx.notification.createMany({
            data: recipients.map((userId) => ({
              userId,
              type: "MESSAGE",
              title: "New message",
              message: room.name || msg.sender.displayName,
              data: { conversationId },
            })),
          });
        }
        return { msg, recipients, answer: null };
      },
    );
    if (!recipients) return msg;
    events.emit("message", msg);
    if (initial.rooOwnerId) {
      if (answer) events.emit("message", answer);
      events.emit("notify", [senderId]);
      return msg;
    }
    events.emit("notify", [...recipients, senderId]);
    if (initial.endToEnd) {
      if (sceneHint) events.emit("scene", conversationId, sceneHint);
      return msg;
    }
    const recent = await this.db.message.findMany({
      where: { conversationId, isDeleted: false },
      orderBy: { createdAt: "desc" },
      take: 4,
      select: projection,
    });
    const scene = suggest(recent.reverse().map((m) => readable(m).content));
    if (scene) events.emit("scene", conversationId, scene);
    return msg;
  }
  private async checkHistory(
    conversationId: string,
    userId: string,
    db: Prisma.TransactionClient = this.db,
  ) {
    const participants = await db.conversationMember.findMany({
      where: { conversationId, status: "ACTIVE" },
      select: { userId: true },
    });
    const ids = participants.map((p) => p.userId);
    if (!ids.includes(userId))
      throw new ForbiddenException("Private conversation");
    await this.permitted(ids, db);
  }
  async getMessages(
    conversationId: string,
    userId: string,
    limit = 50,
    before?: string,
    q?: string,
    next?: (id: string) => void,
  ) {
    await this.checkHistory(conversationId, userId);
    check(
      Number.isInteger(limit) &&
        limit > 0 &&
        limit <= 100 &&
        (!q || (typeof q === "string" && q.length <= 80)),
    );
    if (before)
      check(
        typeof before === "string" &&
          (await this.db.message.count({
            where: { conversationId, id: before },
          })),
      );
    // A bounded, authorized scan avoids a persistent plaintext search index.
    const filter: Prisma.MessageWhereInput = {
      conversationId,
      isDeleted: false,
    };
    if (q)
      check(
        !(await this.db.conversation.count({
          where: { id: conversationId, endToEnd: true },
        })),
        "Search encrypted conversations on your device",
      );
    if (q && process.env.CHATVERSE_MESSAGE_KEY) {
      const term = q.toLowerCase();
      const window = await this.db.message.findMany({
        where: filter,
        select: projection,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 501,
        ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      });
      const ids: string[] = [];
      for (let i = 0; i < Math.min(window.length, 500); i++) {
        const row = window[i];
        if (readable(row).content.toLowerCase().includes(term))
          ids.push(row.id);
        if (ids.length === limit || i === 499) {
          if (i + 1 < window.length) next?.(row.id);
          break;
        }
      }
      if (!ids.length) return [];
      filter.id = { in: ids };
      await this.checkHistory(conversationId, userId);
    } else if (q) filter.content = { contains: q };
    return (
      await this.db.message.findMany({
        where: filter,
        include,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: limit,
        ...(before && !filter.id ? { cursor: { id: before }, skip: 1 } : {}),
      })
    )
      .map(readable)
      .reverse();
  }
  async markAsRead(conversationId: string, userId: string) {
    const m = await this.db.$transaction(async (tx) => {
      await this.checkHistory(conversationId, userId, tx);
      return tx.conversationMember.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { unreadCount: 0, lastReadAt: new Date() },
      });
    });
    events.emit("read", m);
    return m;
  }
  async target(
    id: string,
    userId: string,
    own = false,
    db: Prisma.TransactionClient = this.db,
  ) {
    const msg = await db.message.findFirst({
      where: { id, isDeleted: false },
    });
    if (!msg || (own && msg.senderId !== userId)) throw new NotFoundException();
    await this.canPost(msg.conversationId, userId, db);
    return msg;
  }
  async editMessage(id: string, userId: string, content: string) {
    const target = await this.target(id, userId, true);
    const room = await this.getConversation(target.conversationId, userId);
    if (room.endToEnd) await validatePacket(room, content);
    if (room.rooOwnerId)
      check(
        typeof content === "string" && !sensitive(content),
        "Keep credentials private",
      );
    return this.update(id, userId, true, {
      ...fields(
        target,
        room.endToEnd ? content : await this.moderate(userId, content),
      ),
      endToEnd: room.endToEnd,
      isEdited: true,
    });
  }
  async deleteMessage(id: string, userId: string) {
    return this.update(id, userId, true, {
      content: "",
      sealed: false,
      isDeleted: true,
      reactions: { deleteMany: {} },
    });
  }
  private async update(
    id: string,
    userId: string,
    own: boolean,
    data: import("@prisma/client").Prisma.MessageUpdateInput,
  ) {
    const m = await this.db.$transaction(async (tx) => {
      const previous = await this.target(id, userId, own, tx);
      if (data.isEdited) {
        const room = await this.getConversation(
          previous.conversationId,
          userId,
          tx,
        );
        check(room.endToEnd === data.endToEnd, "Refresh encryption settings");
        if (room.endToEnd)
          await validatePacket(
            room,
            readable({
              ...previous,
              content: data.content as string,
              sealed: data.sealed as boolean,
            }).content,
          );
      }
      return tx.message.update({
        where: { id, isDeleted: false },
        data,
        include,
      });
    });
    const result = readable(m);
    events.emit("message", result, true);
    return result;
  }
  async addReaction(id: string, userId: string, emoji: string) {
    check(["👍", "❤️", "😂", "🎉", "🔥"].includes(emoji));
    return this.update(id, userId, false, {
      reactions: {
        connectOrCreate: {
          where: { messageId_userId_emoji: { messageId: id, userId, emoji } },
          create: { userId, emoji },
        },
      },
    });
  }
  async removeReaction(id: string, userId: string, emoji: string) {
    return this.update(id, userId, false, {
      reactions: { deleteMany: { userId, emoji } },
    });
  }
}
