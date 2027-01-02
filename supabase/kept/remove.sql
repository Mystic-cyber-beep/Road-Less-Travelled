-- Takes it all out again: EVERYBODY'S ONLINE WALKS, NOTES AND PINS GO. Each phone keeps its own. Nothing else is touched.
-- Empty the store "kept" first (dashboard, Storage): this stops if a photo is still in it.
begin;
do $$ begin if exists (select 1 from storage.objects where bucket_id = 'kept') then raise exception 'STOP: there are photos in the store'; end if; end $$;
drop trigger if exists kept_trip_gone on public.journeys;
drop policy if exists kept_photos_read on storage.objects;
drop policy if exists kept_photos_add on storage.objects;
drop policy if exists kept_photos_remove on storage.objects;
drop function if exists public.kept_roads(), public.kept_ordinary(text[], text[]), public.kept_state(), public.kept_photos(text[]), public.kept_forget(text[], text[], timestamptz);
drop table public.kept_things;
drop table private.kept_people;
drop function private.kept_roads(), private.kept_ordinary(text[], text[]), private.kept_drives(), private.kept_photos(text[]), private.kept_state(), private.kept_room(), private.kept_open(), private.kept_stamp(), private.kept_count(), private.kept_trip_gone(), private.kept_person_gone();
drop table private.kept_settings;
commit;
-- the empty store itself: delete "kept" in the dashboard (Supabase doesn't let it be done from here)
