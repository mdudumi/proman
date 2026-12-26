import { supabase } from "./supabaseClient";

// The owner's notebook of what they owe suppliers: the "Lekët që kam për të dhënë" page
// (src/pages/PerTeDhene.jsx). Apart from everything else in proman: its own table (per_te_dhene,
// supabase/migrations/20261221_per_te_dhene.sql), suppliers typed freely, amounts in their own
// currency and never converted.
// Two kinds of note: a Detyrim (goods taken or a price agreed: the owner owes the supplier) and a
// Pagesë (the owner paid them). A supplier's balance, Mbetet, is Pagesa - Detyrime: minus is what
// the owner still has to give, plus that the supplier was paid more than owed. That's the owner's
// way round, as on the Blerësit/Shitësit page: minus when they have to give.

export const CURRENCIES = [
  { code: "ALL", label: "Lekë" },
  { code: "USD", label: "USD" },
  { code: "EUR", label: "EUR" }
];
export const KINDS = { detyrim: "Detyrim", pagese: "Pagesë" };
export const METHODS = { kesh: "Kesh", banke: "Bankë", karte: "Kartë" };

export const BALANCE_NOTE = "Mbetet = Pagesa − Detyrime. Minus: ju i detyroheni ende furnitorit. Plus: e keni paguar më shumë.";
export const DATES_NOTE = "Nga/Në ngushtojnë vetëm listën e shënimeve: gjendjet tregojnë gjithmonë sa mbetet.";

export const NO_FILTERS = { furnitori: "", udhetimi: "", monedha: "", fromDate: "", toDate: "" };

// "ALL" -> "Lekë"; the others by their code. After an amount: "2,000 lekë", "4,000 EUR".
export const currencyLabel = code => CURRENCIES.find(currency => currency.code === code)?.label ?? code;
export const currencyUnit = code => (code === "ALL" ? "lekë" : code);
const currencyOrder = code => CURRENCIES.findIndex(currency => currency.code === code);

const round = value => Math.round(value * 100) / 100 || 0;

// Names are typed freely, so " agro  italia" and "Agro Italia" are the same supplier.
export const nameKey = name => String(name ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("sq");

// The owner's notes, oldest first, like the lines of a paper notebook. The database gives only
// their own (its access rule).
export async function fetchNotes() {
  const { data, error } = await supabase
    .from("per_te_dhene")
    .select("id, data, lloji, furnitori, shuma, monedha, menyra, udhetimi, pershkrimi, roli, created_at")
    .order("data", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map(note => ({ ...note, shuma: Number(note.shuma) || 0 }));
}

// What a name is: Furnitori unless the owner typed something else (Individ, ...), kept in `roli`,
// which is empty for a Furnitor.
export const DEFAULT_ROLE = "Furnitori";
const isDefaultRole = role => ["", "furnitor", "furnitori"].includes(nameKey(role));

/** What was typed for the name with this nameKey, or "" for a Furnitor. */
export const typedRole = (notes, key) => notes.find(note => note.roli && nameKey(note.furnitori) === key)?.roli ?? "";

/** What to call the names in these notes: "Furnitori", "Individ", or "Furnitori / Individ" for both. */
export function partyLabel(notes) {
  const roles = new Map();
  for (const note of notes) {
    const role = note.roli || DEFAULT_ROLE;
    if (!roles.has(nameKey(role))) roles.set(nameKey(role), role);
  }
  return [...roles.values()].sort((a, b) => a.localeCompare(b, "sq")).join(" / ") || DEFAULT_ROLE;
}

// The form's values as the table takes them: trimmed text, nothing empty, a method only on a payment.
// No user_id: the database fills it with the logged-in user.
export function notePayload(form) {
  const text = value => String(value ?? "").trim().replace(/\s+/g, " ") || null;
  return {
    data: form.data,
    lloji: form.lloji,
    furnitori: text(form.furnitori) ?? "",
    roli: isDefaultRole(form.roli) ? null : text(form.roli),
    shuma: round(Number(form.shuma)),
    monedha: form.monedha,
    menyra: form.lloji === "pagese" ? form.menyra || null : null,
    udhetimi: text(form.udhetimi),
    pershkrimi: String(form.pershkrimi ?? "").trim() || null
  };
}

export const isValidNote = form =>
  Boolean(form.data && KINDS[form.lloji] && nameKey(form.furnitori) && Number(form.shuma) > 0 && currencyOrder(form.monedha) >= 0);

/**
 * Adds a note, or changes the one with `id`. What the name is (roli) belongs to the name, so the
 * other `notes` of that name take it too. They go first: if that fails, no note was added yet and
 * saving again is safe.
 */
export async function saveNote(id, form, notes) {
  const payload = notePayload(form);
  const others = notes
    .filter(note => note.id !== id && nameKey(note.furnitori) === nameKey(payload.furnitori) && (note.roli ?? null) !== payload.roli)
    .map(note => note.id);
  if (others.length) {
    const { error } = await supabase.from("per_te_dhene").update({ roli: payload.roli }).in("id", others);
    if (error) throw new Error(error.message);
  }
  const { error } = id
    ? await supabase.from("per_te_dhene").update(payload).eq("id", id)
    : await supabase.from("per_te_dhene").insert(payload);
  if (error) throw new Error(error.message);
}

export async function deleteNote(id) {
  const { error } = await supabase.from("per_te_dhene").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/**
 * The notes the filters keep: Furnitori and Udhëtimi by nameKey, Monedha by code, Nga/Në by date.
 * `withDates: false` leaves the dates out, for the balances, so a period never hides a debt.
 */
export function filterNotes(notes, filters, { withDates = true } = {}) {
  return notes.filter(
    note =>
      (!filters.furnitori || nameKey(note.furnitori) === filters.furnitori) &&
      (!filters.udhetimi || nameKey(note.udhetimi) === filters.udhetimi) &&
      (!filters.monedha || note.monedha === filters.monedha) &&
      (!withDates || ((!filters.fromDate || note.data >= filters.fromDate) && (!filters.toDate || note.data <= filters.toDate)))
  );
}

/**
 * The notes with each name's together, by name as in the balances, whatever their dates. Within a
 * name they keep the order they came in: oldest first.
 */
export const groupByName = notes =>
  [...notes].sort((a, b) => nameKey(a.furnitori).localeCompare(nameKey(b.furnitori), "sq"));

/**
 * The suppliers or the trips written so far, as SearchSelect takes them: { id: nameKey, name },
 * by name. Each shows as it was last written (the notes come oldest first, so the later one wins).
 */
export function names(notes, field) {
  const seen = new Map();
  for (const note of notes) {
    const id = nameKey(note[field]);
    if (id) seen.set(id, { id, name: String(note[field]).trim().replace(/\s+/g, " ") });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "sq"));
}

const sums = (detyrime, pagesa) => ({ detyrime: round(detyrime), pagesa: round(pagesa), mbetet: round(pagesa - detyrime) });

/**
 * One row per supplier and currency: Detyrime, Pagesa and Mbetet (Pagesa - Detyrime), by name.
 * A supplier paid in two currencies has two rows, since amounts are never converted; both show
 * the supplier's name as names() does.
 */
export function supplierBalances(notes) {
  const shown = new Map(names(notes, "furnitori").map(option => [option.id, option.name]));
  const rows = new Map();
  for (const note of notes) {
    const key = nameKey(note.furnitori);
    const id = `${key}|${note.monedha}`;
    if (!rows.has(id)) rows.set(id, { id, key, furnitori: shown.get(key), monedha: note.monedha, detyrime: 0, pagesa: 0, count: 0 });
    const row = rows.get(id);
    row[note.lloji === "pagese" ? "pagesa" : "detyrime"] += note.shuma;
    row.count += 1;
  }
  return [...rows.values()]
    .map(row => ({ ...row, ...sums(row.detyrime, row.pagesa) }))
    .sort((a, b) => a.furnitori.localeCompare(b.furnitori, "sq") || currencyOrder(a.monedha) - currencyOrder(b.monedha));
}

/**
 * The totals for each currency the notes have (ALL, USD, EUR in that order): Detyrime, Pagesa,
 * Mbetet, how many notes, how many names and what those are (partyLabel).
 */
export function currencyTotals(notes) {
  return CURRENCIES.map(({ code }) => {
    const own = notes.filter(note => note.monedha === code);
    const total = (kind) => own.reduce((sum, note) => sum + (note.lloji === kind ? note.shuma : 0), 0);
    return {
      monedha: code,
      ...sums(total("detyrim"), total("pagese")),
      count: own.length,
      suppliers: new Set(own.map(note => nameKey(note.furnitori))).size,
      party: partyLabel(own)
    };
  }).filter(total => total.count > 0);
}

// What a balance means, under it.
export const owesText = mbetet => (mbetet < 0 ? "Ju i detyroheni ende" : mbetet > 0 ? "E keni paguar më shumë" : "Llogari e barazuar");

const count = n => n.toLocaleString("en-US");
export const notesWord = n => `${count(n)} ${n === 1 ? "shënim" : "shënime"}`;
// Names that aren't all suppliers are counted as names.
export const suppliersWord = (n, party = DEFAULT_ROLE) =>
  `${count(n)} ${party === DEFAULT_ROLE ? (n === 1 ? "furnitor" : "furnitorë") : n === 1 ? "emër" : "emra"}`;
export const balancesTitle = party => (party === DEFAULT_ROLE ? "Sipas furnitorit" : "Sipas emrit");

// The two tables, on the page and in the exports. `format`: how a value shows ("signed" puts a
// "+" before a positive balance, next to the "-" of a negative one).
export const BALANCE_COLUMNS = [
  { key: "furnitori", label: "Furnitori", format: "text" },
  { key: "monedha", label: "Monedha", format: "text" },
  { key: "detyrime", label: "Detyrime", format: "money" },
  { key: "pagesa", label: "Pagesa", format: "money" },
  { key: "mbetet", label: "Mbetet", format: "signed", hint: BALANCE_NOTE }
];

export const NOTE_COLUMNS = [
  { key: "data", label: "Data", format: "date" },
  { key: "furnitori", label: "Furnitori", format: "text" },
  { key: "udhetimi", label: "Udhëtimi / Marrëveshja", format: "text" },
  { key: "menyra", label: "Mënyra", format: "text" },
  { key: "pershkrimi", label: "Përshkrimi", format: "text" },
  { key: "monedha", label: "Monedha", format: "text" },
  { key: "detyrim", label: "Detyrim", format: "money" },
  { key: "pagese", label: "Pagesë", format: "money" }
];

// The same columns with the names' one called what the names are (partyLabel).
export const withParty = (columns, party) =>
  columns.map(column => (column.key === "furnitori" ? { ...column, label: party } : column));

// The columns before Monedha, which a notes Totali row spans with its label.
export const NOTE_LABEL_SPAN = NOTE_COLUMNS.findIndex(column => column.key === "monedha");

// A row's values by column key; null shows as "—".
export const balanceValues = row => ({ ...row, monedha: currencyLabel(row.monedha) });

export const noteValues = note => ({
  data: note.data,
  furnitori: note.furnitori,
  udhetimi: note.udhetimi || null,
  menyra: METHODS[note.menyra] ?? null,
  pershkrimi: note.pershkrimi || null,
  monedha: currencyLabel(note.monedha),
  detyrim: note.lloji === "detyrim" ? note.shuma : null,
  pagese: note.lloji === "pagese" ? note.shuma : null
});

// The Totali rows, one per currency (currencyTotals).
export const balanceTotalValues = total => ({
  furnitori: `Totali ${currencyLabel(total.monedha)} (${suppliersWord(total.suppliers, total.party)})`,
  monedha: currencyLabel(total.monedha),
  detyrime: total.detyrime,
  pagesa: total.pagesa,
  mbetet: total.mbetet
});

export const noteTotalValues = total => ({
  label: `Totali ${currencyLabel(total.monedha)} (${notesWord(total.count)})`,
  monedha: currencyLabel(total.monedha),
  detyrim: total.detyrime,
  pagese: total.pagesa
});
