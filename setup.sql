-- Dental diary: paste all of this into Supabase > SQL Editor, then press Run.
-- It is safe to run more than once.
create table if not exists public.diary (
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  kind text not null check (kind in ('appt', 'settings')),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner, id)
);

-- Only a signed-in person can use the table, and only for their own rows.
alter table public.diary enable row level security;
revoke all on public.diary from anon, authenticated;
grant select, insert, update, delete on public.diary to authenticated;

drop policy if exists "own diary only" on public.diary;
create policy "own diary only" on public.diary
  for all to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

-- Lets the phone and the computer update each other straight away.
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'diary') then
    alter publication supabase_realtime add table public.diary;
  end if;
end $$;
