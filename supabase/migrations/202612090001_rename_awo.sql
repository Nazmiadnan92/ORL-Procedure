-- Use the KKM reporting label and retain the procedure ID and historical links.
begin;

update public.procedures
set name = 'Antral Lavage'
where name = 'AWO';

commit;
