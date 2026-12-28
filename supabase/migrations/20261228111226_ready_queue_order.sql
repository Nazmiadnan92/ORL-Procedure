-- Keep the existing booking-date page slots for every other status.
-- Fill only the READY slots in queue order, before applying the page limit.
create or replace function public.admin_booking_page(
  p_page integer default 1,
  p_page_size integer default 100,
  p_query text default '',
  p_source text default 'All',
  p_status text default 'All',
  p_date date default null
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_page integer := greatest(coalesce(p_page, 1), 1);
  v_page_size integer := least(greatest(coalesce(p_page_size, 100), 1), 100);
  v_query text := lower(btrim(coalesce(p_query, '')));
  v_start timestamptz;
  v_end timestamptz;
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  if coalesce(p_source, 'All') not in ('All', 'Clinic', 'Ward')
    or coalesce(p_status, 'All') not in ('All', 'NEW', 'READY', 'DONE', 'CANCEL') then
    raise exception 'Invalid Admin filter' using errcode = '22023';
  end if;

  if p_date is not null then
    v_start := p_date::timestamp at time zone 'Asia/Kuala_Lumpur';
    v_end := v_start + interval '1 day';
  end if;

  with filtered as materialized (
    select b.*
    from public.bookings b
    where b.deleted_at is null
      and (p_date is null or (b.booked_at >= v_start and b.booked_at < v_end))
      and (coalesce(p_source, 'All') = 'All' or b.patient_source = p_source)
      and (coalesce(p_status, 'All') = 'All' or b.status = p_status)
      and (
        v_query = ''
        or position(v_query in lower(b.doctor)) > 0
        or position(v_query in lower(b.patient_name)) > 0
        or position(v_query in lower(b.subspecialty)) > 0
        or position(v_query in lower(b.patient_source)) > 0
        or position(v_query in lower(b.notes)) > 0
        or position(v_query in lower(coalesce(b.legacy_remark, ''))) > 0
        or position(v_query in lower(b.status)) > 0
        or exists (
          select 1 from unnest(b.affected_regions) region
          where position(v_query in lower(region)) > 0
        )
        or exists (
          select 1
          from public.booking_procedures bp
          join public.procedures procedure on procedure.id = bp.procedure_id
          where bp.booking_id = b.id and position(v_query in lower(procedure.name)) > 0
        )
      )
  ),
  ready_slots as (
    select id, booked_at,
      row_number() over (order by booked_at desc, id desc) as slot_number,
      row_number() over (order by coalesce(ready_at, updated_at, booked_at), booked_at, id) as queue_number
    from filtered
    where status = 'READY'
  ),
  page_rows as (
    select f.*, coalesce(slot.booked_at, f.booked_at) as page_time, coalesce(slot.id, f.id) as page_id
    from filtered f
    left join ready_slots queue on queue.id = f.id
    left join ready_slots slot on slot.slot_number = queue.queue_number
    order by page_time desc, page_id desc
    offset (v_page - 1) * v_page_size
    limit v_page_size
  ),
  summary as (
    select
      count(*)::bigint as total,
      count(*) filter (where status = 'NEW')::bigint as new_count,
      count(*) filter (where status = 'READY')::bigint as ready_count,
      count(*) filter (where status = 'DONE')::bigint as done_count,
      count(*) filter (where status = 'CANCEL')::bigint as cancel_count
    from public.bookings
    where deleted_at is null
      and (p_date is null or (booked_at >= v_start and booked_at < v_end))
  )
  select jsonb_build_object(
    'records', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', booking.id,
          'booked_at', booking.booked_at,
          'ready_at', booking.ready_at,
          'doctor', booking.doctor,
          'patient_name', booking.patient_name,
          'subspecialty', booking.subspecialty,
          'affected_regions', booking.affected_regions,
          'patient_source', booking.patient_source,
          'notes', booking.notes,
          'remark', coalesce(booking.legacy_remark, ''),
          'status', booking.status,
          'updated_at', booking.updated_at,
          'revision', booking.revision,
          'booking_procedures', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'procedure_id', procedure.id,
                'procedures', jsonb_build_object(
                  'name', procedure.name,
                  'uses_bed', procedure.uses_bed,
                  'active', procedure.active
                )
              ) order by procedure.name
            )
            from public.booking_procedures bp
            join public.procedures procedure on procedure.id = bp.procedure_id
            where bp.booking_id = booking.id
          ), '[]'::jsonb)
        ) order by booking.page_time desc, booking.page_id desc
      ) from page_rows booking
    ), '[]'::jsonb),
    'filtered_count', (select count(*) from filtered),
    'summary', (select to_jsonb(summary) from summary)
  ) into v_result;

  return v_result;
end;
$$;
