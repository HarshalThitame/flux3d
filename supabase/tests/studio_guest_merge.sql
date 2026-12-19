begin;
do $$
declare
 a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); k uuid := gen_random_uuid();
 p jsonb;
begin
 assert not has_function_privilege('authenticated','public.merge_guest_project(uuid,uuid,uuid[])','execute');
 insert into auth.users(id,email) values (b,'guest-merge@example.invalid');
 insert into public.profiles(id,email) values (b,'guest-merge@example.invalid') on conflict(id) do nothing;
 insert into public.studio_guest_sessions(id,digest,transfer_to) values (a,repeat('a',64),b);
 p:=jsonb_build_object('item',jsonb_build_object('id',k),'version',jsonb_build_object(
   'id',k,'quote_id',k,'expires_at',now()+interval '1 hour','pricing_snapshot','{}'::jsonb,
   'config','{"quantity":2,"materialName":"PLA"}'::jsonb,'subtotal_paise',12345,
   'authoritative_metrics','{"billableMaterialGrams":12}'::jsonb,
   'profile_versions','{"source":"studio-v2"}'::jsonb,
   'model_metadata',jsonb_build_object('storagePath',a::text||'/studio-locked/'||k::text||'.stl')));
 perform public.save_guest_project(a,jsonb_build_array(p));
 begin
  perform public.merge_guest_project(a,gen_random_uuid(),array[k]);
  assert false;
 exception when raise_exception then assert sqlerrm='Invalid transfer'; end;
 begin
  perform public.merge_guest_project(a,b,array[]::uuid[]);
  assert false;
 exception when raise_exception then assert sqlerrm='Incomplete transfer'; end;
 perform public.merge_guest_project(a,b,array[k]);
 assert not exists(select 1 from public.studio_guest_sessions where id=a);
 assert exists(select 1 from public.cart_items where id=k and user_id=b and estimated_cost=123.45 and quantity=2);
 assert exists(select 1 from public.quote_versions where id=k and user_id=b and model_metadata->>'storagePath'=b::text||'/studio-locked/'||k::text||'.stl');
end $$;
rollback;
