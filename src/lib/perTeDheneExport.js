import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import {
  BALANCE_COLUMNS,
  BALANCE_NOTE,
  DATES_NOTE,
  NOTE_COLUMNS,
  NOTE_LABEL_SPAN,
  balanceTotalValues,
  balanceValues,
  currencyUnit,
  noteTotalValues,
  noteValues
} from "./perTeDhene";
import { formatDate } from "./dates";
import { SIGNED_MONEY_FORMAT, formatMoney, plus } from "./format";
import { TABLE_MARGIN, contentBox, drawContinuationBand, drawFooter, drawTitleBand } from "./pdfPage";

// Excel and PDF exports of "Lekët që kam për të dhënë": the balances by supplier and the notes,
// as filtered on screen, each with its Totali rows for every currency.

const TITLE = "LEKËT QË KAM PËR TË DHËNË";
// A plain hyphen: the PDF's built-in font has no minus sign (−), and garbles the whole line.
const NOTES = [BALANCE_NOTE.replace(/−/g, "-"), DATES_NOTE];

const RED = [185, 28, 28];
const GREEN = [21, 128, 61];
const right = { halign: "right" };

const signed = value => plus(value) + formatMoney(value);
const isNumber = column => column.format === "money" || column.format === "signed";

// What is still to give in each currency: "-4,000 EUR   |   0 USD"
const summary = totals =>
  totals.length ? `Mbetet: ${totals.map(t => `${signed(t.mbetet)} ${currencyUnit(t.monedha)}`).join("   |   ")}` : "Mbetet: asnjë shënim";

function show(column, value) {
  if (value == null) return "—";
  if (column.format === "date") return formatDate(value);
  if (column.format === "text") return String(value);
  return column.format === "signed" ? signed(value) : formatMoney(value);
}

// Numbers on the right; Mbetet red when negative (still to give) and green when positive.
function pdfStyle(column, value) {
  if (!isNumber(column)) return {};
  if (column.format === "signed" && value < 0) return { ...right, textColor: RED };
  if (column.format === "signed" && value > 0) return { ...right, textColor: GREEN };
  return right;
}

const cells = (columns, values) => columns.map(column => ({ content: show(column, values[column.key]), styles: pdfStyle(column, values[column.key]) }));
const emptyBody = columns => [[{ content: "Asnjë shënim", colSpan: columns, styles: { halign: "center", textColor: [100, 116, 139] } }]];

function pdfTable(doc, options) {
  autoTable(doc, {
    showFoot: "lastPage",
    theme: "grid",
    margin: TABLE_MARGIN,
    styles: { fontSize: 7.4, cellPadding: 1.4, lineColor: [210, 214, 220], lineWidth: 0.1, overflow: "linebreak" },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: "bold", halign: "center" },
    footStyles: { fillColor: [219, 233, 246], textColor: [15, 23, 42], fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didDrawPage: () => {
      // Every page after the first carries the slim band, whichever table starts or goes on there.
      if (doc.internal.getCurrentPageInfo().pageNumber > 1) drawContinuationBand(doc, TITLE);
      drawFooter(doc, `PROMAN • Faqja ${doc.internal.getNumberOfPages()}`, "");
    },
    ...options
  });
  return doc.lastAutoTable.finalY;
}

// A table's name above it; on a new page when there's no room left for it and a few rows.
function pdfSection(doc, text, y) {
  const box = contentBox(doc);
  if (y + 24 > box.bottom - 6) {
    doc.addPage();
    y = TABLE_MARGIN.top;
  }
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(text, box.left, y);
  return y + 3;
}

/**
 * @param view  { balances, balanceTotals, notes, noteTotals }, as the page shows them
 * @param meta  { filters, fileBase }: the filters in words, and the file's name
 */
export function exportNotesPdf(view, meta) {
  const doc = new jsPDF("l", "mm", "a4");
  const box = contentBox(doc);

  let y = drawTitleBand(doc, TITLE) + 6;
  doc.setTextColor(51, 65, 85);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(summary(view.balanceTotals), box.left, y);
  doc.text(`Gjeneruar: ${new Date().toLocaleString("sq-AL")}`, box.right, y, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.4);
  for (const text of [meta.filters, ...NOTES]) {
    y += 4.5;
    doc.text(doc.splitTextToSize(text, box.width), box.left, y);
  }

  y = pdfSection(doc, "Sipas furnitorit", y + 9);
  y = pdfTable(doc, {
    startY: y,
    head: [BALANCE_COLUMNS.map(column => column.label)],
    body: view.balances.length ? view.balances.map(row => cells(BALANCE_COLUMNS, balanceValues(row))) : emptyBody(BALANCE_COLUMNS.length),
    foot: view.balanceTotals.map(total => {
      const [label, ...rest] = cells(BALANCE_COLUMNS, balanceTotalValues(total));
      return [{ ...label, styles: { halign: "left" } }, ...rest];
    }),
    columnStyles: { 0: { cellWidth: 80 } }
  });

  y = pdfSection(doc, "Shënimet", y + 10);
  pdfTable(doc, {
    startY: y,
    head: [NOTE_COLUMNS.map(column => column.label)],
    body: view.notes.length ? view.notes.map(note => cells(NOTE_COLUMNS, noteValues(note))) : emptyBody(NOTE_COLUMNS.length),
    foot: view.noteTotals.map(total => {
      const values = noteTotalValues(total);
      return [
        { content: values.label, colSpan: NOTE_LABEL_SPAN, styles: { halign: "left" } },
        ...cells(NOTE_COLUMNS.slice(NOTE_LABEL_SPAN), values)
      ];
    }),
    columnStyles: { 0: { cellWidth: 20 }, 4: { cellWidth: 70 } }
  });

  doc.save(`${meta.fileBase}.pdf`);
}

const border = color => ({
  top: { style: "thin", color: { argb: color } },
  left: { style: "thin", color: { argb: color } },
  bottom: { style: "thin", color: { argb: color } },
  right: { style: "thin", color: { argb: color } }
});

// Numbers on the right with their format; Mbetet red when negative, green when positive.
function formatCell(cell, column, bold) {
  if (!column) return;
  const number = typeof cell.value === "number";
  const signedColumn = column.format === "signed";
  const color = number && signedColumn && cell.value < 0 ? "B91C1C" : number && signedColumn && cell.value > 0 ? "15803D" : bold ? "0F172A" : null;
  if (color || bold) cell.font = { bold, ...(color ? { color: { argb: color } } : {}) };
  if (!number || !isNumber(column)) return;
  cell.numFmt = signedColumn ? SIGNED_MONEY_FORMAT : "#,##0.00";
  cell.alignment = { horizontal: "right", vertical: "middle" };
}

// A cell's value in Excel: numbers as numbers, dates as on the page, nothing as "—".
const excelValue = (column, value) => (value == null ? "—" : column.format === "date" ? formatDate(value) : value);

// One sheet: the header lines, the table, then its Totali rows, numbers kept as numbers.
function addSheet(workbook, { name, info, columns, rows, footers }) {
  const sheet = workbook.addWorksheet(name);

  [...info, ...NOTES].forEach((text, i) => {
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
    const row = sheet.addRow(columns.map(column => excelValue(column, values[column.key])));
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.border = border("E2E8F0");
      formatCell(cell, columns[col - 1], false);
    });
  }

  if (footers.length) sheet.addRow([]);
  for (const values of footers) {
    const row = sheet.addRow(columns.map(column => values[column.key] ?? ""));
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "DBE9F6" } };
      cell.border = border("94A3B8");
      formatCell(cell, columns[col - 1], true);
    });
  }

  columns.forEach((column, i) => {
    sheet.getColumn(i + 1).width = column.format === "date" ? 12 : isNumber(column) ? 16 : column.key === "pershkrimi" ? 40 : i === 0 ? 32 : 22;
  });
}

/** The same as exportNotesPdf, as a workbook with two sheets: "Sipas furnitorit" and "Shënimet". */
export async function exportNotesExcel(view, meta) {
  const workbook = new ExcelJS.Workbook();
  const info = [TITLE, `${summary(view.balanceTotals)}   |   Gjeneruar: ${new Date().toLocaleString("sq-AL")}`, meta.filters];

  addSheet(workbook, {
    name: "Sipas furnitorit",
    info,
    columns: BALANCE_COLUMNS,
    rows: view.balances.map(balanceValues),
    footers: view.balanceTotals.map(balanceTotalValues)
  });

  addSheet(workbook, {
    name: "Shënimet",
    info,
    columns: NOTE_COLUMNS,
    rows: view.notes.map(noteValues),
    // The label goes in the first column, the amounts under theirs.
    footers: view.noteTotals.map(total => {
      const values = noteTotalValues(total);
      return { [NOTE_COLUMNS[0].key]: values.label, monedha: values.monedha, detyrim: values.detyrim, pagese: values.pagese };
    })
  });

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${meta.fileBase}.xlsx`);
}
