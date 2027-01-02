/**
 * Reads large road answers and saved squares a piece at a time. `JSON.parse` of the whole of one can't be interrupted, and
 * a very large one stopped the app from answering a press for seconds. Here the text is cut between two of its roads,
 * and `rest` is called after each piece, to let a press through.
 */
export type Rest = () => Promise<void>;
const PIECE = 48_000;

/** The things in a list that starts at `at` (after its "["), in pieces. Gives back where the part not yet read begins. */
async function read(text: string, at: number, rest: Rest, into: any[]): Promise<number> {
  // a likely place between two roads. It may be inside a longer one: then what is before it isn't whole, and won't read
  const between = /\}\s*,(?=\s*\{\s*"(?:type|id)"\s*:)/g;
  for (let size = PIECE; ;) {
    between.lastIndex = at + size;
    const m = between.exec(text);
    if (!m) return at;
    let part: any[] | null = null;
    try { part = JSON.parse(`[${text.slice(at, m.index + 1)}]`); } catch { size *= 2; }
    if (part) { for (const x of part) into.push(x); at = between.lastIndex; size = PIECE; }
    await rest();
  }
}

/** The same as `JSON.parse` for a road server's answer, {…, "elements": […], …}, or anything else with one long list of roads near its start. */
export async function readAnswer(text: string, rest: Rest, name = 'elements'): Promise<any> {
  const list = text.length > PIECE * 2 ? new RegExp(`"${name}"\\s*:\\s*\\[`).exec(text.slice(0, 4000)) : null;
  if (!list) return JSON.parse(text);
  const from = list.index + list[0].length, all: any[] = [], at = await read(text, from, rest, all);
  const end = JSON.parse(`{"${name}":[${text.slice(at)}`);
  for (const x of end[name]) all.push(x);
  return { ...JSON.parse(`${text.slice(0, from)}]}`), ...end, [name]: all };
}

/** The same as `JSON.parse` for a list of roads. */
export async function readList<T>(text: string, rest: Rest): Promise<T[]> {
  if (text.length <= PIECE * 2 || text[0] !== '[') return JSON.parse(text);
  const out: T[] = [], at = await read(text, 1, rest, out);
  for (const x of JSON.parse(`[${text.slice(at)}`)) out.push(x);
  return out;
}

/** The same as `JSON.stringify` for a list. `as` runs the one part that can't be cut up, the joining, under a name (services/busy.ts). */
export async function writeList(list: unknown[], rest: Rest, as: (join: () => string) => string = (join) => join()): Promise<string> {
  const parts: string[] = [];
  for (let i = 0; i < list.length; i += 100) { parts.push(JSON.stringify(list.slice(i, i + 100)).slice(1, -1)); await rest(); }
  return as(() => `[${parts.join(',')}]`);
}
