import { ForbiddenException, HttpException } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@prisma/client";
import { check, events } from "../ai/ai.service";
import { ROO, games, levels } from "./dialogue";
type Tx = Prisma.TransactionClient;
export async function eraseRoo(tx: Tx, rooOwnerId: string) {
  const room = await tx.conversation.findUnique({
    where: { rooOwnerId },
    select: { id: true },
  });
  if (!room) return;
  await tx.worldInstance.deleteMany({ where: { conversationId: room.id } });
  await tx.conversation.delete({ where: { id: room.id } });
}
export async function eligible(tx: Tx, userId: string) {
  const account = await tx.user.findFirst({
    where: {
      id: userId,
      adultConfirmedAt: { not: null },
      allowMessages: true,
      restrictions: {
        none: {
          restrictionType: { not: "WARNING" },
          OR: [
            { isPermanent: true },
            { expiresAt: null },
            { expiresAt: { gt: new Date() } },
          ],
        },
      },
    },
    select: { id: true },
  });
  if (!account)
    throw new ForbiddenException(
      "An eligible adult account with messages enabled is required.",
    );
}
const limits = new Map<string, { end: number; count: number }>();
export function throttle(user: string) {
  const now = Date.now();
  if (limits.size > 1000)
    for (const [key, entry] of limits) if (entry.end <= now) limits.delete(key);
  let entry = limits.get(user);
  if (!entry || entry.end <= now) {
    entry = { end: now + 30000, count: 0 };
    limits.set(user, entry);
  }
  if (++entry.count > 16)
    throw new HttpException("Give Roo a moment. Try again in 30 seconds.", 429);
}
export async function manage(db: PrismaClient, userId: string, body: any) {
  const {
    action,
    id,
    level = "intermediate",
    mode = "chat",
    game = "FOOTBALL_STADIUM",
  } = body;
  check(
    levels.includes(level) &&
      games.includes(game) &&
      ["chat", "play", "practice"].includes(mode),
  );
  if (action === "start") throttle("open:" + userId);
  const config = {
    rooMode: mode,
    rooLevel: level,
    matchGame: mode === "chat" ? null : game,
  };
  const room = await db.$transaction(async (tx) => {
    if (action === "start") {
      await eligible(tx, userId);
      await tx.user.upsert({
        where: { id: ROO },
        update: {},
        create: {
          id: ROO,
          email: "system:roo",
          username: "Roo",
          displayName: "Roo · Computer",
          password: "!",
          allowInvites: false,
          allowRequests: false,
        },
      });
      return tx.conversation.upsert({
        where: { rooOwnerId: userId },
        create: {
          ...config,
          type: "DIRECT",
          name: "Roo · Computer",
          rooOwnerId: userId,
          members: { create: [{ userId, role: "OWNER" }, { userId: ROO }] },
        },
        update: { ...config, rooEnded: false, updatedAt: new Date() },
      });
    }
    check(
      typeof id === "string" &&
        ["mute", "unmute", "end", "delete", "level"].includes(action),
    );
    const current = await tx.conversation.findUnique({ where: { id } });
    if (current?.rooOwnerId !== userId) throw new ForbiddenException();
    if (action === "delete") {
      await eraseRoo(tx, userId);
      return current;
    }
    return tx.conversation.update({
      where: { id },
      data:
        action === "level"
          ? { rooLevel: level }
          : action === "end"
            ? { rooEnded: true }
            : { rooMuted: action === "mute" },
    });
  });
  if (action === "delete" || action === "end")
    events.emit("removeMember", room.id, userId);
  else {
    events.emit("roster", room.id);
    events.emit("roo:settings", room, action === "start");
  }
  events.emit("notify", [userId]);
  return { id: room.id, muted: room.rooMuted, level: room.rooLevel };
}
export async function matchFriends(
  db: PrismaClient,
  userId: string,
  others: string[],
  game: string,
) {
  check(games.includes(game));
  return db.$transaction(async (tx) => {
    await eligible(tx, userId);
    if (!others.length) return;
    const friend = await tx.friend.findFirst({
      where: {
        userId,
        friendId: { in: others },
        friend: {
          allowMessages: true,
          adultConfirmedAt: { not: null },
          friends: { some: { friendId: userId } },
          blockedUsers: { none: { blockedUserId: userId } },
          blockedBy: { none: { userId } },
          restrictions: {
            none: {
              restrictionType: { not: "WARNING" },
              OR: [
                { isPermanent: true },
                { expiresAt: null },
                { expiresAt: { gt: new Date() } },
              ],
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    if (!friend) return;
    const ids = [userId, friend.friendId];
    const directKey = "match:" + game + ":" + ids.slice().sort().join(":");
    const room = await tx.conversation.upsert({
      where: { directKey },
      create: {
        directKey,
        type: "DIRECT",
        matchGame: game,
        members: { create: ids.map((userId) => ({ userId })) },
      },
      update: { updatedAt: new Date() },
    });
    return { id: room.id, peer: friend.friendId };
  });
}
