import { supabase } from "./supabaseClient";
import { direction, fetchAllEntries, isTjeterEntry } from "./ditorEntries";
import { sortRows } from "./sortRows";

// The buyers/sellers page (Blerësit/Shitësit): one row per party, added up by the database
// (rpc_bleresit, supabase/migrations/20261215_bleresit.sql), and each party's statement.
// `filters` is { fromDate, toDate, bleresi_id }, with "" for "all".
//
// The balance is Hyrje - Dalje, as the dashboard's balance line with one party: Hyrje is what
// came from the party (goods bought from them, payments received), Dalje what went to them (goods
// sold to them, payments made, reconciliations charged to them). Import counts as a Hyrje and
// Export as a Dalje. Negative: the party still owes the owner. Positive: the owner still owes them.

export const BALANCE_NOTE = "Gjendja = Hyrje − Dalje. Minus: blerësi/shitësi ju detyrohet. Plus: ju i detyroheni atij.";
const TJETER_HINT = "Tjetër: lëvizje parash (pagesa, banka, TVSH, rakordime), pa kg";
const OPENING_HINT = "Gjendja nga regjistrimet para datës Nga";

// The list's columns, left to right: the key of the value in each row, its header, how it is
// formatted and a note on hover. Each direction reads kg, then the goods' lekë, then Tjetër's.
// `signed` marks the balances, which get a "+" when positive.
export const PARTY_COLUMNS = [
  { key: "bleresi", label: "Blerësi/Shitësi", format: "text" },
  { key: "fillestare", label: "Gjendja fillestare", format: "money", signed: true, hint: OPENING_HINT },
  { key: "hyrjeKg", label: "Hyrje (kg)", format: "kg", hint: "Mallra të blera prej tij (me Import), pa Tjetër" },
  { key: "hyrjeMall", label: "Hyrje mallra (lekë)", format: "money", hint: "Mallra të blera prej tij (me Import)" },
  { key: "hyrjeTjeter", label: "Hyrje Tjetër (lekë)", format: "money", hint: `${TJETER_HINT}: pagesa të marra prej tij` },
  { key: "daljeKg", label: "Dalje (kg)", format: "kg", hint: "Mallra të shitura atij (me Export), pa Tjetër" },
  { key: "daljeMall", label: "Dalje mallra (lekë)", format: "money", hint: "Mallra të shitura atij (me Export)" },
  { key: "daljeTjeter", label: "Dalje Tjetër (lekë)", format: "money", hint: `${TJETER_HINT}: pagesa të bëra atij, rakordime` },
  { key: "gjendja", label: "Gjendja (lekë)", format: "money", signed: true, hint: BALANCE_NOTE }
];

const number = value => Number(value || 0);
// Rounded, and -0 made 0, so float noise can't show up as -0
const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places || 0;
const leke = value => round(value, 2);

/** A party's row from the database's: its period in and out, and its balance before and after. */
export function partyRow(row) {
  const fillestare = leke(number(row.gjendja_fillestare));
  const hyrjeMall = number(row.hyrje_mall);
  const hyrjeTjeter = number(row.hyrje_tjeter);
  const daljeMall = number(row.dalje_mall);
  const daljeTjeter = number(row.dalje_tjeter);
  return {
    bleresiId: row.bleresi_id,
    bleresi: row.bleresi || "Pa emër",
    aktiv: row.aktiv !== false,
    regjistrime: number(row.regjistrime),
    fillestare,
    hyrjeKg: round(number(row.hyrje_sasia), 3),
    hyrjeMall,
    hyrjeTjeter,
    daljeKg: round(number(row.dalje_sasia), 3),
    daljeMall,
    daljeTjeter,
    gjendja: leke(fillestare + hyrjeMall + hyrjeTjeter - daljeMall - daljeTjeter)
  };
}

const rpcParams = filters => ({
  p_from_date: filters.fromDate || null,
  p_to_date: filters.toDate || null,
  p_bleresi_id: filters.bleresi_id || null
});

/**
 * Every party with entries in the period, or a balance carried in from before it, by name.
 * With `bleresi_id`, only that one (or none, if it has neither).
 */
export async function fetchParties(filters) {
  const { data, error } = await supabase.rpc("rpc_bleresit", rpcParams(filters));
  if (error) throw error;
  return (data || []).map(partyRow);
}

/** The rows sorted by `sort` = { key, dir } (sortRows), by name without a key. */
export const sortParties = (rows, sort) => sortRows(rows, sort, "bleresi");

/**
 * The footer: every column added up over the rows, and the balances split by who owes:
 * `perTeMarre`, what the parties still owe the owner (their negative balances, as a positive
 * amount), and `perTePaguar`, what he still owes them.
 */
export function partyTotals(rows) {
  const sum = pick => rows.reduce((total, row) => total + pick(row), 0);
  return {
    count: rows.length,
    fillestare: leke(sum(row => row.fillestare)),
    hyrjeKg: round(sum(row => row.hyrjeKg), 3),
    hyrjeMall: leke(sum(row => row.hyrjeMall)),
    hyrjeTjeter: leke(sum(row => row.hyrjeTjeter)),
    daljeKg: round(sum(row => row.daljeKg), 3),
    daljeMall: leke(sum(row => row.daljeMall)),
    daljeTjeter: leke(sum(row => row.daljeTjeter)),
    gjendja: leke(sum(row => row.gjendja)),
    perTeMarre: leke(sum(row => (row.gjendja < 0 ? -row.gjendja : 0))),
    perTePaguar: leke(sum(row => (row.gjendja > 0 ? row.gjendja : 0)))
  };
}

/**
 * A party's statement: its entries in date order, each with its lekë under Hyrje or Dalje and
 * the balance after it, starting from `opening` (the balance carried in from before the period).
 * Returns { lines, totals }; totals has the lekë and the goods' kg in each direction and the
 * closing balance.
 */
export function statement(entries, opening = 0) {
  let balance = opening;
  const totals = { count: 0, hyrje: 0, dalje: 0, hyrjeKg: 0, daljeKg: 0 };
  const lines = entries.map(entry => {
    const shuma = number(entry.shuma_leke);
    const side = direction(entry.veprimi) === "Hyrje/Blerje" ? "hyrje" : "dalje";
    balance += side === "hyrje" ? shuma : -shuma;
    totals.count += 1;
    totals[side] += shuma;
    if (!isTjeterEntry(entry)) totals[`${side}Kg`] += number(entry.sasia);
    return {
      entry,
      tjeter: isTjeterEntry(entry),
      hyrje: side === "hyrje" ? shuma : null,
      dalje: side === "dalje" ? shuma : null,
      gjendja: leke(balance)
    };
  });
  return {
    lines,
    totals: {
      count: totals.count,
      opening: leke(opening),
      hyrje: leke(totals.hyrje),
      dalje: leke(totals.dalje),
      hyrjeKg: round(totals.hyrjeKg, 3),
      daljeKg: round(totals.daljeKg, 3),
      closing: leke(balance)
    }
  };
}

/**
 * One party's statement for the period: its entries (fetched whole, oldest first) and the
 * balance carried in from before the period, from rpc_bleresit.
 */
export async function fetchStatement(filters) {
  const [parties, entries] = await Promise.all([
    filters.fromDate ? fetchParties(filters) : null,
    fetchAllEntries({ fromDate: filters.fromDate, toDate: filters.toDate, bleresi_id: filters.bleresi_id })
  ]);
  return statement(entries, parties?.[0]?.fillestare ?? 0);
}
