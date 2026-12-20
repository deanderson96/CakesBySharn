-- Applies to the UI, Edge Functions and direct RPC calls. Reject stale decisions
-- in the transaction that locks the enquiry. Existing records are never rewritten.
set local lock_timeout = '3s';

alter table public.orders add constraint orders_positive_agreed_price
  check (total_pence > 0) not valid;
alter table public.enquiries add constraint enquiries_positive_agreed_price
  check (final_total_pence is null or final_total_pence > 0) not valid;

create function public.guard_archived_enquiry_decisions()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if old.deleted_at is not null and old.status is distinct from new.status then
    raise exception 'Restore the archived enquiry before changing its status' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_archived_enquiry_decisions() from public, anon, authenticated;
create trigger protect_archived_decisions before update of status on public.enquiries
  for each row when (old.deleted_at is not null and new.auto_declined_at is not distinct from old.auto_declined_at)
  execute function public.guard_archived_enquiry_decisions();

alter table public.orders validate constraint orders_positive_agreed_price;
alter table public.enquiries validate constraint enquiries_positive_agreed_price;
