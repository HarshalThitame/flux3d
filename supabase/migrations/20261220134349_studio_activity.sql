-- Studio analytics are private to server routes. No browser grants.
create table public.iq_events (
 id bigint generated always as identity primary key,
 journey uuid not null,
 actor text,
 kind text not null,
 at timestamptz not null default clock_timestamp(),
 detail jsonb not null default '{}',
 dedupe text unique
);
create index iq_history on public.iq_events(journey, at desc);
create index iq_recent on public.iq_events(at desc);
create table public.iq_notes (
 journey uuid primary key,
 note text not null check(length(note)<=2000),
 remind_at timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.iq_events enable row level security;
alter table public.iq_notes enable row level security;
revoke all on public.iq_events, public.iq_notes from public,anon,authenticated;
grant select,insert on public.iq_events to service_role;
grant select,insert,update on public.iq_notes to service_role;
grant usage on sequence public.iq_events_id_seq to service_role;
create table public.iq_checkout (
 version_id uuid not null, provider_order text not null,
 mode text not null check(mode in ('test','live')),
 at timestamptz not null default now(),
 primary key(version_id,provider_order)
);
alter table public.iq_checkout enable row level security;
revoke all on public.iq_checkout from public,anon,authenticated;
grant insert,select on public.iq_checkout to service_role;

-- Read complete journeys even if their first event predates the filter.
create function public.iq_board(since_at timestamptz, until_at timestamptz, page_no integer)
returns setof jsonb language sql stable security invoker set search_path='' as $$
 with recent as (
 select journey,max(at) as latest from public.iq_events
 where kind not like 'Owner %' and at>=since_at and at<until_at group by journey
 order by latest desc, journey limit 101 offset greatest(0,page_no)*100
 )
 select jsonb_build_object(
 'id',r.journey,'last',r.latest,'events',e.history,
 'note',n.note,'remind',n.remind_at,'name',coalesce(p.full_name,p.name),'email',p.email,
 'sales',coalesce(s.sales,'[]'::jsonb))
 from recent r
 cross join lateral (
 select jsonb_agg(jsonb_build_object('id',id,'at',at,'kind',kind,'detail',detail,'actor',actor) order by at desc,id desc) history,
 (array_agg(actor order by at desc) filter(where actor is not null and kind not like 'Owner %'))[1] as actor
 from public.iq_events where journey=r.journey and at<until_at
 ) e
 left join public.profiles p on p.id::text=e.actor
 left join public.iq_notes n on n.journey=r.journey
 left join lateral (
 select jsonb_agg(jsonb_build_object('version',v.id,'mode',coalesce(c.mode,g.mode),
 'started',coalesce(c.at,g.consent_at),'attempt',a.status,
 'number',o.order_number,'order',o.id,'status',o.status,'paid',o.payment_status='paid' and o.payment_verified_at is not null,
 'test',o.studio_test,'amount',o.grand_total,'verified',o.payment_verified_at,
 'name',coalesce(o.full_name,g.contact->>'fullName',cap.address_data->>'fullName'),'phone',coalesce(o.phone,g.contact->>'phone',cap.address_data->>'phone'))) sales
 from (
 select distinct (f->>'id')::uuid id from public.iq_events ev
 cross join lateral jsonb_array_elements(ev.detail->'versions') f
 where ev.journey=r.journey and ev.at<until_at and ev.kind='Cart saved'
 ) v
 left join public.orders o on o.quote_version_id=v.id or o.studio_plate_id=v.id
 left join lateral (
 select * from public.iq_checkout ck where ck.version_id=v.id
 order by (ck.provider_order=o.provider_order_id) desc, ck.at desc limit 1
 ) c on true
 left join public.studio_guest_purchases g on g.id=o.studio_purchase_id or (o.id is null and g.provider_order=c.provider_order and g.revoked_at is null)
 left join lateral (select address_data from public.quote_captures where razorpay_order_id=c.provider_order limit 1) cap on true
 left join lateral (select status from public.payment_attempts where provider_order_id=c.provider_order limit 1) a on true
 ) s on true
 order by r.latest desc,r.journey
$$;
revoke all on function public.iq_board(timestamptz,timestamptz,integer) from public,anon,authenticated;
grant execute on function public.iq_board(timestamptz,timestamptz,integer) to service_role;
