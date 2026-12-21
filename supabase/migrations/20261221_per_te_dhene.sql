-- The owner's notebook of what they owe suppliers: the "Lekët që kam për të dhënë" page
-- (src/pages/PerTeDhene.jsx), for the deals abroad they'd otherwise write in a paper notebook.
-- Two kinds of note: a Detyrim (goods taken or a price agreed: the owner owes the supplier) and a
-- Pagesë (the owner paid them). A supplier's balance is Pagesa - Detyrime, so what is still owed
-- shows as minus, as the owner reads balances (src/lib/perTeDhene.js).
-- Apart from everything else (decided with the owner, 2026-12-21): nothing else in proman reads
-- this table, suppliers are typed freely instead of taken from kategoria_list, and amounts stay
-- in their own currency (ALL, USD or EUR), with no conversion.
-- Only the owner: the new proman_users.pronari marks them, and each note also belongs to the
-- account that wrote it. Once this has run, mark the owner:
--   update public.proman_users set pronari = true where email = '<the owner''s login email>';
-- Check too that ordinary users can't update their own proman_users row, or they could mark
-- themselves.
-- New: nothing that exists changes, apart from the new column, which is false for everyone.
-- To undo: supabase/rollback/20261221_per_te_dhene.down.sql

alter table public.proman_users
  add column if not exists pronari boolean not null default false;

-- Whether the logged-in user is the owner (and still active), for the access rule below.
-- Security definer, so it reads proman_users whatever that table's own access rules are.
create or replace function public.is_pronar()
returns boolean
language sql
stable
security definer
set search_path = public
as $function$
  select coalesce(
    (select u.pronari and coalesce(u.is_active, false) from public.proman_users u where u.user_id = auth.uid()),
    false
  );
$function$;

revoke all on function public.is_pronar() from public, anon;
grant execute on function public.is_pronar() to authenticated;

create table if not exists public.per_te_dhene (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data date not null default current_date,
  lloji text not null check (lloji in ('detyrim', 'pagese')),
  furnitori text not null check (btrim(furnitori) <> ''),
  shuma numeric(14,2) not null check (shuma > 0),
  monedha text not null check (monedha in ('ALL', 'USD', 'EUR')),
  -- How a payment was made; a debt has none
  menyra text check (menyra in ('kesh', 'banke', 'karte')),
  -- The trip or deal the note belongs to, typed freely
  udhetimi text,
  pershkrimi text,
  created_at timestamptz not null default now(),
  constraint per_te_dhene_menyra_vetem_pagese check (lloji = 'pagese' or menyra is null)
);

create index if not exists per_te_dhene_user_data_idx on public.per_te_dhene (user_id, data desc);

alter table public.per_te_dhene enable row level security;

drop policy if exists "The owner manages their own notes" on public.per_te_dhene;
create policy "The owner manages their own notes"
  on public.per_te_dhene for all to authenticated
  using (user_id = auth.uid() and public.is_pronar())
  with check (user_id = auth.uid() and public.is_pronar());

revoke all on table public.per_te_dhene from anon;
grant select, insert, update, delete on table public.per_te_dhene to authenticated;

-- Let the API see the new table and column straight away.
notify pgrst, 'reload schema';
