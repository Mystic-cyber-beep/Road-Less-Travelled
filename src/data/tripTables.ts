/**
 * Schema v12 (additive): what a trip has beside its board and its story (services/trips.ts). Where they are staying, who is
 * coming (only names written down here), and whose idea each pin was. All of it is private, as the trip is: in the person's own
 * backup file, and gone with "Delete everything". It is run on first use until it takes its number among data/db.ts's own steps.
 */
export const TRIP_V12 = `
  CREATE TABLE IF NOT EXISTS trip_stays (
    id TEXT PRIMARY KEY NOT NULL, board_id TEXT NOT NULL, name TEXT NOT NULL, lon REAL, lat REAL,
    starts_at INTEGER, ends_at INTEGER, note TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS trip_people (id TEXT PRIMARY KEY NOT NULL, board_id TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS trip_ideas (board_id TEXT NOT NULL, pin_id TEXT NOT NULL, person_id TEXT NOT NULL, PRIMARY KEY (board_id, pin_id));
`;
export const TRIP_TABLES = ['trip_stays', 'trip_people', 'trip_ideas'] as const;
