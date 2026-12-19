begin;
do $$
begin
  assert not has_table_privilege('anon','public.studio_guest_cart','select,insert,update,delete');
  assert not has_table_privilege('authenticated','public.studio_guest_cart','select,insert,update,delete');
  assert not has_function_privilege('authenticated','public.save_guest_project(uuid,jsonb)','execute');
end $$;
set local role service_role;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  k uuid := gen_random_uuid();
  p jsonb;
begin
  insert into public.studio_guest_sessions(id,digest) values (a,repeat('a',64)),(b,repeat('b',64));
  p := jsonb_build_object('item',jsonb_build_object('id',k),'version',jsonb_build_object(
    'id',k,'expires_at',now()+interval '48 hours','pricing_snapshot','{}'::jsonb,
    'model_metadata',jsonb_build_object('storagePath',a::text||'/studio-locked/'||k::text||'.stl')));
  perform public.save_guest_project(a,jsonb_build_array(p,p));
  assert (select count(*) from public.studio_guest_cart where session_id=a and expires_at<=now()+interval '24 hours')=1;
  begin
    perform public.save_guest_project(b,jsonb_build_array(p));
    assert false;
  exception when raise_exception then assert sqlerrm='Invalid guest plate'; end;
  delete from public.studio_guest_sessions where id=a;
  assert not exists(select 1 from public.studio_guest_cart where id=k);
  begin
    perform public.save_guest_project(a,jsonb_build_array(p));
    assert false;
  exception when raise_exception then assert sqlerrm='Invalid guest project'; end;
end $$;
rollback;
