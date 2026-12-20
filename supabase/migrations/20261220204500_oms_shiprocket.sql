alter table public.oms_shipments
 add column shiprocket_enabled boolean not null default false,
 add column tracking_status text,
 add column tracking_checked_at timestamptz,
 add column tracking_event_at timestamptz,
 add column tracking_source text,
 add column tracking_complete boolean not null default false;

create unique index oms_shiprocket_awb on public.oms_shipments(awb_number) where shiprocket_enabled;
create unique index oms_shiprocket_order on public.oms_shipments(order_id) where shiprocket_enabled;

create function public.sync_oms_shiprocket(p_order uuid,p_actor uuid,p_tracking jsonb,p_checked timestamptz)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 o public.oms_orders%rowtype;
 s public.oms_shipments%rowtype;
 awb text:=p_tracking->>'awb';
 label text:=p_tracking->>'status';
 stage text:=p_tracking->>'stage';
 event_at timestamptz:=(p_tracking->>'event')::timestamptz;
 recipient text;
begin
 select * into strict o from public.oms_orders where id=p_order for update;
 if o.archived_at is not null or o.status in ('CANCELLED','REFUNDED','RETURNED') then
   raise exception 'Closed order';
 end if;
 if awb is null or awb !~ '^[A-Z0-9][A-Z0-9-]{4,48}[A-Z0-9]$' or nullif(label,'') is null
 or stage not in ('SHIPPED','OUT_FOR_DELIVERY','DELIVERED','RETURNED') then raise exception 'Invalid shipment'; end if;
 select * into s from public.oms_shipments where order_id=p_order and shiprocket_enabled for update;
 if found then
   if s.awb_number<>awb then raise exception 'Another AWB linked'; end if;
   if s.tracking_complete or s.tracking_checked_at>=p_checked or s.tracking_event_at>event_at then
     return jsonb_build_object('unchanged',true);
   end if;
 else
   if p_actor is null then raise exception 'Link required'; end if;
   if exists(select from public.oms_shipments where upper(btrim(awb_number))=awb and order_id<>p_order)
      or exists(select from public.shelf_orders where upper(tracking_number)=awb)
      or exists(select from public.orders where upper(tracking_number)=awb) then raise exception 'Another AWB linked'; end if;
   select * into s from public.oms_shipments where order_id=p_order and upper(btrim(awb_number))=awb limit 1 for update;
   if not found then
     select full_name into recipient from public.customers where id=o.customer_id;
     insert into public.oms_shipments(order_id,shipping_name,awb_number,shipping_required)
       values(p_order,coalesce(nullif(substring(o.internal_notes from 'Delivery recipient: ([^[:cntrl:]]+)'),''),recipient,'Customer'),awb,true) returning * into s;
   end if;
 end if;
 if stage='SHIPPED' and o.status='OUT_FOR_DELIVERY' and upper(label) not like 'RTO%' and upper(label)<>'UNDELIVERED' then
   return jsonb_build_object('unchanged',true);
 end if;
 if o.status='DELIVERED' and stage is distinct from 'DELIVERED' then raise exception 'Closed order'; end if;
 if o.status='ON_HOLD' or (o.status='RETURN_REQUESTED' and stage is distinct from 'RETURNED') then stage:=null; end if;
 update public.oms_shipments set shiprocket_enabled=true,awb_number=awb,tracking_status=label,
   tracking_source=p_tracking->>'source',tracking_checked_at=p_checked,tracking_event_at=coalesce(event_at,tracking_event_at),
   tracking_complete=coalesce(p_tracking->>'stage' in ('DELIVERED','RETURNED'),false),
   tracking_url='https://shiprocket.co/tracking/'||awb,
   courier_name=coalesce(nullif(p_tracking->>'courier',''),courier_name,'Shiprocket'),
   expected_delivery_date=coalesce((p_tracking->>'eta')::timestamptz,expected_delivery_date),
   actual_ship_date=coalesce((p_tracking->>'pickup')::timestamptz,actual_ship_date),
   actual_delivery_date=case when p_tracking->>'stage'='DELIVERED' then coalesce((p_tracking->>'delivered')::timestamptz,actual_delivery_date) else actual_delivery_date end,
   updated_at=now() where id=s.id;
 if stage is not null and (o.status<>stage or o.fulfillment_status<>stage) then
   update public.oms_orders set status=stage,fulfillment_status=stage,
     shipped_at=coalesce(shipped_at,(p_tracking->>'pickup')::timestamptz,now()),
     out_for_delivery_at=case when stage='OUT_FOR_DELIVERY' then coalesce(out_for_delivery_at,event_at,now()) else out_for_delivery_at end,
     delivered_at=case when stage='DELIVERED' then coalesce((p_tracking->>'delivered')::timestamptz,event_at,now()) else delivered_at end,
     updated_at=now() where id=p_order;
 end if;
 if s.tracking_status is distinct from label or (stage is not null and stage<>o.status) then
   insert into public.oms_audit_logs(order_id,user_id,action,old_value,new_value)
   values(p_order,p_actor,'SHIPROCKET_TRACKING',s.tracking_status,awb||' · '||label);
 end if;
 return jsonb_build_object('status',label,'orderStatus',coalesce(stage,o.status));
end;
$$;
revoke all on function public.sync_oms_shiprocket(uuid,uuid,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.sync_oms_shiprocket(uuid,uuid,jsonb,timestamptz) to service_role;
