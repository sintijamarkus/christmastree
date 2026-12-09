-- Fix: signed-out visitors got "permission denied for table trees" from next_tree(),
-- because the function reads trees.owner_id, a column hidden from the anon role.
-- Run it as the definer instead. It still returns only id, title and image_path.
create or replace function public.next_tree(p_prefer uuid default null)
returns table (id uuid, title text, image_path text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.title, t.image_path
  from public.trees t
  where auth.uid() is null
     or (t.owner_id <> auth.uid()
         and not exists (select 1 from public.ratings r
                         where r.tree_id = t.id and r.voter_id = auth.uid()))
  order by (t.id = p_prefer) desc nulls last, random()
  limit 1;
$$;

revoke all on function public.next_tree(uuid) from public, anon, authenticated;
grant execute on function public.next_tree(uuid) to anon, authenticated;
