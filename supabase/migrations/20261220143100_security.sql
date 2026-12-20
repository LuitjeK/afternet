-- Row Level Security: browsers never write game state. All writes go through server code
-- that connects with the database role. Only chat and the archive are readable directly,
-- so Supabase Realtime can stream them.

do $$
declare t text;
begin
  foreach t in array array['universe','profiles','planets','buildings','research','queue_items','probes','missions',
    'knowledge','player_discoveries','first_discoveries','first_scans','world_events','archive','notifications',
    'organizations','channels','channel_members','messages','rate_limits']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

create policy "read public or own channels" on public.messages for select to authenticated using (
  exists (select 1 from public.channels c where c.id = messages.channel_id and c.kind = 'public')
  or exists (select 1 from public.channel_members m where m.channel_id = messages.channel_id and m.player_id = (select auth.uid()))
);

create policy "read archive" on public.archive for select to authenticated using (true);

create policy "read own notifications" on public.notifications for select to authenticated using (player_id = (select auth.uid()));

alter publication supabase_realtime add table public.messages, public.archive, public.notifications;

insert into public.universe (id) values (1) on conflict do nothing;
insert into public.channels (kind, name) values ('public', '#universe');
