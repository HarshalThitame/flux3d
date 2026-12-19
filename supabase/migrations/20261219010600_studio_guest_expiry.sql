-- An expired guest must not wait for the registered 24-hour fallback.
-- Keep the session marker until Storage confirms all unpaid copies are gone.
create or replace function public.expired_studio_models()
returns table(path text) language sql stable security invoker set search_path = '' as $$
  select o.name::text from storage.objects o
  where o.bucket_id='quote-models'
    and o.name ~ '^[0-9a-f-]{36}/studio-locked/[0-9a-f-]{36}(\.(original|converted)-[0-9]{1,2})?\.stl$'
    and (o.created_at < now()-interval '24 hours' or exists (
      select 1 from public.studio_guest_sessions s
      where s.id::text=split_part(o.name,'/',1) and s.expires_at<=now()))
    and not exists(select 1 from public.studio_purchase_plates p join public.studio_guest_purchases g on g.id=p.purchase_id where p.id::text=split_part(split_part(o.name,'/',3),'.',1) and g.session_id::text=split_part(o.name,'/',1))
    and not exists(select 1 from public.orders a where a.file_url=o.name)
    and not exists(select 1 from public.model_files f where f.file_url=o.name)
    and not exists(select 1 from public.quote_versions v
      where v.id::text=split_part(split_part(o.name,'/',3),'.',1)
      and (v.status='accepted' or v.expires_at is null or v.expires_at>=now()-interval '24 hours'))
  order by o.created_at limit 100;
$$;
revoke all on function public.expired_studio_models() from public, anon, authenticated;
grant execute on function public.expired_studio_models() to service_role;

create function public.cleanup_studio_guest_sessions()
returns void language plpgsql security invoker set search_path='' as $$
begin
  delete from public.studio_job_slots where deadline<=now();
  delete from public.studio_guest_sessions s
   where s.expires_at<=now() and not exists (
    select 1 from storage.objects o
    where o.bucket_id='quote-models'
      and o.name like s.id::text||'/studio-locked/%'
      and not exists (
        select 1 from public.studio_purchase_plates p
        join public.studio_guest_purchases g on g.id=p.purchase_id
        where g.session_id=s.id and p.id::text=split_part(split_part(o.name,'/',3),'.',1)
      )
   );
end $$;
revoke all on function public.cleanup_studio_guest_sessions() from public,anon,authenticated;
grant execute on function public.cleanup_studio_guest_sessions() to service_role;
