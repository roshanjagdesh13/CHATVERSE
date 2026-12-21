import { Arena } from "../game/arena";
import { MessagesService } from "../messages/messages.service";
import { EnvironmentType } from "@prisma/client";
import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class WorldsService {
  constructor(
    private prisma: PrismaService,
    private messages: MessagesService,
  ) {}

  async onModuleInit() {
    for (const environment of Object.values(EnvironmentType)) {
      if (environment === "DEFAULT") continue;
      await this.prisma.world.upsert({
        where: { id: environment },
        create: {
          id: environment,
          name: environment.replaceAll("_", " "),
          type: "SOCIAL",
          description: "Voxel world",
          environment,
        },
        update: {},
      });
    }
  }
  private pending = new Map<string, Promise<void>>();
  save(conversationId: string, arena: Arena) {
    const state = arena.checkpoint();
    arena.dirty = false;
    const previous = this.pending.get(conversationId) ?? Promise.resolve();
    const write = previous
      .catch(() => {})
      .then(async () => {
        await this.prisma.worldInstance.update({
          where: { conversationId },
          data: {
            environment: state.environment,
            worldId: state.environment,
            state,
          },
        });
      })
      .catch((error) => {
        arena.dirty = true;
        throw error;
      })
      .finally(() => {
        if (this.pending.get(conversationId) === write)
          this.pending.delete(conversationId);
      });
    this.pending.set(conversationId, write);
    return write;
  }
  async restore(conversationId: string) {
    await this.pending.get(conversationId);
    const saved = await this.prisma.worldInstance.findUniqueOrThrow({
      where: { conversationId },
    });
    return Arena.restore(saved.environment, saved.state);
  }
  async getWorlds() {
    return this.prisma.world.findMany({
      where: { isPublic: true },
      orderBy: { createdAt: "desc" },
    });
  }

  async getWorld(worldId: string) {
    const world = await this.prisma.world.findUnique({
      where: { id: worldId },
    });

    if (!world) {
      throw new NotFoundException("World not found");
    }

    return world;
  }

  private async visibleParticipants<T extends { userId: string }>(
    id: string,
    userId: string,
    participants: T[],
  ) {
    const room = await this.messages.getConversation(id, userId);
    const active = new Set(room.members.map((m) => m.userId));
    return participants.filter((p) => active.has(p.userId));
  }
  async getUserWorldInstances(userId: string) {
    const instances = await this.prisma.worldInstance.findMany({
      where: {
        participants: {
          some: { userId },
        },
        isActive: true,
      },
      include: {
        world: true,
        participants: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                displayName: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });
    const visible = [];
    for (const x of instances) {
      if (x.conversationId) {
        try {
          x.participants = await this.visibleParticipants(
            x.conversationId,
            userId,
            x.participants,
          );
        } catch {
          continue;
        }
      }
      visible.push({ ...x, state: null });
    }
    return visible;
  }

  async getWorldInstance(instanceId: string, userId: string) {
    const instance = await this.prisma.worldInstance.findUnique({
      where: { id: instanceId, participants: { some: { userId } } },
      include: {
        world: true,
        participants: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                displayName: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });

    if (!instance) {
      throw new NotFoundException("World instance not found");
    }

    if (instance.conversationId)
      instance.participants = await this.visibleParticipants(
        instance.conversationId,
        userId,
        instance.participants,
      );
    return { ...instance, state: null };
  }

  async joinOrCreateInstance(
    worldId: string,
    userId: string,
    conversationId?: string,
  ) {
    const world = await this.getWorld(worldId);

    // If conversationId provided, try to find or create instance for that conversation
    if (conversationId) {
      await this.messages.canPost(conversationId, userId);
      const instance = await this.prisma.worldInstance.upsert({
        where: { conversationId },
        create: { worldId, conversationId, environment: world.environment },
        update: { isActive: true },
      });
      // Add user as participant
      await this.prisma.worldParticipant.upsert({
        where: {
          worldInstanceId_userId: {
            worldInstanceId: instance.id,
            userId,
          },
        },
        create: {
          worldInstanceId: instance.id,
          userId,
          position: { x: 0, y: 0, z: 0 },
          rotation: { x: 0, y: 0, z: 0 },
          avatarState: {
            animation: "IDLE",
            expression: "NEUTRAL",
            velocity: { x: 0, y: 0, z: 0 },
          },
          isHost: false,
        },
        update: {
          leftAt: null,
        },
      });

      return { ...instance, state: null };
    }

    // Otherwise create a new instance
    const instance = await this.prisma.worldInstance.create({
      data: {
        worldId,
        environment: world.environment,
        isActive: true,
        participants: {
          create: {
            userId,
            position: { x: 0, y: 0, z: 0 },
            rotation: { x: 0, y: 0, z: 0 },
            avatarState: {
              animation: "IDLE",
              expression: "NEUTRAL",
              velocity: { x: 0, y: 0, z: 0 },
            },
            isHost: true,
          },
        },
      },
      include: {
        world: true,
        participants: true,
      },
    });

    return { ...instance, state: null };
  }
}
