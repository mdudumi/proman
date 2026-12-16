import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  BALANCE_NOTE,
  PARTY_COLUMNS,
  STATEMENT_COLUMNS,
  fetchParties,
  fetchPartyOptions,
  fetchStatement,
  owesText,
  partyTotals,
  sortParties,
  statementValues
} from "../lib/bleresit";
import { exportPartiesExcel, exportPartiesPdf, exportStatementExcel, exportStatementPdf } from "../lib/bleresitExport";
import { formatDate } from "../lib/dates";
import { formatKg, formatMoney, plus } from "../lib/format";
import { nextSort } from "../lib/sortRows";
import useFetched from "../lib/useFetched";
import useEntriesVersion from "../layout/useEntriesVersion";
import DatePicker from "../components/DatePicker";
import PeriodShortcuts from "../components/PeriodShortcuts";
import SearchSelect from "../components/SearchSelect";
import { RefreshBar, Skeleton, SkeletonRows, Spinner } from "../components/Loading";
import "../components/DitorTable.css";
import "./Dashboard.css";
import "./Produktet.css";
import "./Paneli.css";
import "./Bleresit.css";

// A real row is this tall, and the placeholder rows for the first load match it.
const ROW_HEIGHT = 41;
// The statement shows this many entries a page; its balances run over all of them.
const PAGE_SIZE = 100;
const NO_DATES = { fromDate: "", toDate: "" };

const count = n => n.toLocaleString("en-US");
const tone = value => (value < 0 ? "neg" : value > 0 ? "pos" : "");
// The same colours on a card (Paneli.css)
const cardTone = value => (value < 0 ? "pnNeg" : value > 0 ? "pnPos" : "");

// A value as a cell shows it: kg and lekë with their numbers' format, "—" for nothing, and a "+"
// before a positive balance (`signed`), next to the "-" negative ones already have.
function show(column, value) {
  if (value == null) return "—";
  if (column.format === "date") return formatDate(value);
  if (column.format === "text") return value;
  if (column.format === "kg") return `${formatKg(value)} kg`;
  return (column.signed ? plus(value) : "") + formatMoney(value);
}

const cellClass = (column, value) =>
  [column.format === "text" || column.format === "date" ? "" : "num", column.signed ? tone(value) : ""].filter(Boolean).join(" ") ||
  undefined;

const periodText = dates =>
  `${dates.fromDate ? formatDate(dates.fromDate) : "Fillimi"} – ${dates.toDate ? formatDate(dates.toDate) : "Sot"}`;
const fileDates = dates => `${dates.fromDate || "fillimi"}_${dates.toDate || "sot"}`;

// The rows of a request as useFetched gives them: loading until its first answer, an error, or
// stale (dimmed) while a newer answer loads.
function status(source) {
  const error = source.error && !source.stale ? source.error : "";
  const loading = !error && (!source.loaded || Boolean(source.error));
  return { error, loading, refreshing: !loading && !error && source.stale };
}

function useExport() {
  // Which export is being prepared, "excel" or "pdf", or "" when none is.
  const [exporting, setExporting] = useState("");
  async function run(kind, work) {
    setExporting(kind);
    try {
      await work();
    } catch (err) {
      console.error(err);
      alert(`Eksporti nuk u krye: ${err.message || err}`);
    } finally {
      setExporting("");
    }
  }
  return [exporting, run];
}

function ExportButtons({ exporting, disabled, onExport }) {
  return (
    <div className="dtExportActions">
      {[["excel", "Eksporto Excel"], ["pdf", "Eksporto PDF"]].map(([kind, label]) => (
        <button className="dtExportBtn" key={kind} onClick={() => onExport(kind)} disabled={disabled || Boolean(exporting)}>
          {exporting === kind ? <><Spinner />Duke përgatitur…</> : label}
        </button>
      ))}
    </div>
  );
}

function LoadError({ colSpan, error, retry }) {
  return (
    <tr>
      <td colSpan={colSpan} className="dtEmpty dtError">
        Të dhënat nuk u ngarkuan: {error}
        <button className="dtRetryBtn" onClick={retry}>
          Provo përsëri
        </button>
      </td>
    </tr>
  );
}

// The Totali row goes under the column names, not at the bottom: it's what the owner looks for
// first. It sticks just below the header row while the rows scroll, so this keeps that row's
// height in --bl-head-h on the table (Bleresit.css). Give the ref to the header row.
function useHeadHeight() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const row = ref.current;
    const table = row?.closest("table");
    if (!table) return undefined;
    const update = () => table.style.setProperty("--bl-head-h", `${row.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => observer.disconnect();
  }, []);
  return ref;
}

/** The Totali row, the second row of the header; grey while new totals are on their way. */
const TotalsRow = ({ stale, children }) => <tr className={`dtTotals blTotals${stale ? " is-stale" : ""}`}>{children}</tr>;

/** Every party with its period and balance, sortable; clicking one opens its statement. */
function PartyList({ dates, reloadKey, onOpen }) {
  const [sort, setSort] = useState({ key: null, dir: "asc" });
  const [exporting, runExport] = useExport();
  const headRef = useHeadHeight();
  const parties = useFetched(fetchParties, dates, { reloadKey });
  const { error, loading, refreshing } = status(parties);

  const rows = useMemo(() => sortParties(parties.data ?? [], sort), [parties.data, sort]);
  const totals = useMemo(() => partyTotals(rows), [rows]);

  function onExport(kind) {
    const meta = { period: periodText(dates), fileBase: `bleresit-shitesit_${fileDates(dates)}` };
    runExport(kind, () => (kind === "excel" ? exportPartiesExcel(rows, totals, meta) : exportPartiesPdf(rows, totals, meta)));
  }

  return (
    <>
      <div className="dtPager">
        <div className="dtPagerInfo blSummary">
          {loading ? (
            <Skeleton width={260} height={14} />
          ) : (
            <>
              <span><strong>{count(rows.length)}</strong> blerës/shitës</span>
              <span title="Shuma e gjendjeve negative: sa ju detyrohen blerësit/shitësit">
                Për të marrë: <strong className="pnNeg">{formatMoney(totals.perTeMarre)} lekë</strong>
              </span>
              <span title="Shuma e gjendjeve pozitive: sa u detyroheni blerësve/shitësve">
                Për të paguar: <strong className="pnPos">{formatMoney(totals.perTePaguar)} lekë</strong>
              </span>
            </>
          )}
        </div>
        <ExportButtons exporting={exporting} disabled={loading || refreshing || Boolean(error) || !rows.length} onExport={onExport} />
      </div>

      <RefreshBar active={refreshing} />
      <div className="dtScroll">
        <table className="dtTable blTable">
          <thead>
            <tr ref={headRef}>
              {PARTY_COLUMNS.map(column => (
                <th
                  key={column.key}
                  className={column.format === "text" ? undefined : "num"}
                  title={column.hint}
                  aria-sort={sort.key === column.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                >
                  <button className="pdSort" onClick={() => setSort(prev => nextSort(prev, column.key))}>
                    {column.label}
                    <span className="pdArrow" aria-hidden="true">
                      {sort.key === column.key ? (sort.dir === "asc" ? "▲" : "▼") : ""}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
            {!loading && !error && rows.length > 0 && (
              <TotalsRow stale={refreshing}>
                {PARTY_COLUMNS.map(column => (
                  <td key={column.key} className={cellClass(column, totals[column.key])}>
                    {column.key === "bleresi" ? `Totali (${count(totals.count)} blerës/shitës)` : show(column, totals[column.key])}
                  </td>
                ))}
              </TotalsRow>
            )}
          </thead>

          <tbody className={refreshing ? "is-refreshing" : undefined} aria-busy={loading}>
            {loading && (
              <SkeletonRows rows={8} columns={PARTY_COLUMNS.map(c => (c.format === "text" ? "text" : "num"))} rowHeight={ROW_HEIGHT} />
            )}
            {error && <LoadError colSpan={PARTY_COLUMNS.length} error={error} retry={parties.retry} />}
            {!loading && !error && rows.length === 0 && (
              <tr>
                <td colSpan={PARTY_COLUMNS.length} className="dtEmpty">
                  Nuk u gjet asnjë blerës/shitës me regjistrime në këtë periudhë
                </td>
              </tr>
            )}
            {!loading && !error && rows.map(row => (
              <tr key={row.bleresiId} className="blRow" onClick={() => onOpen(row.bleresiId)}>
                {PARTY_COLUMNS.map(column =>
                  column.key === "bleresi" ? (
                    <td key={column.key} title={row.bleresi}>
                      <button
                        className="blName"
                        onClick={event => {
                          event.stopPropagation();
                          onOpen(row.bleresiId);
                        }}
                        title="Hap kartelën"
                      >
                        {row.bleresi}
                      </button>
                      {!row.aktiv && <span className="blInactive"> (joaktiv)</span>}
                    </td>
                  ) : (
                    <td key={column.key} className={cellClass(column, row[column.key])}>
                      {column.key === "fillestare" && !dates.fromDate ? "—" : show(column, row[column.key])}
                    </td>
                  )
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Card({ label, value, sub, valueTone = "" }) {
  return (
    <div className="pnCard">
      <div className="pnCardLabel">{label}</div>
      <div className={`pnCardValue ${valueTone}`}>{value}</div>
      {sub && <div className="pnCardSub">{sub}</div>}
    </div>
  );
}

const Leke = ({ value, sign = false }) => (
  <>
    {(sign ? plus(value) : "") + formatMoney(value)}
    <span className="pnUnit"> lekë</span>
  </>
);

/**
 * One party's statement: four figures, then its entries with the balance after each.
 * `partyName` is "" while the names load; a party that isn't in the list takes its entries' name.
 */
function Statement({ party, partyName, namesLoading, dates, reloadKey, onBack }) {
  const params = { ...dates, bleresi_id: party };
  const [exporting, runExport] = useExport();
  // The page goes back to the first whenever the party or the dates change.
  const [paging, setPaging] = useState({ key: "", page: 1 });
  const pageKey = JSON.stringify(params);
  const page = paging.key === pageKey ? paging.page : 1;
  const setPage = next => setPaging({ key: pageKey, page: next });

  const headRef = useHeadHeight();
  const source = useFetched(fetchStatement, params, { reloadKey });
  const { error, loading, refreshing } = status(source);
  const data = source.data;
  const totals = data?.totals;
  const lines = data?.lines ?? [];
  const pages = Math.max(1, Math.ceil(lines.length / PAGE_SIZE));
  const shownLines = lines.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const ready = !loading && !error && totals;
  const name = partyName || lines[0]?.entry.bleresi?.name || (namesLoading || loading ? "" : "Blerës/shitës");

  function onExport(kind) {
    const meta = {
      party: name,
      period: periodText(dates),
      fromDate: dates.fromDate,
      fileBase: `kartela_${name.replace(/[^\p{L}\p{N}]+/gu, "-")}_${fileDates(dates)}`
    };
    runExport(kind, () => (kind === "excel" ? exportStatementExcel(data, meta) : exportStatementPdf(data, meta)));
  }

  const figure = render => (ready ? render(totals) : error ? "—" : <Skeleton width="70%" height="0.9em" />);
  const balanceColumn = STATEMENT_COLUMNS[STATEMENT_COLUMNS.length - 1];
  const labelSpan = STATEMENT_COLUMNS.length - 3;

  return (
    <>
      <div className="blHead">
        <button className="dtResetBtn blBack" onClick={onBack}>
          ← Të gjithë blerësit/shitësit
        </button>
        <h2 className="blTitle">{name || <Skeleton width={180} height={18} />}</h2>
        <span className="pnPeriodText">{periodText(dates)}</span>
      </div>

      <div className={`pnCards${refreshing ? " is-refreshing" : ""}`}>
        <Card
          label="Gjendja fillestare"
          value={figure(t => <Leke value={t.opening} sign />)}
          valueTone={ready ? cardTone(totals.opening) : ""}
          sub={dates.fromDate ? `Para ${formatDate(dates.fromDate)}` : "Pa datë Nga: nga fillimi"}
        />
        <Card label="Hyrje" value={figure(t => <Leke value={t.hyrje} />)} sub={figure(t => `${formatKg(t.hyrjeKg)} kg mallra të blera`)} />
        <Card label="Dalje" value={figure(t => <Leke value={t.dalje} />)} sub={figure(t => `${formatKg(t.daljeKg)} kg mallra të shitura`)} />
        <Card
          label="Gjendja përfundimtare"
          value={figure(t => <Leke value={t.closing} sign />)}
          valueTone={ready ? cardTone(totals.closing) : ""}
          sub={figure(t => owesText(t.closing))}
        />
      </div>

      <div className="dtPager">
        <div className="dtPagerInfo">
          {loading ? (
            <Skeleton width={210} height={14} />
          ) : (
            <span>
              <strong>{count(lines.length)}</strong> {lines.length === 1 ? "regjistrim" : "regjistrime"}
            </span>
          )}
        </div>
        <ExportButtons exporting={exporting} disabled={!ready || refreshing} onExport={onExport} />
        <div className="dtPagerActions">
          <button className="dtPagerBtn" onClick={() => setPage(1)} disabled={page === 1} aria-label="Faqja e parë">«</button>
          <button className="dtPagerBtn" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1} aria-label="Faqja e mëparshme">‹</button>
          <span className="dtPagerText">Faqja {page} / {pages}</span>
          <button className="dtPagerBtn" onClick={() => setPage(Math.min(pages, page + 1))} disabled={page >= pages} aria-label="Faqja tjetër">›</button>
          <button className="dtPagerBtn" onClick={() => setPage(pages)} disabled={page >= pages} aria-label="Faqja e fundit">»</button>
        </div>
      </div>

      <RefreshBar active={refreshing} />
      <div className="dtScroll">
        <table className="dtTable blTable">
          <thead>
            <tr ref={headRef}>
              {STATEMENT_COLUMNS.map(column => (
                <th key={column.key} className={column.format === "text" || column.format === "date" ? undefined : "num"} title={column.key === "gjendja" ? BALANCE_NOTE : undefined}>
                  {column.label}
                </th>
              ))}
            </tr>
            {ready && lines.length > 0 && (
              <TotalsRow stale={refreshing}>
                <td colSpan={labelSpan}>Totali ({count(totals.count)} {totals.count === 1 ? "regjistrim" : "regjistrime"})</td>
                <td className="num">{formatMoney(totals.hyrje)}</td>
                <td className="num">{formatMoney(totals.dalje)}</td>
                <td className={cellClass(balanceColumn, totals.closing)}>{show(balanceColumn, totals.closing)}</td>
              </TotalsRow>
            )}
          </thead>
          <tbody className={refreshing ? "is-refreshing" : undefined} aria-busy={loading}>
            {loading && (
              <SkeletonRows rows={8} columns={STATEMENT_COLUMNS.map(c => (c.format === "text" ? "text" : c.format === "date" ? "date" : "num"))} rowHeight={ROW_HEIGHT} />
            )}
            {error && <LoadError colSpan={STATEMENT_COLUMNS.length} error={error} retry={source.retry} />}
            {ready && dates.fromDate && page === 1 && (
              <tr className="blOpening">
                <td colSpan={STATEMENT_COLUMNS.length - 1}>Gjendja fillestare (para {formatDate(dates.fromDate)})</td>
                <td className={cellClass(balanceColumn, totals.opening)}>{show(balanceColumn, totals.opening)}</td>
              </tr>
            )}
            {ready && lines.length === 0 && (
              <tr>
                <td colSpan={STATEMENT_COLUMNS.length} className="dtEmpty">
                  Nuk ka regjistrime në këtë periudhë
                </td>
              </tr>
            )}
            {ready && shownLines.map(line => {
              const values = statementValues(line);
              return (
                <tr key={line.entry.id}>
                  {STATEMENT_COLUMNS.map(column => (
                    <td key={column.key} className={cellClass(column, values[column.key])} title={column.format === "text" ? values[column.key] : undefined}>
                      {show(column, values[column.key])}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/**
 * Blerësit/Shitësit: the balance with every buyer and seller (Hyrje - Dalje, minus: they owe the
 * owner), and each one's statement. The party picked is in the address (?bleresi=<id>), so the
 * browser's Back goes from a statement to the list; the dates stay when switching between them.
 */
export default function Bleresit() {
  const [searchParams, setSearchParams] = useSearchParams();
  const party = searchParams.get("bleresi") || "";
  const [dates, setDates] = useState(NO_DATES);
  const [options, setOptions] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const reloadKey = useEntriesVersion();

  useEffect(() => {
    fetchPartyOptions()
      .then(setOptions)
      .catch(err => console.error(err))
      .finally(() => setOptionsLoading(false));
  }, []);

  const openParty = id => setSearchParams(id ? { bleresi: id } : {});
  const partyName = options.find(option => String(option.id) === String(party))?.name ?? "";

  return (
    <div className="main main--single">
      <div className="right right--full">
        <div className="rightBody">
          <div className="dtWrap">
            <div className="dtFilters">
              <div className="dtFiltersTitle">Filtra</div>
              <PeriodShortcuts fromDate={dates.fromDate} toDate={dates.toDate} onChange={setDates} />
              <div className="dtFiltersGrid blFilters">
                <div>
                  <label>Nga</label>
                  <DatePicker value={dates.fromDate} onChange={value => setDates(prev => ({ ...prev, fromDate: value }))} clearable />
                </div>
                <div>
                  <label>Në</label>
                  <DatePicker value={dates.toDate} onChange={value => setDates(prev => ({ ...prev, toDate: value }))} clearable />
                </div>
                <div>
                  <label>Blerësi/Shitësi</label>
                  <SearchSelect value={party} onChange={openParty} options={options} placeholder="Të gjithë" loading={optionsLoading} />
                </div>
                <div className="dtResetBox">
                  <button
                    className="dtResetBtn"
                    onClick={() => {
                      setDates(NO_DATES);
                      openParty("");
                    }}
                  >
                    Pastro filtrat
                  </button>
                </div>
              </div>
              <p className="blNote">{BALANCE_NOTE}</p>
            </div>

            {party ? (
              <Statement party={party} partyName={partyName} namesLoading={optionsLoading} dates={dates} reloadKey={reloadKey} onBack={() => openParty("")} />
            ) : (
              <PartyList dates={dates} reloadKey={reloadKey} onOpen={openParty} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
