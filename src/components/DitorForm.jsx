import { useEffect, useState, forwardRef, useImperativeHandle } from "react";
import { supabase } from "../lib/supabaseClient";
import { CATEGORY_IDS, NOT_ENTRY_CATEGORY_IDS } from "../lib/categoryIds";
import { formatMoney } from "../lib/format";
import { toIso, todayIso } from "../lib/dates";
import { VEPRIMI_OPTIONS, direction } from "../lib/ditorEntries";
import { fetchProducts } from "../lib/produktet";
import SearchSelect from "./SearchSelect";
import AmountInput from "./AmountInput";
import DatePicker from "./DatePicker";
import ClearableSelect from "./ClearableSelect";
import { Spinner } from "./Loading";
import "./DitorForm.css";

// A price per kg more than this many times above or below the product's average gets a warning.
const PRICE_RANGE = 2;

// The date last picked in the add form. It's kept until the page reloads, so the form reopens on it.
let rememberedDate = "";

const DitorForm = forwardRef(function DitorForm(
  { mode = "create", initialData, onSaved, onCancel, hideBottomButton = false },
  ref
) {
  const [kategorite, setKategorite] = useState([]);
  const [produkte, setProdukte] = useState([]);
  const [monedha, setMonedha] = useState([]);
  const [bleresit, setBleresit] = useState([]);
  // The dropdowns show placeholders until their options arrive.
  const [lookupsLoading, setLookupsLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState(() => ({
    data: initialData?.data || rememberedDate || todayIso(),
    kategoria_id: initialData?.kategoria_id || "",
    produkti_id: initialData?.produkti_id || "",
    monedha_id: initialData?.monedha_id || "",
    bleresi_shitesi_id: initialData?.bleresi_shitesi_id || "",
    veprimi: initialData?.veprimi || "Hyrje/Blerje",
    sasia: initialData?.sasia ?? "",
    shuma_input: initialData?.shuma_leke ?? ""
  }));

  useEffect(() => {
    Promise.all([
      supabase.from("kategoria").select("id,name").order("name"),
      supabase.from("kategoria_list").select("id,name")
        .eq("kategoria_id", CATEGORY_IDS.MONEDHA)
        .eq("is_active", true)
        .order("sort_order"),
      supabase.from("kategoria_list").select("id,name")
        .eq("kategoria_id", CATEGORY_IDS.BLERESI_SHITESI)
        .eq("is_active", true)
        .order("sort_order"),
      // Either field can be picked first: a category narrows the product list, a product fills in its category.
      supabase.from("kategoria_list").select("id,name,kategoria_id")
        .eq("is_active", true)
        .not("kategoria_id", "in", `(${NOT_ENTRY_CATEGORY_IDS.join(",")})`)
        .order("name")
    ])
      .then(([kategoriteRes, monedhaRes, bleresitRes, produkteRes]) => {
        [kategoriteRes, monedhaRes, bleresitRes, produkteRes].forEach(res => res.error && console.error(res.error));

        // Every category except currencies and buyers/sellers, which have their own fields. Tjetër included.
        setKategorite((kategoriteRes.data || []).filter(k => !NOT_ENTRY_CATEGORY_IDS.includes(k.id)));
        setMonedha(monedhaRes.data || []);
        setBleresit(bleresitRes.data || []);
        setProdukte(produkteRes.data || []);

        // A new entry starts with the usual currency and buyer/seller.
        if (mode !== "create") return;
        const named = (list, name) => (list || []).find(item => item.name.trim().toLocaleLowerCase() === name)?.id;
        const monedhaId = named(monedhaRes.data, "leke kesh");
        const bleresiId = named(bleresitRes.data, "blerje nga fshataret");
        setForm(prev => ({
          ...prev,
          monedha_id: prev.monedha_id || monedhaId || "",
          bleresi_shitesi_id: prev.bleresi_shitesi_id || bleresiId || ""
        }));
      })
      .catch(err => console.error(err))
      .finally(() => setLookupsLoading(false));
  }, [mode]);

  // Without a category, list the products of every category shown in the Kategoria list.
  const kategoriaProdukte = form.kategoria_id
    ? produkte.filter(p => String(p.kategoria_id) === String(form.kategoria_id))
    : produkte.filter(p => kategorite.some(k => String(k.id) === String(p.kategoria_id)));

  function setField(name, value) {
    if (name === "data" && mode === "create") rememberedDate = value;

    setForm(prev => {
      let next;
      if (name === "produkti_id") {
        const produkti = produkte.find(p => String(p.id) === String(value));
        next = { ...prev, produkti_id: value, kategoria_id: produkti?.kategoria_id ?? prev.kategoria_id };
      } else if (name === "kategoria_id") {
        // Keep the product only if it belongs to the new category.
        const produkti = produkte.find(p => String(p.id) === String(prev.produkti_id));
        const keepProdukti = produkti && String(produkti.kategoria_id) === String(value);
        next = { ...prev, kategoria_id: value, produkti_id: keepProdukti ? prev.produkti_id : "" };
      } else {
        next = { ...prev, [name]: value };
      }

      // Tjetër entries are money movements. The database needs a quantity above 0, so it's fixed
      // at 1; the reports never count a Tjetër quantity as kilograms.
      if (next.kategoria_id === CATEGORY_IDS.TJETER) return { ...next, sasia: "1" };
      if (prev.kategoria_id === CATEGORY_IDS.TJETER) return { ...next, sasia: "" };
      return next;
    });
  }

  const isTjeter = form.kategoria_id === CATEGORY_IDS.TJETER;

  // 👉 values
  const sasia = Number(form.sasia || 0);
  const shuma_leke = Number(form.shuma_input || 0);

  // 👉 calculated field
  const cmimi_njesi =
    sasia > 0 ? formatMoney(shuma_leke / sasia) : "";

  // The product's average price per kg over the last 12 months, bought and sold, to catch a typing
  // mistake (a zero too many or too few) before it's saved. Only a warning: saving still works.
  const [average, setAverage] = useState(null);
  useEffect(() => {
    const produktiId = form.produkti_id;
    if (!produktiId || isTjeter) return;
    let current = true;
    const yearAgo = new Date();
    yearAgo.setFullYear(yearAgo.getFullYear() - 1);
    fetchProducts({ produkti_id: produktiId, fromDate: toIso(yearAgo) })
      .then(rows => {
        const row = rows.find(r => String(r.produktiId) === String(produktiId));
        if (current) setAverage({ produktiId, hyrje: row?.kostoHyrje ?? null, dalje: row?.kostoDalje ?? null });
      })
      // The check helps, it isn't needed: without the average, there's just no warning.
      .catch(err => console.error(err));
    return () => {
      current = false;
    };
  }, [form.produkti_id, isTjeter]);

  const sold = direction(form.veprimi) === "Shitje/Dalje";
  const bought = direction(form.veprimi) === "Hyrje/Blerje";
  const usualPrice =
    average && String(average.produktiId) === String(form.produkti_id) && !isTjeter && (sold || bought)
      ? sold ? average.dalje : average.hyrje
      : null;
  const unitPrice = sasia > 0 && shuma_leke > 0 ? shuma_leke / sasia : null;
  const priceWarning =
    usualPrice && unitPrice && (unitPrice > usualPrice * PRICE_RANGE || unitPrice < usualPrice / PRICE_RANGE)
      ? `Kujdes: ${formatMoney(unitPrice)} lekë/kg është larg çmimit mesatar të ${sold ? "shitjes" : "blerjes"} ` +
        `së këtij produkti në 12 muajt e fundit (${formatMoney(usualPrice)} lekë/kg). Kontrolloni sasinë dhe shumën.`
      : "";

  const isValid =
    form.kategoria_id &&
    form.produkti_id &&
    form.monedha_id &&
    form.bleresi_shitesi_id &&
    form.veprimi &&
    sasia > 0 &&
    shuma_leke > 0;

  async function save() {
    if (!isValid || saving) return;

    setSaving(true);

    const payload = {
      data: form.data,
      kategoria_id: form.kategoria_id,
      produkti_id: form.produkti_id,
      monedha_id: form.monedha_id,
      bleresi_shitesi_id: form.bleresi_shitesi_id,
      veprimi: form.veprimi,
      sasia,
      shuma_leke
    };

    const res =
      mode === "edit"
        ? await supabase.from("ditor").update(payload).eq("id", initialData?.id)
        : await supabase.from("ditor").insert(payload);

    if (res.error) {
      alert(res.error.message);
      setSaving(false);
      return;
    }

    if (mode !== "edit") {
      // The next entry starts with a new category choice; date, currency, buyer/seller and action stay.
      setForm(prev => ({
        ...prev,
        kategoria_id: "",
        produkti_id: "",
        sasia: "",
        shuma_input: ""
      }));
    }

    setSaving(false);
    onSaved?.();
  }

  useImperativeHandle(
    ref,
    () => ({
      submit: () => save(),
      canSubmit: isValid && !saving,
      isSaving: saving
    }),
    [isValid, saving, form]
  );

  const isModal = mode === "edit";

  return (
    <div className={`card ${isModal ? "card--modal" : ""}`}>
      <form
        onSubmit={e => {
          e.preventDefault();
          save();
        }}
      >
        <div className={`form-grid ${isModal ? "form-grid--3col" : "form-grid--2col"}`}>
          <div className="field">
            <label>Data</label>
            <DatePicker value={form.data} onChange={value => setField("data", value)} />
          </div>

          <div className="field">
            <label>Kategoria</label>
            <SearchSelect
              value={form.kategoria_id}
              onChange={value => setField("kategoria_id", value)}
              options={kategorite}
              loading={lookupsLoading}
            />
          </div>

          <div className="field">
            <label>Produkti</label>
            <SearchSelect
              value={form.produkti_id}
              onChange={value => setField("produkti_id", value)}
              options={kategoriaProdukte}
              loading={lookupsLoading}
            />
          </div>

          <div className="field">
            <label>Monedha</label>
            <SearchSelect
              value={form.monedha_id}
              onChange={value => setField("monedha_id", value)}
              options={monedha}
              loading={lookupsLoading}
            />
          </div>

          <div className="field field--span2">
            <label>Blerësi / Shitësi</label>
            <SearchSelect
              value={form.bleresi_shitesi_id}
              onChange={value => setField("bleresi_shitesi_id", value)}
              options={bleresit}
              loading={lookupsLoading}
            />
          </div>

          <div className="field">
            <label>Veprimi</label>
            <ClearableSelect value={form.veprimi} onChange={value => setField("veprimi", value)}>
              <option value="">Zgjidh</option>
              {VEPRIMI_OPTIONS.map(veprimi => (
                <option key={veprimi} value={veprimi}>
                  {veprimi}
                </option>
              ))}
            </ClearableSelect>
          </div>

          <div className="field">
            <label>{isTjeter ? "Sasia (nuk llogaritet si kg)" : "Sasia"}</label>
            <AmountInput
              value={form.sasia}
              onChange={value => setField("sasia", value)}
              readOnly={isTjeter}
              className={isTjeter ? "input-readonly" : undefined}
            />
          </div>

          <div className="field">
            <label>Shuma (ALL)</label>
            <AmountInput value={form.shuma_input} onChange={value => setField("shuma_input", value)} />
          </div>

          {/* A price per kg means nothing for Tjetër's money movements. */}
          {!isTjeter && (
            <div className="field">
              <label>
                Çmimi për njësi (ALL)
              </label>
              <input
                type="text"
                value={cmimi_njesi}
                readOnly
                className="amount-input input-readonly"
              />
            </div>
          )}
        </div>

        {priceWarning && (
          <div className="form-warning" role="status">
            {priceWarning}
          </div>
        )}

        {!hideBottomButton && (
          <div className={`footer ${isModal ? "footer--modal" : ""}`}>
            <button className="btnPrimary" type="submit" disabled={!isValid || saving}>
              {saving ? <><Spinner />Duke ruajtur…</> : isModal ? "Ruaj ndryshimet" : "Shto të dhënë"}
            </button>

            {isModal && (
              <button className="btnSecondary" type="button" onClick={onCancel}>
                Anulo
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
});

export default DitorForm;
