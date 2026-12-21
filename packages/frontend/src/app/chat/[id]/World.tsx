"use client";
import { useEffect, useRef, useState } from "react";
import { fixtures } from "@chatverse/shared/dist/fixtures";
import * as T from "three";
type Person = {
  team: number;
  seated?: boolean;
  id: string;
  username: string;
  x: number;
  z: number;
  dx: number;
  dz: number;
  pose: string;
  avatarCustomization: {
    skinTone: string;
    hairStyle: string;
    hairColor: string;
    clothingColor: string;
  };
};
export type State = {
  beacon?: { x: number; z: number } | null;
  waiting?: boolean;
  pausedSeconds?: number;
  car: { x: number; z: number; driver: string };
  lit: boolean;
  goals: { team: number; at: number }[];
  environment: string;
  players: Person[];
  door: boolean;
  ball: { x: number; z: number };
  score: number[];
  end: number;
  goalUntil: number;
  serverTime: number;
  manual: boolean;
};
const palette: Record<string, string> = {
  HOUSE: "#d69463",
  SCHOOL: "#eab77e",
  AIRPORT: "#94acc6",
  AIRPLANE: "#7996b2",
  CRUISE_SHIP: "#bd8f56",
  BEACH: "#ffcf83",
  WATER_PARK: "#4ac9ee",
  CINEMA: "#764667",
  RESTAURANT: "#e4986a",
  SHOPPING_MALL: "#bad7ed",
  CITY_STREET: "#74869c",
  OFFICE: "#a8a4cf",
  GAMING_ARENA: "#574f95",
};
function landscape(name: string, geo: T.BoxGeometry, material: T.Material) {
  const parts: { matrix: T.Matrix4; color: T.Color }[] = [];
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
  ) {
    parts.push({
      matrix: new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z),
      color: new T.Color(color),
    });
  }
  const white = "#fff8e9",
    wood = "#985638",
    blue = "#387ed1",
    gold = "#ffb239",
    pink = "#ff6d86",
    lime = "#5fbd62";
  const pitch = name === "FOOTBALL_STADIUM";
  const water = ["BEACH", "WATER_PARK", "CRUISE_SHIP"].includes(name);
  block(0, -1.1, 0, 100, 0.6, 100, water ? "#37bdec" : "#87d689");
  for (let x = -10; x <= 10; x++)
    block(
      x,
      -0.4,
      0,
      1,
      0.8,
      12.6,
      palette[name] || (x % 2 ? "#50ba71" : "#66c97b"),
    );
  function tree(x: number, z: number) {
    block(x, 1, z, 0.52, 2, 0.52, wood);
    block(x, 2.6, z, 2.3, 1.6, 2.3, "#298765");
    block(x, 3.6, z, 1.5, 1, 1.5, lime);
  }
  function seat(x: number, z: number, c: string) {
    block(x, 0.4, z, 1, 0.8, 0.9, c);
    block(x, 1, z - 0.4, 1, 1, 0.2, c);
  }
  for (let i = -4; i <= 4; i++) {
    if (!water && !pitch) tree(i * 3, -11 - Math.abs(i % 2) * 2);
    block(i * 5, 8 + (i % 3), -18, 4, 1, 2, white);
    block(i * 5 + 1, 9 + (i % 3), -18, 2, 1, 2, white);
  }
  if (pitch) {
    for (const x of [-10, 0, 10]) block(x, 0.02, 0, 0.08, 0.04, 12, white);
    for (const side of [-1, 1]) {
      block(0, 0.02, side * 6, 20, 0.04, 0.08, white);
      block(side * 10, 2.4, 0, 0.2, 0.2, 3.8, white);
      for (const z of [-1.8, 1.8])
        block(side * 10, 1.2, z, 0.2, 2.4, 0.2, white);
      for (let z = -1.8; z <= 1.8; z += 0.3)
        block(side * 11, 1.2, z, 0.06, 2.4, 0.06, white);
      for (let i = 0; i < 4; i++)
        for (let x = -11; x <= 11; x++)
          block(
            x,
            i * 0.55,
            -7 - i,
            1,
            1.1,
            1,
            x % 4 === 0 ? white : x < 0 ? blue : pink,
          );
    }
    for (let i = 0; i < 48; i++)
      block(
        Math.cos(i * 0.131) * 2,
        0.03,
        Math.sin(i * 0.131) * 2,
        0.2,
        0.04,
        0.2,
        white,
      );
  } else {
    for (const side of [-1, 1]) {
      block(
        side * 6,
        1.65,
        -6.45,
        10,
        3.3,
        0.32,
        water ? "#ffe3ab" : name === "GARDEN" ? "#318457" : "#9e85db",
      );
      for (let i = 0; i < 4; i++)
        block(side * (2 + i * 2.5), 2, -6.23, 1.5, 1, 0.2, "#acf0ff");
    }
    if (["SCHOOL", "CINEMA", "GAMING_ARENA"].includes(name)) {
      block(
        5,
        2.35,
        -6,
        7,
        3.7,
        0.3,
        name === "SCHOOL" ? "#16554c" : "#252444",
      );
      for (let i = 0; i < 6; i++)
        block(
          3 + i,
          2,
          -5.8,
          0.6,
          1 + (i % 2),
          0.1,
          name === "SCHOOL" ? white : pink,
        );
    } else if (name === "GARDEN" || water) {
      for (let i = -4; i <= 4; i++)
        block(i * 2, 0.26, 5.9, 0.46, 0.52, 0.46, i % 2 ? gold : pink);
      if (name === "WATER_PARK") {
        block(5, 0.04, 2, 6, 0.08, 4, "#23aee9");
        for (let i = 0; i < 6; i++)
          block(8 - i, 0.3 * i, -1, 1, 0.36, 1.3, gold);
      }
    } else if (["AIRPLANE", "AIRPORT"].includes(name)) {
      block(0, 4, -7, 9, 0.7, 1, white);
      block(0, 4, -7, 1, 1, 5, white);
    } else if (["CITY_STREET", "SHOPPING_MALL"].includes(name)) {
      for (let i = 0; i < 6; i++) {
        const x = i * 4 - 10;
        block(x, 2, -8, 3, 6 + (i % 3), 3, i % 2 ? blue : pink);
        block(x, 4, -6.45, 1.6, 0.8, 0.1, gold);
      }
      for (let i = -4; i <= 4; i++) block(i * 2, 0.04, 3, 1, 0.05, 0.16, white);
    }
    for (const { kind, x, z, w, d } of fixtures(name)) {
      switch (kind) {
        case "tree":
          tree(x, z);
          break;
        case "seat":
          seat(x, z, name === "CINEMA" ? pink : blue);
          break;
        case "umbrella":
          block(x, 1.5, z, 0.14, 3, 0.14, wood);
          block(x, 3, z, 3, 0.24, 3, pink);
          block(x, 3.2, z, 2, 0.25, 2, white);
          break;
        case "lamp":
          block(x, 1.2, z, 0.16, 2.4, 0.16, "#46345d");
          block(x, 2.55, z, 0.68, 0.68, 0.68, "#fff1a3");
          block(x, 3, z, 0.95, 0.18, 0.95, "#46345d");
          break;
        case "desk":
        case "table":
          block(x, 0.92, z, w, 0.22, d, wood);
          block(x, 0.42, z, 0.4, 0.84, 0.4, wood);
          if (name === "OFFICE") {
            block(x, 1.55, z, 1.6, 0.94, 0.15, "#212945");
            block(x, 1.55, z + 0.095, 1.4, 0.75, 0.06, "#62dcee");
          }
          if (name === "SCHOOL") block(x, 1.08, z, 0.7, 0.08, 0.46, white);
          if (name === "RESTAURANT")
            for (const side of [-0.8, 0.8]) {
              block(x + side, 1.08, z, 0.7, 0.08, 0.7, white);
              block(x + side, 1.18, z, 0.46, 0.14, 0.46, gold);
            }
          break;
        case "bed":
          block(x, 0.46, z, w, 0.92, d, blue);
          block(x, 1, z + 0.7, w, 0.24, 0.55, white);
          break;
        case "arcade":
          block(x, 1.25, z, w, 2.5, d, "#34245a");
          block(x, 1.7, z + 0.47, 1, 0.8, 0.1, "#00c7fc");
          block(x, 1.14, z + 0.56, w, 0.25, 0.46, pink);
          block(x, 2.6, z, w, 0.2, d, gold);
          break;
        case "counter":
          block(x, 0.66, z, w, 1.32, d, wood);
          block(x, 1.38, z, w + 0.2, 0.16, d + 0.1, white);
          for (const k of [-1, 0, 1])
            block(x + k, 1.69, z, 0.24, 0.48, 0.24, k ? lime : gold);
          break;
        case "kiosk":
          block(x, 1.18, z, w, 2.36, d, blue);
          block(x, 1.5, z + d / 2, w * 0.8, 1, 0.07, "#75ffce");
          block(x, 2.44, z, w + 0.25, 0.18, d + 0.2, pink);
          break;
      }
    }
    if (name === "AIRPORT") {
      block(-5, 4, -7, 11, 0.35, 1.1, white);
      block(-5, 4, -7, 1.4, 1.25, 8, white);
      block(-5, 5, -10, 0.4, 1.7, 1.4, blue);
    }
    if (name === "AIRPLANE")
      for (const side of [-1, 1])
        for (let z = -5; z <= 5; z += 2) {
          block(side * 10, 1.6, z, 0.22, 3.2, 2, white);
          block(side * 9.84, 2, z, 0.14, 1.1, 1, blue);
        }
    if (name === "CRUISE_SHIP") {
      block(5, 4, -6, 6, 2, 2, white);
      block(5, 6, -6, 1.3, 2, 1.3, pink);
      block(5, 7, -6, 1.4, 0.32, 1.4, "#28243a");
    }
    if (name === "CINEMA")
      for (let i = 0; i < 4; i++)
        block(5, 1.1 + i * 0.6, -5.7, 3 - i * 0.75, 0.55, 0.2, white);
    if (name === "CITY_STREET") block(0, 0.011, 3, 21, 0.02, 3.4, "#364458");
    if (name === "GARDEN")
      for (let i = 0; i < 12; i++) {
        block(-7 + i * 0.48, 0.32, -5, 0.1, 0.64, 0.1, lime);
        block(-7 + i * 0.48, 0.7, -5, 0.34, 0.32, 0.34, i % 2 ? pink : gold);
      }
  }
  const mesh = new T.InstancedMesh(geo, material, parts.length);
  parts.forEach(({ matrix, color }, i) => {
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
  });
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}
export default function World({
  state,
  me,
  bubbles,
}: {
  state: State;
  me: string;
  bubbles: Record<string, string>;
}) {
  const host = useRef<HTMLDivElement>(null),
    latest = useRef({ state, bubbles }),
    [failed, fail] = useState(false);
  latest.current = { state, bubbles };
  useEffect(() => {
    const el = host.current!;
    const light = localStorage.lightWorld === "yes";
    let r: T.WebGLRenderer;
    try {
      r = new T.WebGLRenderer({ antialias: !light });
    } catch {
      fail(true);
      return;
    }
    r.setPixelRatio(light ? 0.85 : Math.min(devicePixelRatio, 1.6));
    r.shadowMap.enabled = !light;
    el.append(r.domElement);
    const scene = new T.Scene(),
      cam = new T.PerspectiveCamera(46, 1, 0.1, 120);
    scene.background = new T.Color("#9fdefd");
    scene.fog = new T.Fog("#bce6ff", 24, 55);
    const sun = new T.DirectionalLight(0xfff2cc, 2.1);
    sun.position.set(6, 15, 7);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, {
      left: -16,
      right: 16,
      bottom: -16,
      top: 16,
    });
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun, new T.HemisphereLight(0xffffff, 0x9985bb, 1.9));
    const geo = new T.BoxGeometry(),
      mats = new Map<string, T.MeshLambertMaterial>();
    function mat(color: string) {
      if (!mats.has(color))
        mats.set(color, new T.MeshLambertMaterial({ color }));
      return mats.get(color)!;
    }
    function cube(
      parent: T.Object3D,
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: string,
    ) {
      const mesh = new T.Mesh(geo, mat(color));
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, d);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    }
    const car = new T.Group();
    scene.add(car);
    cube(car, 0, 0.56, 0, 2.9, 0.62, 1.45, "#fca52d");
    cube(car, -1, 0.96, 0, 0.7, 0.26, 1.4, "#ffe799");
    for (const x of [-0.92, 0.92])
      for (const z of [-0.73, 0.73])
        cube(car, x, 0.36, z, 0.68, 0.68, 0.24, "#23223b");
    const lamp = new T.PointLight(0xffb339, 10, 8);
    lamp.position.set(-3, 2.6, -3);
    scene.add(lamp);
    const door = cube(scene, 0, 1.4, -6.3, 2, 2.8, 0.25, "#854728");
    const beacon = cube(scene, 0, 1, 0, 0.84, 0.84, 0.84, "#52ffbd");
    beacon.rotation.z = Math.PI / 4;
    beacon.rotation.x = Math.PI / 5;
    const base = cube(scene, 0, 0.09, 0, 1.55, 0.13, 1.55, "#1c355b");
    cube(base, 0, 0.8, 0, 0.84, 0.3, 0.84, "#7beecd");
    const ball = cube(scene, 0, 0.32, 0, 0.58, 0.58, 0.58, "#ffffff");
    for (const sign of [-1, 1])
      cube(ball, 0, 0, 0.51 * sign, 0.5, 0.5, 0.06, "#172441");
    function avatar(p: Person) {
      const body = new T.Group(),
        v = p.avatarCustomization,
        skin = v?.skinTone || "#ffcc99",
        hair = v?.hairColor || "#4d2747",
        shirt = v?.clothingColor || "#6b56dc";
      scene.add(body);
      cube(body, 0, 1.06, 0, 0.76, 0.83, 0.44, shirt);
      cube(body, 0, 1.88, 0, 0.92, 0.88, 0.85, skin);
      cube(body, 0, 2.28, 0, 0.96, 0.25, 0.9, hair);
      if (v?.hairStyle === "long")
        cube(body, 0, 1.88, -0.41, 1, 1.1, 0.25, hair);
      if (v?.hairStyle === "cap")
        cube(body, 0, 2.32, 0.23, 1, 0.18, 1.28, shirt);
      for (const x of [-0.22, 0.22])
        cube(body, x, 1.9, 0.437, 0.12, 0.16, 0.04, "#252139");
      cube(body, 0, 1.66, 0.44, 0.22, 0.05, 0.04, "#713950");
      const legs = [-1, 1].map((s) =>
        cube(body, s * 0.2, 0.35, 0, 0.34, 0.7, 0.42, "#273158"),
      );
      const arms = [-1, 1].map((s) =>
        cube(body, s * 0.54, 1.08, 0, 0.27, 0.77, 0.4, skin),
      );
      const label = document.createElement("span");
      label.className = "tag";
      el.append(label);
      body.position.set(p.x, 0, p.z);
      return { body, legs, arms, label };
    }
    const actors = new Map<string, ReturnType<typeof avatar>>();
    let map: T.InstancedMesh | undefined,
      name = "",
      angle = 0,
      zoom = 18,
      start: number | undefined;
    let changed = 0,
      lastFrame = 0,
      previous: State | undefined,
      previousLabels: Record<string, string> | undefined;
    const canvas = r.domElement;
    let reduced = light,
      slowFrames = 0;
    canvas.dataset.quality = light ? "light" : "normal";
    const pointers = new Map<number, [number, number]>();
    function gap() {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
    }
    canvas.onpointerdown = (e) => {
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      start = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    };
    canvas.onpointermove = (e) => {
      if (!pointers.has(e.pointerId)) return;
      const old = gap();
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (old && gap()) {
        zoom = T.MathUtils.clamp((zoom * old) / gap(), 7, 30);
        changed = performance.now();
        return;
      }
      if (start !== undefined) {
        changed = performance.now();
        angle += (start - e.clientX) * 0.008;
        start = e.clientX;
      }
    };
    canvas.onlostpointercapture = (e) => {
      pointers.delete(e.pointerId);
      start = [...pointers.values()][0]?.[0];
    };
    canvas.onwheel = (e) => {
      e.preventDefault();
      changed = performance.now();
      zoom = T.MathUtils.clamp(zoom + e.deltaY * 0.01, 7, 30);
    };
    const resize = new ResizeObserver(() => {
      changed = performance.now();
      cam.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      cam.updateProjectionMatrix();
      r.setSize(el.clientWidth, el.clientHeight);
    });
    resize.observe(el);
    const target = new T.Vector3(),
      point = new T.Vector3();
    r.setAnimationLoop((ms) => {
      if (document.hidden) return;
      const { state: s, bubbles } = latest.current;
      if (previous !== s || previousLabels !== bubbles) {
        changed = ms;
        previous = s;
        previousLabels = bubbles;
      }
      const idle =
        ms - changed > 1400 &&
        !s.players.some((p) => p.pose === "dance" || p.pose === "wave");
      if (ms - lastFrame < (idle ? 500 : 1000 / (reduced ? 20 : 45))) return;
      // One-way downgrade for sustained slow active frames. Do not count idle pauses or background tabs.
      if (!reduced) {
        const elapsed = ms - lastFrame;
        slowFrames =
          !idle && elapsed > 85 && elapsed < 1000 ? slowFrames + 1 : 0;
        if (slowFrames >= 8) {
          reduced = true;
          canvas.dataset.quality = "adaptive";
          r.shadowMap.enabled = false;
          r.setPixelRatio(0.85);
        }
      }
      lastFrame = ms;
      if (name !== s.environment) {
        if (map) {
          scene.remove(map);
          map.dispose();
        }
        name = s.environment;
        map = landscape(name, geo, mat("#ffffff"));
        scene.add(map);
        canvas.dataset.scene = name;
        canvas.setAttribute(
          "aria-label",
          name.replaceAll("_", " ").toLowerCase() + " shared world",
        );
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
          canvas.animate([{ opacity: 0.3 }, { opacity: 1 }], 350);
      }
      lamp.visible = s.lit && name !== "FOOTBALL_STADIUM";
      sun.intensity = s.lit ? 2.1 : 0.28;
      car.visible = name === "CITY_STREET";
      car.position.lerp(point.set(s.car.x, 0, s.car.z), 0.35);
      beacon.visible = base.visible = !!s.beacon;
      if (s.beacon) {
        beacon.position.set(s.beacon.x, 1.2, s.beacon.z);
        base.position.set(s.beacon.x, 0.1, s.beacon.z);
      }
      ball.visible = name === "FOOTBALL_STADIUM";
      door.visible = !ball.visible && !s.door;
      ball.position.lerp(point.set(s.ball.x, 0.35, s.ball.z), 0.42);
      ball.rotation.z = -ball.position.x;
      const player = s.players.find((x) => x.id === me);
      target.lerp(
        point.set((player?.x || 0) * 0.66, 1, (player?.z || 0) * 0.6),
        0.09,
      );
      cam.position
        .set(Math.sin(angle) * zoom, zoom * 0.61, Math.cos(angle) * zoom)
        .add(target);
      cam.lookAt(target);
      cam.updateMatrixWorld();
      for (const [id, actor] of actors)
        if (!s.players.some((p) => p.id === id)) {
          scene.remove(actor.body);
          actor.label.remove();
          actors.delete(id);
        }
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      for (const p of s.players) {
        if (!actors.has(p.id)) actors.set(p.id, avatar(p));
        const { body, legs, arms, label } = actors.get(p.id)!;
        const t = ms * 0.012,
          walk = p.pose === "walk" ? Math.sin(t) * 0.6 : 0,
          dance = p.pose === "dance";
        body.position.lerp(
          point.set(
            p.x,
            p.pose === "jump"
              ? Math.abs(Math.sin(t * 0.45)) * 1.4
              : p.pose === "sit"
                ? s.car.driver === p.id
                  ? 0.4
                  : p.seated
                    ? 0.15
                    : -0.36
                : dance
                  ? Math.abs(Math.cos(t)) * 0.3
                  : 0,
            p.z,
          ),
          0.28,
        );
        body.rotation.y = Math.atan2(p.dx, p.dz) + (dance ? Math.sin(t) : 0);
        legs.forEach((leg, i) => {
          leg.rotation.x =
            p.pose === "sit"
              ? -1.5
              : p.pose === "kick" && i === 0
                ? -1.4
                : i
                  ? walk
                  : -walk;
          arms[i].rotation.x = i ? -walk : walk;
          arms[i].rotation.z = dance
            ? i
              ? -2
              : 2
            : !i && p.pose === "wave"
              ? 2.5 + Math.sin(t) * 0.45
              : 0;
        });
        const pos = point.copy(body.position);
        pos.y += 2.8;
        pos.project(cam);
        const text =
          (p.pose === "smile" ? "😊 " : "") +
          (ball.visible || beacon.visible
            ? p.team === 0
              ? "Blue · "
              : "Red · "
            : "") +
          p.username +
          (bubbles[p.id] ? " · " + bubbles[p.id].slice(0, 46) : "");
        if (label.textContent !== text) label.textContent = text;
        // Keep nearby names and speech legible when the camera turns or zooms out.
        const w = label.offsetWidth,
          h = label.offsetHeight;
        const x = Math.max(
          4,
          Math.min(
            el.clientWidth - w - 4,
            ((pos.x + 1) * el.clientWidth) / 2 - w / 2,
          ),
        );
        let y = ((1 - pos.y) * el.clientHeight) / 2 - h;
        const ceiling = el.clientHeight < 460 ? 54 : 62;
        const neighbors = placed.filter(
          (q) => q.x < x + w + 4 && x < q.x + q.w + 4,
        );
        const overlaps = () =>
          neighbors.find((q) => q.y < y + h + 4 && y < q.y + q.h + 4);
        for (let attempt = 0; attempt < neighbors.length; attempt++) {
          const hit = overlaps();
          if (!hit) break;
          y = hit.y - h - 5;
        }
        if (y < ceiling) {
          y = ceiling;
          for (let attempt = 0; attempt < neighbors.length; attempt++) {
            const hit = overlaps();
            if (!hit) break;
            y = hit.y + hit.h + 5;
          }
        }
        placed.push({ x, y, w, h });
        label.style.transform =
          "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
        label.style.visibility =
          Math.abs(pos.x) > 1 || Math.abs(pos.y) > 1 ? "hidden" : "visible";
      }
      r.render(scene, cam);
    });
    return () => {
      r.setAnimationLoop(null);
      resize.disconnect();
      geo.dispose();
      map?.dispose();
      mats.forEach((m) => m.dispose());
      sun.shadow.dispose();
      r.dispose();
      el.replaceChildren();
    };
  }, [me]);
  return (
    <div ref={host} className="absolute inset-0">
      {failed && (
        <p className="mt-24 p-4">
          WebGL unavailable. You can still chat or use commands.
        </p>
      )}
    </div>
  );
}
