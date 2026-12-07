import { useState } from "react";
import { Link } from "react-router-dom";
import { entriesQuery, fetchEntryTotals, isMoneyIn, isTjeterEntry } from "../lib/ditorEntries";
import { fetchBalanceTotals } from "../lib/bilanci";
import { quickPeriods } from "../lib/dates";
import { formatKg, formatMoney, plus } from "../lib/format";
import useFetched from "../lib/useFetched";
import useEntriesVersion from "../layout/useEntriesVersion";
import PeriodShortcuts from "../components/PeriodShortcuts";
import { RefreshBar, Skeleton, SkeletonRows } from "../components/Loading";
import "../components/DitorTable.css";
import "./Dashboard.css";
import "./Paneli.css";

const LATEST = 10;
// A latest-entries row is this tall, and the placeholder rows for the first load match it.
const ROW_HEIGHT = 37;
const NO_FILTERS = {};
const LATEST_COLUMNS = ["date", "text", "text", "text", "num", "num"];

const thisMonth = () => {
  const month = quickPeriods().find(period => period.key === "muaji");
  return { fromDate: month.fromDate, toDate: month.toDate };
};

// "2026-12-07" -> "07.12.2026", as the entries table shows dates
const formatDate = value => {
  const [year, month, day] = String(value || "").split("-");
  return year && month && day ? `${day}.${month}.${year}` : value;
};

const entries = n => `${n.toLocaleString("en-US")} ${n === 1 ? "regjistrim" : "regjistrime"}`;
// -0 and float noise shown as 0
const roundLeke = value => Math.round(value * 100) / 100 || 0;

// The newest entries, as the entries table lists them first.
async function fetchLatestEntries() {
  const { data, error } = await entriesQuery(NO_FILTERS, undefined, { newestFirst: true }).range(0, LATEST - 1);
  if (error) throw error;
  return data;
}

// Before the first answer a placeholder; after an error, nothing (the message is above the cards).
const shown = (source, render) =>
  source.loaded && !source.error ? render(source.data) : source.error && !source.stale ? "—" : <Skeleton width="70%" height="0.9em" />;

function Card({ label, value, sub, hint }) {
  return (
    <div className="pnCard" title={hint}>
      <div className="pnCardLabel">{label}</div>
      <div className="pnCardValue">{value}</div>
      {sub && <div className="pnCardSub">{sub}</div>}
    </div>
  );
}

// An amount in lekë, with the unit smaller, so the number gets the room.
const Leke = ({ value, sign = false, tone = "" }) => (
  <span className={tone}>
    {(sign ? plus(value) : "") + formatMoney(value)}
    <span className="pnUnit"> lekë</span>
  </span>
);

/**
 * The home page: the period's Hyrje, Dalje and their difference (this month to start with), the
 * stock on hand, and the latest entries. The period buttons are the ones above the date filters;
 * clicking the pressed one shows every entry.
 */
export default function Paneli() {
  const [period, setPeriod] = useState(thisMonth);
  const reloadKey = useEntriesVersion();

  const totals = useFetched(fetchEntryTotals, period, { reloadKey });
  // The stock is every entry's Hyrje minus Dalje, whatever the period.
  const stock = useFetched(fetchBalanceTotals, NO_FILTERS, { reloadKey });
  const latest = useFetched(fetchLatestEntries, NO_FILTERS, { reloadKey });

  const numbers = [totals, stock];
  const numbersError = numbers.find(source => source.error && !source.stale)?.error;
  const numbersRefreshing = numbers.some(source => source.loaded && source.stale && !source.error);

  const latestError = latest.error && !latest.stale ? latest.error : "";
  const latestLoading = !latestError && (!latest.loaded || Boolean(latest.error));
  const latestRefreshing = !latestLoading && !latestError && latest.stale;
  const rows = latest.data ?? [];

  const picked = quickPeriods().find(p => p.fromDate === period.fromDate && p.toDate === period.toDate);
  const periodText = !period.fromDate
    ? "Të gjitha regjistrimet"
    : `${picked ? `${picked.label}: ` : ""}${formatDate(period.fromDate)} – ${formatDate(period.toDate)}`;

  const side = (key, sign) =>
    shown(totals, t => <Leke value={t[key].shuma} sign={sign} />);
  const sideSub = key =>
    shown(totals, t => `${formatKg(t[key].sasia)} kg · ${entries(t[key].count)}`);
  const difference = shown(totals, t => {
    const diff = roundLeke(t["Shitje/Dalje"].shuma - t["Hyrje/Blerje"].shuma);
    return <Leke value={diff} sign tone={diff < 0 ? "pnNeg" : diff > 0 ? "pnPos" : ""} />;
  });

  return (
    <div className="main main--single">
      <div className="right right--full">
        <div className="rightBody">
          <div className="pnPeriod">
            <PeriodShortcuts fromDate={period.fromDate} toDate={period.toDate} onChange={setPeriod} />
            <span className="pnPeriodText">{periodText}</span>
          </div>

          {numbersError && (
            <div className="pnError" role="alert">
              Shifrat nuk u ngarkuan: {numbersError}
              <button className="dtRetryBtn" onClick={() => numbers.forEach(source => source.error && source.retry())}>
                Provo përsëri
              </button>
            </div>
          )}

          <div className={`pnCards${numbersRefreshing ? " is-refreshing" : ""}`}>
            <Card
              label="Hyrje"
              value={side("Hyrje/Blerje", false)}
              sub={sideSub("Hyrje/Blerje")}
              hint="Blerjet dhe importet. Kg pa regjistrimet Tjetër: ato janë lëvizje parash"
            />
            <Card
              label="Dalje"
              value={side("Shitje/Dalje", true)}
              sub={sideSub("Shitje/Dalje")}
              hint="Shitjet dhe eksportet. Kg pa regjistrimet Tjetër: ato janë lëvizje parash"
            />
            <Card
              label="Diferenca"
              value={difference}
              sub="Dalje − Hyrje"
              hint="Paratë e hyra minus paratë e dala në periudhë, me Tjetër"
            />
            <Card
              label="Në gjendje"
              value={shown(stock, s => <Leke value={s.shuma_mbetur} tone={s.shuma_mbetur < 0 ? "pnNeg" : ""} />)}
              sub={shown(stock, s => `${formatKg(s.sasia_mbetur)} kg · të gjitha regjistrimet`)}
              hint="Hyrje − Dalje e të gjitha regjistrimeve, si Gjendja në Bilanc"
            />
          </div>

          <div className="dtWrap">
            <div className="pnLatestHead">
              <div className="dtFiltersTitle">Regjistrimet e fundit</div>
              <Link to="/regjistrimet" className="pnMore">Shiko të gjitha →</Link>
            </div>

            <RefreshBar active={latestRefreshing} />
            <div className="dtScroll">
              <table className="dtTable pnLatestTable">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Blerësi/Shitësi</th>
                    <th>Produkti</th>
                    <th>Veprimi</th>
                    <th className="num">Sasia</th>
                    <th className="num">Shuma</th>
                  </tr>
                </thead>
                <tbody className={latestRefreshing ? "is-refreshing" : undefined} aria-busy={latestLoading}>
                  {latestLoading && <SkeletonRows rows={5} columns={LATEST_COLUMNS} rowHeight={ROW_HEIGHT} />}

                  {latestError && (
                    <tr>
                      <td colSpan={LATEST_COLUMNS.length} className="dtEmpty dtError">
                        Regjistrimet nuk u ngarkuan: {latestError}
                        <button className="dtRetryBtn" onClick={latest.retry}>Provo përsëri</button>
                      </td>
                    </tr>
                  )}

                  {!latestLoading && !latestError && rows.length === 0 && (
                    <tr>
                      <td colSpan={LATEST_COLUMNS.length} className="dtEmpty">
                        Ende nuk ka regjistrime. Shtoni të parin me "Shto të dhënë".
                      </td>
                    </tr>
                  )}

                  {!latestLoading && !latestError && rows.map(r => (
                    <tr key={r.id}>
                      <td>{formatDate(r.data)}</td>
                      <td title={r.bleresi?.name || ""}>{r.bleresi?.name}</td>
                      <td title={r.produkti?.name || ""}>{r.produkti?.name}</td>
                      <td>{r.veprimi}</td>
                      <td className="num">{isTjeterEntry(r) ? "—" : `${formatKg(r.sasia)} kg`}</td>
                      <td className="num">{(isMoneyIn(r) ? plus(r.shuma_leke) : "") + formatMoney(r.shuma_leke)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
