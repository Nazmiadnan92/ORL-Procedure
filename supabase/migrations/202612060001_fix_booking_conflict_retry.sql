-- Use a non-retryable HTTP conflict for a stale booking revision.
-- SQLSTATE 40001 causes unbounded retries in affected PostgREST versions.
begin;
set local lock_timeout = '5s';

do $repair$
declare
  target regprocedure;
  definition text;
  old_error constant text := '''Booking changed. Refresh and try again'' using errcode = ''40001''';
  new_error constant text := '''Booking changed. Refresh and try again'' using errcode = ''PT409''';
begin
  foreach target in array array[
    'public.update_booking(uuid,integer,uuid[],text,text,text)'::regprocedure,
    'public.delete_booking(uuid,integer)'::regprocedure
  ]
  loop
    definition := pg_get_functiondef(target);
    if strpos(definition, old_error) = 0 and strpos(definition, new_error) > 0 then
      continue;
    end if;
    if length(definition) - length(replace(definition, old_error, '')) <> length(old_error) then
      raise exception 'Expected one stale-revision error in %', target;
    end if;
    execute replace(definition, old_error, new_error);
  end loop;
end;
$repair$;
commit;
