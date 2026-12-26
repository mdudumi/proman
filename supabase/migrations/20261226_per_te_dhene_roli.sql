-- What each name in the owner's notebook is ("Lekët që kam për të dhënë", src/lib/perTeDhene.js):
-- Furnitor, Individ or anything else the owner types. Empty means Furnitori, as every note so far.
-- Every note of the same name carries the same value: the page keeps them alike when it saves.
-- Run it before the new version of the page goes live, since that version reads the column.
-- New: nothing that exists changes; the table's access rule covers the column too.
-- To undo: supabase/rollback/20261226_per_te_dhene_roli.down.sql

alter table public.per_te_dhene
  add column if not exists roli text;

-- Let the API see the new column straight away.
notify pgrst, 'reload schema';
