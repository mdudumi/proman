import { useEffect, useLayoutEffect, useMemo, useState, useCallback, useRef } from "react";
import { supabase } from "../lib/supabaseClient";
import {
  byEntryOrder,
  entriesQuery,
  fetchAllEntries,
  fetchFilterOptions,
  isMoneyIn,
  isTjeterEntry,
  selectionFilters,
  VEPRIMI_OPTIONS,
  withFilter,
  withinYear
} from "../lib/ditorEntries";
import { PDF_ROW_LIMIT, exportEntriesExcel, exportEntriesPdf } from "../lib/entriesExport";
import { formatMoney, plus, withKg } from "../lib/format";
import Modal from "./Modal";
import DitorForm from "./DitorForm";
import SearchSelect from "./SearchSelect";
import DatePicker from "./DatePicker";
import ClearableSelect from "./ClearableSelect";
import PeriodShortcuts from "./PeriodShortcuts";
import DitorTotals from "./DitorTotals";
import stickyRows from "../lib/stickyRows";
import { RefreshBar, Skeleton, SkeletonRows, Spinner } from "./Loading";
import "./DitorTable.css";

const PAGE_SIZE = 100;

// The placeholder for the first load: the checkbox, Data … Shuma, then the edit and delete
// buttons' column. A real row is 51px high, because of those buttons.
const SKELETON_COLUMNS = ["", "date", "text", "text", "text", "text", "text", "num", "num", "num", ""];
const ROW_HEIGHT = 51;

// Selected entries are deleted this many at a time, so the list of ids fits in the request.
const DELETE_BATCH = 100;

// Tjetër entries are money movements: their quantity of 1 isn't kilograms, so they have no kg and no unit cost.
const TJETER_HINT = "Tjetër: lëvizje parash, pa sasi në kg dhe pa kosto për njësi";

// With `year` ("2025"), the table holds only that year's entries: Nga/Në can narrow it down, never
// widen it. Changing the year starts again from page 1, with no rows selected and no dates, but
// keeps the other filters, so the same filter can be followed from year to year.
// `onFiltersChange` hears every change of the filters, for a page that shows more of the same entries.
export default function DitorTable({ refreshKey = 0, year, onFiltersChange }) {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  // False until the first answer arrives: until then there's nothing to show, so placeholders stand in.
  const [hasLoaded, setHasLoaded] = useState(false);
  // Numbers each request, so a slow answer to an older one can't replace a newer one's rows.
  const lastRequest = useRef(0);
  const [editRow, setEditRow] = useState(null);
  // The entry being copied: the add form opens with its party, product, Monedha and Veprimi.
  const [copyRow, setCopyRow] = useState(null);
  const [page, setPage] = useState(1);
  const [totalRows, setTotalRows] = useState(0);
  const [exporting, setExporting] = useState("");
  const [pdfPrompt, setPdfPrompt] = useState(false);
  // Counts edits and deletes, so the totals rows reload after each one.
  const [changes, setChanges] = useState(0);
  // The selected rows, by id: their totals show under the table, and they can be exported or
  // deleted together. Kept across pages, cleared with the filters.
  const [selected, setSelected] = useState({});
  // The entry just edited: if it no longer shows on this page, it's no longer selected either.
  const editedId = useRef(null);
  // The row just clicked, and the box the rows scroll in, to keep that row out from under the totals.
  const toggledId = useRef(null);
  const scrollRef = useRef(null);

  const [filters, setFilters] = useState({
    fromDate: "",
    toDate: "",
    kategoria_id: "",
    produkti_id: "",
    monedha_id: "",
    bleresi_id: "",
    veprimi: ""
  });

  const [kategorite, setKategorite] = useState([]);
  const [produkte, setProdukte] = useState([]);
  const [monedha, setMonedha] = useState([]);
  const [bleresit, setBleresit] = useState([]);
  // The filter dropdowns show placeholders until their options arrive.
  const [lookupsLoading, setLookupsLoading] = useState(true);
  // The entry being deleted, so its delete button shows that it's working.
  const [deletingId, setDeletingId] = useState(null);
  // Deleting the selected rows: whether the confirmation is open, whether it's running, and what went wrong.
  const [deletePrompt, setDeletePrompt] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const selectAllRef = useRef(null);

  useEffect(() => {
    fetchFilterOptions()
      .then(options => {
        setKategorite(options.kategorite);
        setMonedha(options.monedha);
        setBleresit(options.bleresit);
        setProdukte(options.produkte);
      })
      .catch(err => console.error(err))
      .finally(() => setLookupsLoading(false));
  }, []);

  // The year this table last showed. When the `year` prop changes, the page, the selection and the
  // dates go with it, before the next render queries anything for the old ones.
  const [shownYear, setShownYear] = useState(year);
  if (year !== shownYear) {
    setShownYear(year);
    setPage(1);
    setSelected({});
    setFilters(prev => ({ ...prev, fromDate: "", toDate: "" }));
  }

  // What the entries, the totals and the exports go by: the filters, kept inside the year if one is given.
  const queryFilters = useMemo(() => (year ? withinYear(filters, year) : filters), [filters, year]);

  useEffect(() => {
    onFiltersChange?.(filters);
  }, [filters, onFiltersChange]);

  const kategoriaProdukte = filters.kategoria_id
    ? produkte.filter(p => String(p.kategoria_id) === String(filters.kategoria_id))
    : produkte;

  const load = useCallback(async () => {
    const request = ++lastRequest.current;
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    setLoading(true);
    // Newest first, so the first page holds the latest entries; the exports stay in date order.
    const { data, error, count } = await entriesQuery(queryFilters, { count: "exact" }, { newestFirst: true }).range(from, to);
    if (request !== lastRequest.current) return;

    setLoading(false);
    setHasLoaded(true);

    if (error) {
      console.error(error);
      setError(error.message);
      return;
    }

    setError("");
    setRows(data || []);
    setTotalRows(count || 0);
    const edited = editedId.current;
    editedId.current = null;
    setSelected(prev => syncSelected(prev, data || [], edited));
  }, [queryFilters, page]);

  // refreshKey changes after an entry is added, so the new entry shows up.
  useEffect(() => {
    load();
  }, [load, refreshKey]);

  async function remove(id) {
    if (!window.confirm("Ta fshij këtë regjistrim? Ky veprim nuk kthehet mbrapsht.")) return;

    setDeletingId(id);
    const { error } = await supabase.from("ditor").delete().eq("id", id);
    setDeletingId(null);
    if (error) {
      alert(error.message);
      return;
    }

    setSelected(prev => withoutRow(prev, id));
    afterDelete(1);
  }

  function askDeleteSelected() {
    setDeleteError("");
    setDeletePrompt(true);
  }

  // Deletes every selected entry, on this page and the others. If a batch fails, the entries
  // already deleted leave the selection, so trying again deletes only the rest.
  async function removeSelected() {
    const ids = selectedRows.map(row => row.id);
    const deleted = [];
    setBulkDeleting(true);
    setDeleteError("");
    try {
      for (let i = 0; i < ids.length; i += DELETE_BATCH) {
        const { data, error } = await supabase
          .from("ditor")
          .delete()
          .in("id", ids.slice(i, i + DELETE_BATCH))
          .select("id");
        if (error) throw error;
        deleted.push(...(data || []).map(row => row.id));
      }
      if (deleted.length < ids.length) {
        setDeleteError(`${ids.length - deleted.length} nga ${ids.length} regjistrimet nuk u fshinë.`);
      }
    } catch (err) {
      console.error(err);
      const done = deleted.length ? `U fshinë ${deleted.length}, pastaj fshirja u ndal` : "Fshirja nuk u krye";
      setDeleteError(`${done}: ${err.message || err}`);
    }
    setBulkDeleting(false);
    if (!deleted.length) return;

    setSelected(prev => {
      const next = { ...prev };
      for (const id of deleted) delete next[id];
      return next;
    });
    if (deleted.length === ids.length) setDeletePrompt(false);
    afterDelete(deleted.length);
  }

  // After entries are deleted: the totals reload, and so does the table, or it moves back to the
  // last page if this one is now past the end.
  function afterDelete(count) {
    setChanges(n => n + 1);
    const maxPage = Math.max(1, Math.ceil(Math.max(totalRows - count, 0) / PAGE_SIZE));
    if (page > maxPage) setPage(maxPage);
    else load();
  }

  function setF(name, value) {
    setPage(1);
    setSelected({});
    setFilters(prev => withFilter(prev, name, value, produkte));
  }

  // Both dates at once, from the period buttons.
  function setDates({ fromDate, toDate }) {
    setPage(1);
    setSelected({});
    setFilters(prev => ({ ...prev, fromDate, toDate }));
  }

  function resetFilters() {
    setPage(1);
    setSelected({});
    setFilters({
      fromDate: "",
      toDate: "",
      kategoria_id: "",
      produkti_id: "",
      monedha_id: "",
      bleresi_id: "",
      veprimi: ""
    });
  }

  // The active filters in words, printed at the top of the exports.
  function describeFilters() {
    const name = (list, id) => list.find(item => String(item.id) === String(id))?.name || "";
    const parts = [
      filters.kategoria_id && `Kategoria: ${name(kategorite, filters.kategoria_id)}`,
      filters.produkti_id && `Produkti: ${name(produkte, filters.produkti_id)}`,
      filters.monedha_id && `Monedha: ${name(monedha, filters.monedha_id)}`,
      filters.bleresi_id && `Blerësi/Shitësi: ${name(bleresit, filters.bleresi_id)}`,
      filters.veprimi && `Veprimi: ${filters.veprimi}`
    ].filter(Boolean);
    return `Filtrat: ${parts.length ? parts.join(" | ") : "asnjë, të gjitha regjistrimet"}`;
  }

  // With rows selected, the exports have only those, from every page. Otherwise they fetch every
  // matching entry, not only the page on screen.
  async function runExport(kind) {
    setPdfPrompt(false);
    setExporting(kind);
    try {
      const n = selectedRows.length;
      let entries, meta;
      if (n) {
        entries = [...selectedRows].sort(byEntryOrder);
        meta = {
          period: `${formatDate(entries[0].data)} – ${formatDate(entries[n - 1].data)}`,
          filtersText: `Vetëm ${n} ${n === 1 ? "regjistrimi i zgjedhur" : "regjistrimet e zgjedhura"} | ${describeFilters()}`,
          filters: selectionFilters(entries, queryFilters),
          fileBase: `te-dhenat_${n}-te-zgjedhura`,
          selected: true
        };
      } else {
        entries = await fetchAllEntries(queryFilters);
        meta = {
          period: `${queryFilters.fromDate ? formatDate(queryFilters.fromDate) : "Fillimi"} – ${queryFilters.toDate ? formatDate(queryFilters.toDate) : "Sot"}`,
          filtersText: describeFilters(),
          filters: queryFilters,
          fileBase: `te-dhenat_${queryFilters.fromDate || "fillimi"}_${queryFilters.toDate || "sot"}`
        };
      }
      if (kind === "excel") await exportEntriesExcel(entries, meta);
      else exportEntriesPdf(entries, meta);
    } catch (err) {
      console.error(err);
      alert(`Eksporti nuk u krye: ${err.message || err}`);
    } finally {
      setExporting("");
    }
  }

  // Over the PDF limit, ask first: the PDF prints only the latest rows.
  function exportPdf() {
    if (exportCount > PDF_ROW_LIMIT) setPdfPrompt(true);
    else runExport("pdf");
  }

  // The totals rows show only while at least one filter is set (a year counts), or rows are selected.
  const hasFilters = Object.values(queryFilters).some(Boolean);
  const selectedRows = useMemo(() => Object.values(selected), [selected]);
  const offPage = selectedRows.filter(row => !rows.some(r => r.id === row.id)).length;
  // How many rows the exports will have, and what their buttons say.
  const exportCount = selectedRows.length || totalRows;
  const exportScope = selectedRows.length ? ` (${selectedRows.length} të zgjedhura)` : "";

  function toggleRow(row) {
    toggledId.current = row.id;
    setSelected(prev => (prev[row.id] ? withoutRow(prev, row.id) : { ...prev, [row.id]: row }));
  }

  // The header checkbox selects every row on this page, or unselects them once they all are.
  // Only this page: a selection never takes in rows nobody has seen.
  const pageSelected = rows.filter(row => selected[row.id]).length;
  const allOnPage = rows.length > 0 && pageSelected === rows.length;

  function toggleAllOnPage() {
    setSelected(prev => {
      const next = { ...prev };
      for (const row of rows) {
        if (allOnPage) delete next[row.id];
        else next[row.id] = row;
      }
      return next;
    });
  }

  // Half-ticked while only some rows on the page are selected; only a script can set that.
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = pageSelected > 0 && !allOnPage;
  }, [pageSelected, allOnPage]);

  // The totals appear at the top of the box, under the column names, when the first row is
  // selected, over the first rows in view: if they now cover the row just clicked, scroll it
  // back down below them.
  useLayoutEffect(() => {
    const id = toggledId.current;
    toggledId.current = null;
    const box = scrollRef.current;
    const row = id && box?.querySelector(`tr[data-id="${CSS.escape(id)}"]`);
    const totals = box?.querySelector("tbody.dtTotals");
    if (!row || !totals) return;
    const covered = totals.getBoundingClientRect().bottom - row.getBoundingClientRect().top;
    if (covered > 0) box.scrollTop -= covered;
  }, [selected]);

  function onRowClick(event, row) {
    // Not from the edit and delete buttons or the checkbox (it toggles itself), nor when text was
    // dragged over to copy it.
    if (event.target.closest("button, input") || window.getSelection()?.toString()) return;
    toggleRow(row);
  }

  function onRowKeyDown(event, row) {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Escape") setSelected({});
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    toggleRow(row);
  }

  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const startRow = totalRows === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endRow = Math.min(page * PAGE_SIZE, totalRows);

  return (
    <div className="dtWrap">
      <div className="dtFilters">
        <div className="dtFiltersTitle">Filtra</div>
        {/* Inside a year, the year sets the dates: only Nga/Në narrow it down. */}
        {!year && <PeriodShortcuts fromDate={filters.fromDate} toDate={filters.toDate} onChange={setDates} />}

        <div className="dtFiltersGrid">
          <div>
            <label>Nga</label>
            <DatePicker
              value={filters.fromDate}
              onChange={value => setF("fromDate", value)}
              clearable
            />
          </div>

          <div>
            <label>Në</label>
            <DatePicker
              value={filters.toDate}
              onChange={value => setF("toDate", value)}
              clearable
            />
          </div>

          <div>
            <label>Kategoria</label>
            <SearchSelect
              value={filters.kategoria_id}
              onChange={value => setF("kategoria_id", value)}
              options={kategorite}
              placeholder="Të gjitha"
              loading={lookupsLoading}
            />
          </div>

          <div>
            <label>Produkti</label>
            <SearchSelect
              value={filters.produkti_id}
              disabled={!kategoriaProdukte.length}
              onChange={value => setF("produkti_id", value)}
              options={kategoriaProdukte}
              placeholder="Të gjitha"
              loading={lookupsLoading}
            />
          </div>

          <div>
            <label>Monedha</label>
            <SearchSelect
              value={filters.monedha_id}
              onChange={value => setF("monedha_id", value)}
              options={monedha}
              placeholder="Të gjitha"
              loading={lookupsLoading}
            />
          </div>

          <div>
            <label>Bleresi/Shitesi</label>
            <SearchSelect
              value={filters.bleresi_id}
              onChange={value => setF("bleresi_id", value)}
              options={bleresit}
              placeholder="Të gjitha"
              loading={lookupsLoading}
            />
          </div>

          <div>
            <label>Veprimi</label>
            <ClearableSelect
              value={filters.veprimi}
              onChange={value => setF("veprimi", value)}
            >
              <option value="">Të gjitha</option>
              {VEPRIMI_OPTIONS.map(veprimi => (
                <option key={veprimi} value={veprimi}>
                  {veprimi}
                </option>
              ))}
            </ClearableSelect>
          </div>

          <div className="dtResetBox">
            <button className="dtResetBtn" onClick={resetFilters}>
              Pastro filtrat
            </button>
          </div>
        </div>
      </div>

      <div className="dtPager">
        <div className="dtPagerInfo">
          {hasLoaded ? (
            <span>Duke shfaqur <strong>{startRow}</strong> - <strong>{endRow}</strong> nga <strong>{totalRows}</strong> rekorde</span>
          ) : (
            <Skeleton width={210} height={14} />
          )}
          {selectedRows.length > 0 && (
            <span className="dtSelectionInfo" role="status">
              <span>
                <strong>{selectedRows.length}</strong> {selectedRows.length === 1 ? "i zgjedhur" : "të zgjedhura"}
                {offPage > 0 && `, ${offPage} në faqe të tjera`}
              </span>
              <button className="dtSelectionClear" onClick={() => setSelected({})}>
                Pastro zgjedhjen
              </button>
              <button className="dtSelectionClear dtSelectionDelete" onClick={askDeleteSelected} disabled={bulkDeleting}>
                Fshi të zgjedhurat
              </button>
            </span>
          )}
        </div>

        <div className="dtExportActions">
          <button className="dtExportBtn" onClick={() => runExport("excel")} disabled={!exportCount || Boolean(exporting)}>
            {exporting === "excel" ? <><Spinner />Duke përgatitur…</> : `Eksporto Excel${exportScope}`}
          </button>
          <button className="dtExportBtn" onClick={exportPdf} disabled={!exportCount || Boolean(exporting)}>
            {exporting === "pdf" ? <><Spinner />Duke përgatitur…</> : `Eksporto PDF${exportScope}`}
          </button>
        </div>

        <div className="dtPagerActions">
          <button
            className="dtPagerBtn"
            onClick={() => setPage(1)}
            disabled={page === 1}
          >
            «
          </button>

          <button
            className="dtPagerBtn"
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
          >
            ‹
          </button>

          <span className="dtPagerText">
            Faqja {page} / {hasLoaded ? totalPages : <Skeleton width={16} />}
          </span>

          <button
            className="dtPagerBtn"
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
          >
            ›
          </button>

          <button
            className="dtPagerBtn"
            onClick={() => setPage(totalPages)}
            disabled={page >= totalPages}
          >
            »
          </button>
        </div>
      </div>

      <RefreshBar active={loading && hasLoaded} />
      <div className="dtScroll" ref={scrollRef}>
        <table className="dtTable" ref={stickyRows}>
          <thead>
            <tr>
              <th className="dtCheck">
                <input
                  type="checkbox"
                  ref={selectAllRef}
                  checked={allOnPage}
                  onChange={toggleAllOnPage}
                  disabled={!rows.length || Boolean(error)}
                  aria-label={allOnPage ? "Hiq zgjedhjen në këtë faqe" : "Zgjidh të gjitha në këtë faqe"}
                  title={allOnPage ? "Hiq zgjedhjen në këtë faqe" : "Zgjidh të gjitha në këtë faqe"}
                />
              </th>
              <th>Data</th>
              <th>Bleresi/Shitesi</th>
              <th>Kategoria</th>
              <th>Produkti</th>
              <th>Monedha</th>
              <th>Veprimi</th>
              <th>Sasia</th>
              <th>Kosto/Njesi</th>
              <th>Shuma</th>
              <th></th>
            </tr>
          </thead>

          {/* The totals come first, under the column names: what the owner looks for. */}
          <DitorTotals
            filters={queryFilters}
            reloadKey={`${refreshKey}.${changes}`}
            showFilterTotals={hasFilters && !error && totalRows > 0}
            selectedRows={selectedRows}
          />

          <tbody className={loading && hasLoaded ? "is-refreshing" : undefined} aria-busy={loading}>
            {!hasLoaded && <SkeletonRows rows={10} columns={SKELETON_COLUMNS} rowHeight={ROW_HEIGHT} />}

            {error && (
              <tr>
                <td colSpan="11" className="dtEmpty dtError">
                  Të dhënat nuk u ngarkuan: {error}
                  <button className="dtRetryBtn" onClick={load}>
                    Provo përsëri
                  </button>
                </td>
              </tr>
            )}

            {hasLoaded && !error && rows.length === 0 && (
              <tr>
                <td colSpan="11" className="dtEmpty">
                  Nuk u gjet asnjë regjistrim
                </td>
              </tr>
            )}

            {!error && rows.map(r => (
              <tr
                key={r.id}
                data-id={r.id}
                className={selected[r.id] ? "is-selected" : undefined}
                aria-selected={Boolean(selected[r.id])}
                tabIndex={0}
                onClick={event => onRowClick(event, r)}
                onKeyDown={event => onRowKeyDown(event, r)}
              >
                <td className="dtCheck">
                  <input
                    type="checkbox"
                    checked={Boolean(selected[r.id])}
                    onChange={() => toggleRow(r)}
                    tabIndex={-1}
                    aria-label="Zgjidh"
                  />
                </td>
                <td title={r.data}>{formatDate(r.data)}</td>
                <td title={r.bleresi?.name || ""}>{r.bleresi?.name}</td>
                <td title={r.kategoria?.name || ""}>{r.kategoria?.name}</td>
                <td title={r.produkti?.name || ""}>{r.produkti?.name}</td>
                <td title={r.monedha?.name || ""}>{r.monedha?.name}</td>
                <td title={r.veprimi || ""}>{r.veprimi}</td>
                <td className="num" title={isTjeterEntry(r) ? TJETER_HINT : undefined}>
                  {isTjeterEntry(r) ? "—" : withKg(r.sasia)}
                </td>
                <td className="num" title={isTjeterEntry(r) ? TJETER_HINT : undefined}>
                  {isTjeterEntry(r)
                    ? "—"
                    : typeof r.kosto_per_njesi === "number"
                      ? formatMoney(r.kosto_per_njesi)
                      : ""}
                </td>
                <td className="num">{(isMoneyIn(r) ? plus(r.shuma_leke) : "") + formatMoney(r.shuma_leke)}</td>
                <td className="actions">
                  <button onClick={() => setCopyRow(r)} title="Kopjo si regjistrim të ri" aria-label="Kopjo">📋</button>
                  <button onClick={() => setEditRow(r)} disabled={deletingId === r.id} title="Ndrysho" aria-label="Ndrysho">✏️</button>
                  <button
                    onClick={() => remove(r.id)}
                    disabled={deletingId === r.id}
                    title="Fshi"
                    aria-label={deletingId === r.id ? "Duke fshirë…" : "Fshi"}
                  >
                    {deletingId === r.id ? <Spinner size={12} /> : "🗑"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pdfPrompt && (
        <Modal title="Eksporti në PDF" onClose={() => setPdfPrompt(false)} className="modal--small">
          <p className="dtDialogText">
            Ky PDF do të përfshijë <strong>{PDF_ROW_LIMIT.toLocaleString("en-US")}</strong> regjistrimet më të fundit
            nga <strong>{exportCount.toLocaleString("en-US")}</strong> {selectedRows.length ? "të zgjedhurat" : "që përputhen me filtrat"}. Totalet në fund do të
            llogariten për të gjitha regjistrimet.
          </p>
          <p className="dtDialogText">
            Për të gjitha regjistrimet, ngushtoni datat ose eksportoni në Excel.
          </p>
          <div className="dtDialogActions">
            <button className="dtExportBtn" onClick={() => setPdfPrompt(false)}>Anulo</button>
            <button className="dtExportBtn" onClick={() => runExport("excel")}>Eksporto në Excel</button>
            <button className="dtExportBtn dtExportBtn--primary" onClick={() => runExport("pdf")}>Shkarko PDF</button>
          </div>
        </Modal>
      )}

      {deletePrompt && (
        <Modal
          title="Fshi të zgjedhurat"
          onClose={() => !bulkDeleting && setDeletePrompt(false)}
          className="modal--small"
        >
          <p className="dtDialogText">
            Do të fshihen përgjithmonë <strong>{selectedRows.length.toLocaleString("en-US")}</strong>{" "}
            {selectedRows.length === 1 ? "regjistrim i zgjedhur" : "regjistrime të zgjedhura"}.
            {offPage > 0 && <> Në faqe të tjera: <strong>{offPage.toLocaleString("en-US")}</strong>.</>}
          </p>
          <p className="dtDialogText">
            Ky veprim nuk kthehet mbrapsht. Regjistrimet e pazgjedhura nuk preken.
          </p>
          {deleteError && <p className="dtDialogText dtError">{deleteError}</p>}
          <div className="dtDialogActions">
            <button className="dtExportBtn" onClick={() => setDeletePrompt(false)} disabled={bulkDeleting}>
              Anulo
            </button>
            <button
              className="dtExportBtn dtExportBtn--danger"
              onClick={removeSelected}
              disabled={bulkDeleting || !selectedRows.length}
            >
              {bulkDeleting ? (
                <><Spinner />Duke fshirë…</>
              ) : (
                `Fshi ${selectedRows.length.toLocaleString("en-US")} ${selectedRows.length === 1 ? "regjistrim" : "regjistrime"}`
              )}
            </button>
          </div>
        </Modal>
      )}

      {copyRow && (
        <Modal title="Kopjo regjistrimin" onClose={() => setCopyRow(null)}>
          <p className="dtDialogText">
            Nga regjistrimi i {formatDate(copyRow.data)}:{" "}
            {isTjeterEntry(copyRow)
              ? `${formatMoney(copyRow.shuma_leke)} lekë.`
              : `${withKg(copyRow.sasia)} × ${formatMoney(copyRow.sasia ? copyRow.shuma_leke / copyRow.sasia : 0)} lekë = ${formatMoney(copyRow.shuma_leke)} lekë.`}{" "}
            Plotësoni sasinë dhe shumën e re.
          </p>
          {/* Sasia and Shuma start empty, so the copy can't be saved by mistake as a second
              entry of the same goods; a Tjetër entry's quantity is always 1. */}
          <DitorForm
            mode="create"
            initialData={{
              kategoria_id: copyRow.kategoria?.id || "",
              produkti_id: copyRow.produkti?.id || "",
              monedha_id: copyRow.monedha?.id || "",
              bleresi_shitesi_id: copyRow.bleresi?.id || "",
              veprimi: copyRow.veprimi,
              sasia: isTjeterEntry(copyRow) ? "1" : ""
            }}
            onSaved={() => {
              setCopyRow(null);
              setChanges(n => n + 1);
              load();
            }}
          />
        </Modal>
      )}

      {editRow && (
        <Modal title="Ndrysho regjistrimin" onClose={() => setEditRow(null)}>
          <DitorForm
            mode="edit"
            initialData={{
              id: editRow.id,
              data: editRow.data,
              kategoria_id: editRow.kategoria?.id || "",
              produkti_id: editRow.produkti?.id || "",
              monedha_id: editRow.monedha?.id || "",
              bleresi_shitesi_id: editRow.bleresi?.id || "",
              veprimi: editRow.veprimi,
              sasia: editRow.sasia,
              shuma_leke: editRow.shuma_leke
            }}
            onSaved={() => {
              editedId.current = editRow.id;
              setEditRow(null);
              setChanges(n => n + 1);
              load();
            }}
            onCancel={() => setEditRow(null)}
          />
        </Modal>
      )}
    </div>
  );
}

// `selected` without one row.
function withoutRow(selected, id) {
  if (!selected[id]) return selected;
  const next = { ...selected };
  delete next[id];
  return next;
}

// After a reload, selected rows on the page take their latest values (an edit changes them),
// and the edited entry is no longer selected if it left the page.
function syncSelected(selected, rows, editedId) {
  if (!Object.keys(selected).length) return selected;
  const next = { ...selected };
  for (const row of rows) if (next[row.id]) next[row.id] = row;
  return editedId && !rows.some(row => row.id === editedId) ? withoutRow(next, editedId) : next;
}

function formatDate(value) {
  if (!value) return "";
  const [year, month, day] = String(value).split("-");
  return year && month && day ? `${day}.${month}.${year}` : value;
}
