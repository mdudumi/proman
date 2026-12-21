-- Undo 20261221_per_te_dhene.sql: remove the owner's supplier notebook.
-- This deletes every note in it for good. Export them first (PDF or Excel on the page) if they're
-- still wanted. The page then shows an error instead of its notes, and its menu item disappears,
-- since no one is marked as the owner any more.

drop table if exists public.per_te_dhene;
drop function if exists public.is_pronar();
alter table public.proman_users drop column if exists pronari;

notify pgrst, 'reload schema';
