-- PREPARED, NOT APPLIED. "Happy for Road Less Travelled to share this on our Instagram and other social pages?"
-- Apply to the live project only with the owner's explicit approval, after the terms and the privacy page say what this is.
-- Additive and safe to run twice. Builds on 20261225_community_posts.sql. No existing table or row is changed.
--
--   * a separate yes for one post, never part of posting and never assumed: no row means no
--   * keeps the version of the words that were read, when, and for exactly which postcard (picture_key, made on the phone)
--   * adults only, and everyone recognisable has said yes (adult_confirmed must be true)
--   * the name is what they chose: none, a first name, or an Instagram name they typed. There is no Instagram sign-in
--   * taking it back is one call. A yes we never used is deleted; one we did use stays, marked to be taken down
--   * deleting the post or the account counts as taking it back: only the place and the marks needed to take it down are kept
--   * nothing here posts anywhere: a person at Road Less Travelled does, by hand
create table if not exists public.social_yes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references public.posts(id) on delete set null,
  user_id uuid default auth.uid() references auth.users(id) on delete set null,
  words_version text not null check (words_version ~ '^\d{4}-\d{2}-\d{2}[a-z]?$'),
  agreed_at timestamptz not null default now(),
  picture_key text not null check (char_length(picture_key) between 3 and 40),
  name_kind text not null default 'none' check (name_kind in ('none', 'first', 'instagram')),
  shown_name text,
  adult_confirmed boolean not null check (adult_confirmed),
  place_name text,
  back_at timestamptz,
  up_at timestamptz,
  down_at timestamptz,
  constraint social_name check ((name_kind = 'none' and shown_name is null) or (name_kind = 'first' and shown_name is not null and char_length(shown_name) between 1 and 30 and shown_name !~ '[@/0-9:[:space:]]')
    or (name_kind = 'instagram' and shown_name is not null and shown_name ~ '^@[A-Za-z0-9._]{1,30}$'))
);
create unique index if not exists social_yes_one on public.social_yes (post_id) where back_at is null;
alter table public.social_yes enable row level security;

drop policy if exists social_yes_read on public.social_yes;
create policy social_yes_read on public.social_yes for select to authenticated using (user_id = (select auth.uid()) or (select private.is_moderator()));
revoke all on public.social_yes from anon, authenticated;
grant select (id, post_id, words_version, agreed_at, picture_key, name_kind, shown_name, place_name, back_at, up_at, down_at) on public.social_yes to authenticated;

-- A yes ends: at once. Never used: gone. Used and still up: kept, without the name, until it is taken down.
create or replace function private.social_end() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.social_yes where post_id = old.id and up_at is null;
  update public.social_yes set back_at = coalesce(back_at, now()), name_kind = 'none', shown_name = null where post_id = old.id;
  return old;
end $$;
drop trigger if exists social_end on public.posts;
create trigger social_end before delete on public.posts for each row execute function private.social_end();

create or replace function private.social_say_yes(p_post uuid, p_version text, p_picture text, p_adult boolean, p_kind text default 'none', p_name text default null) returns void language plpgsql security definer set search_path = '' as $$
declare place text;
begin
  select place_name into place from public.posts where id = p_post and user_id = (select auth.uid()) and photo_path is not null and status in ('pending', 'approved') for update;
  if place is null then raise exception 'Only the person who posted it can say yes' using errcode = 'insufficient_privilege'; end if;
  delete from public.social_yes where post_id = p_post and up_at is null;
  update public.social_yes set back_at = now() where post_id = p_post and back_at is null;
  insert into public.social_yes (post_id, user_id, words_version, picture_key, adult_confirmed, name_kind, shown_name, place_name)
    values (p_post, (select auth.uid()), p_version, p_picture, coalesce(p_adult, false), p_kind, p_name, place);
end $$;
create or replace function private.social_take_back(p_post uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.social_yes where post_id = p_post and user_id = (select auth.uid()) and up_at is null;
  update public.social_yes set back_at = now() where post_id = p_post and user_id = (select auth.uid()) and back_at is null;
end $$;
-- For Road Less Travelled: say one was put up (only while the yes stands and the post is in the Feed), or taken down.
create or replace function private.social_mark(p_id uuid, p_what text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select private.is_moderator()) then raise exception 'Only Road Less Travelled can do that' using errcode = 'insufficient_privilege'; end if;
  if p_what = 'up' then
    update public.social_yes y set up_at = now() where y.id = p_id and y.back_at is null and y.up_at is null and exists (select 1 from public.posts p where p.id = y.post_id and p.status = 'approved');
  elsif p_what = 'down' then update public.social_yes set down_at = now() where id = p_id and up_at is not null;
  else raise exception 'up or down'; end if;
  if not found then raise exception 'This one can''t be shared any more' using errcode = 'check_violation'; end if;
end $$;
-- what the app calls: no rights of their own
create or replace function public.social_say_yes(p_post uuid, p_version text, p_picture text, p_adult boolean, p_kind text default 'none', p_name text default null) returns void language sql security invoker set search_path = '' as $$ select private.social_say_yes(p_post, p_version, p_picture, p_adult, p_kind, p_name) $$;
create or replace function public.social_take_back(p_post uuid) returns void language sql security invoker set search_path = '' as $$ select private.social_take_back(p_post) $$;
create or replace function public.social_mark(p_id uuid, p_what text) returns void language sql security invoker set search_path = '' as $$ select private.social_mark(p_id, p_what) $$;
do $$ declare s text; f text; begin
  foreach s in array array['private', 'public'] loop foreach f in array array['social_say_yes(uuid, text, text, boolean, text, text)', 'social_take_back(uuid)', 'social_mark(uuid, text)'] loop
    execute format('revoke execute on function %I.%s from public, anon', s, f); execute format('grant execute on function %I.%s to authenticated', s, f);
  end loop; end loop;
end $$;
revoke execute on function private.social_end() from public, anon;
