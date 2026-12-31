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
