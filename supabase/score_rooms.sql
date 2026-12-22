create table if not exists public.score_rooms (
  room_code text primary key check (room_code ~ '^[A-Z0-9-]{1,12}$'),
  state jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.score_rooms enable row level security;

drop policy if exists "Room code allows score access" on public.score_rooms;
create policy "Room code allows score access"
  on public.score_rooms
  for all
  to anon, authenticated
  using (true)
  with check (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'score_rooms'
  ) then
    alter publication supabase_realtime add table public.score_rooms;
  end if;
end;
$$;
