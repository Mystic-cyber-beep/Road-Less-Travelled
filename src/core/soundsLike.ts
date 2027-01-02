import { foldName } from './placeMatch';
/**
 * A name as a phone may have heard it: "tan under" for Tanunda, "will hunger" for Willunga. Only ever for asking "Did you mean Tanunda?",
 * never for answering about a place as if it had been said. Spaces don't count, vowels hardly do, and an r is only heard before a vowel.
 */
export function soundKey(name: string): string {
  return foldName(name).replace(/[^a-z]/g, '').replace(/ph|v/g, 'f').replace(/ght/g, 't').replace(/wh/g, 'w').replace(/ck|q/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/c(?!h)/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's')
    .replace(/(?<=[a-z]{3})e$/, '').replace(/r(?![aeiouy])/g, '').replace(/(?<=[aeiouy])w(?![aeiouy])/g, '').replace(/(?<!^|[cs])h/g, '').replace(/^h/, '').replace(/^[aeiouy]+/, 'a').replace(/(?<!^)[aeiouy]+/g, '').replace(/(.)\1+/g, '$1');
}
function edits(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
const tight = (s: string) => foldName(s).replace(/ /g, '');
/** The one name it sounds like, and it has to be one: two that fit equally are no answer. */
export function soundsLike<T>(said: string, all: readonly T[], names: (x: T) => readonly string[]): T | null {
  const k = soundKey(said), t = tight(said); if (t.length < 3 || k.length < 2) return null;
  const hits = all.map((x) => ({ x, d: Math.min(...names(x).filter((n) => soundKey(n) === k).map((n) => edits(t, tight(n)) / Math.max(t.length, tight(n).length))) })).filter((h) => h.d <= 0.5).sort((a, b) => a.d - b.d);
  return hits.length && (hits.length < 2 || hits[1].d > hits[0].d) ? hits[0].x : null;
}
/** How far apart two names are written, 0 for the same. */
export const apart = (a: string, b: string): number => edits(tight(a), tight(b)) / Math.max(tight(a).length, tight(b).length, 1);
