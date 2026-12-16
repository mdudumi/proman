-- Balances with buyers and sellers: the "Blerësit/Shitësit" page (src/pages/Bleresit.jsx).
-- One row per buyer/seller, with what came in from them and went out to them in the period, the
-- goods (kg and lekë) apart from Tjetër (money movements: payments, bank, TVSH, reconciliations),
-- and the balance carried in from before the period.
-- The balance is Hyrje - Dalje, as Llogaritë's Detyrimi (rpc_analizat_ledger) and the balance
-- line of the dashboard: Import counts as a Hyrje and Export as a Dalje. Negative means the party
-- still owes the owner, positive that the owner still owes the party.
-- `gjendja_fillestare` is that balance over the entries before p_from_date (0 without one), so a
-- period's closing balance is the real one, not only the period's movement. A party shows up if
-- it has entries in the period or a balance carried in, so one that still owes isn't hidden by
-- the dates. Entries with no buyer/seller belong to no account and are left out.
-- Tjetër's quantity of 1 isn't kilograms, so it's left out of the kg.
-- With p_bleresi_id, only that party's row: the opening balance of its statement.
-- New and read-only: nothing that exists changes. It runs with the caller's rights, so the
-- access rules on ditor apply, and only logged-in users may call it.
-- To undo: supabase/rollback/20261215_bleresit.down.sql

create or replace function public.rpc_bleresit(
  p_from_date date default null,
  p_to_date date default null,
  p_bleresi_id uuid default null
)
returns table (
  bleresi_id uuid,
  bleresi text,
  aktiv boolean,
  gjendja_fillestare numeric,
  regjistrime bigint,
  hyrje_sasia numeric,
  hyrje_mall numeric,
  hyrje_tjeter numeric,
  dalje_sasia numeric,
  dalje_mall numeric,
  dalje_tjeter numeric
)
language sql
stable
security invoker
set search_path = public
as $function$
  with e as (
    select
      d.bleresi_shitesi_id,
      coalesce(d.sasia, 0) as sasia,
      coalesce(d.shuma_leke, 0) as shuma,
      d.veprimi in ('Hyrje/Blerje', 'Import') as hyrje,
      coalesce(d.kategoria_id = '7bea04f2-8209-4f7c-aea2-d9ae0b0d1111'::uuid, false) as tjeter,
      -- Before the period: carried in as the opening balance
      coalesce(d.data < p_from_date, false) as para,
      -- In the period, as the dashboard table filters it (src/lib/ditorEntries.js, entriesQuery)
      coalesce(p_from_date is null or d.data >= p_from_date, false) as tani
    from public.ditor d
    where d.bleresi_shitesi_id is not null
      and d.veprimi in ('Hyrje/Blerje', 'Import', 'Shitje/Dalje', 'Export')
      and (p_to_date is null or d.data <= p_to_date)
      and (p_bleresi_id is null or d.bleresi_shitesi_id = p_bleresi_id)
  )
  select
    e.bleresi_shitesi_id as bleresi_id,
    b.name as bleresi,
    coalesce(b.is_active, true) as aktiv,
    coalesce(sum(case when e.hyrje then e.shuma else -e.shuma end) filter (where e.para), 0) as gjendja_fillestare,
    count(*) filter (where e.tani) as regjistrime,
    coalesce(sum(e.sasia) filter (where e.tani and e.hyrje and not e.tjeter), 0) as hyrje_sasia,
    coalesce(sum(e.shuma) filter (where e.tani and e.hyrje and not e.tjeter), 0) as hyrje_mall,
    coalesce(sum(e.shuma) filter (where e.tani and e.hyrje and e.tjeter), 0) as hyrje_tjeter,
    coalesce(sum(e.sasia) filter (where e.tani and not e.hyrje and not e.tjeter), 0) as dalje_sasia,
    coalesce(sum(e.shuma) filter (where e.tani and not e.hyrje and not e.tjeter), 0) as dalje_mall,
    coalesce(sum(e.shuma) filter (where e.tani and not e.hyrje and e.tjeter), 0) as dalje_tjeter
  from e
  left join public.kategoria_list b on b.id = e.bleresi_shitesi_id
  group by e.bleresi_shitesi_id, b.name, b.is_active
  having count(*) filter (where e.tani) > 0
    or coalesce(sum(case when e.hyrje then e.shuma else -e.shuma end) filter (where e.para), 0) <> 0
  order by b.name, e.bleresi_shitesi_id;
$function$;

revoke all on function public.rpc_bleresit(date, date, uuid) from public, anon;
grant execute on function public.rpc_bleresit(date, date, uuid) to authenticated;

-- Let the API see the new function straight away.
notify pgrst, 'reload schema';
