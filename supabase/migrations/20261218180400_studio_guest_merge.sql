-- Bind a transfer to a single authenticated destination before copying files.
alter table public.studio_guest_sessions add column transfer_to uuid references auth.users(id);
create function public.merge_guest_project(session_key uuid, destination uuid, copied_ids uuid[])
returns void language plpgsql security invoker set search_path='' as $$
declare
  r public.studio_guest_cart;
  batch jsonb := '[]';
  target text;
  p jsonb;
begin
  perform 1 from public.studio_guest_sessions where id=session_key and expires_at>now()
    and transfer_to=destination and (active_until is null or active_until<=now()) for update;
  if not found then raise exception 'Invalid transfer'; end if;
  for r in select * from public.studio_guest_cart where session_id=session_key
    and expires_at>now() order by created_at,id for update loop
    if not coalesce(r.id=any(copied_ids),false) then raise exception 'Incomplete transfer'; end if;
    target := destination::text || '/studio-locked/' || r.id::text || '.stl';
    p := jsonb_set(r.plate,'{version,model_metadata,storagePath}',to_jsonb(target));
    p := jsonb_set(p,'{item,fileUrl}',to_jsonb(target));
    batch := batch || jsonb_build_array(p);
  end loop;
  if jsonb_array_length(batch) is distinct from cardinality(copied_ids) then
    raise exception 'Guest cart changed';
  end if;
  perform public.add_studio_project(destination,batch);
  if (select count(*) from public.cart_items where id=any(copied_ids) and user_id=destination)
      <> cardinality(copied_ids) then raise exception 'Transfer conflict'; end if;
  delete from public.studio_guest_sessions where id=session_key;
end $$;
revoke all on function public.merge_guest_project(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.merge_guest_project(uuid,uuid,uuid[]) to service_role;
