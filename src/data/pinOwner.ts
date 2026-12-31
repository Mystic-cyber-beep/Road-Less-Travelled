import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Whose the saved places are. A pin and a board carry their owner (`user_id`, 'local' until somebody signs in); what is on a
 * board, and its days, are the board's. Who is signed in is asked of the storage itself, in the same statement: it changes in
 * the same step as the things do (accountThings.ts), so there is no moment at which one person's are read, or written, as
 * another's. What has no owner yet is with whoever is here, and becomes the first account's.
 */
export const ME = "COALESCE((SELECT CASE WHEN json_valid(v) THEN json_extract(v, '$.id') END FROM kv WHERE k = 'me'), 'local')";
export const OWNED = ['pins', 'pin_boards'];
/** Which rows of a table are `me`'s: SQL for one, or `?`. For any other table: all of them. */
export function mine(table: string, me = ME): string {
  if (OWNED.includes(table)) return `user_id IN (${me}, 'local')`;
  if (table === 'board_pins' || table === 'board_days') return `board_id NOT IN (SELECT id FROM pin_boards WHERE user_id NOT IN (${me}, 'local'))`;
  return '1';
}

/**
 * Part of the update to v11. Two people can have used the phone before pins had owners. An ordinary pin can't be told apart, and
 * stays with whoever is signed in; one that came from Want to go says which wish it was (`discovery_id`), and a wish has an owner:
 * it goes to them, on a "Want to go" of their own, with what hangs on it, to be there when they sign in. On an ordinary board
 * the place stays too, as a pin of that board's owner, without the wish or its note. Inside the update's own transaction.
 */
export async function ownWishes(db: SQLiteDatabase): Promise<void> {
  type Row = Record<string, any>;
  const me = (await db.getFirstAsync<{ id: string }>(`SELECT ${ME} AS id`))!.id;
  const kv = async (k: string) => { const r = await db.getFirstAsync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k); try { return r ? JSON.parse(r.v) : null; } catch { return null; } };
  const put = (k: string, v: unknown) => db.runAsync('INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)', k, JSON.stringify(v));
  const owner = new Map((await db.getAllAsync<{ id: string; user_id: string }>("SELECT id, user_id FROM discoveries WHERE user_id NOT IN (?, 'local')", me)).map((r) => [r.id, r.user_id]));
  if (!owner.size) return;
  const pins = (await db.getAllAsync<Row>('SELECT p.*, d.note AS wish_note FROM pins p JOIN discoveries d ON d.id = p.discovery_id ORDER BY p.created_at')).filter((p) => owner.has(p.discovery_id));
  const done = await kv('pins:wishImported'), brought: string[] = Array.isArray(done) ? done : [];
  const wish = new Set((await db.getAllAsync<{ id: string }>("SELECT id FROM pin_boards WHERE system = 'wish'")).map((b) => b.id));
  const hangs: [string, Row][] = []; for (const k of ['pins:links', 'pins:covers']) { const x = await kv(k); if (x && typeof x === 'object' && !Array.isArray(x)) hangs.push([k, x]); }
  for (const who of new Set([...pins.map((p) => p.discovery_id), ...brought].flatMap((id) => owner.get(id) ?? []))) {
    const theirs = pins.filter((p) => owner.get(p.discovery_id) === who), to = `kept:${who}:`, board = `wish:${who}`; // `kept:`: as accountThings.ts puts aside
    const ids = brought.filter((id) => owner.get(id) === who); if (ids.length) await put(`${to}pins:wishImported`, ids);
    const at = Math.min(...theirs.map((p) => p.created_at));
    if (theirs.length) { await db.runAsync("INSERT INTO pin_boards (id, name, someday, system, created_at, updated_at, user_id) VALUES (?, 'Want to go', 1, 'wish', ?, ?, ?)", board, at, at, who); await put(`${to}pins:wishBoard`, board); }
    const over: Record<string, Row> = {};
    for (const [n, p] of theirs.entries()) {
      const { wish_note, ...pin } = p, on = await db.getAllAsync<Row>('SELECT * FROM board_pins WHERE pin_id = ?', p.id), copy = on.some((e) => !wish.has(e.board_id)) ? `${p.id}:too` : null;
      if (copy) {
        const c: Row = { ...pin, id: copy, discovery_id: null, note: pin.note === wish_note ? null : pin.note }, cols = Object.keys(c);
        await db.runAsync(`INSERT INTO pins (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map((k) => c[k]));
        await db.runAsync("UPDATE board_pins SET pin_id = ? WHERE pin_id = ? AND board_id NOT IN (SELECT id FROM pin_boards WHERE system = 'wish')", copy, p.id);
      }
      for (const [k, x] of hangs) if (x[p.id]) { (over[k] ??= {})[p.id] = x[p.id]; if (copy) x[copy] = x[p.id]; delete x[p.id]; }
      await db.runAsync('UPDATE pin_boards SET cover_pin = ? WHERE cover_pin = ?', copy, p.id);
      await db.runAsync('DELETE FROM board_pins WHERE pin_id = ?', p.id);
      await db.runAsync('INSERT INTO board_pins (board_id, pin_id, added_at, day_id, ord) VALUES (?, ?, ?, NULL, ?)', board, p.id, on.find((e) => wish.has(e.board_id))?.added_at ?? p.created_at, n);
      await db.runAsync('UPDATE pins SET user_id = ? WHERE id = ?', who, p.id);
    }
    for (const [k, x] of Object.entries(over)) await put(to + k, x);
  }
  if (brought.some((id) => owner.has(id))) await put('pins:wishImported', brought.filter((id) => !owner.has(id)));
  for (const [k, x] of hangs) await put(k, x);
}
