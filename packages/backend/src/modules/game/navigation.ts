export type Point = { x: number; z: number };
// Search reachable floor cells, stopping one step before the occupied seat footprint.
export function routeToSeat(
  start: Point,
  seats: Point[],
  free: (x: number, z: number) => boolean,
) {
  if (!seats.length) return;
  const queue = [{ x: start.x, z: start.z, prev: -1 }];
  const seen = new Set<string>();
  for (let i = 0; i < queue.length && i < 1000; i++) {
    const p = queue[i];
    const seat = seats.find((s) => Math.hypot(s.x - p.x, s.z - p.z) <= 1.4);
    if (seat) {
      const steps: Point[] = [];
      for (let j = i; j > 0; j = queue[j].prev)
        steps.push({ x: queue[j].x, z: queue[j].z });
      return { seat, steps: steps.reverse() };
    }
    for (const [dx, dz] of [
      [0.5, 0],
      [-0.5, 0],
      [0, 0.5],
      [0, -0.5],
    ]) {
      const x = p.x + dx,
        z = p.z + dz,
        key = Math.round(2 * x) + "," + Math.round(2 * z);
      if (seen.has(key) || Math.abs(x) > 9.45 || Math.abs(z) > 5.5) continue;
      seen.add(key);
      if (free(x, z) && free(p.x + dx / 2, p.z + dz / 2))
        queue.push({ x, z, prev: i });
    }
  }
}
