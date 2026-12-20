-- Disposable PostgreSQL only. No network or Supabase project credentials.
begin;
create role anon;
create role authenticated;
create table public.orders (total_pence integer not null);
create table public.enquiries (id integer, status text, final_total_pence integer, deleted_at timestamptz, auto_declined_at timestamptz);
insert into public.enquiries values (1,'pending',null,now(),null),(2,'pending',null,null,null);
\i docs/pending/guard_order_approval.sql
do $$
begin
  begin
    insert into public.orders values (0);
    raise exception 'zero order accepted';
  exception when check_violation then null; end;
  begin
    update public.enquiries set final_total_pence=0 where id=2;
    raise exception 'zero quote accepted';
  exception when check_violation then null; end;
  begin
    update public.enquiries set status='confirmed' where id=1;
    raise exception 'archived enquiry approved';
  exception when check_violation then null; end;
  insert into public.orders values (500);
  update public.enquiries set status='confirmed', final_total_pence=500 where id=2;
  if not found then raise exception 'valid decision skipped'; end if;
  update public.enquiries set status='declined', auto_declined_at=now() where id=1;
  if not found then raise exception 'scheduled rule broken'; end if;
end;
$$;
rollback;
