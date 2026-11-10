-- Record when a ticket's solution was last set so reports can follow the handling date.
begin;

alter table public.warranty_tickets
  add column if not exists solution_at timestamptz;

-- Historical solutions have no recorded time; the last update is the closest available value.
-- The update trigger is paused so the backfill leaves updated_at, and admin notifications, unchanged.
alter table public.warranty_tickets disable trigger warranty_tickets_updated;

update public.warranty_tickets
  set solution_at = updated_at
  where solution is not null and solution_at is null;

alter table public.warranty_tickets enable trigger warranty_tickets_updated;

create or replace function public.gascomp_update_warranty_timestamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  -- Status-only updates and re-saving the same solution keep the recorded solution time.
  if new.solution is distinct from old.solution then
    new.solution_at = case when new.solution is null then null else now() end;
  end if;
  return new;
end;
$$;

commit;
