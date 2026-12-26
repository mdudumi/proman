import { useId, useState } from "react";
import { CURRENCIES, DEFAULT_ROLE, KINDS, METHODS, isValidNote, nameKey, names, saveNote, typedRole } from "../lib/perTeDhene";
import { todayIso } from "../lib/dates";
import AmountInput from "./AmountInput";
import DatePicker from "./DatePicker";
import Modal from "./Modal";
import { Spinner } from "./Loading";
import "./DitorForm.css";

// The currency and the trip of the last note saved, so a trip's notes needn't be retyped.
const LAST_CURRENCY = "proman.perTeDhene.monedha";
const LAST_TRIP = "proman.perTeDhene.udhetimi";

function remembered(key) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return ""; // Storage can be off (private windows).
  }
}

function remember(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Not remembered, but the note is saved.
  }
}

const KIND_HINTS = {
  detyrim: "Mallra të marra ose një çmim i rënë dakord: shuma që i detyroheni furnitorit.",
  pagese: "Lekë që i keni dhënë furnitorit."
};

/** A row of buttons of which one is chosen. With `optional`, clicking the chosen one unchooses it. */
function Toggle({ label, value, options, onChange, optional = false }) {
  return (
    <div className="ptdToggle" role="group" aria-label={label}>
      {Object.entries(options).map(([key, text]) => (
        <button
          key={key}
          type="button"
          data-value={key}
          aria-pressed={value === key}
          onClick={() => onChange(optional && value === key ? "" : key)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const CURRENCY_OPTIONS = Object.fromEntries(CURRENCIES.map(currency => [currency.code, currency.label]));

/**
 * The form for one note of "Lekët që kam për të dhënë", in a dialog: a new one of `kind`
 * (detyrim or pagese), or `note` to change. Saving needs the internet: if it fails, what was
 * typed stays, with a message. `suppliers` and `trips` ({ id, name }) are offered as the names
 * are typed; any other name can be written too. So can what the name is (Furnitor, Individ, ...):
 * it belongs to the name, so it's filled in from `notes`, all the notes, and saved on all of them.
 */
export default function PerTeDheneForm({ note, kind = "detyrim", notes, suppliers, trips, onSaved, onClose }) {
  const ids = useId();
  const [form, setForm] = useState(() =>
    note
      ? {
          data: note.data,
          lloji: note.lloji,
          furnitori: note.furnitori,
          shuma: String(note.shuma),
          monedha: note.monedha,
          menyra: note.menyra ?? "",
          udhetimi: note.udhetimi ?? "",
          pershkrimi: note.pershkrimi ?? ""
        }
      : {
          data: todayIso(),
          lloji: kind,
          furnitori: "",
          shuma: "",
          monedha: CURRENCY_OPTIONS[remembered(LAST_CURRENCY)] ? remembered(LAST_CURRENCY) : "EUR",
          menyra: "",
          udhetimi: remembered(LAST_TRIP),
          pershkrimi: ""
        }
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const setField = (field, value) => setForm(prev => ({ ...prev, [field]: value }));
  const valid = isValidNote(form);
  // Until it's typed here, what the name already is.
  const role = form.roli ?? typedRole(notes, nameKey(form.furnitori));
  const payment = form.lloji === "pagese";
  const title = note ? "Ndrysho shënimin" : payment ? "Shto pagesë" : "Shto detyrim";

  async function save(event) {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    setError("");
    try {
      await saveNote(note?.id, { ...form, roli: role }, notes);
    } catch (err) {
      setError(err.message || String(err));
      setSaving(false);
      return;
    }
    remember(LAST_CURRENCY, form.monedha);
    remember(LAST_TRIP, form.udhetimi.trim());
    onSaved();
  }

  return (
    <Modal title={title} onClose={onClose} className="modal--small ptdModal">
      <form className="ptdForm" onSubmit={save}>
        <div className="form-grid form-grid--2col">
          <div className="field field--span2">
            <label>Lloji</label>
            <Toggle label="Lloji" value={form.lloji} options={KINDS} onChange={value => setField("lloji", value)} />
            <p className="ptdHint">{KIND_HINTS[form.lloji]}</p>
          </div>

          <div className="field field--span2">
            <label>Data</label>
            <DatePicker value={form.data} onChange={value => setField("data", value)} />
          </div>

          <div className="field">
            <label htmlFor={`${ids}-roli`}>Kush është (Furnitor, Individ…)</label>
            <input
              id={`${ids}-roli`}
              list={`${ids}-rolet`}
              value={role}
              onChange={e => setField("roli", e.target.value)}
              placeholder={DEFAULT_ROLE}
              maxLength={40}
              autoComplete="off"
            />
            <datalist id={`${ids}-rolet`}>
              {names([{ roli: DEFAULT_ROLE }, { roli: "Individ" }, ...notes], "roli").map(option => (
                <option key={option.id} value={option.name} />
              ))}
            </datalist>
          </div>

          <div className="field">
            <label htmlFor={`${ids}-furnitori`}>{role.trim() || DEFAULT_ROLE}</label>
            <input
              id={`${ids}-furnitori`}
              list={`${ids}-furnitoret`}
              value={form.furnitori}
              onChange={e => setField("furnitori", e.target.value)}
              placeholder="Emri"
              autoComplete="off"
              required
            />
            <datalist id={`${ids}-furnitoret`}>
              {suppliers.map(option => (
                <option key={option.id} value={option.name} />
              ))}
            </datalist>
          </div>

          <div className="field">
            <label htmlFor={`${ids}-shuma`}>Shuma</label>
            <AmountInput id={`${ids}-shuma`} value={form.shuma} onChange={value => setField("shuma", value)} placeholder="0" />
          </div>

          <div className="field">
            <label>Monedha</label>
            <Toggle label="Monedha" value={form.monedha} options={CURRENCY_OPTIONS} onChange={value => setField("monedha", value)} />
          </div>

          {payment && (
            <div className="field field--span2">
              <label>Mënyra e pagesës (nëse doni)</label>
              <Toggle label="Mënyra e pagesës" value={form.menyra} options={METHODS} onChange={value => setField("menyra", value)} optional />
            </div>
          )}

          <div className="field field--span2">
            <label htmlFor={`${ids}-udhetimi`}>Udhëtimi / Marrëveshja (nëse doni)</label>
            <input
              id={`${ids}-udhetimi`}
              list={`${ids}-udhetimet`}
              value={form.udhetimi}
              onChange={e => setField("udhetimi", e.target.value)}
              placeholder="p.sh. Itali, Dhjetor 2026"
              autoComplete="off"
            />
            <datalist id={`${ids}-udhetimet`}>
              {trips.map(option => (
                <option key={option.id} value={option.name} />
              ))}
            </datalist>
          </div>

          <div className="field field--span2">
            <label htmlFor={`${ids}-pershkrimi`}>Përshkrimi (nëse doni)</label>
            <textarea
              id={`${ids}-pershkrimi`}
              value={form.pershkrimi}
              onChange={e => setField("pershkrimi", e.target.value)}
              rows={3}
              placeholder="Çfarë ishte, numri i faturës…"
            />
          </div>
        </div>

        {error && (
          <div className="form-warning ptdSaveError" role="alert">
            Nuk u ruajt. Kontrolloni lidhjen me internetin dhe provoni përsëri.
            <small>{error}</small>
          </div>
        )}

        <div className="footer footer--modal">
          <button className="btnPrimary" type="submit" disabled={!valid || saving}>
            {saving ? <><Spinner />Duke ruajtur…</> : note ? "Ruaj ndryshimet" : "Ruaj"}
          </button>
          <button className="btnSecondary" type="button" onClick={onClose}>
            Anulo
          </button>
        </div>
      </form>
    </Modal>
  );
}
