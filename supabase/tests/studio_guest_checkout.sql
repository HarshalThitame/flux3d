begin;
do $$
begin
 assert not has_table_privilege('anon','public.studio_guest_purchases','select,insert,update,delete');
 assert not has_function_privilege('authenticated','public.finish_guest_purchase(uuid,text,text,integer,text)','execute');
end $$;
set local role service_role;
do $$
declare
 s uuid:=gen_random_uuid(); k uuid; g uuid:=gen_random_uuid();p jsonb; batch jsonb:='[]'; path text;
begin
 insert into public.studio_guest_sessions(id,digest) values(s,repeat('c',64));
 for i in 1..2 loop
 k:=gen_random_uuid();
 path:=s::text||'/studio-locked/'||k::text||'.stl';
 p:=jsonb_build_object('version',jsonb_build_object('id',k,'expires_at',now()+interval '1 hour',
 'pricing_snapshot','{}'::jsonb,'model_metadata',jsonb_build_object('storagePath',path)),'item',jsonb_build_object('id',k));
 perform public.save_guest_project(s,jsonb_build_array(p));
 batch:=batch||jsonb_build_array(jsonb_build_object('id',k,'plate',p,'order',jsonb_build_object(
 'file_url',path,'material','PLA','color','Black','quantity',1,'infill',15,'layer_height',0.2,'supports',false,
 'delivery_charge',0,'total_price',123.45,'price',123.45,'grand_total',123.45,'estimated_time',1,
 'cart_discount',0,'coupon_discount',0,'finished_weight_grams',20,'consumed_material_grams',21,
 'slicer_time_seconds',3600,'normalized_dimensions_mm','{}'::jsonb,'quote_profile_versions','{"source":"studio-v2"}'::jsonb,
 'quote_audit_snapshot','{}'::jsonb,'material_cost',0,'machine_cost',0,'post_processing_charges',0,'margin_amount',0,
 'overhead_amount',0,'subtotal',123.45)));
 end loop;
 perform public.begin_guest_purchase(g,s,'order_fixture','test','{"fullName":"Guest QA","email":"example@example.invalid","phone":"9000000000","addressLine1":"Test lane","city":"Pune","state":"Maharashtra","pincode":"411001"}',batch,'{"amountPaise":24690}');
 assert not exists(select 1 from public.studio_guest_cart where session_id=s);
 delete from public.studio_guest_sessions where id=s;
 begin
 perform public.finish_guest_purchase(g,'order_fixture','pay_test',24689,'test');
 assert false;
 exception when raise_exception then assert sqlerrm='Mismatch';end;
 perform public.finish_guest_purchase(g,'order_fixture','pay_test',24690,'test');
 perform public.finish_guest_purchase(g,'order_fixture','pay_test',24690,'test');
 assert (select count(*) from public.orders where studio_purchase_id=g and order_number like 'TEST-FLX-%' and studio_test and status='pending_review' and user_id is null)=2;
 begin
 update public.orders set status='printing' where studio_purchase_id=g;
 assert false;
 exception when raise_exception then assert sqlerrm='Test orders cannot be fulfilled'; end;
 assert (select count(*) from public.orders where studio_purchase_id=g and provider_payment_id='pay_test')=1;
 begin
 perform public.finish_guest_purchase(g,'order_fixture','pay_other',24690,'test');
 assert false;
 exception when raise_exception then assert sqlerrm='Already captured';end;
end $$;
reset role;
do $$
declare g uuid; b uuid:=gen_random_uuid();
begin
 select id into strict g from public.studio_guest_purchases where provider_order='order_fixture';
 insert into auth.users(id,email) values(b,'example@example.invalid');
 insert into public.profiles(id,email) values(b,'example@example.invalid') on conflict(id) do nothing;
 assert not public.claim_studio_purchase(g,b);
 update auth.users set email_confirmed_at=now(),email='other@example.invalid' where id=b;
 assert not public.claim_studio_purchase(g,b);
 update auth.users set email='example@example.invalid' where id=b;
 assert public.claim_studio_purchase(g,b);
 assert not public.claim_studio_purchase(g,b);
 assert (select count(*) from public.orders where studio_purchase_id=g and user_id=b)=2;
 assert exists(select 1 from public.studio_guest_purchases where id=g and revoked_at is not null);
end $$;
rollback;
