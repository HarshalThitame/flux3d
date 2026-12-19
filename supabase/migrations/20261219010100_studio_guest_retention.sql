-- Keep every source and plate bound to a payment, including interrupted callbacks.
-- Unresolved gateway orders must be reconciled before releasing their files.
create or replace function public.expired_studio_models()
returns table(path text) language sql stable security invoker set search_path = '' as $$
  select o.name::text from storage.objects o
  where o.bucket_id='quote-models'
    and o.name ~ '^[0-9a-f-]{36}/studio-locked/[0-9a-f-]{36}(\.original-[0-9]{1,2})?\.stl$'
    and o.created_at < now()-interval '24 hours'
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

create function public.claim_studio_purchase(p_id uuid,p_user uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare g public.studio_guest_purchases;
begin
 select * into g from public.studio_guest_purchases where id=p_id and paid_at is not null
  and claimed_by is null and revoked_at is null for update;
 if not found or not exists(select 1 from auth.users u where u.id=p_user and u.email_confirmed_at is not null
    and lower(trim(u.email))=lower(trim(g.contact->>'email'))) then return false; end if;
 update public.orders set user_id=p_user where studio_purchase_id=p_id and user_id is null;
 update public.payment_attempts set customer_id=p_user where internal_order_id='GSTU-'||p_id and provider_order_id=g.provider_order and customer_id is null;
 update public.studio_guest_purchases set claimed_by=p_user,revoked_at=now() where id=p_id;
 return true;
end $$;
revoke all on function public.claim_studio_purchase(uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_studio_purchase(uuid,uuid) to service_role;

create function public.guard_guest_plate() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.studio_purchase_plates where id=new.id) then raise exception 'Checkout already started'; end if;
 return new;
end $$;
create trigger prevent_guest_readd before insert on public.studio_guest_cart
 for each row execute function public.guard_guest_plate();
