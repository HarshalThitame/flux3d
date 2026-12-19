-- Keep the deployed Classic checkout compatible. Only the server can bind
-- Studio versions (hidden from customer SELECT by studio_private_costs).
create policy studio_order_server_only on public.orders
as restrictive for insert to anon, authenticated
with check (
  (quote_profile_versions->>'source') is distinct from 'studio-v2'
  and position('/studio-locked/' in file_url) = 0
  and (
    quote_version_id is null or exists (
      select 1 from public.quote_versions v
      where v.id = orders.quote_version_id
        and v.user_id = (select auth.uid())
        and (v.profile_versions->>'source') is distinct from 'studio-v2'
    )
  )
);
