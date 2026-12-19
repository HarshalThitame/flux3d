-- Only server code reads these options. Existing shared rates stay in place.
alter table public.business_settings add column studio_options jsonb not null
 default '{"machineEnabled":true,"setup":0,"minimumMachine":0,"validityHours":24,"overrides":[],"igst":0}'::jsonb;
-- Keep detailed manufacturing snapshots private even to the quote owner.
create policy studio_private_costs on public.quote_versions as restrictive
 for select to authenticated, anon using ((profile_versions->>'source') is distinct from 'studio-v2');
-- Production files may be downloaded by their owner but never replaced.
create policy studio_protect_insert on storage.objects as restrictive for insert to authenticated, anon
 with check (bucket_id <> 'quote-models' or split_part(name,'/',2) <> 'studio-locked');
create policy studio_protect_update on storage.objects as restrictive for update to authenticated, anon
 using (bucket_id <> 'quote-models' or split_part(name,'/',2) <> 'studio-locked')
 with check (bucket_id <> 'quote-models' or split_part(name,'/',2) <> 'studio-locked');
create policy studio_protect_delete on storage.objects as restrictive for delete to authenticated, anon
 using (bucket_id <> 'quote-models' or split_part(name,'/',2) <> 'studio-locked');

-- One transaction for the whole project. Repeating the same request is safe.
create function public.add_studio_project(owner_id uuid, plates jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  p jsonb;
  q public.quote_versions;
begin
  if jsonb_array_length(plates) not between 1 and 25 then raise exception 'Invalid project'; end if;
  for p in select value from jsonb_array_elements(plates) loop
    q := jsonb_populate_record(null::public.quote_versions, p->'version');
    insert into public.quote_versions(id,quote_id,user_id,status,approved_at,pricing_snapshot,material_id,
      config,model_metadata,expires_at,subtotal_paise,discount_paise,gst_paise,delivery_paise,total_paise,
      authoritative_metrics,profile_versions,snapshot_schema_version)
    values(q.id,q.quote_id,owner_id,'approved',now(),q.pricing_snapshot,q.material_id,q.config,q.model_metadata,
      q.expires_at,q.subtotal_paise,0,0,0,q.subtotal_paise,q.authoritative_metrics,q.profile_versions,3)
    on conflict(id) do nothing;
    if not exists(select 1 from public.quote_versions v where v.id=q.id and v.user_id=owner_id and
      v.status='approved' and v.expires_at>now() and v.pricing_snapshot=q.pricing_snapshot) then
      raise exception 'Invalid or expired quote';
    end if;
    insert into public.cart_items(id,user_id,material,quantity,weight_grams,estimated_cost,payload)
    values(q.id,owner_id,q.config->>'materialName',(q.config->>'quantity')::integer,
      (q.authoritative_metrics->>'billableMaterialGrams')::numeric,q.subtotal_paise/100.0,p->'item')
    on conflict(id) do nothing;
  end loop;
end;
$$;
revoke all on function public.add_studio_project(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.add_studio_project(uuid,jsonb) to service_role;

-- Retention for the protected namespace only. Leave legacy cleanup unrelated
-- to this rollout. The verified-order path always takes priority over expiry.
create function public.expired_studio_models()
returns table(path text) language sql stable security invoker set search_path = '' as $$
  select o.name::text from storage.objects o
  where o.bucket_id='quote-models'
    and o.name ~ '^[0-9a-f-]{36}/studio-locked/[0-9a-f-]{36}(\.original-[0-9]{1,2})?\.stl$'
    and o.created_at < now()-interval '24 hours'
    and not exists(select 1 from public.orders a where a.file_url=o.name)
    and not exists(select 1 from public.model_files f where f.file_url=o.name)
    and not exists(select 1 from public.quote_versions v
      where v.id::text=split_part(split_part(o.name,'/',3),'.',1)
      and (v.status='accepted' or v.expires_at is null or v.expires_at>=now()-interval '24 hours'))
  order by o.created_at limit 100;
$$;
revoke all on function public.expired_studio_models() from public, anon, authenticated;
grant execute on function public.expired_studio_models() to service_role;
