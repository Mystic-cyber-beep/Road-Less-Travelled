/**
 * The family's backup/sharing server (a free Supabase project), built into the app so
 * nobody has to type server details: everyone just creates an account or signs in.
 *
 * Written by `scripts/supabase-setup.mjs`. The key is Supabase's *public* client key: it is
 * designed to ship inside apps. It grants nothing by itself — every table and photo is
 * protected by the row-level security rules in `supabase/schema.sql`, so people only ever
 * see their own data and what their family chose to share.
 */
export const BUILT_IN_SERVER: { url: string; anonKey: string } | null = null;
