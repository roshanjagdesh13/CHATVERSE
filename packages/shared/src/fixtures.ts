export type Fixture = {
  kind:
    | "seat"
    | "table"
    | "tree"
    | "bed"
    | "counter"
    | "arcade"
    | "desk"
    | "kiosk"
    | "umbrella"
    | "lamp";
  x: number;
  z: number;
  w: number;
  d: number;
};
export function fixtures(scene: string) {
  const objects: Fixture[] = [];
  const add = (kind: Fixture["kind"], x: number, z: number, w = 1, d = 1) =>
    objects.push({ kind, x, z, w, d });
  if (scene === "FOOTBALL_STADIUM") return objects;
  add("lamp", -3, -3, 0.6, 0.6);
  switch (scene) {
    case "CINEMA":
    case "SCHOOL":
    case "GAMING_ARENA":
      for (let i = 0; i < 5; i++) {
        const x = 2 + i * 1.6;
        add("seat", x, -3);
        if (scene === "SCHOOL") add("desk", x, -4.3, 1.25, 0.8);
        if (scene === "CINEMA") add("seat", x, -1);
        if (scene === "GAMING_ARENA") add("arcade", x, -4.7, 1.2, 0.9);
      }
      break;
    case "GARDEN":
    case "WATER_PARK":
    case "BEACH":
    case "CRUISE_SHIP":
      for (const x of [-9, 9]) {
        add("tree", x, -4, 0.65, 0.65);
        add(scene === "BEACH" ? "umbrella" : "tree", x, 3, 0.65, 0.65);
        add("seat", x * 0.7, -4);
      }
      if (scene === "CRUISE_SHIP") add("counter", -6, 1, 4, 1.5);
      break;
    case "AIRPORT":
    case "AIRPLANE":
      for (const x of [-8, -6, 6, 8])
        for (let z = -4; z < 5; z += 2) add("seat", x, z);
      if (scene === "AIRPORT") add("kiosk", 4, -4, 1.4, 1);
      break;
    case "CITY_STREET":
    case "SHOPPING_MALL":
      for (const x of [-7, -4, 4, 7])
        add(scene === "CITY_STREET" ? "tree" : "kiosk", x, -4, 1, 1);
      add("seat", -4, -2);
      break;
    default:
      for (const x of [-7, 7]) {
        add(scene === "OFFICE" ? "desk" : "table", x, -3, 3, 2);
        add("seat", x, -1);
        add("seat", x, -5);
      }
      if (scene === "HOUSE") add("bed", -6, 3, 5, 2);
      if (scene === "RESTAURANT") add("counter", 6, 3, 5, 1);
  }
  return objects;
}
export function overlaps(f: Fixture, x: number, z: number, r = 0.35) {
  return Math.abs(f.x - x) < f.w / 2 + r && Math.abs(f.z - z) < f.d / 2 + r;
}
