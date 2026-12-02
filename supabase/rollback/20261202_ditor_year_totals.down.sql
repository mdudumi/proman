-- Undo 20261202_ditor_year_totals.sql: remove the year totals function.
-- The "Sipas Viteve" page then shows an error instead of its years until the function is added again.

drop function if exists public.rpc_ditor_year_totals(date, date, uuid, uuid, uuid, uuid, text);

notify pgrst, 'reload schema';
