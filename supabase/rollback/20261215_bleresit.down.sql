-- Undo 20261215_bleresit.sql: remove the buyers/sellers balances function.
-- The "Blerësit/Shitësit" page then shows an error instead of its parties until the function is added again.

drop function if exists public.rpc_bleresit(date, date, uuid);

notify pgrst, 'reload schema';
