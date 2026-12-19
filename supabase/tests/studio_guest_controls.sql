begin;
do $$
begin
 assert not has_table_privilege('anon','public.studio_guest_controls','select,update');
 assert not has_table_privilege('authenticated','public.studio_guest_controls','select,update');
end $$;
set local role service_role;
do $$
declare s uuid:=gen_random_uuid();
begin
 update public.studio_guest_controls set hourly=1 where singleton;
 insert into public.studio_guest_sessions(id,digest) values(s,repeat('f',64));
 assert public.studio_guest_slot(s,'reserve','first');
 assert public.studio_guest_slot(s,'submit','first');
 assert public.studio_guest_slot(s,'release','first');
 assert not public.studio_guest_slot(s,'reserve','second');
 assert public.studio_guest_slot(s,'convert','convert');
 begin
   update public.studio_guest_controls set file_mb=51 where singleton;
   assert false;
 exception when check_violation then null; end;
end $$;
rollback;
