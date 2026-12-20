-- Prevent a concurrent AWB link and a local handover for the same order.
create unique index oms_single_delivery_mode on public.oms_shipments(order_id)
where shiprocket_enabled or (shipping_method='Local shipment' and actual_delivery_date is not null);

create function public.oms_local_handover(p_order uuid,p_actor uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare
 o public.oms_orders%rowtype;
 sid uuid;
begin
 select * into strict o from public.oms_orders where id=p_order for update;
 if p_actor is null or o.archived_at is not null or o.status in ('CANCELLED','RETURNED','RETURN_REQUESTED','REFUNDED') then
   raise exception 'Order unavailable';
 end if;
 if exists(select from public.oms_shipments where order_id=p_order and
   (shiprocket_enabled or nullif(btrim(awb_number),'') is not null or actual_delivery_date is not null))
 then raise exception 'Shipment already linked or delivered'; end if;
 select id into sid from public.oms_shipments where order_id=p_order order by created_at desc limit 1 for update;
 if not found then
   insert into public.oms_shipments(order_id,shipping_name,shipping_phone)
   select p_order,full_name,phone from public.customers where id=o.customer_id returning id into strict sid;
 end if;
 update public.oms_shipments set shipping_method='Local shipment',shipping_required=false,
   tracking_url=null,courier_name=null,actual_delivery_date=coalesce(o.delivered_at,now()),updated_at=now() where id=sid;
 update public.oms_orders set status='DELIVERED',fulfillment_status='DELIVERED',
   delivered_at=coalesce(delivered_at,now()),updated_at=now() where id=p_order;
 insert into public.oms_audit_logs(order_id,user_id,action,old_value,new_value,reason)
 values(p_order,p_actor,'STATUS_CHANGE',o.status,'DELIVERED','Local shipment · hand-to-hand delivery');
end;
$$;
revoke all on function public.oms_local_handover(uuid,uuid) from public,anon,authenticated;
grant execute on function public.oms_local_handover(uuid,uuid) to service_role;
