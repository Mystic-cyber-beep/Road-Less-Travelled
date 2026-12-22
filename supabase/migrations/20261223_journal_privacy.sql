-- Road Less Travelled — migration 2026-12-23: journal fields and work-road privacy.
-- PREPARED, NOT APPLIED. Run it in the Supabase SQL editor only after the owner approves.
-- Additive and safe to re-run: new optional columns with defaults; nothing is removed or
-- rewritten, and the app works the same before and after it (it checks which columns exist).
--
-- What it adds:
--  * journeys: purpose (adventure / everyday / work), journal note, activity (drive / walk),
--    step count, private trip photo paths. Journeys stay private to their owner (unchanged).
--  * discoveries: wish ("want to go" list).
--  * explored_pieces.private: roads driven only on Work trips. Family members can no longer
--    read these rows; you still can (so they're backed up and restored).

alter table public.journeys add column if not exists purpose text;
alter table public.journeys add column if not exists note text;
alter table public.journeys add column if not exists activity text not null default 'drive';
alter table public.journeys add column if not exists steps integer;
alter table public.journeys add column if not exists photos jsonb not null default '[]';
alter table public.discoveries add column if not exists wish boolean not null default false;
alter table public.explored_pieces add column if not exists private boolean not null default false;

do $$ begin
  alter table public.journeys add constraint journeys_purpose_check check (purpose is null or purpose in ('adventure', 'everyday', 'work'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.journeys add constraint journeys_activity_check check (activity in ('drive', 'walk'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.journeys add constraint journeys_note_length check (note is null or char_length(note) <= 4000);
exception when duplicate_object then null; end $$;

-- Family members see your shared roads, except the private (work-only) ones.
drop policy if exists explored_read on public.explored_pieces;
create policy explored_read on public.explored_pieces for select to authenticated
  using (user_id = (select auth.uid()) or (not private and user_id in (select private.visible_peers())));
