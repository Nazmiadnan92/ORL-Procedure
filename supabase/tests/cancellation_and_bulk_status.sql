-- Fictional records only. Run against a development database after migrations.
begin;

insert into public.bookings (id, booked_at, doctor, patient_name, subspecialty, affected_regions, patient_source, notes, status)
values
  ('00000000-0000-4000-b000-000000000001', now(), 'Dr TEST', 'Booking A', 'Gen ORL', '{Ear}', 'Clinic', 'Keep notes', 'NEW'),
  ('00000000-0000-4000-b000-000000000002', now(), 'Dr TEST', 'Booking B', 'Gen ORL', '{Ear}', 'Ward', '', 'NEW'),
  ('00000000-0000-4000-b000-000000000003', now() - interval '1 day', 'Dr TEST', 'Booking C', 'Gen ORL', '{Ear}', 'Clinic', '', 'NEW');

set local role anon;
do $$
declare a constant uuid := '00000000-0000-4000-b000-000000000001';
begin
  perform public.request_booking_cancellation(a, '  Clinic confirmed with patient  ');
  assert (select cancellation_requested and status = 'NEW' and revision = 1 from public.bookings where id = a);
  begin
    perform public.request_booking_cancellation(a, 'Duplicate');
    raise exception 'Duplicate accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.request_booking_cancellation('00000000-0000-4000-b000-000000000003', 'Old booking');
    raise exception 'Old booking accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.admin_pending_cancellations();
    raise exception 'Guest read cancellation reasons';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_bulk_set_booking_status(jsonb_build_array(jsonb_build_object('id',a,'revision',1)), 'NEW', 'DONE');
    raise exception 'Guest changed booking status';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

do $$
begin
  if not exists (select 1 from public.admins where email = 'orlprosedur@gmail.com' and user_id is not null) then
    insert into auth.users(id, email, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
    values ('00000000-0000-4000-b000-000000000004','orlprosedur@gmail.com','authenticated','authenticated',now(),'{}','{}');
  end if;
end;
$$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-000000000005","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.admin_pending_cancellations();
    raise exception 'Non-admin read cancellation reasons';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

select set_config('request.jwt.claims',
  (select jsonb_build_object('sub',user_id,'role','authenticated')::text from public.admins where email='orlprosedur@gmail.com'),true);
set local role authenticated;
do $$
declare
  a constant uuid := '00000000-0000-4000-b000-000000000001';
  b constant uuid := '00000000-0000-4000-b000-000000000002';
  request_id uuid;
  records jsonb;
begin
  select id into strict request_id from public.admin_pending_cancellations() where reason = 'Clinic confirmed with patient';
  perform public.admin_resolve_cancellation(request_id, false);
  assert (select not cancellation_requested and status = 'NEW' and revision = 1 from public.bookings where id = a);
  perform public.request_booking_cancellation(a, 'Second request');
  begin
    perform public.admin_resolve_cancellation(request_id, true);
    raise exception 'A previous decision was applied to a new request';
  exception when sqlstate 'PT409' then null; end;

  records := jsonb_build_array(jsonb_build_object('id',a,'revision',1), jsonb_build_object('id',b,'revision',2));
  begin
    perform public.admin_bulk_set_booking_status(records, 'NEW', 'DONE');
    raise exception 'Stale bulk edit accepted';
  exception when sqlstate 'PT409' then null; end;
  assert (select count(*) from public.bookings where id in (a,b) and status = 'NEW' and revision = 1) = 2;
  records := jsonb_build_array(jsonb_build_object('id',a,'revision',1), jsonb_build_object('id',b,'revision',1));
  assert public.admin_bulk_set_booking_status(records, 'NEW', 'READY') = 2;
  assert (select count(*) from public.bookings where id in (a,b) and status = 'READY' and revision = 2 and ready_at is not null) = 2;
  assert (select notes = 'Keep notes' and cancellation_requested from public.bookings where id = a);
  begin
    perform public.admin_bulk_set_booking_status(jsonb_build_array(jsonb_build_object('id',b,'revision',2)), 'READY', 'CANCEL', E'\t\n');
    raise exception 'Blank bulk cancellation reason accepted';
  exception when invalid_parameter_value then null; end;
  assert public.admin_bulk_set_booking_status(jsonb_build_array(jsonb_build_object('id',b,'revision',2)), 'READY', 'CANCEL', 'Bulk test reason') = 1;

  select id into strict request_id from public.admin_pending_cancellations() where reason = 'Second request';
  perform public.admin_resolve_cancellation(request_id, true);
  assert (select not cancellation_requested and status = 'CANCEL' and ready_at is null and revision = 3
    from public.bookings where id = a);
  assert not exists (select 1 from public.admin_pending_cancellations() where id = request_id);
  begin
    perform public.request_booking_cancellation(a, 'Already cancelled');
    raise exception 'Request accepted for a cancelled booking';
  exception when sqlstate 'PT409' then null; end;
end;
$$;
reset role;

do $$
begin
  assert exists (select 1 from private.booking_cancellations
    where source = 'admin_bulk' and reason = 'Bulk test reason' and decision = 'approved' and decided_by is not null);
end;
$$;
rollback;
