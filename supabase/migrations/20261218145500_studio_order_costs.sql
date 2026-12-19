-- Append-only, admin-entered group costs. Keep private figures off customer order rows.
create table public.studio_order_costs (
  id bigint generated always as identity primary key,
  lead_order_id uuid not null references public.orders(id) on delete cascade,
  recorded_by uuid not null,
  recorded_at timestamptz not null default now(),
  material integer not null check (material >= 0),
  machine integer not null check (machine >= 0),
  labour integer not null check (labour >= 0),
  shipping integer not null check (shipping >= 0),
  fees integer not null check (fees >= 0),
  other integer not null check (other >= 0)
);
create index studio_order_costs_latest on public.studio_order_costs (lead_order_id, id desc);
alter table public.studio_order_costs enable row level security;
revoke all on table public.studio_order_costs from public, anon, authenticated, service_role;
grant select, insert on table public.studio_order_costs to service_role;
notify pgrst, 'reload schema';
