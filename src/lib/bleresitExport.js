import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { PARTY_COLUMNS, STATEMENT_COLUMNS, owesText, statementValues } from "./bleresit";
import { formatDate } from "./dates";
import { SIGNED_MONEY_FORMAT, formatKg, formatMoney, plus } from "./format";
import { TABLE_MARGIN, contentBox, drawContinuationBand, drawFooter, drawTitleBand } from "./pdfPage";

// Excel and PDF exports of the buyers/sellers page: the list of parties as filtered and sorted
// on screen, and one party's statement, to send to them.

const LIST_TITLE = "BLERËSIT / SHITËSIT";
const STATEMENT_TITLE = "KARTELA E BLERËSIT / SHITËSIT";
// A plain hyphen: the PDF's built-in font has no minus sign (−), and garbles the whole line.
const NOTE = "Gjendja = Dalje - Hyrje. Plus: blerësi/shitësi ju detyrohet. Minus: ju i detyroheni atij.";

const count = n => n.toLocaleString("en-US");
const partiesLabel = n => `Totali (${count(n)} blerës/shitës)`;
const entriesLabel = n => `Totali (${count(n)} ${n === 1 ? "regjistrim" : "regjistrime"})`;

const RED = [185, 28, 28];
const GREEN = [21, 128, 61];
const right = { halign: "right" };

// A value as the PDF prints it; kg and lekë say so in their headers, and "—" is nothing to show.
// The balances (`signed`) put a "+" before positive amounts, as on the page.
function show(column, value) {
  if (value == null) return "—";
  if (column.format === "date") return formatDate(value);
  if (column.format === "text") return String(value);
  if (column.format === "kg") return formatKg(value);
  return (column.signed ? plus(value) : "") + formatMoney(value);
}

// Numbers on the right; a balance green when positive (the party owes) and red when negative.
function pdfStyle(column, value) {
  if (column.format === "text" || column.format === "date") return {};
  if (typeof value === "number" && value < 0) return { ...right, textColor: RED };
  if (column.signed && value > 0) return { ...right, textColor: GREEN };
  return right;
}

// The lines under the title band: what, when, and the note on the balance's sign.
function pdfHeader(doc, title, lines) {
  const box = contentBox(doc);
  let y = drawTitleBand(doc, title) + 6;
  doc.setTextColor(51, 65, 85);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(lines[0], box.left, y);
  doc.text(`Gjeneruar: ${new Date().toLocaleString("sq-AL")}`, box.right, y, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.4);
  for (const text of [...lines.slice(1), NOTE]) {
    y += 4.5;
    doc.text(doc.splitTextToSize(text, box.width), box.left, y);
  }
  return y + 4;
}

function pdfTable(doc, title, options) {
  autoTable(doc, {
    showFoot: "lastPage",
    theme: "grid",
    margin: TABLE_MARGIN,
    styles: { fontSize: 6.8, cellPadding: 1.3, lineColor: [210, 214, 220], lineWidth: 0.1, overflow: "linebreak" },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: "bold", halign: "center" },
    footStyles: { fillColor: [219, 233, 246], textColor: [15, 23, 42], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didDrawPage: data => {
      if (data.pageNumber > 1) drawContinuationBand(doc, title);
      drawFooter(doc, `PROMAN • Faqja ${doc.internal.getNumberOfPages()}`, "");
    },
    ...options
  });
}

const cells = (columns, values) => columns.map(column => ({ content: show(column, values[column.key]), styles: pdfStyle(column, values[column.key]) }));

/**
 * @param rows    the parties as shown on screen
 * @param totals  partyTotals(rows)
 * @param meta    { period, fileBase }
 */
export function exportPartiesPdf(rows, totals, meta) {
  const doc = new jsPDF("l", "mm", "a4");
  const y = pdfHeader(doc, LIST_TITLE, [
    `Periudha: ${meta.period}   |   Blerës/shitës: ${count(rows.length)}`,
    `Për të marrë (ju detyrohen): ${formatMoney(totals.perTeMarre)} lekë   |   Për të paguar (u detyroheni): ${formatMoney(totals.perTePaguar)} lekë`
  ]);
  pdfTable(doc, LIST_TITLE, {
    startY: y,
    head: [PARTY_COLUMNS.map(column => column.label)],
    body: rows.map(row => cells(PARTY_COLUMNS, row)),
    foot: [[{ content: partiesLabel(totals.count), styles: { halign: "left" } }, ...cells(PARTY_COLUMNS.slice(1), totals)]],
    columnStyles: { 0: { cellWidth: 48 } }
  });
  doc.save(`${meta.fileBase}.pdf`);
}

/**
 * @param data  fetchStatement's answer: { lines, totals }
 * @param meta  { party, period, fromDate, fileBase }
 */
export function exportStatementPdf(data, meta) {
  const { lines, totals } = data;
  const doc = new jsPDF("l", "mm", "a4");
  const y = pdfHeader(doc, STATEMENT_TITLE, [
    `Blerësi/Shitësi: ${meta.party}   |   Periudha: ${meta.period}`,
    `Gjendja fillestare: ${plus(totals.opening)}${formatMoney(totals.opening)} lekë   |   Hyrje: ${formatMoney(totals.hyrje)} lekë   |   ` +
      `Dalje: ${formatMoney(totals.dalje)} lekë   |   Gjendja përfundimtare: ${plus(totals.closing)}${formatMoney(totals.closing)} lekë (${owesText(totals.closing)})`
  ]);
  const balance = STATEMENT_COLUMNS[STATEMENT_COLUMNS.length - 1];
  const labelSpan = STATEMENT_COLUMNS.length - 3;
  const opening = meta.fromDate
    ? [[
        { content: `Gjendja fillestare (para ${formatDate(meta.fromDate)})`, colSpan: STATEMENT_COLUMNS.length - 1, styles: { fontStyle: "italic" } },
        { content: show(balance, totals.opening), styles: pdfStyle(balance, totals.opening) }
      ]]
    : [];
  pdfTable(doc, STATEMENT_TITLE, {
    startY: y,
    head: [STATEMENT_COLUMNS.map(column => column.label)],
    body: [...opening, ...lines.map(line => cells(STATEMENT_COLUMNS, statementValues(line)))],
    foot: [[
      { content: entriesLabel(totals.count), colSpan: labelSpan, styles: { halign: "left" } },
      ...cells(STATEMENT_COLUMNS.slice(labelSpan), { hyrje: totals.hyrje, dalje: totals.dalje, gjendja: totals.closing })
    ]]
  });
  doc.save(`${meta.fileBase}.pdf`);
}

// Excel: a sheet with the header lines, the table and its totals row, numbers kept as numbers.
async function saveSheet({ sheetName, info, columns, rows, footer, fileBase }) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  const border = color => ({
    top: { style: "thin", color: { argb: color } },
    left: { style: "thin", color: { argb: color } },
    bottom: { style: "thin", color: { argb: color } },
    right: { style: "thin", color: { argb: color } }
  });
  // Numbers on the right with their format; a balance red when negative, green when positive.
  const formatCell = (cell, column, bold) => {
    if (!column) return;
    const number = typeof cell.value === "number";
    const color = number && cell.value < 0 ? "B91C1C" : number && column.signed && cell.value > 0 ? "15803D" : bold ? "0F172A" : null;
    if (color || bold) cell.font = { bold, ...(color ? { color: { argb: color } } : {}) };
    if (column.format === "text" || column.format === "date" || !number) return;
    cell.numFmt = column.format === "kg" ? "#,##0.00#" : column.signed ? SIGNED_MONEY_FORMAT : "#,##0.00";
    cell.alignment = { horizontal: "right", vertical: "middle" };
  };

  [...info, NOTE].forEach((text, i) => {
    const row = sheet.addRow([text]);
    sheet.mergeCells(row.number, 1, row.number, columns.length);
    row.getCell(1).font = i === 0 ? { bold: true, size: 14, color: { argb: "0F172A" } } : { size: 10, color: { argb: "334155" } };
  });
  sheet.addRow([]);

  const header = sheet.addRow(columns.map(column => column.label));
  header.height = 22;
  header.eachCell(cell => {
    cell.font = { bold: true, color: { argb: "FFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "0F172A" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = border("CBD5E1");
  });
  sheet.views = [{ state: "frozen", ySplit: header.number }];

  for (const values of rows) {
    const row = sheet.addRow(values);
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = border("E2E8F0");
      formatCell(cell, columns[col - 1], false);
    });
  }

  sheet.addRow([]);
  const total = sheet.addRow(footer);
  total.eachCell({ includeEmpty: true }, (cell, col) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "DBE9F6" } };
    cell.border = border("94A3B8");
    formatCell(cell, columns[col - 1], true);
  });

  columns.forEach((column, i) => (sheet.getColumn(i + 1).width = column.format === "text" ? (i === 0 ? 32 : 22) : column.format === "date" ? 12 : 18));

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${fileBase}.xlsx`);
}

// A cell's value in Excel: numbers as numbers, dates as on the page, nothing as "—".
const excelValue = (column, value) => (value == null ? "—" : column.format === "date" ? formatDate(value) : value);

/** The list, as exportPartiesPdf. */
export function exportPartiesExcel(rows, totals, meta) {
  return saveSheet({
    sheetName: "Blerësit-Shitësit",
    info: [
      LIST_TITLE,
      `Periudha: ${meta.period}   |   Blerës/shitës: ${count(rows.length)}   |   Gjeneruar: ${new Date().toLocaleString("sq-AL")}`,
      `Për të marrë (ju detyrohen): ${formatMoney(totals.perTeMarre)} lekë   |   Për të paguar (u detyroheni): ${formatMoney(totals.perTePaguar)} lekë`
    ],
    columns: PARTY_COLUMNS,
    rows: rows.map(row => PARTY_COLUMNS.map(column => excelValue(column, row[column.key]))),
    footer: PARTY_COLUMNS.map((column, i) => (i === 0 ? partiesLabel(totals.count) : excelValue(column, totals[column.key]))),
    fileBase: meta.fileBase
  });
}

/** The statement, as exportStatementPdf. */
export function exportStatementExcel(data, meta) {
  const { lines, totals } = data;
  const last = STATEMENT_COLUMNS.length - 1;
  const opening = meta.fromDate
    ? [STATEMENT_COLUMNS.map((column, i) => (i === 0 ? `Gjendja fillestare (para ${formatDate(meta.fromDate)})` : i === last ? totals.opening : ""))]
    : [];
  return saveSheet({
    sheetName: "Kartela",
    info: [
      STATEMENT_TITLE,
      `Blerësi/Shitësi: ${meta.party}   |   Periudha: ${meta.period}   |   Gjeneruar: ${new Date().toLocaleString("sq-AL")}`,
      `Gjendja fillestare: ${plus(totals.opening)}${formatMoney(totals.opening)} lekë   |   Gjendja përfundimtare: ${plus(totals.closing)}${formatMoney(totals.closing)} lekë (${owesText(totals.closing)})`
    ],
    columns: STATEMENT_COLUMNS,
    rows: [
      ...opening,
      ...lines.map(line => {
        const values = statementValues(line);
        return STATEMENT_COLUMNS.map(column => excelValue(column, values[column.key]));
      })
    ],
    footer: STATEMENT_COLUMNS.map((column, i) =>
      i === 0 ? entriesLabel(totals.count) : column.key === "hyrje" ? totals.hyrje : column.key === "dalje" ? totals.dalje : column.key === "gjendja" ? totals.closing : ""
    ),
    fileBase: meta.fileBase
  });
}
