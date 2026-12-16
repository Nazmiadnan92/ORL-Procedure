begin;
set local lock_timeout = '5s';

alter table public.bookings
  add column cancellation_requested boolean not null default false;
grant select (cancellation_requested) on public.bookings to anon, authenticated;

create table private.booking_cancellations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id),
  source text not null check (source in ('staff', 'admin_bulk')),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  requested_at timestamptz not null default now(),
  decision text check (decision in ('approved', 'rejected', 'closed')),
  decided_at timestamptz,
  decided_by uuid
);
create unique index booking_cancellations_one_pending
  on private.booking_cancellations (booking_id) where decision is null;
alter table private.booking_cancellations enable row level security;
revoke all on private.booking_cancellations from public, anon, authenticated;

-- A booking that is finished, cancelled or deleted no longer needs a review.
create function private.close_booking_cancellation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.cancellation_requested and (new.status not in ('NEW', 'READY') or new.deleted_at is not null) then
    update private.booking_cancellations
    set decision = case when new.deleted_at is null and new.status = 'CANCEL' then 'approved' else 'closed' end,
        decided_at = clock_timestamp(), decided_by = auth.uid()
    where booking_id = old.id and decision is null;
    new.cancellation_requested := false;
  end if;
  return new;
end;
$$;
create trigger close_booking_cancellation
  before update of status, deleted_at on public.bookings
  for each row execute function private.close_booking_cancellation();

-- Reuse the existing channel. The public message has no booking details.
create function private.broadcast_cancellation_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from old_bookings o join new_bookings n using (id)
    where o.cancellation_requested is distinct from n.cancellation_requested
  ) then
    perform realtime.send('{}'::jsonb, 'cancellations-changed', 'booking-updates', false);
  end if;
  return null;
end;
$$;
create trigger broadcast_cancellation_change after update on public.bookings
  referencing old table as old_bookings new table as new_bookings
  for each statement execute function private.broadcast_cancellation_change();
revoke all on function private.close_booking_cancellation(), private.broadcast_cancellation_change()
  from public, anon, authenticated;

create function public.request_booking_cancellation(p_booking_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_booking public.bookings%rowtype;
  v_today timestamptz := public.malaysia_today_start();
  v_reason text := btrim(coalesce(p_reason, ''), E' \t\n\r');
begin
  if length(v_reason) not between 1 and 500 then
    raise exception 'Enter a cancellation reason of up to 500 characters' using errcode = '22023';
  end if;
  select * into v_booking from public.bookings
  where id = p_booking_id and deleted_at is null
    and status in ('NEW', 'READY')
    and booked_at >= v_today and booked_at < v_today + interval '1 day'
  for update;
  if not found then
    raise exception 'This booking is no longer available for cancellation requests' using errcode = 'PT409';
  end if;
  if v_booking.cancellation_requested then
    raise exception 'A cancellation request is already pending for this booking' using errcode = 'PT409';
  end if;
  insert into private.booking_cancellations (booking_id, source, reason)
  values (p_booking_id, 'staff', v_reason);
  update public.bookings set cancellation_requested = true where id = p_booking_id;
end;
$$;

create function public.admin_pending_cancellations()
returns table (
  id uuid, requested_at timestamptz, reason text, patient_name text,
  doctor text, status text, procedures text[]
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  return query
    select r.id, r.requested_at, r.reason, b.patient_name, b.doctor, b.status,
      array(select p.name from public.booking_procedures bp
        join public.procedures p on p.id = bp.procedure_id
        where bp.booking_id = b.id order by p.name)
    from private.booking_cancellations r
    join public.bookings b on b.id = r.booking_id
    where r.decision is null and b.deleted_at is null and b.status in ('NEW', 'READY')
    order by r.requested_at, r.id;
end;
$$;

create function public.admin_resolve_cancellation(p_request_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_booking_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_approve is null then
    raise exception 'Choose an approval decision' using errcode = '22023';
  end if;
  -- Match the booking-first lock order used by request, edit and bulk update.
  select r.booking_id into v_booking_id from private.booking_cancellations r where r.id = p_request_id;
  perform 1 from public.bookings where id = v_booking_id
    and deleted_at is null and status in ('NEW', 'READY') and cancellation_requested
  for update;
  if not found then
    raise exception 'This cancellation request is no longer pending' using errcode = 'PT409';
  end if;
  update private.booking_cancellations
  set decision = case when p_approve then 'approved' else 'rejected' end,
      decided_at = clock_timestamp(), decided_by = auth.uid()
  where id = p_request_id and decision is null;
  if not found then
    raise exception 'This cancellation request is no longer pending' using errcode = 'PT409';
  end if;
  if p_approve then
    update public.bookings
    set cancellation_requested = false, status = 'CANCEL', ready_at = null,
        updated_at = clock_timestamp(), revision = revision + 1
    where id = v_booking_id;
  else
    update public.bookings set cancellation_requested = false where id = v_booking_id;
  end if;
end;
$$;

create function public.admin_bulk_set_booking_status(
  p_bookings jsonb, p_from_status text, p_status text, p_reason text default null
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
  v_locked integer;
  v_reason text := btrim(coalesce(p_reason, ''), E' \t\n\r');
  v_now timestamptz := clock_timestamp();
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if p_from_status is null or p_status is null or p_from_status = p_status
    or p_from_status not in ('NEW', 'READY', 'DONE', 'CANCEL')
    or p_status not in ('NEW', 'READY', 'DONE', 'CANCEL') then
    raise exception 'Choose a different valid status' using errcode = '22023';
  end if;
  if p_status = 'CANCEL' and length(v_reason) not between 1 and 500 then
    raise exception 'Enter a cancellation reason of up to 500 characters' using errcode = '22023';
  end if;
  if jsonb_typeof(p_bookings) is distinct from 'array' then
    raise exception 'Select bookings from the current status group' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_bookings);
  if v_count not between 1 and 100 or (
    select count(distinct x.id) from jsonb_to_recordset(p_bookings) as x(id uuid, revision integer)
    where x.revision > 0
  ) <> v_count then
    raise exception 'Select up to 100 distinct bookings' using errcode = '22023';
  end if;

  perform 1 from public.bookings b
  join jsonb_to_recordset(p_bookings) as x(id uuid, revision integer) on x.id = b.id
  where b.deleted_at is null and b.status = p_from_status and b.revision = x.revision
  order by b.id for update of b;
  get diagnostics v_locked = row_count;
  if v_locked <> v_count then
    raise exception 'One or more selected bookings changed. Refresh and select them again' using errcode = 'PT409';
  end if;

  if p_status = 'CANCEL' then
    insert into private.booking_cancellations
      (booking_id, source, reason, decision, decided_at, decided_by)
    select x.id, 'admin_bulk', v_reason, 'approved', v_now, auth.uid()
    from jsonb_to_recordset(p_bookings) as x(id uuid, revision integer);
  end if;
  update public.bookings b
  set status = p_status, ready_at = case when p_status = 'READY' then v_now else null end,
      revision = b.revision + 1, updated_at = v_now
  from jsonb_to_recordset(p_bookings) as x(id uuid, revision integer)
  where b.id = x.id;
  return v_count;
end;
$$;

revoke all on function public.request_booking_cancellation(uuid,text),
  public.admin_pending_cancellations(), public.admin_resolve_cancellation(uuid,boolean),
  public.admin_bulk_set_booking_status(jsonb,text,text,text) from public, anon, authenticated;
grant execute on function public.request_booking_cancellation(uuid,text) to anon, authenticated;
grant execute on function public.admin_pending_cancellations(),
  public.admin_resolve_cancellation(uuid,boolean),
  public.admin_bulk_set_booking_status(jsonb,text,text,text) to authenticated;

notify pgrst, 'reload schema';
commit;
