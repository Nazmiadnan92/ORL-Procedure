-- Separate the two grommet procedures for KKM monthly reporting.
-- Retain the old combined procedure ID for historical bookings.
begin;

update public.procedures
set name = 'Myringotomy Only'
where name = 'Myringotomy';

insert into public.procedures(name, uses_bed, display_order)
values
  ('Myringotomy & Grommet Insertion (M&G)', false, 33),
  ('Grommet Removal', false, 34)
on conflict (name) do nothing;

update public.procedures
set active = false
where name = 'Grommet Insertion/Removal';

-- Avoid hiding a previously booked procedure from today's Staff view.
do $$
begin
  if exists (
    select 1 from public.booking_procedures bp
    join public.procedures p on p.id = bp.procedure_id
    join public.bookings b on b.id = bp.booking_id
    where p.name = 'Grommet Insertion/Removal' and b.deleted_at is null
      and b.booked_at >= public.malaysia_today_start()
      and b.booked_at < public.malaysia_today_start() + interval '1 day'
  ) then
    raise exception 'A current booking still uses the legacy grommet procedure';
  end if;
end $$;
commit;
