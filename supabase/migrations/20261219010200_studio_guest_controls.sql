create table public.studio_guest_controls (
 singleton boolean primary key default true check(singleton),
 slicing boolean not null default true,
 checkout boolean not null default true,
 tracking boolean not null default true,
 file_mb int not null default 50 check(file_mb between 1 and 50),
 hourly int not null default 10 check(hourly between 1 and 60),
 account_hourly int not null default 30 check(account_hourly between 1 and 120),
 session_hours int not null default 24 check(session_hours between 1 and 24),
 formats text[] not null default '{obj,3mf,step,iges}' check(formats <@ '{obj,3mf,step,iges}'::text[])
);
insert into public.studio_guest_controls default values;
alter table public.studio_guest_controls enable row level security;
revoke all on public.studio_guest_controls from public,anon,authenticated;
grant select,update on public.studio_guest_controls to service_role;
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
    if cardinality(recent) >= (select hourly from public.studio_guest_controls where singleton) or s.active_until > now() then return false; end if;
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
