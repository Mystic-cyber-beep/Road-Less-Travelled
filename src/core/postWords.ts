import type { PostCard, PostPlace } from './communityPosts';
import { storyOf } from './feedWords';
import { foldName } from './placeMatch';

/**
 * What somebody writes with a post, and the one place that knows what is theirs. Writing is never needed, but every post is kept with
 * a line of ten letters or more (the server's own rule), so a post without words carries a plain one of ours. It is never shown as theirs.
 */
export const WORDS_MOST = 500;
const LEAST = 10;
/** As the server counts: an emoji is one letter, not two. */
const letters = (s: string) => [...s].length;
/** Spaces at the ends, more than one empty line in a row, and the hidden marks that turn writing back to front. Nothing else is touched. */
export const tidyWords = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u202a-\u202e\u2066-\u2069]/g, '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

type At = { place: Pick<PostPlace, 'id' | 'name'>; card?: Pick<PostCard, 'figure' | 'tail'> };
const ours = (p: At) => [...(p.card?.figure ? [`${p.card.figure} ${p.card.tail}.`] : []), `Out ${isSecret(p.place) ? 'near' : 'at'} ${p.place.name}.`];
/** What a post is kept with: their words, and ours after them only when there are too few. */
export function captionFor(words: string, p: At): string {
  const own = tidyWords(words);
  return letters(own) >= LEAST ? own : [own, ours(p)[0]].filter(Boolean).join(' ');
}
/** The writer's own words, or nothing. */
export function wordsOf(p: At & { caption: string }): string {
  const s = tidyWords(/^Test post/i.test(p.caption) ? storyOf(p.caption) : p.caption);
  for (const x of ours(p)) {
    if (s === x) return '';
    const own = s.endsWith(` ${x}`) ? s.slice(0, -x.length - 1) : '';
    if (own && letters(own) < LEAST) return own;
  }
  return s;
}

// ——— a secret spot: only the closest town is ever named ———
/** The post is about a town, and is called just that. The place itself was never given to the post, so nothing in it can give it away. */
const SECRET = 'secret:';
/** Said quietly wherever a secret spot is shown, so nobody takes the town for the place. */
export const KEPT = 'Exact spot kept secret';
export const isSecret = (p: { id?: string } | null | undefined) => !!p?.id?.startsWith(SECRET);
export const secretPlace = (town: PostPlace): PostPlace => (isSecret(town) ? town : { ...town, id: `${SECRET}${town.id}`.slice(0, 80), kind: 'area' });
/** "Fleurieu Peninsula · exact spot kept secret": the line under the town. `where`: the parts of the world it is in, nearest first. Never how far, since that would be to the town. */
export const keptLine = (where: string, town: string) => { const part = where.split(', ').find((x) => x && x !== town); return part ? `${part} · ${KEPT[0].toLowerCase()}${KEPT.slice(1)}` : KEPT; };
/** Big enough that naming it doesn't point at one bay or one track. */
export const TOWNS = ['city', 'town', 'village', 'suburb'];
/** The name of the spot, if their words still say it. */
export function saysWhere(words: string, spots: (string | null | undefined)[], town?: string): string | null {
  const said = ` ${foldName(words)} `, t = foldName(town ?? '');
  return spots.find((n): n is string => { const f = foldName((n ?? '').split(', ')[0]); return f.length > 3 && f !== t && said.includes(` ${f} `); }) ?? null;
}
/** Numbers off a map, such as "-35.51, 138.22". */
export const hasPosition = (words: string) => /-?\d{1,3}\.\d{2,}°?\s*[NS]?\s*[,; ]\s*-?\d{1,3}\.\d{2,}/i.test(words);

// ——— how much of it fits under a photo ———
/** Letters that belong to the one before them: skin tones, joined emoji, accents. Never cut there. */
const JOINS = /^[\u200d\ufe0f\u20e3\u0300-\u036f\u{1f3fb}-\u{1f3ff}]$/u, FLAG = /^[\u{1f1e6}-\u{1f1ff}]$/u;
export function clusters(s: string): string[] {
  const out: string[] = [];
  for (const c of s) {
    const last = out[out.length - 1];
    if (last !== undefined && (JOINS.test(c) || last.endsWith('\u200d') || (FLAG.test(c) && FLAG.test(last)))) out[out.length - 1] += c; else out.push(c);
  }
  return out;
}
/** About how wide, in the height of a letter. */
const wide = (c: string) => (c === '\n' ? 0 : /[\s.,;:'’!|iljtfr()]/.test(c) && c.length === 1 ? 0.3 : /^[\u1100-\u11ff\u2e80-\ud7ff\uf900-\ufaff\uff00-\uff60]/.test(c) ? 1 : c.length > 1 || c > '\u2190' ? 1.3 : /[A-Zmw]/.test(c) ? 0.72 : 0.53);
/** Where each line ends when `s` is set in lines `line` wide, broken between words, or inside one that is wider than a line. */
function breaks(s: string, line: number): number[] {
  const ends: number[] = []; let x = 0, i = 0;
  for (const word of s.match(/\n|[^\S\n]+|\S+/g) ?? []) {
    if (word === '\n') { i++; ends.push(i); x = 0; continue; }
    const cs = clusters(word), w = cs.reduce((a, c) => a + wide(c), 0);
    if (/\S/.test(word) && x + w > line) {
      if (x) { ends.push(i); x = 0; }
      if (w > line) { for (const c of cs) { if (x + wide(c) > line) { ends.push(i); x = 0; } x += wide(c); i += c.length; } continue; }
    }
    x += w; i += word.length;
  }
  return ends;
}
/** All of it when it is short, or the first three lines and that there is more. `line`: how wide a line is, in the height of a letter. It never says "more" for one last line. */
export function shortWords(s: string, line: number): { text: string; more: boolean } {
  const ends = breaks(s, Math.max(6, line));
  if (ends.length < 4) return { text: s, more: false };
  const room = Math.max(6, line) - 4.5, third = s.slice(ends[1], ends[2]); let x = 0, keep = '';
  for (const c of clusters(third)) { if ((x += wide(c)) > room) { keep = /\s/.test(keep) ? keep.replace(/\S*$/, '') : keep; break; } keep += c; }
  return { text: `${(s.slice(0, ends[1]) + keep).replace(/[\s.,;:]+$/, '')}…`, more: true };
}
