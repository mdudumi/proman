import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { fetchYearTotals, VEPRIME } from "../lib/ditorEntries";
import useFetched from "../lib/useFetched";
import useEntriesVersion from "../layout/useEntriesVersion";
import DitorTable from "../components/DitorTable";
import YearComparison from "../components/YearComparison";
import { Skeleton } from "../components/Loading";
import "../components/DitorTable.css";
import "./Dashboard.css";
import "./Vitet.css";

// The choice that shows every year: the comparison table, and the entries of all years.
const ALL_YEARS = "te-gjitha";

// No filters: every year that has entries. In the same order as the entries table's filters, so
// the comparison's first request is the same as the one the table reports.
const NO_FILTERS = { fromDate: "", toDate: "", kategoria_id: "", produkti_id: "", monedha_id: "", bleresi_id: "", veprimi: "" };

// The year in the address (?viti=2025, or ?viti=te-gjitha), if it is one.
const validChoice = value => (value === ALL_YEARS || /^\d{4}$/.test(value ?? "") ? value : null);

const entries = n => `${n.toLocaleString("en-US")} ${n === 1 ? "regjistrim" : "regjistrime"}`;

/**
 * The entries one year at a time: a button for every year that has entries, and the entries table
 * kept inside the year picked. "Të gjitha vitet" compares the years side by side, above the
 * entries of every year. The choice stays in the address, so a refresh or a link keeps it.
 */
export default function Vitet() {
  const [searchParams, setSearchParams] = useSearchParams();
  // An entry added from the navbar can bring a new year, and changes the counts and totals.
  const entriesVersion = useEntriesVersion();
  const years = useFetched(fetchYearTotals, NO_FILTERS, { reloadKey: entriesVersion });
  // The entries table's filters, for the comparison to follow.
  const [tableFilters, setTableFilters] = useState(NO_FILTERS);

  const yearsError = years.error && !years.stale ? years.error : "";
  const yearsLoading = !yearsError && (!years.loaded || Boolean(years.error));
  const yearList = years.data ?? [];

  // The year in the address; without one, the newest year with entries once the years arrive, or
  // every year when there are none (or they can't be listed). Until then the table waits, so it
  // doesn't load every entry only to load the year's straight after.
  const chosen = validChoice(searchParams.get("viti"));
  const fallback = yearsError ? ALL_YEARS : yearsLoading ? null : String(yearList[0]?.viti ?? ALL_YEARS);
  const selected = chosen ?? fallback;

  function pick(choice) {
    setSearchParams({ viti: choice }, { replace: true });
  }

  const yearButton = (choice, label, count) => (
    <button
      key={choice}
      type="button"
      className="vtYear"
      aria-pressed={selected === choice}
      onClick={() => pick(choice)}
      title={count != null ? entries(count) : undefined}
    >
      {label}
      {count != null && <span className="vtYearCount">{count.toLocaleString("en-US")}</span>}
    </button>
  );

  return (
    <div className="main main--single">
      <div className="right right--full">
        <div className="rightBody">
          <div className="vtBar" role="group" aria-label="Viti">
            <span className="vtBarLabel">Viti</span>
            {yearButton(ALL_YEARS, "Të gjitha vitet")}

            {yearsLoading && (
              <>
                <span className="sr-only" role="status">Duke ngarkuar vitet…</span>
                {[0, 1, 2].map(i => <Skeleton key={i} width={72} height={36} className="vtYearSkeleton" />)}
              </>
            )}

            {yearsError && (
              <span className="vtBarError">
                Vitet nuk u ngarkuan: {yearsError}
                <button className="dtRetryBtn" onClick={years.retry}>
                  Provo përsëri
                </button>
              </span>
            )}

            {!yearsLoading && !yearsError && yearList.map(({ viti, totals }) =>
              yearButton(String(viti), viti, VEPRIME.reduce((n, v) => n + totals[v.value].count, 0))
            )}
          </div>

          {selected === ALL_YEARS && (
            <YearComparison filters={tableFilters} onPickYear={pick} reloadKey={entriesVersion} />
          )}

          {selected && (
            <DitorTable
              year={selected === ALL_YEARS ? undefined : selected}
              onFiltersChange={setTableFilters}
              refreshKey={entriesVersion}
            />
          )}
        </div>
      </div>
    </div>
  );
}
