import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { CATEGORY_IDS } from "../lib/categoryIds";
import { DAILY_PAGE_SIZE, fetchAllDaily, fetchDailyPage, fetchDailyTotals, fetchLedger, fetchStock } from "../lib/analizat";
import useFetched from "../lib/useFetched";
import useEntriesVersion from "../layout/useEntriesVersion";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import SearchSelect from "./SearchSelect";
import DatePicker from "./DatePicker";
import { RefreshBar, Skeleton, SkeletonRows, Spinner } from "./Loading";
import { TABLE_MARGIN, contentBox, drawContinuationBand, drawFooter, drawTitleBand } from "../lib/pdfPage";
import { plus } from "../lib/format";
import "./reports.css";
import "./OperationalReports.css";

const number = value => Number(value || 0);
const money = value => number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Dalje is money that came in, so its lekë get a "+".
const moneyIn = value => plus(number(value)) + money(value);
const dateLabel = value => {
  const [year, month, day] = String(value || "").split("-");
  return year && month && day ? `${day}-${month}-${year}` : value;
};

// Tjetër entries are money movements (reconciliations, bank, cash, VAT), not goods.
// They keep their lekë amount everywhere, but have no kilograms and no unit price.
const qty = (row, value) => (row.tjeter ? "—" : money(value));
const unitCost = (row, value, kg) => (row.tjeter ? "—" : money(kg ? value / kg : 0));
const TJETER_NOTES = {
  daily: "Regjistrimet e kategorisë Tjetër (lëvizje parash) shfaqen vetëm me shumën, pa sasi dhe pa kosto për njësi.",
  stock: "Regjistrimet e kategorisë Tjetër (lëvizje parash) llogariten me shumën, pa sasi dhe pa kosto për njësi."
};
const NO_DAILY_TOTALS = { hyrjeSasi: 0, hyrjeVlere: 0, daljeSasi: 0, daljeVlere: 0, hyrjeVlereMall: 0, daljeVlereMall: 0 };
const count = n => n.toLocaleString("en-US");

// Each report's columns on screen: the header, and how its values sit (Loading.jsx), which shapes
// the placeholder rows shown before the first answer.
// Quantities read sasia, then cost per unit, then lekë, the way the lekë are worked out.
const COLUMNS = {
  daily: [["Data", "date"], ["Kategoria", "text"], ["Produkti", "text"], ["Sasi hyrje", "num"], ["Kosto/njësi hyrje", "num"], ["Shuma hyrje", "num"], ["Sasi dalje", "num"], ["Kosto/njësi dalje", "num"], ["Shuma dalje", "num"]],
  stock: [["Kategoria", "text"], ["Produkti", "text"], ["Vlera hyrje", "num"], ["Vlera dalje", "num"], ["Sasia (kg) – Në gjendje", "num"], ["Kosto/njësi në gjendje", "num"], ["Vlera (lekë) – Në gjendje", "num"]],
  // Hyrje and Dalje sit on the left here, like the first columns of the other tabs.
  ledger: [["Blerësi / Shitësi", "text"], ["Hyrje", "text"], ["Dalje / Pagesa", "text"], ["Detyrimi", "num"]]
};
const SKELETON_ROWS = 8;
// A real row's height, with its numbers at --num-font-size, so the placeholders don't jump.
const ROW_HEIGHT = 35;

/**
 * One of the reports worked out from the entries, each a page of its own: `view` is "daily"
 * (Faturat ditore), "stock" (Gjendja / Mbyllja) or "ledger" (Llogaritë).
 */
export default function OperationalReports({ view }) {
  const [buyers, setBuyers] = useState([]);
  const [buyersLoading, setBuyersLoading] = useState(true);
  const [buyer, setBuyer] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [savingClosing, setSavingClosing] = useState(false);

  // The buyers/sellers, for Llogaritë's filter.
  useEffect(() => {
    if (view !== "ledger") return;
    supabase.from("kategoria_list").select("id,name").eq("kategoria_id", CATEGORY_IDS.BLERESI_SHITESI).eq("is_active", true).order("name")
      .then(({ data, error }) => {
        if (error) console.error(error);
        setBuyers(data || []);
      })
      .finally(() => setBuyersLoading(false));
  }, [view]);

  // The rows come added up by the database. Only this report's requests run (`skip` the others),
  // and an entry added from the navbar asks again. The buyer/seller filters only Llogaritë.
  const period = { from, to };
  const reloadKey = useEntriesVersion();
  const dailyPage = useFetched(fetchDailyPage, { ...period, page }, { reloadKey, skip: view !== "daily" });
  const dailyTotals = useFetched(fetchDailyTotals, period, { reloadKey, skip: view !== "daily" });
  const stockRows = useFetched(fetchStock, period, { reloadKey, skip: view !== "stock" });
  const ledgerRows = useFetched(fetchLedger, { ...period, bleresi_id: buyer }, { reloadKey, skip: view !== "ledger" });

  const daily = dailyPage.data?.rows ?? [];
  const dailyCount = dailyPage.data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(dailyCount / DAILY_PAGE_SIZE));
  // TOTALI covers every row in the period, not only the page on screen.
  const dailySummary = dailyTotals.data ?? NO_DAILY_TOTALS;
  const stock = useMemo(() => stockRows.data ?? [], [stockRows.data]);
  const ledger = useMemo(() => ledgerRows.data ?? [], [ledgerRows.data]);

  // This report's requests. Until each has answered once there's nothing to show; after that,
  // what's on screen stays, dimmed, while newer answers load.
  const sources = view === "daily" ? [dailyPage, dailyTotals] : view === "stock" ? [stockRows] : [ledgerRows];
  const loadError = sources.find(source => source.error && !source.stale)?.error;
  const loading = !loadError && sources.some(source => !source.loaded || (source.error && source.stale));
  const refreshing = !loading && !loadError && sources.some(source => source.stale);
  const retry = () => sources.forEach(source => source.error && source.retry());

  // A new date starts Faturat ditore again at its first page.
  const setPeriod = setter => value => {
    setter(value);
    setPage(1);
  };

  const stockSummary = useMemo(() => stock.reduce((total, row) => ({
    hyrje: total.hyrje + row.hyrje,
    dalje: total.dalje + row.dalje,
    sasi: total.sasi + row.sasi,
    vlere: total.vlere + row.vlere,
    // The average price per kg uses goods only.
    vlereMall: total.vlereMall + (row.tjeter ? 0 : row.vlere)
  }), { hyrje: 0, dalje: 0, sasi: 0, vlere: 0, vlereMall: 0 }), [stock]);

  const ledgerSummary = useMemo(() => ledger.reduce((total, row) => ({
    hyrje: total.hyrje + row.hyrje,
    dalje: total.dalje + row.dalje,
    detyrim: total.detyrim + row.detyrim
  }), { hyrje: 0, dalje: 0, detyrim: 0 }), [ledger]);

  const title = view === "daily" ? "Përmbledhja ditore e faturave" : view === "stock" ? "Gjendja sipas artikullit" : "Llogaria me blerësit / shitësit";
  // The average prices per kg use goods only.
  const dailyKostoHyrje = dailySummary.hyrjeSasi ? dailySummary.hyrjeVlereMall / dailySummary.hyrjeSasi : 0;
  const dailyKostoDalje = dailySummary.daljeSasi ? dailySummary.daljeVlereMall / dailySummary.daljeSasi : 0;
  const stockKosto = stockSummary.sasi ? stockSummary.vlereMall / stockSummary.sasi : 0;
  const metrics = view === "daily"
    ? [
        ["Sasia hyrje", money(dailySummary.hyrjeSasi)], ["Kosto mes. hyrje", money(dailyKostoHyrje)], ["Vlera hyrje", money(dailySummary.hyrjeVlere)],
        ["Sasia dalje", money(dailySummary.daljeSasi)], ["Kosto mes. dalje", money(dailyKostoDalje)], ["Vlera dalje", moneyIn(dailySummary.daljeVlere)]
      ]
    : view === "stock"
      ? [["Vlera hyrje", money(stockSummary.hyrje)], ["Vlera dalje", moneyIn(stockSummary.dalje)], ["Sasia në gjendje", money(stockSummary.sasi)], ["Kosto mesatare", money(stockKosto)], ["Vlera në gjendje", money(stockSummary.vlere)]]
      : [["Totali hyrje", money(ledgerSummary.hyrje)], ["Totali pagesa", money(ledgerSummary.dalje)], ["Detyrimi", money(ledgerSummary.detyrim)], ["Llogari", String(ledger.length)]];

  // The PDF has every row of Faturat ditore, not only the page on screen.
  async function downloadPDF() {
    setExporting(true);
    try {
      exportPDF(view === "daily" ? await fetchAllDaily(period) : daily);
    } catch (err) {
      console.error(err);
      alert(`PDF nuk u krijua: ${err.message || err}`);
    } finally {
      setExporting(false);
    }
  }

  function exportPDF(dailyRows) {
    const doc = new jsPDF("l", "mm", "a4");
    const box = contentBox(doc);
    const period = `Periudha: ${from ? dateLabel(from) : "Fillimi"} – ${to ? dateLabel(to) : "Sot"}`;
    const generated = new Date().toLocaleString("sq-AL");
    const headers = view === "daily"
      ? ["Data", "Kategoria", "Produkti", "Sasi hyrje", "Kosto/njësi hyrje", "Shuma hyrje", "Sasi dalje", "Kosto/njësi dalje", "Shuma dalje"]
      : view === "stock"
        ? ["Kategoria", "Produkti", "Vlera hyrje", "Vlera dalje", "Sasia në gjendje", "Kosto/njësi", "Vlera në gjendje"]
        : ["Blerësi / Shitësi", "Hyrje", "Dalje / Pagesa", "Detyrimi"];
    const body = view === "daily"
      ? dailyRows.map(row => [dateLabel(row.data), row.kategoria, row.produkti, qty(row, row.hyrjeSasi), unitCost(row, row.hyrjeVlere, row.hyrjeSasi), money(row.hyrjeVlere), qty(row, row.daljeSasi), unitCost(row, row.daljeVlere, row.daljeSasi), moneyIn(row.daljeVlere)])
      : view === "stock"
        ? stock.map(row => [row.kategoria, row.produkti, money(row.hyrje), moneyIn(row.dalje), qty(row, row.sasi), unitCost(row, row.vlere, row.sasi), money(row.vlere)])
        : ledger.map(row => [row.bleresi, money(row.hyrje), money(row.dalje), money(row.detyrim)]);
    const totals = view === "daily"
      ? ["TOTALI", "", "", money(dailySummary.hyrjeSasi), money(dailyKostoHyrje), money(dailySummary.hyrjeVlere), money(dailySummary.daljeSasi), money(dailyKostoDalje), moneyIn(dailySummary.daljeVlere)]
      : view === "stock"
        ? ["TOTALI", "", money(stockSummary.hyrje), moneyIn(stockSummary.dalje), money(stockSummary.sasi), money(stockKosto), money(stockSummary.vlere)]
        : ["TOTALI", money(ledgerSummary.hyrje), money(ledgerSummary.dalje), money(ledgerSummary.detyrim)];

    const bandBottom = drawTitleBand(doc, title.toUpperCase());
    doc.setTextColor(51, 65, 85);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(period, box.left, bandBottom + 6);
    doc.text(`Gjeneruar: ${generated}`, box.right, bandBottom + 6, { align: "right" });
    const showBuyer = view === "ledger" && buyer;
    if (showBuyer) doc.text(`Blerësi / Shitësi: ${buyers.find(item => item.id === buyer)?.name || ""}`, box.left, bandBottom + 11);

    // Summary boxes: up to six in a row, sharing the width inside the margins; more wrap to a new row.
    const metricsTop = bandBottom + (showBuyer ? 15 : 10);
    const perRow = Math.min(metrics.length, 6);
    const gap = 4;
    const metricWidth = (box.width - gap * (perRow - 1)) / perRow;
    const metricHeight = 15;
    const metricRows = Math.ceil(metrics.length / perRow);
    metrics.forEach(([label, value], index) => {
      const x = box.left + (index % perRow) * (metricWidth + gap);
      const y = metricsTop + Math.floor(index / perRow) * (metricHeight + gap);
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(x, y, metricWidth, metricHeight, 1.5, 1.5, "F");
      doc.setTextColor(71, 85, 105);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.text(label, x + 3, y + 5);
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(9);
      doc.text(value, x + 3, y + 11);
    });
    autoTable(doc, {
      startY: metricsTop + metricRows * (metricHeight + gap) + 1,
      head: [headers],
      body,
      foot: totals ? [totals] : undefined,
      showFoot: totals ? "lastPage" : "never",
      theme: "grid",
      margin: TABLE_MARGIN,
      styles: { fontSize: 7, cellPadding: 1.4, lineColor: [203, 213, 225], lineWidth: 0.1, overflow: "linebreak" },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: "bold", halign: "center" },
      footStyles: { fillColor: [219, 234, 254], textColor: [15, 23, 42], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      didDrawPage: data => {
        if (data.pageNumber > 1) drawContinuationBand(doc, title.toUpperCase());
        drawFooter(doc, "PROMAN", `Faqja ${doc.internal.getNumberOfPages()}`);
      }
    });
    doc.save(`${title.replace(/[^a-z0-9]+/gi, "_")}_${from || "fillimi"}_${to || "sot"}.pdf`);
  }

  async function saveAnnualClosing() {
    if (!to || !stock.length || savingClosing || stockRows.stale) {
      alert("Zgjidh datën 'Në' të mbylljes dhe verifiko gjendjen para ruajtjes.");
      return;
    }
    setSavingClosing(true);
    const { data: authData } = await supabase.auth.getUser();
    const openingYear = Number(to.slice(0, 4)) + 1;
    const payload = stock
      .filter(item => item.sasi !== 0 || item.vlere !== 0)
      .map(item => ({ viti: openingYear, data_mbylljes: to, produkti_id: item.produktiId, kategoria_id: item.kategoriaId, sasia: item.sasi, vlera_leke: item.vlere, created_by: authData.user?.id }))
      .filter(item => item.produkti_id && item.kategoria_id && item.created_by);
    const { error } = await supabase.from("gjendje_vjetore").upsert(payload, { onConflict: "viti,produkti_id" });
    setSavingClosing(false);
    if (error) {
      console.error(error);
      alert("Mbyllja nuk u ruajt. Duhet të zbatohet migrimi i bazës së të dhënave para përdorimit të kësaj veçorie.");
      return;
    }
    alert(`U ruajt gjendja e ${to} si hapje për vitin ${openingYear}.`);
  }

  // The navbar shows the page's name; `title` names the PDF.
  return <div className="op-page"><section className="op-card">
    <div className="op-header"><div><p>Data në rend rritës. Sasia, shuma dhe kostoja për njësi llogariten nga faturat e regjistruara.{TJETER_NOTES[view] && ` ${TJETER_NOTES[view]}`}</p></div><div className="op-actions"><button className="op-print" onClick={downloadPDF} disabled={exporting || loading || refreshing || Boolean(loadError)}>{exporting ? <><Spinner />Duke përgatitur…</> : "Shkarko PDF"}</button>{view === "stock" && <button className="op-save" onClick={saveAnnualClosing} disabled={savingClosing || loading || refreshing}>{savingClosing ? <><Spinner />Duke ruajtur…</> : "Ruaj mbylljen vjetore"}</button>}</div></div>
    <div className="op-filters"><label>Nga<DatePicker value={from} onChange={setPeriod(setFrom)} clearable /></label><label>Në<DatePicker value={to} onChange={setPeriod(setTo)} clearable /></label>{view === "ledger" && <label>Blerësi / Shitësi<SearchSelect value={buyer} onChange={setBuyer} options={buyers} placeholder="Të gjithë" loading={buyersLoading} /></label>}</div>
    {loadError ? <p className="op-error">Të dhënat nuk u ngarkuan: {loadError}<button onClick={retry}>Provo përsëri</button></p> : <>
      {/* Before the first answer, placeholders stand in for the numbers and the rows. */}
      <div className={`op-metrics${refreshing ? " is-refreshing" : ""}`}>{metrics.map(([label, value]) => <div className="op-metric" key={label}><span>{label}</span><strong>{loading ? <Skeleton width="60%" height="0.9em" /> : value}</strong></div>)}</div>
      {view === "daily" && <div className="op-pager">{loading ? <Skeleton width={300} height={14} /> : <span>Rreshtat <b>{dailyCount ? count((page - 1) * DAILY_PAGE_SIZE + 1) : 0}–{count(Math.min(page * DAILY_PAGE_SIZE, dailyCount))}</b> nga <b>{count(dailyCount)}</b>. TOTALI përfshin të gjitha.</span>}<div><button onClick={() => setPage(1)} disabled={page === 1}>«</button><button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>‹</button><span>Faqja {page} / {loading ? <Skeleton width={16} /> : pages}</span><button onClick={() => setPage(p => Math.min(pages, p + 1))} disabled={page >= pages}>›</button><button onClick={() => setPage(pages)} disabled={page >= pages}>»</button></div></div>}
      <RefreshBar active={refreshing} />
      <div className={`op-table-wrap${refreshing ? " is-refreshing" : ""}`}>
      <table className="op-table"><thead><tr>{COLUMNS[view].map(([label]) => <th key={label}>{label}</th>)}</tr></thead>
      {loading && <tbody aria-busy="true"><SkeletonRows rows={SKELETON_ROWS} columns={COLUMNS[view].map(([, kind]) => kind)} rowHeight={ROW_HEIGHT} /></tbody>}
      {!loading && view === "daily" && <><tbody>{daily.map(row => <tr key={`${row.data}-${row.produkti}`}><td>{dateLabel(row.data)}</td><td>{row.kategoria}</td><td>{row.produkti}</td><td>{qty(row, row.hyrjeSasi)}</td><td>{unitCost(row, row.hyrjeVlere, row.hyrjeSasi)}</td><td>{money(row.hyrjeVlere)}</td><td>{qty(row, row.daljeSasi)}</td><td>{unitCost(row, row.daljeVlere, row.daljeSasi)}</td><td>{moneyIn(row.daljeVlere)}</td></tr>)}</tbody><tfoot><tr><td>TOTALI</td><td></td><td></td><td>{money(dailySummary.hyrjeSasi)}</td><td>{money(dailyKostoHyrje)}</td><td>{money(dailySummary.hyrjeVlere)}</td><td>{money(dailySummary.daljeSasi)}</td><td>{money(dailyKostoDalje)}</td><td>{moneyIn(dailySummary.daljeVlere)}</td></tr></tfoot></>}
      {!loading && view === "stock" && <><tbody>{stock.map(row => <tr key={row.produktiId}><td>{row.kategoria}</td><td>{row.produkti}</td><td>{money(row.hyrje)}</td><td>{moneyIn(row.dalje)}</td><td>{qty(row, row.sasi)}</td><td>{unitCost(row, row.vlere, row.sasi)}</td><td>{money(row.vlere)}</td></tr>)}</tbody><tfoot><tr><td>TOTALI</td><td></td><td>{money(stockSummary.hyrje)}</td><td>{moneyIn(stockSummary.dalje)}</td><td>{money(stockSummary.sasi)}</td><td>{money(stockKosto)}</td><td>{money(stockSummary.vlere)}</td></tr></tfoot></>}
      {!loading && view === "ledger" && <><tbody>{ledger.map(row => <tr key={row.bleresiId}><td>{row.bleresi}</td><td>{money(row.hyrje)}</td><td>{money(row.dalje)}</td><td className={row.detyrim < 0 ? "negative" : ""}>{money(row.detyrim)}</td></tr>)}</tbody><tfoot><tr><td>Totali</td><td>{money(ledgerSummary.hyrje)}</td><td>{money(ledgerSummary.dalje)}</td><td>{money(ledgerSummary.detyrim)}</td></tr></tfoot></>}
      </table>
    </div></>}
  </section></div>;
}
