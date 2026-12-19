-- Run with psql -v ON_ERROR_STOP=1 on an isolated Supabase instance.
begin;
do $$
declare role_name text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    assert not has_table_privilege(role_name,'public.studio_guest_sessions','select,insert,update,delete');
    assert not has_function_privilege(role_name,'public.studio_guest_slot(uuid,text,text)','execute');
  end loop;
end $$;
set local role service_role;
do $$
declare a uuid; b uuid;
begin
  insert into public.studio_guest_sessions(digest) values(repeat('a',64)) returning id into a;
  insert into public.studio_guest_sessions(digest) values(repeat('b',64)) returning id into b;
  for i in 1..10 loop
    assert public.studio_guest_slot(a,'reserve',i::text);
    assert not public.studio_guest_slot(a,'reserve','parallel');
    assert not public.studio_guest_slot(b,'submit',i::text);
    assert public.studio_guest_slot(a,'submit',i::text);
    assert not public.studio_guest_slot(a,'submit',i::text);
    assert not public.studio_guest_slot(a,'release','other');
    assert public.studio_guest_slot(a,'release',i::text);
  end loop;
  assert not public.studio_guest_slot(a,'reserve','11');
  for i in 1..10 loop
    assert public.studio_guest_slot(a,'convert',i::text);
    assert not public.studio_guest_slot(a,'convert','parallel');
    assert public.studio_guest_slot(a,'submit',i::text);
    assert public.studio_guest_slot(a,'release',i::text);
  end loop;
  assert not public.studio_guest_slot(a,'convert','11');
  assert public.studio_guest_slot(b,'reserve','11');
  update public.studio_guest_sessions set expires_at=now() where id=b;
  assert not public.studio_guest_slot(b,'submit','11');
end $$;
rollback;
