-- Undo 20261226_per_te_dhene_roli.sql: every name in the owner's notebook is a Furnitor again.
-- What was typed instead (Individ, ...) is deleted for good; the notes themselves stay.
-- Put the previous version of the page back first: the newer one reads this column.

alter table public.per_te_dhene drop column if exists roli;

notify pgrst, 'reload schema';
