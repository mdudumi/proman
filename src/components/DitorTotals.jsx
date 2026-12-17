import { useEffect, useState } from "react";
import { entryTotals, fetchTotalsWithTjeter, selectionFilters, totalsLines } from "../lib/ditorEntries";
import { formatMoney, plus, withKg, withLeke } from "../lib/format";
import { Skeleton } from "./Loading";

// The dashboard table's columns: the label spans the first seven (the checkbox, then Data …
// Veprimi), then Sasia, Kosto/Njesi, Shuma, and the column with the edit and delete buttons.
const LABEL_COLUMNS = 7;
const ALL_COLUMNS = 11;

const TJETER_HINT = "Pa regjistrimet Tjetër: ato janë lëvizje parash, jo kg";
// The line under a total with its Tjetër part, shown with one Blerësi/Shitësi.
const SHARE_HINT = "Tjetër: lëvizje parash (pagesa, TVSH, rakordime), pa kg dhe pa kosto për kg";
// The balance with one Blerësi/Shitësi (totalsLines): what its sign means.
const BALANCE_HINT = "Minus: blerësi/shitësi ju detyrohet ende. Plus: ju i detyroheni ende atij.";
// Across products the totals have no cost per kg, and the difference line no kg (totalsLines).
const FILTER_HINTS = {
  average: "Kosto për kg shfaqet vetëm kur zgjidhet një produkt",
  diffKg: "Diferenca në kg shfaqet vetëm kur zgjidhet një produkt"
};
const SELECTION_HINTS = {
  average: "Kosto për kg shfaqet vetëm kur të zgjedhurat janë të një produkti",
  diffKg: "Diferenca në kg shfaqet vetëm kur të zgjedhurat janë të një produkti"
};

// The difference line's lekë: red for a loss (more bought than sold), green for a profit.
const moneyClass = line => (line.shuma < 0 ? " neg" : line.difference && line.shuma > 0 ? " pos" : "");

// The difference line also puts a "+" before gains, next to the "-" losses already have, so it
// reads the same without its colours. Money that came in (Totali Dalje) gets the "+" too.
function TotalsRow({ line, oneProduct, hints }) {
  const sasiaHint = line.share ? SHARE_HINT : line.sasia == null ? hints.diffKg : TJETER_HINT;
  const averageHint = line.share ? SHARE_HINT : line.difference ? undefined : oneProduct ? TJETER_HINT : hints.average;
  return (
    <tr className={line.difference ? "dtTotalsDiff" : line.share ? "dtTotalsShare" : undefined}>
      <td colSpan={LABEL_COLUMNS}>{line.label}</td>
      <td className={`num${line.sasia < 0 ? " neg" : ""}`} title={sasiaHint}>
        {line.sasia == null ? "—" : (line.difference ? plus(line.sasia) : "") + withKg(line.sasia)}
      </td>
      <td className="num" title={averageHint}>
        {line.average == null ? "—" : formatMoney(line.average)}
      </td>
      <td className={`num${moneyClass(line)}`} title={line.balance ? BALANCE_HINT : undefined}>
        {(line.difference || line.moneyIn ? plus(line.shuma) : "") + withLeke(line.shuma)}
      </td>
      <td />
    </tr>
  );
}

/**
 * Totals rows at the top of the dashboard table, under the column names: Hyrje and Dalje, or only the action the Veprimi filter
 * picks, and their difference; with one Blerësi/Shitësi, each total's Tjetër part and the
 * balance with that party (totalsLines).
 * While rows are selected (`selectedRows`), the lines add up only those. Otherwise, while
 * `showFilterTotals`, they cover every entry matching the filters, not only the page on screen;
 * they keep loading during a selection, so they're ready when it's cleared.
 * `reloadKey` changes when an entry is added, edited or deleted, so the totals are worked out again.
 */
export default function DitorTotals({ filters, reloadKey, showFilterTotals, selectedRows }) {
  const [retries, setRetries] = useState(0);
  // { key, filters, totals } or { key, error }: `key` says which request the result answers.
  const [result, setResult] = useState(null);
  const key = JSON.stringify([filters, reloadKey, retries]);

  useEffect(() => {
    if (!showFilterTotals) return;
    let current = true;
    fetchTotalsWithTjeter(filters).then(
      totals => current && setResult({ key, filters, totals }),
      err => current && setResult({ key, error: err.message || String(err) })
    );
    return () => {
      current = false;
    };
  }, [filters, key, showFilterTotals]);

  if (selectedRows.length) {
    const lineFilters = selectionFilters(selectedRows, filters);
    const oneProduct = Boolean(lineFilters.produkti_id);
    const lines = totalsLines(entryTotals(selectedRows), lineFilters, { selected: true });
    return (
      <tbody data-sticky className="dtTotals">
        {lines.map(line => (
          <TotalsRow key={line.key} line={line} oneProduct={oneProduct} hints={SELECTION_HINTS} />
        ))}
      </tbody>
    );
  }

  if (!showFilterTotals) return null;

  // Until the new totals arrive, the old ones stay on screen, dimmed.
  const stale = result?.key !== key;

  // Nothing to show yet: placeholders shaped like the totals rows.
  if (!result || (result.error && stale)) {
    return (
      <tbody data-sticky className="dtTotals" aria-busy="true">
        {totalsLines(entryTotals([]), filters).map((line, i) => (
          <tr key={line.key}>
            <td colSpan={LABEL_COLUMNS}>
              {i === 0 && <span className="sr-only" role="status">Duke llogaritur totalet…</span>}
              <Skeleton width={190} />
            </td>
            <td className="num"><Skeleton width={80} /></td>
            <td className="num"><Skeleton width={50} /></td>
            <td className="num"><Skeleton width={100} /></td>
            <td />
          </tr>
        ))}
      </tbody>
    );
  }

  if (result.error) {
    return (
      <tbody data-sticky className="dtTotals">
        <tr>
          <td colSpan={ALL_COLUMNS} className="dtTotalsNote dtError">
            Totalet nuk u llogaritën: {result.error}
            <button className="dtRetryBtn" onClick={() => setRetries(n => n + 1)}>
              Provo përsëri
            </button>
          </td>
        </tr>
      </tbody>
    );
  }

  // The lines follow the filters the totals were worked out for, so stale ones stay consistent.
  return (
    <tbody data-sticky className={`dtTotals${stale ? " is-stale" : ""}`}>
      {totalsLines(result.totals, result.filters).map(line => (
        <TotalsRow key={line.key} line={line} oneProduct={Boolean(result.filters.produkti_id)} hints={FILTER_HINTS} />
      ))}
    </tbody>
  );
}
