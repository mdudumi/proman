import { useMemo } from "react";
import { direction, entryTotals, fetchYearTotals, VEPRIME } from "../lib/ditorEntries";
import { formatMoney, plus, withKg, withLeke } from "../lib/format";
import useFetched from "../lib/useFetched";
import { RefreshBar, SkeletonRows } from "./Loading";
import stickyRows from "../lib/stickyRows";
import "./DitorTable.css";

// A real row is this tall, and the placeholder rows for the first load match it.
const ROW_HEIGHT = 37;

const KG_HINT = "Pa regjistrimet Tjetër: ato janë lëvizje parash, jo kg";

const tone = value => (value < 0 ? "neg" : value > 0 ? "pos" : "");
// Rounded, and -0 made 0, so float noise can't show up as -0.
const roundLeke = value => Math.round(value * 100) / 100 || 0;
const years = n => `${n.toLocaleString("en-US")} ${n === 1 ? "vit" : "vite"}`;
// Lekë in a year's row, and with their unit in the Totali row, as under the entries table.
const leke = (value, footer) => (footer ? withLeke(value) : formatMoney(value));

// The columns, as in the totals under the entries table: Hyrje and Dalje in kg and lekë, then
// their difference, Dalje - Hyrje in lekë (money earned minus money spent). Filtered to one
// Veprimi, only its side is shown, with no difference. A column's `cell(totals, footer)` gives its
// text and colour, for a year's row or (with `footer`) the Totali row.
function columnsFor(veprimi) {
  const picked = veprimi && direction(veprimi);
  const side = (value, label) => [
    { key: `${value}-kg`, label: `${label} kg`, hint: KG_HINT, cell: t => ({ content: withKg(t[value].sasia) }) },
    {
      key: `${value}-leke`,
      label: `${label} lekë`,
      cell: (t, footer) => {
        const shuma = t[value].shuma;
        // Money that came in (Dalje) gets a "+", as in the totals under the entries table.
        return { content: (value === "Shitje/Dalje" ? plus(shuma) : "") + leke(shuma, footer) };
      }
    }
  ];
  const columns = [
    {
      key: "count",
      label: "Regjistrime",
      cell: t => ({ content: VEPRIME.reduce((n, v) => n + t[v.value].count, 0).toLocaleString("en-US") })
    }
  ];
  for (const v of VEPRIME) {
    if (!picked || picked === v.value) columns.push(...side(v.value, veprimi && picked === v.value ? veprimi : v.label));
  }
  if (!picked) {
    columns.push({
      key: "diff",
      label: "Diferenca (Dalje - Hyrje)",
      cell: (t, footer) => {
        const diff = roundLeke(t["Shitje/Dalje"].shuma - t["Hyrje/Blerje"].shuma);
        return { content: plus(diff) + leke(diff, footer), tone: tone(diff) };
      }
    });
  }
  return columns;
}

// Every year's totals added together, for the Totali row.
function sumTotals(rows) {
  const sum = entryTotals([]);
  for (const { totals } of rows) {
    for (const v of VEPRIME) {
      for (const field of ["count", "sasia", "shuma"]) sum[v.value][field] += totals[v.value][field];
    }
  }
  return sum;
}

/**
 * One row per year with the entries matching `filters`: how many, Hyrje and Dalje in kg and lekë,
 * and their difference, with a Totali row for every year together. Clicking a year's row (or its
 * year) calls `onPickYear` with it. A new `reloadKey` (an entry added) adds them up again.
 */
export default function YearComparison({ filters, onPickYear, reloadKey }) {
  // Until the first answer there's nothing to show; after that, what's on screen stays, dimmed,
  // while a newer answer loads.
  const result = useFetched(fetchYearTotals, filters, { reloadKey });
  const loadError = result.error && !result.stale ? result.error : "";
  const loading = !loadError && (!result.loaded || Boolean(result.error));
  const refreshing = !loading && !loadError && result.stale;

  const rows = useMemo(() => result.data ?? [], [result.data]);
  const totals = useMemo(() => sumTotals(rows), [rows]);
  const columns = useMemo(() => columnsFor(filters.veprimi), [filters.veprimi]);
  const columnCount = columns.length + 1;

  return (
    <div className="dtWrap vtCompare">
      <div className="vtCompareHead">
        <div className="dtFiltersTitle">Krahasimi i viteve</div>
        <div className="vtCompareHint">Me filtrat e tabelës më poshtë. Kliko një vit për të parë regjistrimet e tij.</div>
      </div>

      <RefreshBar active={refreshing} />
      <div className="dtScroll">
        <table className="dtTable" ref={stickyRows}>
          <thead>
            <tr>
              <th>Viti</th>
              {columns.map(column => (
                <th key={column.key} className="num" title={column.hint}>{column.label}</th>
              ))}
            </tr>
          </thead>

          {!loading && !loadError && rows.length > 0 && (
            <tbody data-sticky className={`dtTotals${refreshing ? " is-stale" : ""}`}>
              <tr>
                <td>Totali ({years(rows.length)})</td>
                {columns.map(column => {
                  const cell = column.cell(totals, true);
                  return (
                    <td key={column.key} className={["num", cell.tone].filter(Boolean).join(" ")}>
                      {cell.content}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          )}

          <tbody className={refreshing ? "is-refreshing" : undefined} aria-busy={loading}>
            {loading && (
              <SkeletonRows rows={4} columns={["date", ...columns.map(() => "num")]} rowHeight={ROW_HEIGHT} />
            )}

            {loadError && (
              <tr>
                <td colSpan={columnCount} className="dtEmpty dtError">
                  Vitet nuk u ngarkuan: {loadError}
                  <button className="dtRetryBtn" onClick={result.retry}>
                    Provo përsëri
                  </button>
                </td>
              </tr>
            )}

            {!loading && !loadError && rows.length === 0 && (
              <tr>
                <td colSpan={columnCount} className="dtEmpty">
                  Nuk u gjet asnjë regjistrim
                </td>
              </tr>
            )}

            {!loading && !loadError && rows.map(row => (
              <tr key={row.viti} className="vtCompareRow" onClick={() => onPickYear(String(row.viti))}>
                <td>
                  {/* The click reaches the row; the button makes the year reachable from the keyboard. */}
                  <button className="vtYearLink" title={`Shfaq regjistrimet e vitit ${row.viti}`}>
                    {row.viti}
                  </button>
                </td>
                {columns.map(column => {
                  const cell = column.cell(row.totals);
                  return (
                    <td key={column.key} className={["num", cell.tone].filter(Boolean).join(" ")}>
                      {cell.content}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
