-- A purchase survives its browser session. No client-side access to payment snapshots.
create table public.studio_guest_purchases (
 id uuid primary key,
 session_id uuid not null,
 provider_order text not null unique,
 amount integer not null check(amount>0),
 mode text not null check(mode in ('test','live')),
 contact jsonb not null,
 plates jsonb not null,
 summary jsonb not null,
 consent_at timestamptz not null default now(),
 payment_id text unique,
 paid_at timestamptz,
 claimed_by uuid references auth.users(id),
 revoked_at timestamptz
);
create index studio_purchase_session on public.studio_guest_purchases(session_id,consent_at);
alter table public.studio_guest_purchases enable row level security;
revoke all on public.studio_guest_purchases from public,anon,authenticated;
grant select,insert,update on public.studio_guest_purchases to service_role;
create table public.studio_purchase_plates (
 id uuid primary key,
 purchase_id uuid not null references public.studio_guest_purchases(id)
);
alter table public.studio_purchase_plates enable row level security;
revoke all on public.studio_purchase_plates from public,anon,authenticated;
grant select,insert on public.studio_purchase_plates to service_role;

alter table public.orders add column studio_purchase_id uuid references public.studio_guest_purchases(id),
 add column studio_plate_id uuid unique references public.studio_purchase_plates(id),
 add constraint studio_owner_required check (user_id is not null or
   (studio_purchase_id is not null and studio_plate_id is not null and group_id is not null and group_id=studio_purchase_id));
alter table public.orders alter column user_id drop not null;
create policy guest_order_protected_insert on public.orders as restrictive for insert to anon,authenticated
 with check (studio_purchase_id is null and studio_plate_id is null and user_id is not null);
create policy guest_order_protected_update on public.orders as restrictive for update to anon,authenticated
 using (studio_purchase_id is null) with check (studio_purchase_id is null and studio_plate_id is null);
create index orders_guest_purchase on public.orders(studio_purchase_id);

create function public.begin_guest_purchase(p_id uuid,p_session uuid,p_order text,p_mode text,
 p_contact jsonb,p_plates jsonb,p_summary jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare
 p jsonb;
 n integer := (p_summary->>'amountPaise')::integer;
begin
 perform 1 from public.studio_guest_sessions where id=p_session and expires_at>now() and transfer_to is null for update;
 if not found or jsonb_array_length(p_plates) not between 1 and 25 then raise exception 'Session unavailable'; end if;
 insert into public.studio_guest_purchases(id,session_id,provider_order,amount,mode,contact,plates,summary)
 values(p_id,p_session,p_order,n,p_mode,p_contact,p_plates,p_summary);
 for p in select value from jsonb_array_elements(p_plates) loop
   delete from public.studio_guest_cart where session_id=p_session and expires_at>now()
     and id=(p->>'id')::uuid and plate=p->'plate';
   if not found then raise exception 'Cart changed'; end if;
   insert into public.studio_purchase_plates values ((p->>'id')::uuid,p_id);
 end loop;
 insert into public.payment_attempts(internal_order_type,internal_order_id,provider,payment_purpose,
   provider_order_id,amount_paise,currency,status,idempotency_key,metadata)
 values('custom_quote','GSTU-'||p_id,'razorpay','custom_quote_full_payment',p_order,n,'INR','pending',
   'guest-'||p_id,jsonb_build_object('studio_guest',true));
end $$;

create function public.finish_guest_purchase(p_id uuid,p_order text,p_payment text,p_amount integer,p_mode text)
returns void language plpgsql security invoker set search_path='' as $$
declare
 g public.studio_guest_purchases;
 p jsonb;
 o public.orders;
 a uuid;
 first_plate boolean := true;
 new_id uuid;
begin
 select * into g from public.studio_guest_purchases where id=p_id and provider_order=p_order and amount=p_amount and mode=p_mode for update;
 if not found or nullif(p_payment,'') is null then raise exception 'Mismatch'; end if;
 if g.payment_id=p_payment then return; end if;
 if g.payment_id is not null then raise exception 'Already captured'; end if;
 update public.payment_attempts set status='paid',provider_payment_id=p_payment,captured_at=now(),updated_at=now()
 where internal_order_id='GSTU-'||p_id and provider_order_id=p_order and amount_paise=p_amount
   and provider='razorpay' and currency='INR' and customer_id is null and status in ('pending','authorized','captured')
   and (provider_payment_id is null or provider_payment_id=p_payment) returning id into a;
 if not found then raise exception 'Invalid attempt'; end if;
 for p in select value from jsonb_array_elements(g.plates) loop
   o:=jsonb_populate_record(null::public.orders,p->'order');
   insert into public.orders(studio_purchase_id,studio_plate_id,group_id,file_url,material,color,infill,layer_height,
    supports,quantity,full_name,phone,address_line1,address_line2,city,state,pincode,delivery_charge,total_price,price,
    estimated_time,status,payment_status,payment_provider,provider_order_id,provider_payment_id,payment_amount_paise,
    payment_verified_at,grand_total,final_price,cart_discount,coupon_discount,discount,price_per_unit,weight,
    consumed_material_grams,finished_weight_grams,slicer_time_seconds,plate_count,normalized_dimensions_mm,
    quote_profile_versions,quote_audit_snapshot,material_cost,machine_cost,post_processing_charges,overhead_amount,margin_amount,subtotal)
   values(p_id,(p->>'id')::uuid,p_id,o.file_url,o.material,o.color,o.infill,o.layer_height,o.supports,o.quantity,
    g.contact->>'fullName',g.contact->>'phone',g.contact->>'addressLine1',g.contact->>'addressLine2',
    g.contact->>'city',g.contact->>'state',g.contact->>'pincode',o.delivery_charge,o.total_price,o.price,o.estimated_time,
    'confirmed','paid','razorpay',case when first_plate then p_order end,case when first_plate then p_payment end,
    case when first_plate then p_amount else 0 end,now(),o.grand_total,o.price,o.cart_discount,o.coupon_discount,
    o.cart_discount+o.coupon_discount,round(o.total_price/o.quantity,2),o.finished_weight_grams,o.consumed_material_grams,
    o.finished_weight_grams,o.slicer_time_seconds,o.quantity,o.normalized_dimensions_mm,o.quote_profile_versions,
    o.quote_audit_snapshot,o.material_cost,o.machine_cost,o.post_processing_charges,o.overhead_amount,o.margin_amount,o.subtotal)
   returning id into new_id;
   update public.orders set order_number='FLX-'||to_char(created_at at time zone 'UTC','YYYY')||'-'||
     lpad(serial_number::text,greatest(3,length(serial_number::text)),'0') where id=new_id;
   first_plate:=false;
 end loop;
 if first_plate or (select sum(grand_total*100) from public.orders where studio_purchase_id=p_id)<>p_amount then
   raise exception 'Order totals mismatch';
 end if;
 update public.studio_guest_purchases set paid_at=now(),payment_id=p_payment where id=p_id;
end $$;
revoke all on function public.begin_guest_purchase(uuid,uuid,text,text,jsonb,jsonb,jsonb),
 public.finish_guest_purchase(uuid,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.begin_guest_purchase(uuid,uuid,text,text,jsonb,jsonb,jsonb),
 public.finish_guest_purchase(uuid,text,text,integer,text) to service_role;
