-- Snapshot the checkout details independently of later customer profile changes.
alter table public.oms_orders add column delivery_contact jsonb;

create function public.oms_create_delivery() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  addr text:=nullif(btrim(new.delivery_contact->>'address'),'');
  recipient text:=nullif(btrim(new.delivery_contact->>'recipient'),'');
  mobile text:=nullif(btrim(new.delivery_contact->>'phone'),'');
begin
  -- Accept the previous Quick Order format during rolling deployments.
  if new.delivery_contact is null and new.source='whatsapp' and
     new.internal_notes ~ '^Delivery (recipient|address): ' then
    addr:=substring(new.internal_notes from 'Delivery address: ([^[:cntrl:]]+)');
    recipient:=substring(new.internal_notes from 'Delivery recipient: ([^[:cntrl:]]+)');
  end if;
  if addr is not null or recipient is not null then
    insert into public.oms_shipments(order_id,shipping_name,shipping_phone,address_line1,country,shipping_required)
    select new.id,coalesce(recipient,c.full_name),coalesce(mobile,c.phone),addr,'India',true
    from public.customers c where c.id=new.customer_id;
    if not found then raise exception 'Delivery customer missing'; end if;
  end if;
  return new;
end;
$$;
create trigger oms_create_delivery after insert on public.oms_orders
for each row execute function public.oms_create_delivery();

-- A manual order must also have a confirmation before fulfilment.
create function public.oms_confirm_before_shipping() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.confirmed_at is null and new.status in ('SHIPPED','OUT_FOR_DELIVERY','DELIVERED','RETURNED') then
   new.confirmed_at:=least(now(),new.shipped_at,new.out_for_delivery_at,new.delivered_at);
   insert into public.oms_audit_logs(order_id,action,old_value,new_value,reason)
   values(new.id,'STATUS_CHANGE',old.status,'CONFIRMED','Automatically confirmed before fulfilment');
 end if;
 return new;
end;
$$;
create trigger oms_confirm_before_shipping before update of status on public.oms_orders
for each row execute function public.oms_confirm_before_shipping();

create or replace function public.sync_oms_shiprocket(p_order uuid,p_actor uuid,p_tracking jsonb,p_checked timestamptz)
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
   select * into s from public.oms_shipments where order_id=p_order
     and (upper(btrim(awb_number))=awb or (nullif(btrim(awb_number),'') is null and shipping_required and actual_ship_date is null and actual_delivery_date is null))
     order by (upper(btrim(awb_number))=awb) desc nulls last,created_at desc limit 1 for update;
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
 if o.status='RETURN_REQUESTED' and stage is distinct from 'RETURNED' then stage:=null; end if;
 -- Linking a real outbound AWB confirms the order even before pickup.
 if o.status='DRAFT' and stage is null and upper(label) not like '%CANCEL%' then
   update public.oms_orders set status='CONFIRMED',confirmed_at=coalesce(confirmed_at,now()),updated_at=now() where id=p_order;
   insert into public.oms_audit_logs(order_id,user_id,action,old_value,new_value,reason)
   values(p_order,p_actor,'STATUS_CHANGE','DRAFT','CONFIRMED','Shiprocket AWB linked');
   o.status:='CONFIRMED';
 end if;
 update public.oms_shipments set shiprocket_enabled=true,awb_number=awb,tracking_status=label,
   tracking_source=p_tracking->>'source',tracking_checked_at=p_checked,tracking_event_at=coalesce(event_at,tracking_event_at),
   tracking_complete=coalesce(p_tracking->>'stage' in ('DELIVERED','RETURNED'),false),
   tracking_url='https://shiprocket.co/tracking/'||awb,
   courier_name=coalesce(nullif(p_tracking->>'courier',''),courier_name,'Shiprocket'),
   expected_delivery_date=coalesce((p_tracking->>'eta')::timestamptz,expected_delivery_date),
   actual_ship_date=coalesce((p_tracking->>'pickup')::timestamptz,actual_ship_date),
   actual_delivery_date=case when p_tracking->>'stage'='DELIVERED' then coalesce((p_tracking->>'delivered')::timestamptz,actual_delivery_date) else actual_delivery_date end,
   updated_at=now() where id=s.id;
 if stage is not null and (o.status<>stage or o.fulfillment_status<>stage or o.confirmed_at is null) then
   update public.oms_orders set status=stage,fulfillment_status=stage,
     shipped_at=coalesce(shipped_at,(p_tracking->>'pickup')::timestamptz,(p_tracking->>'delivered')::timestamptz,event_at,now()),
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
