-- Transient cart only. Paid orders must have an independent durable owner.
create table public.studio_guest_cart (
  id uuid primary key,
  session_id uuid not null references public.studio_guest_sessions(id) on delete cascade,
  plate jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint studio_guest_plate_size check (octet_length(plate::text) <= 262144)
);
create index studio_guest_cart_owner on public.studio_guest_cart(session_id,expires_at);
alter table public.studio_guest_cart enable row level security;
revoke all on public.studio_guest_cart from public,anon,authenticated;
grant select,insert,update,delete on public.studio_guest_cart to service_role;

create function public.save_guest_project(owner_id uuid, plates jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  deadline timestamptz;
  record_id uuid;
  p jsonb;
begin
  select expires_at into deadline from public.studio_guest_sessions
    where id=owner_id and expires_at>now() for update;
  if not found or plates is null or jsonb_array_length(plates) not between 1 and 25 then
    raise exception 'Invalid guest project';
  end if;
  for p in select value from jsonb_array_elements(plates) loop
    record_id := (p#>>'{version,id}')::uuid;
    if (p#>>'{item,id}') is distinct from record_id::text
      or (p#>>'{version,model_metadata,storagePath}') is distinct from
        owner_id::text || '/studio-locked/' || record_id::text || '.stl'
      or (p#>>'{version,expires_at}') is null
      or (p#>>'{version,expires_at}')::timestamptz <= now() then
      raise exception 'Invalid guest plate';
    end if;
    insert into public.studio_guest_cart(id,session_id,plate,expires_at)
    values(record_id,owner_id,p,least(deadline,(p#>>'{version,expires_at}')::timestamptz))
    on conflict(id) do nothing;
    if not exists(select 1 from public.studio_guest_cart c where c.id=record_id
      and c.session_id=owner_id and c.expires_at>now()
      and c.plate#>'{version,model_metadata}' = p#>'{version,model_metadata}'
      and c.plate#>'{version,pricing_snapshot}' = p#>'{version,pricing_snapshot}') then
      raise exception 'Guest quote conflict';
    end if;
  end loop;
  if (select count(*) from public.studio_guest_cart where session_id=owner_id and expires_at>now())>25 then
    raise exception 'Guest cart full';
  end if;
end $$;
revoke all on function public.save_guest_project(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.save_guest_project(uuid,jsonb) to service_role;
