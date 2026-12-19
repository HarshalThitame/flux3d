begin;
do $$
begin
 assert not has_function_privilege('anon','public.studio_job_slot(text,text,text)','execute');
 assert not has_function_privilege('authenticated','public.studio_job_slot(text,text,text)','execute');
 assert not has_table_privilege('authenticated','public.studio_job_slots','select,insert,update,delete');
end $$;
set local role service_role;
do $$
declare
 a text:=gen_random_uuid()::text;
 b text:=gen_random_uuid()::text;
 s uuid:=gen_random_uuid();
 g text:='guest:'||s;
begin
 insert into public.studio_guest_sessions(id,digest) values(s,repeat('d',64));
 update public.studio_guest_controls set guest_active=2 where singleton;
 assert public.studio_job_slot(g,'reserve','one');
 assert public.studio_job_slot(g,'convert','two');
 assert not public.studio_job_slot(g,'reserve','three');
 assert public.studio_job_slot(g,'submit','one');
 assert not public.studio_job_slot(g,'submit','one');
 assert not public.studio_job_slot(a,'release','one');
 assert public.studio_job_slot(g,'release','one');
 assert (select active_until>now() from public.studio_guest_sessions where id=s);
 update public.studio_job_slots set deadline=now() where owner_key=g;
 assert not public.studio_job_slot(g,'submit','two');
 assert public.studio_job_slot(a,'direct','direct');
 assert public.studio_job_slot(a,'reserve','staged');
 assert (select submitted_at is not null from public.studio_job_slots where owner_key=a and job_id='direct');
 assert not public.studio_job_slot(a,'convert','extra');
 assert not public.studio_job_slot(b,'submit','staged');
 assert public.studio_job_slot(a,'submit','staged');
 assert public.studio_job_slot(b,'direct','independent');
 assert public.studio_job_slot(a,'release','direct');
 assert public.studio_job_slot(a,'convert','extra');
 -- Occupy every remaining slot and verify recovery after one release.
 for i in 1..(24-(select count(*) from public.studio_job_slots)) loop
   assert public.studio_job_slot(gen_random_uuid()::text,'direct','extra-'||i);
 end loop;
 assert not public.studio_job_slot(b,'direct','blocked');
 assert public.studio_job_slot(a,'release','staged');
 assert public.studio_job_slot(b,'direct','unblocked');
end $$;
rollback;
