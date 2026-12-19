alter table public.orders add column studio_test boolean not null default false;
create function public.hold_studio_test_order() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and old.studio_test then
   new.studio_test:=true;
   if new.status not in ('pending_review','cancelled') or new.tracking_number is distinct from old.tracking_number then
     raise exception 'Test orders cannot be fulfilled';
   end if;
 end if;
 if tg_op='INSERT' and new.studio_purchase_id is not null then
   select mode='test' into strict new.studio_test from public.studio_guest_purchases where id=new.studio_purchase_id;
 end if;
 if new.studio_test then
   if tg_op='INSERT' then new.status:='pending_review'; end if;
   if new.order_number is not null and new.order_number not like 'TEST-%' then
     new.order_number:='TEST-'||new.order_number;
   end if;
 end if;
 return new;
end $$;
revoke all on function public.hold_studio_test_order() from public,anon,authenticated;
create trigger hold_studio_test_order before insert or update on public.orders
for each row execute function public.hold_studio_test_order();
