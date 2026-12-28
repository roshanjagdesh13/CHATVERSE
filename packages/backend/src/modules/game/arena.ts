import { RooPlayer, Difficulty } from "../roo/player";
import { ROO } from "../roo/dialogue";
import { routeToSeat, Point } from "./navigation";
import { fixtures, overlaps } from "@chatverse/shared/dist/fixtures";
import { EnvironmentType } from "@prisma/client";
import { check, safe } from "../ai/ai.service";
type Player = {
  id: string;
  username: string;
  team: number;
  seated?: boolean;
  avatarCustomization: unknown;
  x: number;
  z: number;
  dx: number;
  dz: number;
  until: number;
  pose: string;
  poseEnd: number;
  speed: number;
};
const ball = () => ({ x: 0, z: 0, vx: 0, vz: 0 });
const clamp = (n: number, r: number) => Math.max(-r, Math.min(r, n));
const directions: Record<string, number[]> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
  forward: [0, -1],
  back: [0, 1],
  backward: [0, 1],
};
export class Arena {
  players = new Map<string, Player>();
  private cpu?: RooPlayer;
  private practice = false;
  private waiting = false;
  private pausedAt = 0;
  private remaining: number | undefined;
  private resume(now: number) {
    if (this.pausedAt) {
      this.end += Math.max(0, now - this.pausedAt);
      this.pausedAt = 0;
    }
  }
  private static targets = [
    [0, 4],
    [-6, 1],
    [5, 3],
    [0, -1],
    [7, 1],
    [-4, 4],
    [2, 1],
    [-7, 2],
    [5, 4],
  ];
  get beacon() {
    if (this.environment !== "GAMING_ARENA" || this.score.some((n) => n >= 5))
      return null;
    const [x, z] =
      Arena.targets[(this.score[0] + this.score[1]) % Arena.targets.length];
    return { x, z };
  }
  enableRoo(level: Difficulty, practice = false, now = Date.now()) {
    if (!this.cpu) {
      this.join({
        id: ROO,
        username: "Roo · Computer",
        avatarCustomization: {
          skinTone: "#b96c47",
          hairColor: "#322440",
          hairStyle: "cap",
          clothingColor: "#e95c52",
        },
      });
      this.cpu = new RooPlayer(level, now);
      this.waiting = practice;
    }
    if (this.practice !== practice) this.waiting = practice;
    this.practice = practice;
    this.cpu.level = level;
    if (this.remaining !== undefined) {
      this.end = now + this.remaining;
      this.remaining = undefined;
    }
    if (this.waiting && !this.pausedAt) this.pausedAt = now;
    if (!this.waiting) this.resume(now);
  }
  ball = ball();
  score = [0, 0];
  end = 0;
  door = false;
  lit = true;
  car = { x: 0, z: 3, driver: "" };
  private routes = new Map<string, { seat: Point; steps: Point[] }>();
  private spawn(id: string) {
    for (let i = 0; i < 100; i++) {
      const x = (i % 2 ? 1 : -1) * (1 + Math.floor(i / 10) * 0.85);
      const z = Math.floor((i % 10) / 2) * 1.25;
      if (this.free(x, z, id)) return { x, z };
    }
    throw new Error("No safe spawn");
  }
  private objects = fixtures(this.environment);
  private free(x: number, z: number, id: string) {
    return (
      !(
        this.environment === "CITY_STREET" &&
        Math.abs(this.car.x - x) < 1.8 &&
        Math.abs(this.car.z - z) < 1.1
      ) &&
      !this.objects.some((f) => overlaps(f, x, z)) &&
      ![...this.players.values()].some(
        (p) => p.id !== id && Math.hypot(x - p.x, z - p.z) < 0.78,
      )
    );
  }
  lastChange = 0;
  goalUntil = 0;
  manual = false;
  private positions = new Map<string, { x: number; z: number; team: number }>();
  goals: { team: number; at: number }[] = [];
  dirty = false;
  leave(id: string) {
    const player = this.players.get(id);
    if (!player) return;
    this.positions.set(id, { x: player.x, z: player.z, team: player.team });
    this.routes.delete(id);
    if (this.car.driver === id) this.car.driver = "";
    this.players.delete(id);
    if (id === ROO) {
      this.remaining = Math.max(0, this.end - (this.pausedAt || Date.now()));
      this.pausedAt = 0;
      this.cpu = undefined;
    } else if (this.cpu && this.players.size === 1) this.leave(ROO);
    this.dirty = true;
  }
  checkpoint() {
    const positions = new Map(this.positions);
    for (const [id, p] of this.players)
      positions.set(id, { x: p.x, z: p.z, team: p.team });
    return {
      version: 1,
      ...(this.remaining !== undefined || this.cpu
        ? {
            remaining:
              this.remaining ??
              Math.max(0, this.end - (this.pausedAt || Date.now())),
          }
        : {}),
      environment: this.environment,
      manual: this.manual,
      lit: this.lit,
      carX: this.car.x,
      door: this.door,
      score: [...this.score],
      ball: { ...this.ball },
      end: this.end,
      goals: [...this.goals],
      lastChange: this.lastChange,
      positions: Object.fromEntries(positions),
    };
  }
  static restore(environment: EnvironmentType, value: unknown) {
    const arena = new Arena(environment);
    if (!value || typeof value !== "object") return arena;
    const v = value as ReturnType<Arena["checkpoint"]>;
    if (
      v.version !== 1 ||
      v.environment !== environment ||
      !Array.isArray(v.score) ||
      v.score.length !== 2 ||
      !v.score.every(Number.isSafeInteger) ||
      !Number.isFinite(v.end) ||
      !v.ball ||
      ![v.ball.x, v.ball.z, v.ball.vx, v.ball.vz].every(Number.isFinite)
    )
      return arena;
    arena.end = v.end;
    if (
      Number.isFinite(v.remaining) &&
      v.remaining >= 0 &&
      v.remaining <= 180000
    )
      arena.remaining = v.remaining;
    arena.score = v.score;
    arena.ball = { ...v.ball };
    arena.lit = v.lit !== false;
    arena.car.x = Number.isFinite(v.carX) ? clamp(v.carX, 8) : 0;
    arena.door = v.door === true;
    arena.manual = v.manual === true;
    arena.lastChange = v.lastChange || 0;
    arena.goals = Array.isArray(v.goals) ? v.goals : [];
    for (const [id, p] of Object.entries(v.positions || {})) {
      if (p && Number.isFinite(p.x) && Number.isFinite(p.z))
        arena.positions.set(id, {
          x: clamp(p.x, 9.45),
          z: clamp(p.z, 5.5),
          team: p.team === 1 ? 1 : 0,
        });
    }
    return arena;
  }
  constructor(public environment: EnvironmentType = "GARDEN") {
    this.restart();
  }
  restart() {
    this.goals = [];
    this.waiting = this.practice;
    this.dirty = true;
    this.score = [0, 0];
    this.ball = ball();
    this.end = Date.now() + 180000;
    this.pausedAt = this.waiting ? this.end - 180000 : 0;
    this.goalUntil = 0;
  }
  change(scene: EnvironmentType, manual: boolean) {
    check(
      Object.values(EnvironmentType).includes(scene) && scene !== "DEFAULT",
    );
    if (!manual && (this.manual || Date.now() - this.lastChange < 8000)) return;
    this.manual = manual;
    if (this.environment === scene) return;
    this.environment = scene;
    this.lit = true;
    this.car = { x: 0, z: 3, driver: "" };
    this.routes.clear();
    this.objects = fixtures(scene);
    for (const p of this.players.values()) {
      p.seated = false;
      p.pose = "stand";
      p.until = 0;
      if (!this.free(p.x, p.z, p.id)) Object.assign(p, this.spawn(p.id));
    }
    this.lastChange = Date.now();
    this.restart();
    this.door = false;
  }
  join(user: { id: string; username: string; avatarCustomization: unknown }) {
    if (this.players.has(user.id)) return;
    const i = this.players.size;
    const saved = this.positions.get(user.id);
    this.dirty = true;
    const team =
      saved?.team ??
      ([...this.players.values()].filter((x) => x.team === 0).length > i / 2
        ? 1
        : 0);
    const spawn =
      saved && this.free(saved.x, saved.z, user.id)
        ? { x: saved.x, z: saved.z }
        : this.spawn(user.id);
    this.players.set(user.id, {
      id: user.id,
      username: user.username,
      avatarCustomization: user.avatarCustomization,
      ...spawn,
      team,
      dx: team ? -1 : 1,
      dz: 0,
      until: 0,
      pose: "stand",
      poseEnd: 0,
      speed: 0,
    });
  }
  command(id: string, text: string, now = Date.now()) {
    const p = this.players.get(id);
    check(p, "Enter the world first");
    this.dirty = true;
    const input = safe(text, 90)
      .toLowerCase()
      .replace(/^(please |\/)/, "")
      .replace(/[.!]$/, "")
      .replace(/\b(the |ball |to |my )/g, "")
      .replace(/ ball$/, "")
      .trim();
    if (id !== ROO && this.cpu) {
      this.waiting = false;
      this.resume(now);
      if (
        this.environment !== "FOOTBALL_STADIUM" &&
        this.environment !== "GAMING_ARENA"
      )
        this.cpu.mimic(input);
    }
    if (input === "restart" && this.environment === "GAMING_ARENA") {
      check(!this.beacon || now >= this.end, "Finish the race first");
      this.restart();
      return;
    }
    const move =
      /^(?:(move|go|walk|run|kick|shoot) )?(left|right|up|down|forward|back|backward)$/.exec(
        input,
      );
    const action = move ? move[1] || "walk" : input;
    const [dx, dz] = move ? directions[move[2]] : [p.dx, p.dz];
    if (
      [
        "turn on lamp",
        "turn off lamp",
        "toggle lamp",
        "lights on",
        "lights off",
      ].includes(action)
    ) {
      check(this.environment !== "FOOTBALL_STADIUM", "No lamp here");
      this.lit = action === "toggle lamp" ? !this.lit : action.includes("on");
      return;
    }
    if (action === "find seat") {
      check(
        !p.seated && this.car.driver !== id && !this.routes.has(id),
        "Already seated or moving",
      );
      const seats = this.objects.filter(
        (o) =>
          o.kind === "seat" &&
          ![...this.routes.entries()].some(
            ([owner, r]) => r.seat === o && !(this.cpu && id !== ROO && owner === ROO),
          ) &&
          ![...this.players.values()].some(
            (q) => q.id !== id && Math.hypot(q.x - o.x, q.z - o.z) < 0.8,
          ),
      );
      const route = routeToSeat(p, seats, (x, z) => this.free(x, z, id));
      check(route, "No reachable empty seats");
      // If Roo is already walking to a seat, a newly accepted human request
      // takes priority. Release only the computer's earlier reservation and
      // leave Roo where it actually is; its queued mimic will replan later.
      if (this.cpu && id !== ROO && this.routes.delete(ROO)) {
        const computer = this.players.get(ROO);
        if (computer) {
          computer.pose = "stand";
          computer.poseEnd = 0;
          computer.until = 0;
        }
      }
      this.routes.set(id, route);
      p.until = 0;
      p.pose = "walk";
      p.poseEnd = Number.MAX_SAFE_INTEGER;
      return;
    }
    this.routes.delete(id);
    if (action === "enter car") {
      check(
        this.environment === "CITY_STREET" && !this.car.driver,
        "Car unavailable",
      );
      check(
        Math.hypot(p.x - this.car.x, p.z - this.car.z) < 2,
        "Move closer to the car",
      );
      this.car.driver = id;
      p.x = this.car.x;
      p.z = this.car.z;
      p.pose = "sit";
      p.poseEnd = Number.MAX_SAFE_INTEGER;
      p.until = 0;
      return;
    }
    if (this.car.driver === id) {
      if (action === "exit car") {
        check(this.free(p.x, p.z - 1.6, id), "Exit blocked");
        p.z -= 1.6;
        p.pose = "stand";
        this.car.driver = "";
        p.until = 0;
        return;
      }
      check(
        move && dx !== 0 && ["walk", "move", "go", "run"].includes(action),
        "Drive left or right, or exit car",
      );
      p.dx = dx;
      p.dz = 0;
      p.speed = 8;
      p.until = now + 340;
      return;
    }
    if (["sit", "sit on chair", "sit down"].includes(action)) {
      const seat = this.objects
        .filter(
          (o) =>
            o.kind === "seat" &&
            ![...this.routes.values()].some((r) => r.seat === o) &&
            !Array.from(this.players.values()).some(
              (q) => q.id !== p.id && Math.hypot(q.x - o.x, q.z - o.z) < 0.8,
            ),
        )
        .sort(
          (a, b) =>
            Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(p.x - b.x, p.z - b.z),
        )[0];
      if (seat && Math.hypot(p.x - seat.x, p.z - seat.z) < 2) {
        p.x = seat.x;
        p.z = seat.z;
        p.seated = true;
        p.dx = 0;
        p.dz = 1;
      } else check(action === "sit", "Move closer to an empty chair");
      p.pose = "sit";
      p.poseEnd = Number.MAX_SAFE_INTEGER;
      p.until = now;
      return;
    }
    if (p.seated) {
      const adjacent = [
        [0, 1.1],
        [1.1, 0],
        [-1.1, 0],
        [0, -1.1],
      ].find(
        ([x, z]) =>
          Math.abs(p.z + z) <= 5.5 &&
          Math.abs(p.x + x) <= 9.45 &&
          this.free(p.x + x, p.z + z, p.id),
      );
      check(adjacent, "No space to stand");
      p.x += adjacent[0];
      p.z += adjacent[1];
      p.seated = false;
    }
    if (["move", "go", "walk", "run"].includes(action) && move) {
      Object.assign(p, {
        dx,
        dz,
        speed: action === "run" ? 7 : 4,
        until: now + 340,
        pose: "walk",
        poseEnd: now + 340,
      });
      return;
    }
    if (action === "stop") {
      p.until = now;
      p.pose = "stand";
      return;
    }
    if (["sit", "stand", "jump", "wave", "dance", "smile"].includes(action)) {
      p.pose = action;
      p.poseEnd =
        action === "sit"
          ? Number.MAX_SAFE_INTEGER
          : now + (action === "jump" ? 650 : 2000);
      p.until = now;
      return;
    }
    if (["open door", "close door"].includes(action)) {
      check(this.environment !== "FOOTBALL_STADIUM");
      this.door = action === "open door";
      return;
    }
    check(
      this.environment === "FOOTBALL_STADIUM",
      "Choose the football stadium",
    );
    if (action === "restart") {
      check(now >= this.end, "Finish the match first");
      this.restart();
      return;
    }
    check(
      action === "kick" || action === "shoot",
      "Try run left, wave or kick right",
    );
    check(
      now < this.end &&
        now >= this.goalUntil &&
        Math.hypot(p.x - this.ball.x, p.z - this.ball.z) < 1.9,
      "Move closer to the ball during play",
    );
    Object.assign(p, { dx, dz, pose: "kick", poseEnd: now + 350, until: now });
    this.ball.vx = dx * 16;
    this.ball.vz = dz * 16;
  }
  step(now = Date.now()) {
    let dirty = false;
    if (this.cpu && this.waiting) return false;
    if (this.cpu && !this.waiting) {
      // The computer mirrors social gestures, including automatic seating.
      // Wait for a human's reserved seat route to finish before consuming the
      // mirrored gesture: two moving avatars can otherwise block each other's
      // routes and silently cancel both. Competitive game decisions remain
      // unchanged and normal collision checks still apply to every step.
      const humanSeatInProgress =
        this.environment !== "FOOTBALL_STADIUM" &&
        this.environment !== "GAMING_ARENA" &&
        [...this.routes.keys()].some((id) => id !== ROO);
      const command = humanSeatInProgress
        ? undefined
        : this.cpu.decide(this, now);
      if (command) {
        try {
          this.command(ROO, command, now);
          dirty = true;
        } catch {
          /* A shared seat or a shot may no longer be available. */
        }
      }
    }
    for (const p of this.players.values()) {
      const route = this.routes.get(p.id);
      if (route) {
        dirty = true;
        const next = route.steps[0];
        if (!next) {
          this.routes.delete(p.id);
          if (
            ![...this.players.values()].some(
              (q) =>
                q !== p &&
                Math.hypot(q.x - route.seat.x, q.z - route.seat.z) < 0.8,
            )
          ) {
            Object.assign(p, {
              x: route.seat.x,
              z: route.seat.z,
              pose: "sit",
              seated: true,
              dx: 0,
              dz: 1,
            });
          } else p.pose = "stand";
        } else {
          const dist = Math.hypot(next.x - p.x, next.z - p.z);
          const dx = (next.x - p.x) / dist,
            dz = (next.z - p.z) / dist;
          const x = p.x + dx * Math.min(0.25, dist),
            z = p.z + dz * Math.min(0.25, dist);
          if (!this.free(x, z, p.id)) {
            this.routes.delete(p.id);
            p.pose = "stand";
          } else {
            Object.assign(p, { x, z, dx, dz });
            if (dist <= 0.25001) route.steps.shift();
          }
        }
        continue;
      }
      if (p.until > now) {
        const x = clamp(p.x + p.dx * p.speed * 0.05, 9.45),
          z = clamp(p.z + p.dz * p.speed * 0.05, 5.5);
        if (this.car.driver === p.id) {
          const target = clamp(x, 8);
          if (
            ![...this.players.values()].some(
              (q) =>
                q !== p &&
                Math.abs(q.x - target) < 1.85 &&
                Math.abs(q.z - this.car.z) < 1.1,
            )
          )
            p.x = this.car.x = target;
        } else if (
          this.free(x, z, p.id) &&
          !(
            this.environment === "CITY_STREET" &&
            Math.abs(this.car.x - x) < 1.8 &&
            Math.abs(this.car.z - z) < 1.05
          )
        ) {
          p.x = x;
          p.z = z;
        }
        dirty = true;
      }
      if (p.pose !== "stand" && p.poseEnd <= now) {
        p.pose = "stand";
        dirty = true;
      }
    }
    const target = this.beacon;
    if (target && now < this.end && this.players.size > 1) {
      const arrivals = [...this.players.values()]
        .map((p) => ({
          team: p.team,
          d: Math.hypot(p.x - target.x, p.z - target.z),
        }))
        .filter((x) => x.d < 0.95)
        .sort((a, b) => a.d - b.d);
      if (arrivals.length && arrivals[0].d !== arrivals[1]?.d) {
        this.score[arrivals[0].team]++;
        dirty = true;
        if (!this.beacon) this.end = now;
      }
    }
    const b = this.ball;
    if (
      this.environment !== "FOOTBALL_STADIUM" ||
      now >= this.end ||
      (!b.vx && !b.vz)
    )
      return dirty;
    for (let i = 0; i < 4; i++) {
      b.x += b.vx / 80;
      b.z += b.vz / 80;
      if (Math.abs(b.z) > 5.7) {
        b.z = clamp(b.z, 5.7);
        b.vz *= -0.78;
      }
      if (Math.abs(b.x) > 10) {
        if (Math.abs(b.z) < 1.65) {
          const team = b.x > 0 ? 0 : 1;
          this.score[team]++;
          this.goals.push({
            team,
            at: Math.max(0, 180 - Math.ceil((this.end - now) / 1000)),
          });
          for (const p of this.players.values())
            if (p.team === team) {
              p.pose = "dance";
              p.poseEnd = now + 1400;
              p.until = now;
            }
          this.goalUntil = now + 1400;
          this.ball = ball();
          return true;
        }
        b.x = clamp(b.x, 10);
        b.vx *= -0.78;
      }
      for (const p of this.players.values()) {
        const x = b.x - p.x,
          z = b.z - p.z,
          r = Math.hypot(x, z),
          dot = b.vx * x + b.vz * z;
        if (r < 0.68 && dot < 0) {
          b.vx -= (1.8 * dot * x) / (r * r);
          b.vz -= (1.8 * dot * z) / (r * r);
        }
      }
    }
    b.vx *= 0.96;
    b.vz *= 0.96;
    if (Math.hypot(b.vx, b.vz) < 0.1) b.vx = b.vz = 0;
    return true;
  }
  snapshot() {
    return {
      players: [...this.players.values()],
      beacon: this.beacon,
      waiting: this.waiting,
      environment: this.environment,
      ball: this.ball,
      score: this.score,
      goals: this.goals,
      end: this.end,
      pausedSeconds: this.pausedAt
        ? Math.ceil((this.end - this.pausedAt) / 1000)
        : undefined,
      goalUntil: this.goalUntil,
      door: this.door,
      lit: this.lit,
      car: this.car,
      manual: this.manual,
      serverTime: Date.now(),
    };
  }
}
