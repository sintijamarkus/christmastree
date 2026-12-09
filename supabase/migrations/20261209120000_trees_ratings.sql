-- Christmas Tree Ratings: tables, permissions (RLS), storage, and RPCs.
-- Run once in Supabase -> SQL Editor (or `supabase db push`). Safe to re-run.

-- =========================================================================
-- Tables
-- =========================================================================
create table if not exists public.trees (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text check (title is null or char_length(title) <= 100),
  image_path  text not null unique,           -- "<owner_id>/<uuid>.<ext>" in bucket "trees"
  created_at  timestamptz not null default now()
);
create index if not exists trees_owner_idx on public.trees (owner_id);

create table if not exists public.ratings (
  id          bigint generated always as identity primary key,
  tree_id     uuid not null references public.trees (id) on delete cascade,  -- deleting a tree deletes its ratings
  voter_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  stars       smallint not null check (stars between 1 and 5),              -- whole stars 1..5
  created_at  timestamptz not null default now(),
  unique (tree_id, voter_id)                                                 -- one vote per user per tree
);
create index if not exists ratings_voter_idx on public.ratings (voter_id);

-- Reject self-votes with a clear message (RLS below also blocks them).
create or replace function public.reject_self_vote()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.trees t where t.id = new.tree_id and t.owner_id = new.voter_id) then
    raise exception 'You cannot rate your own tree' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists ratings_reject_self_vote on public.ratings;
create trigger ratings_reject_self_vote before insert on public.ratings
  for each row execute function public.reject_self_vote();

-- =========================================================================
-- Row Level Security
-- =========================================================================
alter table public.trees   enable row level security;
alter table public.ratings enable row level security;

revoke all on public.trees, public.ratings from anon, authenticated;
-- Signed-out visitors see trees but not who owns them.
grant select (id, title, image_path, created_at) on public.trees to anon;
grant select, insert, delete on public.trees to authenticated;   -- no UPDATE for anyone
grant select, insert on public.ratings to authenticated;         -- no UPDATE/DELETE: votes are final

drop policy if exists "trees readable by everyone" on public.trees;
create policy "trees readable by everyone" on public.trees
  for select to anon, authenticated using (true);

drop policy if exists "users add their own trees" on public.trees;
create policy "users add their own trees" on public.trees
  for insert to authenticated
  with check (owner_id = (select auth.uid())
              and split_part(image_path, '/', 1) = (select auth.uid())::text);

drop policy if exists "owners delete their own trees" on public.trees;
create policy "owners delete their own trees" on public.trees
  for delete to authenticated using (owner_id = (select auth.uid()));

-- Ratings: you can only see your own votes (voter identities stay private).
drop policy if exists "voters read own ratings" on public.ratings;
create policy "voters read own ratings" on public.ratings
  for select to authenticated using (voter_id = (select auth.uid()));

drop policy if exists "voters rate other people's trees" on public.ratings;
create policy "voters rate other people's trees" on public.ratings
  for insert to authenticated
  with check (voter_id = (select auth.uid())
              and not exists (select 1 from public.trees t
                              where t.id = tree_id and t.owner_id = (select auth.uid())));

-- =========================================================================
-- RPCs
-- =========================================================================
-- One random tree the caller may rate (signed out: any tree). p_prefer = tree to return
-- first if still eligible (used after the Google sign-in round trip).
create or replace function public.next_tree(p_prefer uuid default null)
returns table (id uuid, title text, image_path text)
language sql stable security invoker set search_path = '' as $$
  select t.id, t.title, t.image_path
  from public.trees t
  where auth.uid() is null
     or (t.owner_id <> auth.uid()
         and not exists (select 1 from public.ratings r
                         where r.tree_id = t.id and r.voter_id = auth.uid()))
  order by (t.id = p_prefer) desc nulls last, random()
  limit 1;
$$;

-- Aggregate results. Only revealed to someone who has voted on the tree, or its owner.
create or replace function public.tree_stats(p_tree uuid)
returns table (avg_stars numeric, vote_count bigint, my_stars smallint)
language sql stable security definer set search_path = '' as $$
  select round(avg(r.stars)::numeric, 1),
         count(r.id),
         (select m.stars from public.ratings m where m.tree_id = p_tree and m.voter_id = auth.uid())
  from public.ratings r
  where r.tree_id = p_tree
    and (exists (select 1 from public.ratings m where m.tree_id = p_tree and m.voter_id = auth.uid())
         or exists (select 1 from public.trees t where t.id = p_tree and t.owner_id = auth.uid()));
$$;

-- Vote. Idempotent: a double-click or Back+resubmit keeps the first vote and just returns results.
create or replace function public.rate_tree(p_tree uuid, p_stars int)
returns table (avg_stars numeric, vote_count bigint, my_stars smallint)
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to vote' using errcode = '42501';
  end if;
  insert into public.ratings (tree_id, voter_id, stars)
  values (p_tree, auth.uid(), p_stars)
  on conflict (tree_id, voter_id) do nothing;
  return query select * from public.tree_stats(p_tree);
end $$;

revoke all on function public.next_tree(uuid)      from public, anon, authenticated;
revoke all on function public.tree_stats(uuid)     from public, anon, authenticated;
revoke all on function public.rate_tree(uuid, int) from public, anon, authenticated;
revoke all on function public.reject_self_vote()   from public, anon, authenticated;
grant execute on function public.next_tree(uuid)      to anon, authenticated;
grant execute on function public.tree_stats(uuid)     to authenticated;
grant execute on function public.rate_tree(uuid, int) to authenticated;

-- =========================================================================
-- Storage: public-read bucket, 5 MB, JPEG/PNG/WebP only (enforced by Supabase Storage)
-- =========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trees', 'trees', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Users may only write/delete inside their own folder "<uid>/...". No updates (no overwrite).
drop policy if exists "tree photos: owner upload" on storage.objects;
create policy "tree photos: owner upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'trees' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "tree photos: owner read" on storage.objects;
create policy "tree photos: owner read" on storage.objects
  for select to authenticated
  using (bucket_id = 'trees' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "tree photos: owner delete" on storage.objects;
create policy "tree photos: owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'trees' and (storage.foldername(name))[1] = (select auth.uid())::text);
