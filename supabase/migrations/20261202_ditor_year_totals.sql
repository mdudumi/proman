-- Year totals: the "Sipas Viteve" page (src/pages/Vitet.jsx).
-- The same totals as rpc_ditor_totals (20261026_ditor_totals.sql), for every entry that matches
-- the dashboard's seven filters, but one row per year and Veprimi instead of per Veprimi alone.
-- Called with no filters, its years are the ones the page offers as buttons; called with the
-- filters, it fills the table that compares the years (Të gjitha vitet).
-- Like rpc_ditor_totals, it returns Import and Export as their own rows, and the app adds them
-- into Hyrje and Dalje (src/lib/ditorEntries.js, totalsFromDbRows).
-- Tjetër entries are money movements: their lekë count in `shuma`, but their quantity of 1 isn't
-- kilograms, so it's left out of `sasia`; `shuma_mall` is the goods-only lekë.
-- Entries without a date belong to no year, so they're left out.
-- New and read-only: nothing that exists changes. It runs with the caller's rights, so the
-- access rules on ditor apply, and only logged-in users may call it.
-- To undo: supabase/rollback/20261202_ditor_year_totals.down.sql

create or replace function public.rpc_ditor_year_totals(
  p_from_date date default null,
  p_to_date date default null,
  p_kategoria_id uuid default null,
  p_produkti_id uuid default null,
  p_monedha_id uuid default null,
  p_bleresi_id uuid default null,
  p_veprimi text default null
)
returns table (viti integer, veprimi text, regjistrime bigint, sasia numeric, shuma numeric, shuma_mall numeric)
language sql
stable
security invoker
set search_path = public
as $function$
  select
    extract(year from d.data)::integer as viti,
    d.veprimi,
    count(*) as regjistrime,
    coalesce(sum(d.sasia) filter (where d.kategoria_id <> '7bea04f2-8209-4f7c-aea2-d9ae0b0d1111'::uuid), 0) as sasia, -- Tjetër: not kilograms
    sum(d.shuma_leke) as shuma,
    coalesce(sum(d.shuma_leke) filter (where d.kategoria_id <> '7bea04f2-8209-4f7c-aea2-d9ae0b0d1111'::uuid), 0) as shuma_mall
  from public.ditor d
  -- The same filters as the dashboard table (src/lib/ditorEntries.js, entriesQuery).
  where d.data is not null
    and (p_from_date is null or d.data >= p_from_date)
    and (p_to_date is null or d.data <= p_to_date)
    and (p_kategoria_id is null or d.kategoria_id = p_kategoria_id)
    and (p_produkti_id is null or d.produkti_id = p_produkti_id)
    and (p_monedha_id is null or d.monedha_id = p_monedha_id)
    and (p_bleresi_id is null or d.bleresi_shitesi_id = p_bleresi_id)
    and (p_veprimi is null or d.veprimi = p_veprimi)
  group by 1, 2
  order by 1 desc, 2;
$function$;

revoke all on function public.rpc_ditor_year_totals(date, date, uuid, uuid, uuid, uuid, text) from public, anon;
grant execute on function public.rpc_ditor_year_totals(date, date, uuid, uuid, uuid, uuid, text) to authenticated;

-- Let the API see the new function straight away.
notify pgrst, 'reload schema';
