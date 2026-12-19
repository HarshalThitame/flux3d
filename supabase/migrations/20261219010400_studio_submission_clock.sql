-- Distinguish a lost publisher from a request still writing to storage.
alter table public.studio_job_slots add column submitted_at timestamptz;
update public.studio_job_slots set submitted_at=now() where submitted;
create function public.studio_mark_submission() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.submitted then new.submitted_at:=now(); end if;
  return new;
end $$;
revoke all on function public.studio_mark_submission() from public,anon,authenticated;
create trigger studio_mark_submission before insert or update of submitted
on public.studio_job_slots for each row execute function public.studio_mark_submission();
