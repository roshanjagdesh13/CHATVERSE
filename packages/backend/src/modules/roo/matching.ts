import type { Socket } from "socket.io";
import { check } from "../ai/ai.service";
import type { MessagesService } from "../messages/messages.service";
import { games } from "./dialogue";
type Ticket = { socket: Socket; game: string; until: number };
// Explicit, short-lived opt-in on dashboard sockets. Never recruit from online presence.
export class MatchQueue {
  private tickets = new Map<string, Ticket>();
  private serial = Promise.resolve();
  cancel(s: Socket) {
    const id = s.data.user.id;
    if (this.tickets.get(id)?.socket === s) this.tickets.delete(id);
  }
  find(s: Socket, game: string, service: MessagesService) {
    check(games.includes(game) && !s.data.room);
    check(
      Date.now() - (s.data.lastFind || 0) > 2000,
      "Please wait before searching again",
    );
    s.data.lastFind = Date.now();
    const uid = s.data.user.id;
    const ticket = { socket: s, game, until: Date.now() + 45000 };
    this.tickets.set(uid, ticket);
    const current = () =>
      s.connected &&
      this.tickets.get(uid) === ticket &&
      Date.now() < ticket.until;
    const run = this.serial.then(async () => {
      if (!current()) return;
      const candidates = new Map(
        [...this.tickets].filter(
          ([id, t]) =>
            id !== uid &&
            t.game === game &&
            t.socket.connected &&
            t.until > Date.now(),
        ),
      );
      const found = await service.match(uid, [...candidates.keys()], game);
      if (!found || !current()) return;
      const other = candidates.get(found.peer);
      if (
        !other?.socket.connected ||
        this.tickets.get(found.peer) !== other ||
        other.until <= Date.now()
      )
        return;
      for (const socket of [s, other.socket]) {
        this.cancel(socket);
        socket.emit("match:ready", { id: found.id });
      }
    });
    this.serial = run.catch(() => {});
    return run.catch((e) => {
      if (current()) this.cancel(s);
      throw e;
    });
  }
  expire() {
    for (const [uid, t] of this.tickets)
      if (t.until <= Date.now()) {
        this.tickets.delete(uid);
        t.socket.emit("match:expired");
      }
  }
}
