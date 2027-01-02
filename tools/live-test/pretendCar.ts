/** The pretend car's own sums (server.ts), apart so they can be checked: src/services/__tests__/pretendDrive.test.ts */
type P = [number, number];
export const metres = (a: P, b: P) => Math.hypot((b[0] - a[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 110_900);

/** Where along this way the car is, and what is left of it: among the first 40 points, or as far on as it has driven already (the app opened again on the way). */
export function onwards(line: P[], at: P, driven = 0): { path: P[]; along: number } {
  let best = 0, along = 0, far = 0;
  line.forEach((p, i) => { if (i) far += metres(line[i - 1], p); if ((i < 40 || far < driven + 300) && metres(p, at) < metres(line[best], at)) { best = i; along = far; } });
  return { path: line.slice(Math.min(best + 1, line.length - 1)), along };
}

/** The app sends again what it had no answer to in four seconds, though it may well have come: each message counts once (run 139: one way, told three times). */
export function once<T extends { id?: string }>(): (all: T[]) => T[] {
  const had = new Set<string>();
  return (all) => all.filter((e) => !e.id || (!had.has(e.id) && !!had.add(e.id)));
}
