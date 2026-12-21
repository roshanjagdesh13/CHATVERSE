import { MatchQueue } from "../roo/matching";
import { iceConfig } from "./ice";
import { cookie, accessCookie } from "../auth/browser-session";
import { WebSocketGateway, WebSocketServer } from "@nestjs/websockets";
import { JwtService } from "@nestjs/jwt";
import { Server, Socket } from "socket.io";
import { AuthService } from "../auth/auth.service";
import { UsersService } from "../users/users.service";
import { MessagesService } from "../messages/messages.service";
import { events, check } from "../ai/ai.service";
import { GameService } from "../game/game.service";
import { Arena } from "../game/arena";
import { WorldsService } from "../worlds/worlds.service";
import { HttpException } from "@nestjs/common";
@WebSocketGateway({
  transports: ["websocket"],
  maxHttpBufferSize: 16384,
  allowRequest: (req, cb) =>
    cb(
      null,
      !req.headers.origin ||
        req.headers.origin ===
          (process.env.CORS_ORIGIN || "http://127.0.0.1:3300"),
    ),
})
export class ChatGateway {
  @WebSocketServer() io: Server;
  constructor(
    private jwt: JwtService,
    private auth: AuthService,
    private users: UsersService,
    private messages: MessagesService,
    private game: GameService,
    private worlds: WorldsService,
  ) {}
  private queue = new MatchQueue();
  timer: NodeJS.Timeout;
  private saveTimer: NodeJS.Timeout;
  private persist(id: string, room: Arena) {
    return this.worlds.save(id, room).catch(() => {
      counts.world_save_errors++;
      this.io.to(id).emit("notice", "World save failed");
    });
  }
  afterInit(io: Server) {
    io.use(async (s, next) => {
      try {
        const token = this.jwt.verify(
          s.handshake.headers.origin
            ? cookie(s.handshake.headers.cookie, accessCookie)
            : s.handshake.auth.token,
        );
        s.data.user = await this.auth.validateJwtPayload(token);
        if (
          s.data.user.access !== "active" ||
          (await this.auth.suspended(s.data.user.id))
        )
          throw Error();
        s.data.token = token;
        next();
      } catch {
        next(new Error("Sign in again"));
      }
    });
    events.on("notify", (ids: string[]) =>
      io.to(ids.map((x) => "user:" + x)).emit("notify"),
    );
    events.on("message", (m, updating = false) =>
      io.to(m.conversationId).emit("message:new", m, updating),
    );
    events.on("read", (m) => io.to(m.conversationId).emit("read", m));
    events.on("revoke", (id, sid) => {
      for (const s of io.sockets.sockets.values())
        if (s.data.user.id === id && (!sid || s.data.token.sid === sid))
          s.disconnect(true);
    });
    events.on("roster", (id: string) => io.to(id).emit("roster"));
    events.on("removeMember", (id: string, userId: string) => {
      for (const socket of io.sockets.sockets.values()) {
        if (socket.data.room === id && socket.data.user.id === userId) {
          this.leave(socket);
          socket.emit("membership:ended", id);
        }
      }
    });
    events.on("roo:settings", (settings, start) => {
      const room = this.game.rooms.get(settings.id);
      if (!room || !settings.rooOwnerId) return;
      room.enableRoo(settings.rooLevel, settings.rooMode === "practice");
      if (start && settings.matchGame) room.change(settings.matchGame, true);
      this.publish(settings.id);
    });
    events.on("room:changed", (id: string) => this.publish(id));
    events.on("scene", (id, scene) => {
      const room = this.game.rooms.get(id);
      if (room) {
        room.change(scene, false);
        this.publish(id);
        void this.persist(id, room);
      }
    });
    this.saveTimer = setInterval(() => {
      this.queue.expire();
      for (const [id, room] of this.game.rooms)
        if (room.dirty) void this.persist(id, room);
    }, 3000);
    this.timer = setInterval(() => {
      for (const [id, room] of this.game.rooms)
        if (room.step()) {
          room.dirty = true;
          this.publish(id);
        }
    }, 50);
  }
  async onModuleDestroy() {
    clearInterval(this.saveTimer);
    clearInterval(this.timer);
    await Promise.all(
      [...this.game.rooms].map(([id, room]) => this.persist(id, room)),
    );
  }
  publish(id: string) {
    const room = this.game.rooms.get(id);
    if (room) this.io.to("world:" + id).emit("state", room.snapshot());
  }
  endVoice(s: Socket) {
    const id = s.data.room;
    if (!id || !s.data.voice) return;
    s.data.voice = false;
    s.leave("voice:" + id);
    s.to("voice:" + id).emit("voice:left", s.id);
    this.io
      .to(id)
      .emit(
        "voice:count",
        this.io.sockets.adapter.rooms.get("voice:" + id)?.size || 0,
      );
  }
  leave(s: Socket) {
    this.endVoice(s);
    const id = s.data.room;
    if (!id) return;
    s.leave(id);
    this.exitWorld(s);
    s.data.room = null;
  }
  private exitWorld(s: Socket) {
    const id = s.data.room,
      uid = s.data.user.id;
    if (!s.rooms.has("world:" + id)) return;
    s.leave("world:" + id);
    const room = this.game.rooms.get(id);
    if (!room) return;
    if (
      !Array.from(this.io.sockets.sockets.values()).some(
        (other) =>
          other !== s &&
          other.data.room === id &&
          other.data.user.id === uid &&
          other.rooms.has("world:" + id),
      )
    )
      room.leave(uid);
    if (!room.players.size) {
      void this.persist(id, room);
      this.game.rooms.delete(id);
    } else this.publish(id);
  }
  handleConnection(s: Socket) {
    counts.socket_connections++;
    s.once("disconnect", () => counts.socket_connections--);
    const uid = s.data.user.id;
    s.join("user:" + uid);
    this.users.setUserOnline(uid).catch(() => s.disconnect());
    const audit = setInterval(async () => {
      try {
        if (
          (await this.auth.validateJwtPayload(s.data.token)).access !==
            "active" ||
          (await this.auth.suspended(uid))
        )
          throw Error();
        if (s.data.room) await this.messages.canPost(s.data.room, uid);
      } catch {
        s.disconnect(true);
      }
    }, 15000);
    const expiry = setTimeout(
      () => {
        s.emit("expired");
        s.disconnect(true);
      },
      Math.max(0, s.data.token.exp * 1000 - Date.now()),
    );
    let count = 0,
      window = 0,
      joining = false;
    // After disconnect, Socket.IO has already dropped world membership.
    // Release avatars and voice while we can still identify the final tab.
    s.on("disconnecting", () => {
      this.queue.cancel(s);
      this.leave(s);
    });
    s.on("disconnect", () => {
      clearTimeout(expiry);
      clearInterval(audit);
      if (!this.io.sockets.adapter.rooms.has("user:" + uid))
        this.users.setUserOffline(uid).catch(() => {});
    });
    s.onAny(async (event, data, ack) => {
      const reply = typeof ack === "function" ? ack : () => {};
      try {
        if (Date.now() - window > 1000) {
          window = Date.now();
          count = 0;
        }
        if (++count > 30) {
          reply({ error: "Slow down" });
          return;
        }
        if (event === "match:cancel") {
          this.queue.cancel(s);
          return reply({ ok: true });
        }
        if (event === "match:find") {
          await this.queue.find(s, data?.game, this.messages);
          return reply({ ok: true });
        }
        if (event === "conversation:join") {
          this.queue.cancel(s);
          check(!joining);
          joining = true;
          try {
            const id = data?.conversationId;
            check(typeof id === "string" && id.length > 0);
            const instance =
              data.world === false
                ? null
                : await this.worlds.joinOrCreateInstance("GARDEN", uid, id);
            if (!s.connected) return;
            const latest = await this.messages.canPost(id, uid);
            const user = latest.members.find((m) => m.userId === uid).user;
            if (!s.connected) return;
            if (s.data.room !== id) this.leave(s);
            else if (!instance) this.exitWorld(s);
            s.data.room = id;
            s.data.roo = !!latest.rooOwnerId;
            s.join(id);
            s.emit(
              "voice:count",
              this.io.sockets.adapter.rooms.get("voice:" + id)?.size || 0,
            );
            if (instance && !s.rooms.has("world:" + id)) {
              const loaded =
                this.game.rooms.get(id) ?? (await this.worlds.restore(id));
              if (!s.connected || s.data.room !== id) return;
              const room = this.game.rooms.get(id) ?? loaded;
              this.game.rooms.set(id, room);
              room.join(user);
              if (latest.rooOwnerId)
                room.enableRoo(
                  latest.rooLevel as import("../roo/player").Difficulty,
                  latest.rooMode === "practice",
                );
              if (latest.matchGame && (!room.manual || data.startGame === true))
                room.change(
                  latest.matchGame as import("@prisma/client").EnvironmentType,
                  true,
                );
              s.join("world:" + id);
              this.publish(id);
              s.to("world:" + id).emit("arrival", user.username);
            }
          } finally {
            joining = false;
          }
        } else {
          const id = s.data.room;
          check(id && s.rooms.has(id), "Join a conversation first");
          if (event === "scene:summary") {
            check(
              Date.now() - (s.data.lastSummary || 0) > 2000,
              "Wait before refreshing",
            );
            s.data.lastSummary = Date.now();
            await this.messages.canPost(id, uid);
            check(s.connected && s.data.room === id);
            const state = this.game.rooms.get(id)?.snapshot();
            return reply({
              ok: true,
              summary: state
                ? {
                    environment: state.environment,
                    count: state.players.length,
                    score: ["FOOTBALL_STADIUM", "GAMING_ARENA"].includes(
                      state.environment,
                    )
                      ? state.score
                      : undefined,
                  }
                : null,
            });
          }
          if (event === "cue") {
            check(!s.data.roo, "Cues are for people only");
            check(
              ["Please type", "One moment", "Please repeat", "Ready"].includes(
                data,
              ),
            );
            check(
              Date.now() - (s.data.lastCue || 0) > 4000,
              "Wait a moment between cues",
            );
            s.data.lastCue = Date.now();
            await this.messages.canPost(id, uid);
            check(s.connected && s.data.room === id);
            this.io
              .to(id)
              .emit("cue", { name: s.data.user.username, text: data });
            return reply({ ok: true });
          }
          if (event.startsWith("voice:"))
            check(!s.data.roo, "Voice is for people only");
          if (event === "voice:config") return reply(iceConfig());
          if (event === "conversation:leave") this.leave(s);
          else if (event === "voice:join") {
            check(!s.data.voice);
            const channel = "voice:" + id;
            const existing = [
              ...(this.io.sockets.adapter.rooms.get(channel) || []),
            ];
            check(existing.length < 6, "Voice room full");
            s.data.voice = true;
            s.join(channel);
            this.io.to(id).emit("voice:count", existing.length + 1);
            for (const other of existing)
              this.io.to(other).emit("voice:signal", { from: s.id });
          } else if (event === "voice:leave") this.endVoice(s);
          else if (event === "voice:signal") {
            const peer = this.io.sockets.sockets.get(data?.to);
            check(
              peer &&
                peer !== s &&
                peer.data.room === id &&
                s.data.voice &&
                peer.data.voice,
            );
            const { type, sdp } = data.sdp;
            check(
              ["offer", "answer"].includes(type) &&
                typeof sdp === "string" &&
                sdp.includes("m=audio") &&
                !/m=(video|application)/.test(sdp),
            );
            peer.emit("voice:signal", { from: s.id, sdp: { type, sdp } });
          } else if (event === "typing")
            s.to(id).emit("typing", { userId: uid, active: data === true });
          else if (event === "message:send")
            await this.messages.sendMessage(id, uid, data.content);
          else {
            const room = this.game.rooms.get(id);
            check(room && s.rooms.has("world:" + id));
            if (event === "scene") {
              if (data === "AUTO") room.manual = false;
              else room.change(data, true);
              await this.persist(id, room);
            } else if (event === "command") room.command(uid, data);
            else throw new Error();
            this.publish(id);
          }
        }
        reply({ ok: true });
      } catch (e) {
        const message =
          e instanceof HttpException ? e.message : "Invalid action";
        reply({ error: message });
        s.emit("notice", message);
      }
    });
  }
}

import { counts } from "../operations";
