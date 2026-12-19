-- Separate geometry imports from slicing while retaining one active guest job.
alter table public.studio_guest_sessions
  add column conversions timestamptz[] not null default '{}';

create or replace function public.studio_guest_slot(session_id uuid, action text, ticket text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  s public.studio_guest_sessions;
  recent timestamptz[];
begin
  select * into s from public.studio_guest_sessions
    where id = session_id and expires_at > now() for update;
  if not found or ticket is null or length(ticket) not between 1 and 128 then return false; end if;
  if action in ('reserve', 'convert') then
    select array(select t from unnest(case when action = 'convert' then s.conversions else s.requests end) t where t > now() - interval '1 hour') into recent;
    if cardinality(recent) >= 10 or s.active_until > now() then return false; end if;
    update public.studio_guest_sessions set
      requests = case when action = 'reserve' then array_append(recent,now()) else s.requests end,
      conversions = case when action = 'convert' then array_append(recent,now()) else s.conversions end,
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
