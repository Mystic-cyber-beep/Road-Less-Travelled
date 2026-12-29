/**
 * The family's backup/sharing server (a free Supabase project), built into the app so
 * nobody has to type server details: everyone just creates an account or signs in.
 *
 * Written by `scripts/supabase-setup.mjs`. The key is Supabase's *public* client key: it is
 * designed to ship inside apps. It grants nothing by itself — every table and photo is
 * protected by the row-level security rules in `supabase/schema.sql`, so people only ever
 * see their own data and what their family chose to share.
 */
export const BUILT_IN_SERVER: { url: string; anonKey: string } | null = {
  url: "https://sbskjaijjgebbcnrrhgy.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNic2tqYWlqamdlYmJjbnJyaGd5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4NTUyOTksImV4cCI6MjExMzQzMTI5OX0.BKTIcJy1B6TaA4FZxdqplsVNU1vgdTIKasvuLB0BQzs",
};

/**
 * Can the server email people? Not yet: Supabase's built-in sender only reaches the project's own team, so
 * "Forgot password" would promise an email that never comes. Set to true once an email provider is connected
 * and the recovery email shows its 6-digit code ({{ .Token }}).
 */
export const EMAIL_READY: boolean = false;
