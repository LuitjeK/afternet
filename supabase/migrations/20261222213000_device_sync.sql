-- One row per linked game. Nobody can read this table directly: a device needs the secret link code,
-- and only its hash is stored. The three functions below are the only way in.
create table public.saves (
  key_hash bytea primary key,
  rev integer not null default 1,
  body text not null,
  saved_at timestamptz not null default now()
);
alter table public.saves enable row level security;
revoke all on public.saves from anon, authenticated;

create function public.save_pull(link text, known integer default 0)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('rev', s.rev, 'body', case when s.rev <> known then s.body end, 'age', extract(epoch from now() - s.saved_at))
  from public.saves s
  where length(link) between 20 and 40 and s.key_hash = sha256(convert_to(link, 'UTF8'));
$$;

create function public.save_push(link text, base integer, body text)
returns json language plpgsql volatile security definer set search_path = '' as $$
declare
  h bytea := sha256(convert_to(link, 'UTF8'));
  r integer;
begin
  if length(link) not between 20 and 40 or length(body) > 120000 or body !~ '^AFN2R?:[A-Za-z0-9_-]+$' then
    raise exception 'bad request';
  end if;
  update public.saves s set body = save_push.body, rev = s.rev + 1, saved_at = now()
    where s.key_hash = h and s.rev = base returning s.rev into r;
  if r is not null then return json_build_object('ok', true, 'rev', r); end if;
  select s.rev into r from public.saves s where s.key_hash = h;
  if r is not null then return json_build_object('ok', false, 'rev', r); end if;
  -- A new link. Games nobody touched for four months make room, and the table stays small enough for the free plan.
  delete from public.saves s where s.saved_at < now() - interval '120 days';
  if (select count(*) from public.saves) >= 1000 then raise exception 'full'; end if;
  insert into public.saves (key_hash, body) values (h, save_push.body) on conflict do nothing;
  if not found then return json_build_object('ok', false, 'rev', 1); end if;
  return json_build_object('ok', true, 'rev', 1);
end $$;

create function public.save_forget(link text)
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.saves s where s.key_hash = sha256(convert_to(link, 'UTF8'));
$$;

revoke execute on function public.save_pull(text, integer), public.save_push(text, integer, text), public.save_forget(text) from public, authenticated;
grant execute on function public.save_pull(text, integer), public.save_push(text, integer, text), public.save_forget(text) to anon;
