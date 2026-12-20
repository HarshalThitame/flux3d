-- Production planning is internal. It never advances fulfillment or triggers messages.
create table public.order_print_plans (
  group_id uuid primary key,
  printer text check (length(printer) <= 80),
  dispatch_at timestamptz,
  finish_at timestamptz,
  stage text not null check(stage in ('queued','running','failed','ready')),
  reprints integer not null default 0,
  revision integer not null default 1,
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);
create table public.order_print_history (
  group_id uuid not null,
  revision integer not null,
  snapshot jsonb not null,
  primary key(group_id, revision)
);
alter table public.order_print_plans enable row level security;
alter table public.order_print_history enable row level security;
revoke all on public.order_print_plans, public.order_print_history from public, anon, authenticated;
grant select,insert,update on public.order_print_plans to service_role;
grant select,insert on public.order_print_history to service_role;

create function public.save_order_print_plan(g uuid, actor uuid, expected integer, machine text,
  dispatch_time timestamptz, finish_time timestamptz, next_stage text)
returns void language plpgsql security invoker set search_path = public, pg_temp as $$
declare saved order_print_plans;
begin
  perform 1 from orders where coalesce(group_id,id)=g for update;
  if not found or exists(select from orders where coalesce(group_id,id)=g
    and (status not in ('confirmed','printing') or coalesce(payment_status,'') not in ('paid','captured','partially_refunded')
      or cancel_requested or studio_test)) then
    raise exception 'Order is not available for production';
  end if;
  if expected=0 then
    insert into order_print_plans(group_id, printer, dispatch_at, finish_at, stage, updated_by)
    values(g, machine, dispatch_time, finish_time, next_stage, actor)
    on conflict do nothing returning * into saved;
  else
    update order_print_plans set printer=machine, dispatch_at=dispatch_time, finish_at=finish_time,
      reprints=reprints+case when stage='failed' and next_stage in ('queued','running') then 1 else 0 end,
      stage=next_stage, revision=revision+1, updated_by=actor, updated_at=now()
    where group_id=g and revision=expected returning * into saved;
  end if;
  if saved.group_id is null then raise exception 'Plan changed' using errcode='40001'; end if;
  insert into order_print_history values(g,saved.revision,to_jsonb(saved));
end $$;

create index if not exists orders_board_group on public.orders ((coalesce(group_id,id)),created_at,id);

-- One consistent snapshot. Aggregate complete carts before filtering, sorting or paging.
create function public.admin_order_board(f jsonb, page_no integer, page_size integer)
returns jsonb language sql stable security invoker set search_path = public, pg_temp as $$
with lines as (
  select o.*, coalesce(group_id,id) as gid from orders o
  where coalesce(f->>'source','all') in ('all','quote')
), carts as (
  select gid, min(created_at) placed,
    (array_agg(id order by created_at,id))[1] first_id,
    sum(coalesce(grand_total,coalesce(final_price,coalesce(total_price,0)-coalesce(cart_discount,0))+coalesce(delivery_charge,0))) amount,
    max(coalesce(payment_refund_amount_paise,0))/100.0 refunded,
    bool_or(cancel_requested) cancel_request, bool_or(studio_test) test,
    sum(coalesce(slicer_time_seconds/3600.0,estimated_time,0)) hours,
    sum(coalesce(delivery_charge,0)) delivery,
    sum(coalesce(cart_discount,0)+coalesce(coupon_discount,0)+coalesce(offer_discount,0)) discount,
    sum(coalesce(final_price,coalesce(total_price,0)-coalesce(cart_discount,0))) final_price,
    sum(consumed_material_grams) grams,
    array_agg(distinct material) materials,
    array_agg(distinct coalesce(nullif(post_processing_level,''),'none')) finishes,
    string_agg(concat_ws(' ',order_number,material,full_name,phone),' ') keywords,
    array_agg(id order by created_at,id) line_ids
  from lines group by gid
), entries as (
  select c.gid id, 'quote' kind, 'quote' source, o.order_number number, o.full_name customer, o.phone,
    o.user_id is not null registered, o.status stage, coalesce(o.payment_status,'pending') payment,
    c.placed,c.amount,c.amount-c.refunded net,c.hours,c.grams,c.materials,c.finishes,c.keywords,
    c.line_ids,c.cancel_request,c.test,o.tracking_number tracking,o.notes,o.courier_name courier,
    c.delivery,c.discount,c.final_price,
    p.printer,p.dispatch_at,p.finish_at,p.stage production,p.reprints,p.revision
  from carts c join orders o on o.id=c.first_id left join order_print_plans p on p.group_id=c.gid
  union all
  select s.id,'shop',case when s.order_source='whatsapp' then 'whatsapp' else 'shop' end,
    s.order_number,coalesce(u.full_name,s.shipping_address->>'name'),coalesce(u.phone_number,s.shipping_address->>'phone'),
    s.user_id is not null,case when s.order_status in ('cancelled','returned','return_requested') or s.fulfilment_status='pending'
      then s.order_status else s.fulfilment_status end, s.payment_status,s.placed_at,s.total_amount,
    s.total_amount-coalesce(s.payment_refund_amount_paise,0)/100.0, null,null,null,null,
    concat_ws(' ',u.email,s.shipping_address->>'phone',s.shipping_address->>'name'),
    null,false,false,s.tracking_number,null,s.courier_name,s.shipping_charge,s.discount_amount,s.subtotal,null,null,null,null,null,null
  from shelf_orders s left join profiles u on u.id=s.user_id
  union all
  select m.id,'custom',case when lower(m.source)='whatsapp' then 'whatsapp' else 'custom' end,
    m.order_number,c.full_name,c.phone,c.user_id is not null,lower(m.status),lower(m.payment_status),
    coalesce(m.order_date,m.created_at),m.total_amount,coalesce(m.amount_paid,0)-coalesce(m.refunded_amount,0),
    null,null,null,null,c.email,null,false,false,null,null,null,m.shipping_cost,m.discount,m.subtotal,null,null,null,null,null,null
  from oms_orders m left join customers c on c.id=m.customer_id where m.archived_at is null
), base as (
  select *,
    stage not in ('cancelled','delivered','completed','returned','refunded') active,
    payment in ('paid','captured','partially_refunded') paid
  from entries
  where (coalesce(f->>'source','all')='all' or source=f->>'source')
    and (not (f ? 'ids') or id::text in (select jsonb_array_elements_text(f->'ids')))
    and (not (f ? 'query') or strpos(lower(concat_ws(' ',id,number,customer,phone,keywords,printer)),lower(f->>'query'))>0)
    and (not (f ? 'status') or stage=f->>'status')
    and (not (f ? 'paymentStatus') or payment=f->>'paymentStatus')
    and (not (f ? 'customer') or registered=(f->>'customer'='registered'))
    and (not (f ? 'material') or f->>'material'=any(materials))
    and (not (f ? 'postProcessing') or f->>'postProcessing'=any(finishes))
    and (not (f ? 'dateFrom') or placed >= ((f->>'dateFrom')::date::timestamp at time zone 'Asia/Kolkata'))
    and (not (f ? 'dateTo') or placed < (((f->>'dateTo')::date+1)::timestamp at time zone 'Asia/Kolkata'))
), flagged as (
  select *,case when test then array[]::text[] else array_remove(array[
    case when active and cancel_request then 'Cancellation requested' end,
    case when active and payment in ('pending','unpaid','failed','created','partial','partially_paid') then 'Payment due' end,
    case when stage in ('pending_review','pending','placed','draft') and paid then 'Review needed' end,
    case when stage='confirmed' and kind='quote' and paid and coalesce(production,'queued')='queued' then 'Start production' end,
    case when active and stage not in ('shipped','delivering','out_for_delivery') then
      case when dispatch_at<now() then 'Dispatch overdue'
           when (dispatch_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date then 'Dispatch today' end end,
    case when active and stage in ('printing','confirmed') and production='failed' then 'Print failed'
         when active and stage in ('printing','confirmed') and production='running' and finish_at<now() then 'Print overdue' end,
    case when stage='shipped' and kind<>'custom' and nullif(tracking,'') is null then 'Missing tracking' end,
    case when stage='packed' or (stage in ('confirmed','printing') and production='ready') then 'Ready to ship' end
  ],null) end alerts from base
), queues as (
  select *,array_remove(array['all',stage,
    case when cardinality(alerts)>0 then 'attention' end,
    case when 'Payment due'=any(alerts) then 'unpaid' end,
    case when 'Ready to ship'=any(alerts) then 'ready' end,
    case when active and stage not in ('shipped','delivering','out_for_delivery')
      and (dispatch_at at time zone 'Asia/Kolkata')::date=(now() at time zone 'Asia/Kolkata')::date then 'dispatch' end,
    case when not coalesce(test,false) and stage in ('pending','pending_review','placed','draft') then 'review' end,
    case when stage in ('confirmed','printing','processing','in_production','packing') and production is distinct from 'ready' then 'production' end,
    case when stage in ('shipped','delivering','out_for_delivery') then 'transit' end,
    case when stage in ('completed','delivered') then 'done' end,
    case when 'Print overdue'=any(alerts) or 'Dispatch overdue'=any(alerts) then 'late' end
  ],null) buckets from flagged
), matched as (
  select *,case when not coalesce(test,false) and stage not in ('cancelled','returned','refunded') and payment<>'refunded' and (paid or kind='custom') then net else 0 end receipts from queues where coalesce(f->>'queue','all')=any(buckets)
), ranked as (
  select *,row_number() over(order by
    case when f->>'sort'='oldest' then placed end,
    case when f->>'sort'='highest' then amount end desc nulls last,
    case when f->>'sort'='lowest' then amount end,
    case when f->>'sort'='customer' then lower(customer) end,
    case when f->>'sort'='status' then stage end,
    case when f->>'sort'='deadline' then dispatch_at end,
    placed desc nulls last,kind,id) pos
  from matched
), visible as (
  select * from ranked where pos between (greatest(page_no,1)-1)::bigint*page_size+1 and greatest(page_no,1)::bigint*page_size
  order by pos limit 5000
)
select jsonb_build_object(
  'total',(select count(*) from matched),
  'counts',(select jsonb_object_agg(bucket,n) from (select bucket,count(*) n from queues cross join lateral unnest(buckets) bucket group by bucket) x),
  'materials',(select array_agg(distinct material order by material) from orders where material is not null),
  'revenue',(select coalesce(sum(receipts),0) from matched),
  'bySource',(select jsonb_object_agg(source,to_jsonb(x)-'source') from (
    select source,count(*) orders,sum(receipts) receipts,count(*) filter(where 'attention'=any(buckets)) attention
    from matched group by source) x),
  'load',(select jsonb_agg(to_jsonb(x) order by hours desc,printer) from (
    select printer,count(*) orders,sum(hours) hours,sum(grams) grams,count(*) filter(where production='failed') failed
    from matched where kind='quote' and 'production'=any(buckets) and paid and not coalesce(test,false)
    group by printer) x),
  'hours',(select coalesce(sum(hours),0) from matched where 'production'=any(buckets) and paid and not coalesce(test,false)),
  'rows',coalesce((select jsonb_agg((to_jsonb(v)-array['keywords','net','finishes','pos','buckets','receipts']) ||
    jsonb_build_object('items', (select jsonb_agg(jsonb_build_object('id',l.id,'file',regexp_replace(l.file_url,'^.*/',''),
      'material',l.material,'color',l.color,'quantity',l.quantity,'infill',l.infill,'layer',l.layer_height,'finish',l.post_processing_level)
      order by l.created_at,l.id) from orders l where coalesce(l.group_id,l.id)=v.id and v.kind='quote')) order by v.pos)
    from visible v),'[]'::jsonb)
)
$$;
revoke all on function public.admin_order_board(jsonb,integer,integer),public.save_order_print_plan(uuid,uuid,integer,text,timestamptz,timestamptz,text) from public,anon,authenticated;
grant execute on function public.admin_order_board(jsonb,integer,integer),public.save_order_print_plan(uuid,uuid,integer,text,timestamptz,timestamptz,text) to service_role;
