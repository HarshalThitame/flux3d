-- Only trusted server routes exchange cookie digests for opaque relay owners.
create table public.studio_guest_sessions (
  id uuid primary key default gen_random_uuid(),
  digest text unique not null check (digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now() + interval '24 hours',
  requests timestamptz[] not null default '{}',
  active_until timestamptz,
  job text
);
create index studio_guest_expiry on public.studio_guest_sessions(expires_at);
alter table public.studio_guest_sessions enable row level security;
revoke all on public.studio_guest_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.studio_guest_sessions to service_role;

create function public.studio_guest_slot(session_id uuid, action text, ticket text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  s public.studio_guest_sessions;
  recent timestamptz[];
begin
  select * into s from public.studio_guest_sessions
    where id = session_id and expires_at > now() for update;
  if not found or ticket is null or length(ticket) not between 1 and 128 then return false; end if;
  if action = 'reserve' then
    select array(select t from unnest(s.requests) t where t > now() - interval '1 hour') into recent;
    if cardinality(recent) >= 10 or s.active_until > now() then return false; end if;
    update public.studio_guest_sessions set requests = array_append(recent,now()),
      job = ticket, active_until = now() + interval '15 minutes' where id = s.id;
  elsif action = 'submit' and s.job = ticket and s.active_until > now() then
    update public.studio_guest_sessions set active_until = expires_at, job = 'queued:' || ticket where id = s.id;
  elsif action = 'release' and s.job = 'queued:' || ticket then
    update public.studio_guest_sessions set active_until = null, job = null where id = s.id;
  else return false;
  end if;
  return true;
end $$;
revoke all on function public.studio_guest_slot(uuid,text,text) from public,anon,authenticated;
grant execute on function public.studio_guest_slot(uuid,text,text) to service_role;
