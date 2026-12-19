-- Drain legacy relay jobs before switching writers. All admissions serialize
-- on the single controls row, including jobs sent without staged uploads.
alter table public.studio_guest_controls
 add column guest_active int not null default 1 check (guest_active between 1 and 4),
 add column account_active int not null default 2 check (account_active between 1 and 8);

create table public.studio_job_slots (
  owner_key text not null,
  job_id text not null,
  submitted boolean not null default false,
  deadline timestamptz not null,
  primary key (owner_key, job_id)
);
alter table public.studio_job_slots enable row level security;
revoke all on public.studio_job_slots from public, anon, authenticated;
grant select,insert,update,delete on public.studio_job_slots to service_role;

create function public.studio_job_slot(actor text, action text, ticket text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  cfg public.studio_guest_controls;
  s public.studio_guest_sessions;
  recent timestamptz[];
  guest boolean := actor like 'guest:%';
  deadline_limit timestamptz := now() + interval '24 hours';
begin
  if actor is null or actor !~ '^(guest:)?[0-9a-f-]{36}$' or ticket is null
    or length(ticket) not between 1 and 128 then return false; end if;
  select * into strict cfg from public.studio_guest_controls where singleton for update;
  delete from public.studio_job_slots where deadline <= now();
  if guest then
    select * into s from public.studio_guest_sessions
      where id=substring(actor from 7)::uuid and expires_at>now() for update;
    if not found then return false; end if;
    deadline_limit := s.expires_at;
  end if;
  if action in ('reserve','convert','direct') then
    if (select count(*) from public.studio_job_slots) >= 24
      or (select count(*) from public.studio_job_slots where owner_key=actor)
        >= (case when guest then cfg.guest_active else cfg.account_active end)
      then return false; end if;
    if guest then
      if not cfg.slicing or s.transfer_to is not null or action='direct' then return false; end if;
      select array(select t from unnest(case when action='convert' then s.conversions else s.requests end) t
        where t > now()-interval '1 hour') into recent;
      if cardinality(recent)>=cfg.hourly then return false; end if;
    end if;
    insert into public.studio_job_slots(owner_key,job_id,submitted,deadline)
      values(actor,ticket,action='direct',case when action='direct' then deadline_limit
        else least(deadline_limit,now()+interval '15 minutes') end)
      on conflict do nothing;
    if not found then return false; end if;
    if guest then
      update public.studio_guest_sessions set
        requests=case when action='reserve' then array_append(recent,now()) else requests end,
        conversions=case when action='convert' then array_append(recent,now()) else conversions end
        where id=s.id;
    end if;
  elsif action='submit' then
    update public.studio_job_slots set submitted=true,deadline=deadline_limit
      where owner_key=actor and job_id=ticket and not submitted;
    if not found then return false; end if;
  elsif action='release' then
    delete from public.studio_job_slots where owner_key=actor and job_id=ticket and submitted;
    if not found then return false; end if;
  else return false;
  end if;
  if guest then
    -- The existing cart transfer transaction checks this under its session lock.
    update public.studio_guest_sessions set job=null,
      active_until=(select max(deadline) from public.studio_job_slots where owner_key=actor)
      where id=s.id;
  end if;
  return true;
end $$;
revoke all on function public.studio_job_slot(text,text,text) from public,anon,authenticated;
grant execute on function public.studio_job_slot(text,text,text) to service_role;

create or replace function public.studio_guest_slot(session_id uuid, action text, ticket text)
returns boolean language sql security invoker set search_path='' as $$
  select public.studio_job_slot('guest:' || session_id::text, action, ticket)
$$;
