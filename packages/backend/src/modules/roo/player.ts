import type { Arena } from "../game/arena";
import { ROO } from "./dialogue";

export const profiles = {
  beginner: { delay: 800, lead: 0, run: Infinity, reach: 1.28 },
  intermediate: { delay: 350, lead: 0.1, run: 3.6, reach: 1.62 },
  advanced: { delay: 150, lead: 0.22, run: 2.2, reach: 1.84 },
};
export type Difficulty = keyof typeof profiles;
type View = Pick<
  Arena,
  "players" | "ball" | "beacon" | "environment" | "end" | "goalUntil"
>;

// The decision returns a single ordinary command. Only Arena applies movement and scores.
export class RooPlayer {
  private next = 0;
  private lastShot = 0;
  private turns = 0;
  private previous = "";
  private gesture = "";
  private lastPosition = "";
  constructor(
    public level: Difficulty,
    now: number,
  ) {
    this.next = now + profiles[level].delay;
  }
  mimic(action: string) {
    if (
      ["wave", "smile", "dance", "jump", "find seat", "stand"].includes(action)
    )
      this.gesture = action;
  }
  decide(view: View, now: number) {
    const me = view.players.get(ROO);
    if (!me || now < this.next) return;
    const profile = profiles[this.level];
    const football = view.environment === "FOOTBALL_STADIUM",
      dash = view.environment === "GAMING_ARENA";
    if (!football && !dash) {
      this.next = now + 650;
      const response = this.gesture;
      this.gesture = "";
      return response || undefined;
    }
    this.gesture = "";
    this.next = now + profile.delay;
    if (now >= view.end || now < view.goalUntil) return;
    this.turns++;
    const target = football ? view.ball : view.beacon;
    if (!target) return;
    const distance = Math.hypot(target.x - me.x, target.z - me.z);
    const player = [...view.players.values()].find((p) => p.id !== me.id);
    if (football && distance < profile.reach && now - this.lastShot >= 500) {
      this.lastShot = now;
      if (this.level === "beginner" && this.turns % 4 === 0) return "stop";
      const direction = me.team === 1 ? "left" : "right";
      if (Math.abs(target.z) > 1.52)
        return "kick " + (target.z > 0 ? "up" : "down");
      if (
        this.level === "advanced" &&
        player &&
        Math.abs(player.z - target.z) < 0.62 &&
        Math.abs(player.x - target.x) < 2.3 &&
        Math.abs(target.z) < 0.4
      )
        return player.z >= target.z ? "kick up" : "kick down";
      return "kick " + direction;
    }
    const lead = football ? profile.lead : 0;
    let dx = target.x + view.ball.vx * lead - me.x,
      dz = target.z + view.ball.vz * lead - me.z;
    // When chasing a fast pass, protect the goal-side lane instead of following its wake.
    if (
      football &&
      this.level === "advanced" &&
      distance > 3 &&
      player &&
      Math.abs(player.x - target.x) < 1.8
    )
      dx += me.team === 1 ? 1 : -1;
    const here = me.x.toFixed(2) + ":" + me.z.toFixed(2);
    let dir =
      Math.abs(dx) > Math.abs(dz)
        ? dx > 0
          ? "right"
          : "left"
        : dz > 0
          ? "down"
          : "up";
    if (here === this.lastPosition && dir === this.previous) {
      dir =
        dir === "left" || dir === "right"
          ? me.z < 1
            ? "down"
            : "up"
          : me.x < 0
            ? "right"
            : "left";
    }
    this.lastPosition = here;
    this.previous = dir;
    return (distance > profile.run ? "run " : "walk ") + dir;
  }
}
