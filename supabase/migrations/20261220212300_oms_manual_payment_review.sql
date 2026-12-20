create or replace function public.oms_payment_entry(
  p_order uuid, p_actor uuid, p_method text, p_amount numeric,
  p_reference text, p_date timestamptz, p_notes text, p_preview boolean,
  p_verified jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  o public.oms_orders%rowtype;
  txn public.oms_payment_transactions%rowtype;
  phone text;
  paid numeric;
  match_type text;
  gateway_order text := p_verified->>'gatewayOrder';
begin
  select * into strict o from public.oms_orders where id = p_order for update;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount,2)
     or p_date is null or p_actor is null then
    raise exception 'Invalid payment details';
  end if;
  if p_method = 'razorpay' then
    if p_verified is null or p_reference is null or p_reference !~ '^pay_[A-Za-z0-9]+$' then
      raise exception 'Verification required';
    end if;
    if o.archived_at is not null or o.status in ('CANCELLED','RETURNED','REFUNDED')
       or o.payment_status in ('PAID','REFUNDED','PARTIALLY_REFUNDED') or coalesce(o.refunded_amount,0)>0 then
      raise exception 'Order is closed or refunded';
    end if;
    if p_amount > coalesce(o.amount_due,0) then raise exception 'Payment exceeds balance'; end if;
    if exists(select from public.oms_payment_transactions where btrim(reference_id)=p_reference)
       or exists(select from public.orders where provider_payment_id=p_reference or provider_order_id=gateway_order)
       or exists(select from public.payment_attempts where provider_payment_id=p_reference or provider_order_id=gateway_order)
       or exists(select from public.shelf_orders where payment_id=p_reference or provider_payment_id=p_reference or provider_order_id=gateway_order)
       or exists(select from public.studio_guest_purchases where payment_id=p_reference)
       or exists(select from public.quote_captures where razorpay_order_id=gateway_order)
    then raise exception 'Payment already linked'; end if;

    select regexp_replace(c.phone,'[^0-9]','','g') into phone from public.customers c where c.id=o.customer_id for share;
    if p_verified->>'conflict' = 'true' or
       (p_verified->>'orderNumber' is not null and (p_verified->>'orderNumber') is distinct from o.order_number) then
      match_type := 'manual';
    elsif p_verified->>'orderId' = p_order::text then
      match_type := 'order';
    elsif p_verified->>'orderId' is null and phone ~ '^(91|0)?[6-9][0-9]{9}$'
       and right(phone,10)=p_verified->>'phone' then
      match_type := 'phone';
    else match_type := 'manual';
    end if;
    -- Older clients cannot display a manual review warning.
    if match_type='manual' and p_verified->>'allowManual' is distinct from 'true' then
      raise exception 'Order mismatch';
    end if;
    if p_preview then
      return jsonb_build_object('match',match_type,'orderNumber',o.order_number,'due',o.amount_due);
    end if;
    if (p_verified->>'allowManual'='true' and (p_verified->>'confirmedOrderNumber') is distinct from o.order_number) or
       p_verified->>'confirmedMatch' is distinct from match_type or
       (p_verified->>'confirmedDue')::numeric is distinct from o.amount_due then
      raise exception 'Preview changed';
    end if;
  elsif p_preview or btrim(p_reference) ~* '^pay_' then
    raise exception 'Verification required';
  end if;

  if match_type='manual' then
    p_notes := concat_ws(' · ',nullif(p_notes,''),'Order manually verified by admin');
  end if;
  insert into public.oms_payment_transactions(order_id,amount,payment_method,payment_status,reference_id,notes,transaction_date,recorded_by)
    values(p_order,p_amount,p_method,'received',p_reference,p_notes,p_date,p_actor) returning * into txn;
  -- Read the balance after the existing ledger trigger has run.
  select amount_paid into paid from public.oms_orders where id=p_order;
  if paid is distinct from coalesce(o.amount_paid,0)+p_amount then
    raise exception 'Ledger mismatch';
  end if;
  update public.oms_orders set
    payment_status=case when paid>=total_amount then 'PAID' else 'PARTIALLY_PAID' end,
    payment_received_at=case when paid>=total_amount then now() else payment_received_at end,
    updated_at=now() where id=p_order;
  insert into public.oms_audit_logs(order_id,action,new_value,user_id)
    values(p_order,'PAYMENT_RECORDED','₹'||p_amount||' via '||p_method,p_actor);
  return jsonb_build_object('transaction',to_jsonb(txn));
end;
$$;
revoke all on function public.oms_payment_entry(uuid,uuid,text,numeric,text,timestamptz,text,boolean,jsonb) from public, anon, authenticated;
grant execute on function public.oms_payment_entry(uuid,uuid,text,numeric,text,timestamptz,text,boolean,jsonb) to service_role;
