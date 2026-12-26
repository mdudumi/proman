import { useMemo, useState } from "react";
import {
  BALANCE_COLUMNS,
  BALANCE_NOTE,
  CURRENCIES,
  DATES_NOTE,
  DEFAULT_ROLE,
  KINDS,
  NOTE_COLUMNS,
  NOTE_LABEL_SPAN,
  NO_FILTERS,
  balanceTotalValues,
  balanceValues,
  balancesTitle,
  currencyLabel,
  currencyTotals,
  currencyUnit,
  deleteNote,
  fetchNotes,
  filterNotes,
  groupByName,
  names,
  noteTotalValues,
  noteValues,
  notesWord,
  owesText,
  partyLabel,
  suppliersWord,
  supplierBalances,
  typedRole,
  withParty
} from "../lib/perTeDhene";
import { exportNotesExcel, exportNotesPdf } from "../lib/perTeDheneExport";
import { formatDate, todayIso } from "../lib/dates";
import { formatMoney, plus } from "../lib/format";
import stickyRows from "../lib/stickyRows";
import useExport from "../lib/useExport";
import useFetched, { fetchStatus } from "../lib/useFetched";
import ClearableSelect from "../components/ClearableSelect";
import DatePicker from "../components/DatePicker";
import ExportButtons from "../components/ExportButtons";
import PeriodShortcuts from "../components/PeriodShortcuts";
import PerTeDheneForm from "../components/PerTeDheneForm";
import SearchSelect from "../components/SearchSelect";
import { RefreshBar, Skeleton, SkeletonRows, Spinner } from "../components/Loading";
import "../components/DitorTable.css";
import "../components/DitorForm.css";
import "./Dashboard.css";
import "./Paneli.css";
import "./Bleresit.css";
import "./PerTeDhene.css";

// A real row is this tall, and the placeholder rows for the first load match it.
const ROW_HEIGHT = 41;

const tone = value => (value < 0 ? "neg" : value > 0 ? "pos" : "");
// The same colours on a card (Paneli.css)
const cardTone = value => (value < 0 ? "pnNeg" : value > 0 ? "pnPos" : "");
const signed = value => plus(value) + formatMoney(value);

// A value as a cell shows it: "—" for nothing, dates as dd.mm.yyyy, amounts with their format.
function show(column, value) {
  if (value == null) return "—";
  if (column.format === "date") return formatDate(value);
  if (column.format === "text") return value;
  return column.format === "signed" ? signed(value) : formatMoney(value);
}

const isNumber = column => column.format === "money" || column.format === "signed";
const cellClass = (column, value) =>
  [isNumber(column) ? "num" : "", column.format === "signed" ? tone(value) : "", column.key === "pershkrimi" ? "ptdText" : ""]
    .filter(Boolean)
    .join(" ") || undefined;

const nameOf = (options, id) => options.find(option => option.id === id)?.name ?? id;

function LoadError({ colSpan, error, retry }) {
  return (
    <tr>
      <td colSpan={colSpan} className="dtEmpty dtError">
        Shënimet nuk u ngarkuan: {error}
        <button className="dtRetryBtn" onClick={retry}>
          Provo përsëri
        </button>
      </td>
    </tr>
  );
}

function EmptyRow({ colSpan, anyNotes }) {
  return (
    <tr>
      <td colSpan={colSpan} className="dtEmpty">
        {anyNotes ? "Asnjë shënim me këto filtra" : "Ende nuk ka shënime. Shtoni të parin me “Shto detyrim” ose “Shto pagesë”."}
      </td>
    </tr>
  );
}

function Card({ total }) {
  return (
    <div className="pnCard">
      <div className="pnCardLabel">Mbetet · {currencyLabel(total.monedha)}</div>
      <div className={`pnCardValue ${cardTone(total.mbetet)}`}>
        {signed(total.mbetet)}
        <span className="pnUnit"> {currencyUnit(total.monedha)}</span>
      </div>
      <div className="pnCardSub">{owesText(total.mbetet)}</div>
      <div className="pnCardSub">
        Detyrime {formatMoney(total.detyrime)} · Pagesa {formatMoney(total.pagesa)} · {suppliersWord(total.suppliers, total.party)}
      </div>
    </div>
  );
}

/**
 * Lekët që kam për të dhënë: the owner's notebook of what they owe suppliers and what they've
 * paid them, apart from everything else in proman (src/lib/perTeDhene.js). Only the owner opens
 * it (OwnerOnly). Each supplier's balance is Pagesa - Detyrime: minus is still to give.
 */
export default function PerTeDhene() {
  const [version, setVersion] = useState(0);
  const [filters, setFilters] = useState(NO_FILTERS);
  // The open form: { kind } for a new note, { note } to change one, or null.
  const [editing, setEditing] = useState(null);
  const [deletingId, setDeletingId] = useState("");
  const [exporting, runExport] = useExport();

  const source = useFetched(fetchNotes, null, { reloadKey: version });
  const { error, loading, refreshing } = fetchStatus(source);
  const ready = !loading && !error;

  const notes = useMemo(() => source.data ?? [], [source.data]);
  const suppliers = useMemo(() => names(notes, "furnitori"), [notes]);
  const trips = useMemo(() => names(notes, "udhetimi"), [notes]);
  // The balances count every note the other filters keep, whatever the dates.
  const balanceNotes = useMemo(() => filterNotes(notes, filters, { withDates: false }), [notes, filters]);
  const shownNotes = useMemo(() => groupByName(filterNotes(notes, filters)), [notes, filters]);
  const balances = useMemo(() => supplierBalances(balanceNotes), [balanceNotes]);
  const balanceTotals = useMemo(() => currencyTotals(balanceNotes), [balanceNotes]);
  const noteTotals = useMemo(() => currencyTotals(shownNotes), [shownNotes]);

  // The names' column is called what the names in the table are: Furnitori, Individ, ...
  const balanceParty = partyLabel(balanceNotes);
  const balanceColumns = withParty(BALANCE_COLUMNS, balanceParty);
  const noteColumns = withParty(NOTE_COLUMNS, partyLabel(shownNotes));

  const setFilter = (field, value) => setFilters(prev => ({ ...prev, [field]: value }));
  const reload = () => setVersion(n => n + 1);

  async function remove(note) {
    const what = `${KINDS[note.lloji]} ${formatMoney(note.shuma)} ${currencyUnit(note.monedha)}, ${note.furnitori}, ${formatDate(note.data)}`;
    if (!window.confirm(`Ta fshij këtë shënim (${what})? Ky veprim nuk kthehet mbrapsht.`)) return;
    setDeletingId(note.id);
    try {
      await deleteNote(note.id);
      reload();
    } catch (err) {
      alert(`Shënimi nuk u fshi. Kontrolloni lidhjen me internetin dhe provoni përsëri.\n${err.message || err}`);
    } finally {
      setDeletingId("");
    }
  }

  function onExport(kind) {
    const dated = filters.fromDate || filters.toDate;
    const meta = {
      filters:
        [
          filters.furnitori && `${typedRole(notes, filters.furnitori) || DEFAULT_ROLE}: ${nameOf(suppliers, filters.furnitori)}`,
          filters.udhetimi && `Udhëtimi / Marrëveshja: ${nameOf(trips, filters.udhetimi)}`,
          filters.monedha && `Monedha: ${currencyLabel(filters.monedha)}`,
          dated &&
            `Shënimet nga ${filters.fromDate ? formatDate(filters.fromDate) : "fillimi"} deri ${filters.toDate ? formatDate(filters.toDate) : "sot"}`
        ]
          .filter(Boolean)
          .join("   |   ") || "Të gjitha shënimet, pa filtra",
      fileBase: `leket-per-te-dhene_${todayIso()}`
    };
    const view = {
      balancesTitle: balancesTitle(balanceParty),
      balanceColumns,
      balances,
      balanceTotals,
      noteColumns,
      notes: shownNotes,
      noteTotals
    };
    runExport(kind, () => (kind === "excel" ? exportNotesExcel(view, meta) : exportNotesPdf(view, meta)));
  }

  const anyNotes = notes.length > 0;

  return (
    <div className="main main--single">
      <div className="right right--full">
        <div className="rightBody">
          <div className="dtWrap">
            <div className="ptdTop">
              <p className="ptdIntro">
                Shënimet tuaja për furnitorët: sa u detyroheni dhe sa u keni paguar. Nuk lidhen me Bilancin ose me
                regjistrimet e tjera, dhe i shihni vetëm ju.
              </p>
              <div className="ptdAdd">
                <button className="btnPrimary ptdAddBtn" onClick={() => setEditing({ kind: "detyrim" })}>
                  + Shto detyrim
                </button>
                <button className="btnSecondary ptdAddBtn" onClick={() => setEditing({ kind: "pagese" })}>
                  + Shto pagesë
                </button>
              </div>
            </div>

            <div className="dtFilters">
              <div className="dtFiltersTitle">Filtra</div>
              <PeriodShortcuts
                fromDate={filters.fromDate}
                toDate={filters.toDate}
                onChange={dates => setFilters(prev => ({ ...prev, ...dates }))}
              />
              <div className="dtFiltersGrid ptdFilters">
                <div>
                  <label>{partyLabel(notes)}</label>
                  <SearchSelect value={filters.furnitori} onChange={value => setFilter("furnitori", value)} options={suppliers} placeholder="Të gjithë" loading={loading} />
                </div>
                <div>
                  <label>Udhëtimi / Marrëveshja</label>
                  <SearchSelect value={filters.udhetimi} onChange={value => setFilter("udhetimi", value)} options={trips} placeholder="Të gjitha" loading={loading} />
                </div>
                <div>
                  <label>Monedha</label>
                  <ClearableSelect value={filters.monedha} onChange={value => setFilter("monedha", value)}>
                    <option value="">Të gjitha</option>
                    {CURRENCIES.map(currency => (
                      <option key={currency.code} value={currency.code}>
                        {currency.label}
                      </option>
                    ))}
                  </ClearableSelect>
                </div>
                <div>
                  <label>Nga</label>
                  <DatePicker value={filters.fromDate} onChange={value => setFilter("fromDate", value)} clearable />
                </div>
                <div>
                  <label>Në</label>
                  <DatePicker value={filters.toDate} onChange={value => setFilter("toDate", value)} clearable />
                </div>
                <div className="dtResetBox">
                  <button className="dtResetBtn" onClick={() => setFilters(NO_FILTERS)}>
                    Pastro filtrat
                  </button>
                </div>
              </div>
              <p className="blNote">
                {BALANCE_NOTE} {DATES_NOTE}
              </p>
            </div>

            {loading && (
              <div className="pnCards ptdCards">
                <div className="pnCard">
                  <Skeleton width="50%" height={13} />
                  <div className="pnCardValue"><Skeleton width="70%" height="0.9em" /></div>
                </div>
              </div>
            )}
            {ready && balanceTotals.length > 0 && (
              <div className={`pnCards ptdCards${refreshing ? " is-refreshing" : ""}`}>
                {balanceTotals.map(total => (
                  <Card key={total.monedha} total={total} />
                ))}
              </div>
            )}

            <div className="dtPager">
              <div className="dtPagerInfo blSummary">
                {loading ? (
                  <Skeleton width={220} height={14} />
                ) : (
                  <>
                    <span><strong>{suppliersWord(new Set(balances.map(row => row.key)).size, balanceParty)}</strong></span>
                    <span><strong>{notesWord(shownNotes.length)}</strong> në listë</span>
                  </>
                )}
              </div>
              <ExportButtons exporting={exporting} disabled={!ready || refreshing || !balanceNotes.length} onExport={onExport} />
            </div>

            <RefreshBar active={refreshing} />

            <h2 className="ptdHeading">{balancesTitle(balanceParty)}</h2>
            <div className="dtScroll ptdScroll ptdScroll--short">
              <table className="dtTable ptdTable" ref={stickyRows}>
                <thead>
                  <tr>
                    {balanceColumns.map(column => (
                      <th key={column.key} className={isNumber(column) ? "num" : undefined} title={column.hint}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>

                {ready && balanceTotals.length > 0 && (
                  <tbody data-sticky className={`dtTotals${refreshing ? " is-stale" : ""}`}>
                    {balanceTotals.map(total => {
                      const values = balanceTotalValues(total);
                      return (
                        <tr key={total.monedha}>
                          {balanceColumns.map((column, i) => (
                            <td key={column.key} className={cellClass(column, values[column.key])} data-label={i ? column.label : undefined}>
                              {show(column, values[column.key])}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                )}

                <tbody className={refreshing ? "is-refreshing" : undefined} aria-busy={loading}>
                  {loading && <SkeletonRows rows={4} columns={balanceColumns.map(c => (isNumber(c) ? "num" : "text"))} rowHeight={ROW_HEIGHT} />}
                  {error && <LoadError colSpan={BALANCE_COLUMNS.length} error={error} retry={source.retry} />}
                  {ready && balances.length === 0 && <EmptyRow colSpan={BALANCE_COLUMNS.length} anyNotes={anyNotes} />}
                  {ready &&
                    balances.map(row => {
                      const values = balanceValues(row);
                      const chosen = filters.furnitori === row.key;
                      return (
                        <tr
                          key={row.id}
                          className={`ptdRow${chosen ? " is-selected" : ""}`}
                          onClick={() => setFilter("furnitori", chosen ? "" : row.key)}
                        >
                          {balanceColumns.map(column =>
                            column.key === "furnitori" ? (
                              <td key={column.key} title={row.furnitori}>
                                <button
                                  className="blName"
                                  onClick={event => {
                                    event.stopPropagation();
                                    setFilter("furnitori", chosen ? "" : row.key);
                                  }}
                                  title={chosen ? "Shfaq të gjithë" : "Shfaq vetëm shënimet e këtij emri"}
                                >
                                  {row.furnitori}
                                </button>
                              </td>
                            ) : (
                              <td key={column.key} className={cellClass(column, values[column.key])} data-label={column.label}>
                                {show(column, values[column.key])}
                              </td>
                            )
                          )}
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            <h2 className="ptdHeading">Shënimet</h2>
            <div className="dtScroll ptdScroll">
              <table className="dtTable ptdTable ptdTable--notes" ref={stickyRows}>
                <thead>
                  <tr>
                    {noteColumns.map(column => (
                      <th key={column.key} className={isNumber(column) ? "num" : undefined}>
                        {column.label}
                      </th>
                    ))}
                    <th aria-label="Veprime" />
                  </tr>
                </thead>

                {ready && noteTotals.length > 0 && (
                  <tbody data-sticky className={`dtTotals${refreshing ? " is-stale" : ""}`}>
                    {noteTotals.map(total => {
                      const values = noteTotalValues(total);
                      return (
                        <tr key={total.monedha}>
                          <td colSpan={NOTE_LABEL_SPAN}>{values.label}</td>
                          {NOTE_COLUMNS.slice(NOTE_LABEL_SPAN).map(column => (
                            <td key={column.key} className={cellClass(column, values[column.key])} data-label={column.label}>
                              {show(column, values[column.key])}
                            </td>
                          ))}
                          <td className="ptdNoCell" />
                        </tr>
                      );
                    })}
                  </tbody>
                )}

                <tbody className={refreshing ? "is-refreshing" : undefined} aria-busy={loading}>
                  {loading && (
                    <SkeletonRows
                      rows={6}
                      columns={[...NOTE_COLUMNS.map(c => (isNumber(c) ? "num" : c.format === "date" ? "date" : "text")), "num"]}
                      rowHeight={ROW_HEIGHT}
                    />
                  )}
                  {error && <LoadError colSpan={NOTE_COLUMNS.length + 1} error={error} retry={source.retry} />}
                  {ready && shownNotes.length === 0 && <EmptyRow colSpan={NOTE_COLUMNS.length + 1} anyNotes={anyNotes} />}
                  {ready &&
                    shownNotes.map(note => {
                      const values = noteValues(note);
                      return (
                        <tr key={note.id}>
                          {noteColumns.map(column => (
                            <td
                              key={column.key}
                              className={cellClass(column, values[column.key])}
                              data-label={column.label}
                              title={column.format === "text" && values[column.key] ? values[column.key] : undefined}
                            >
                              {show(column, values[column.key])}
                            </td>
                          ))}
                          <td className="actions">
                            <button onClick={() => setEditing({ note })} disabled={deletingId === note.id} title="Ndrysho" aria-label="Ndrysho">
                              ✏️
                            </button>
                            <button onClick={() => remove(note)} disabled={deletingId === note.id} title="Fshi" aria-label="Fshi">
                              {deletingId === note.id ? <Spinner size={12} /> : "🗑"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {editing && (
        <PerTeDheneForm
          note={editing.note}
          kind={editing.kind}
          notes={notes}
          suppliers={suppliers}
          trips={trips}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}
