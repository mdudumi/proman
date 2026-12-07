import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { Skeleton, Spinner } from "../components/Loading";
import { CATEGORY_IDS } from "../lib/categoryIds";

// The categories the program itself relies on (src/lib/categoryIds.js): they can't be deleted.
const APP_CATEGORY_IDS = Object.values(CATEGORY_IDS);

// Which column of an entry holds an item of this category.
const entryColumn = categoryId =>
  categoryId === CATEGORY_IDS.MONEDHA
    ? "monedha_id"
    : categoryId === CATEGORY_IDS.BLERESI_SHITESI
      ? "bleresi_shitesi_id"
      : "produkti_id";

// How many entries have one of `ids` in `column`, asked 100 ids at a time to keep requests short.
async function countEntries(column, ids) {
  let total = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const { count, error } = await supabase
      .from("ditor")
      .select("id", { count: "exact", head: true })
      .in(column, ids.slice(i, i + 100));
    if (error) throw error;
    total += count || 0;
  }
  return total;
}

// The database's refusal in words. 23503: something else still points to the row; 23505: the
// name is taken.
function saveError(error) {
  if (error?.code === "23503") {
    return "Nuk mund të fshihet, sepse përdoret ende diku tjetër (p.sh. te mbyllja vjetore). Çaktivizojeni në vend që ta fshini.";
  }
  if (error?.code === "23505") return "Ky emër ekziston tashmë.";
  return `Ndryshimi nuk u ruajt: ${error?.message || error}`;
}

// Placeholder rows for the first load: name bar widths, varied so they don't look like a grid.
const SKELETON_WIDTHS = [120, 90, 150, 105, 135, 80];

export default function KategoriaAdmin() {
  const navigate = useNavigate();

  const [kategoria, setKategoria] = useState([]);
  const [selected, setSelected] = useState(null);

  const [newCat, setNewCat] = useState("");
  const [newItem, setNewItem] = useState("");

  const [editingCatId, setEditingCatId] = useState(null);
  const [editingItemId, setEditingItemId] = useState(null);
  const [editValue, setEditValue] = useState("");

  // False until the first answer: until then placeholder rows stand in for both lists.
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  // The change being saved, for example "add-category" or "delete-<id>": its button shows that
  // it's working, and the other changes wait until it's saved and the list reloaded.
  const [busy, setBusy] = useState("");

  useEffect(() => {
    load();
  }, []);

  async function load(selectedId = selected?.id) {
    const { data, error } = await supabase
      .from("kategoria")
      .select("id, name, kategoria_list(id, name, kategoria_id, is_active)")
      .order("name");

    setHasLoaded(true);

    if (error) {
      console.error(error);
      setLoadError(error.message);
      return;
    }

    setLoadError("");
    const rows = data || [];
    setKategoria(rows);

    if (!rows.length) {
      setSelected(null);
      return;
    }

    if (selectedId) {
      const stillSelected = rows.find((x) => x.id === selectedId);
      setSelected(stillSelected || rows[0]);
    } else {
      setSelected(rows[0]);
    }
  }

  async function change(name, action) {
    if (busy) return;
    setBusy(name);
    try {
      await action();
    } finally {
      setBusy("");
    }
  }

  function addCategory() {
    if (!newCat.trim()) return;

    return change("add-category", async () => {
      const { error } = await supabase.from("kategoria").insert({
        name: newCat.trim(),
      });

      if (error) {
        alert(saveError(error));
        return;
      }

      setNewCat("");
      await load();
    });
  }

  function addItem() {
    if (!newItem.trim() || !selected) return;

    return change("add-item", async () => {
      const { error } = await supabase.from("kategoria_list").insert({
        name: newItem.trim(),
        kategoria_id: selected.id,
      });

      if (error) {
        alert(saveError(error));
        return;
      }

      setNewItem("");
      await load(selected.id);
    });
  }

  function saveCategory(id) {
    if (!editValue.trim()) return;

    return change(`rename-${id}`, async () => {
      const { error } = await supabase
        .from("kategoria")
        .update({ name: editValue.trim() })
        .eq("id", id);

      if (error) {
        alert(saveError(error));
        return;
      }

      setEditingCatId(null);
      setEditValue("");
      await load(id);
    });
  }

  function saveItem(id) {
    if (!editValue.trim()) return;

    return change(`rename-${id}`, async () => {
      const { error } = await supabase
        .from("kategoria_list")
        .update({ name: editValue.trim() })
        .eq("id", id);

      if (error) {
        alert(saveError(error));
        return;
      }

      setEditingItemId(null);
      setEditValue("");
      await load(selected?.id);
    });
  }

  // Deleting is refused while entries use the category or the item, so no entry loses its product,
  // party or Monedha. An item in use can be deactivated instead (Çaktivizo).
  function deleteCategory(cat) {
    if (!cat || busy) return;

    if (APP_CATEGORY_IDS.includes(cat.id)) {
      alert(`Kategoria "${cat.name}" përdoret nga vetë programi dhe nuk mund të fshihet.`);
      return;
    }

    return change(`delete-${cat.id}`, async () => {
      const items = cat.kategoria_list || [];
      let used;
      try {
        used =
          (await countEntries("kategoria_id", [cat.id])) ||
          (await countEntries("produkti_id", items.map(item => item.id)));
      } catch (err) {
        alert(`Kontrolli nuk u krye: ${err.message || err}`);
        return;
      }

      if (used > 0) {
        alert(
          `Kategoria "${cat.name}" përdoret në regjistrime dhe nuk mund të fshihet.\n\n` +
            "Që të mos dalë te regjistrimet e reja, çaktivizoni elementet e saj."
        );
        return;
      }

      const confirmed = window.confirm(
        `A jeni të sigurt që doni ta fshini kategorinë "${cat.name}"?` +
          (items.length ? ` Do të fshihen edhe ${items.length} elementet e saj, që nuk përdoren në asnjë regjistrim.` : "")
      );
      if (!confirmed) return;

      const { error: itemsError } = await supabase
        .from("kategoria_list")
        .delete()
        .eq("kategoria_id", cat.id);

      if (itemsError) {
        alert(saveError(itemsError));
        return;
      }

      const { error } = await supabase
        .from("kategoria")
        .delete()
        .eq("id", cat.id);

      if (error) {
        alert(saveError(error));
        return;
      }

      if (selected?.id === cat.id) {
        setSelected(null);
      }

      await load(selected?.id === cat.id ? null : selected?.id);
    });
  }

  function deleteItem(item) {
    if (!item || !selected || busy) return;

    return change(`delete-${item.id}`, async () => {
      let used;
      try {
        used = await countEntries(entryColumn(selected.id), [item.id]);
      } catch (err) {
        alert(`Kontrolli nuk u krye: ${err.message || err}`);
        return;
      }

      if (used > 0) {
        const times = `${used.toLocaleString("en-US")} ${used === 1 ? "regjistrim" : "regjistrime"}`;
        if (item.is_active === false) {
          alert(`"${item.name}" përdoret në ${times} dhe nuk mund të fshihet. Është i çaktivizuar, ndaj nuk del te regjistrimet e reja.`);
          return;
        }
        const deactivate = window.confirm(
          `"${item.name}" përdoret në ${times} dhe nuk mund të fshihet pa i prishur ato.\n\n` +
            "Ta çaktivizoj? Nuk do të dalë më te regjistrimet e reja dhe te filtrat, ndërsa regjistrimet e vjetra dhe raportet mbeten si janë."
        );
        if (deactivate) await writeActive(item, false);
        return;
      }

      if (!window.confirm(`A jeni të sigurt që doni ta fshini "${item.name}"? Nuk përdoret në asnjë regjistrim.`)) return;

      const { error } = await supabase
        .from("kategoria_list")
        .delete()
        .eq("id", item.id);

      if (error) {
        alert(saveError(error));
        return;
      }

      await load(selected.id);
    });
  }

  // Çaktivizo / Aktivizo. An inactive item stays in its old entries and in the reports, but the
  // entry form and the filters no longer offer it (they list only active items).
  async function writeActive(item, active) {
    const { error } = await supabase
      .from("kategoria_list")
      .update({ is_active: active })
      .eq("id", item.id);

    if (error) {
      alert(saveError(error));
      return;
    }

    await load(selected?.id);
  }

  function toggleActive(item) {
    if (!item || busy) return;
    return change(`active-${item.id}`, () => writeActive(item, item.is_active === false));
  }

  // A button that starts a change: disabled while any change is saving, with a spinner on the one that is.
  function changeButton(name, style, label, onClick) {
    return (
      <button
        style={{ ...style, ...(busy ? busyBtn : {}) }}
        disabled={Boolean(busy)}
        onClick={onClick}
      >
        {busy === name && <Spinner size={12} />}
        {label}
      </button>
    );
  }

  // `status` tells screen readers it's loading, once for the page.
  const skeletonRows = (status) => SKELETON_WIDTHS.map((width, i) => (
    <div key={i} style={row}>
      <div style={rowContent}>
        {status && i === 0 && <span className="sr-only" role="status">Duke ngarkuar…</span>}
        <Skeleton width={width} height={14} />
        <Skeleton width={46} height={28} />
      </div>
    </div>
  ));

  return (
    <div>
      {loadError && (
        <div style={errorBox}>
          Të dhënat nuk u ngarkuan: {loadError}
          {changeButton("reload", secondaryBtn, "Provo përsëri", () => change("reload", () => load()))}
        </div>
      )}

      <div style={grid}>
        <div style={panel}>
          <div style={panelHeader}>
            <h3 style={panelTitle}>Kategoritë</h3>
          </div>

          <div style={formRow}>
            <input
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              placeholder="Shto Kategori"
              style={input}
              onKeyDown={(e) => e.key === "Enter" && addCategory()}
            />
            {changeButton("add-category", primaryBtn, "Shto", addCategory)}
          </div>

          <div aria-busy={!hasLoaded}>
            {!hasLoaded && skeletonRows(true)}

            {kategoria.map((k) => (
              <div
                key={k.id}
                style={{
                  ...row,
                  ...(selected?.id === k.id ? activeRow : {}),
                }}
                onClick={() => setSelected(k)}
                onDoubleClick={() => {
                  setEditingCatId(k.id);
                  setEditValue(k.name);
                }}
              >
                {editingCatId === k.id ? (
                  <input
                    autoFocus
                    value={editValue}
                    readOnly={busy === `rename-${k.id}`}
                    onChange={(e) => setEditValue(e.target.value)}
                    onBlur={() => saveCategory(k.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") saveCategory(k.id);
                      if (e.key === "Escape") {
                        setEditingCatId(null);
                        setEditValue("");
                      }
                    }}
                    style={{ ...editInput, ...(busy === `rename-${k.id}` ? busyBtn : {}) }}
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <div style={rowContent}>
                    <span>{k.name}</span>
                    {changeButton(`delete-${k.id}`, dangerBtn, "Fshi", (e) => {
                      e.stopPropagation();
                      deleteCategory(k);
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div style={panel}>
          <div style={panelHeader}>
            <h3 style={panelTitle}>
              {selected ? `Elementi — ${selected.name}` : hasLoaded ? "Elementet" : <Skeleton width={180} height={16} />}
            </h3>
          </div>

          {selected && (
            <div style={formRow}>
              <input
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                placeholder="Shto element"
                style={input}
                onKeyDown={(e) => e.key === "Enter" && addItem()}
              />
              {changeButton("add-item", primaryBtn, "Shto", addItem)}
            </div>
          )}

          {hasLoaded && !selected && (
            <div style={empty}>Zgjidhni një kategori për të parë elementet e saj</div>
          )}

          {!hasLoaded && <div aria-busy="true">{skeletonRows(false)}</div>}

          {selected?.kategoria_list?.map((i) => (
            <div
              key={i.id}
              style={row}
              onDoubleClick={() => {
                setEditingItemId(i.id);
                setEditValue(i.name);
              }}
            >
              {editingItemId === i.id ? (
                <input
                  autoFocus
                  value={editValue}
                  readOnly={busy === `rename-${i.id}`}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={() => saveItem(i.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveItem(i.id);
                    if (e.key === "Escape") {
                      setEditingItemId(null);
                      setEditValue("");
                    }
                  }}
                  style={{ ...editInput, ...(busy === `rename-${i.id}` ? busyBtn : {}) }}
                />
              ) : (
                <div style={rowContent}>
                  <span style={i.is_active === false ? inactiveName : undefined}>
                    {i.name}
                    {i.is_active === false && <span style={inactiveTag}> (joaktiv)</span>}
                  </span>
                  <div style={rowActions}>
                    {changeButton(
                      `active-${i.id}`,
                      smallBtn,
                      i.is_active === false ? "Aktivizo" : "Çaktivizo",
                      () => toggleActive(i)
                    )}
                    {changeButton(`delete-${i.id}`, dangerBtn, "Fshi", () => deleteItem(i))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================= STYLES ================= */

const topBar = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: 20,
};

const subtitle = {
  fontSize: 13,
  color: "var(--muted)",
  marginTop: 4,
};

const grid = {
  display: "grid",
  gridTemplateColumns: "280px 1fr",
  gap: 20,
};

const panel = {
  background: "var(--panel)",
  border: "1px solid var(--border)",
  borderRadius: 14,
  padding: 16,
};

const panelHeader = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: 12,
};

const panelTitle = {
  margin: 0,
  fontSize: 16,
  fontWeight: 700,
};

const hint = {
  fontSize: 12,
  color: "var(--muted)",
};

const formRow = {
  display: "flex",
  gap: 8,
  marginBottom: 14,
};

const input = {
  flex: 1,
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "#0f1325",
  color: "var(--text)",
};

const editInput = {
  width: "100%",
  padding: "6px 8px",
  borderRadius: 6,
  border: "1px solid var(--accent)",
  background: "#0f1325",
  color: "var(--text)",
};

const row = {
  padding: "8px 10px",
  borderRadius: 8,
  cursor: "pointer",
  marginBottom: 4,
  transition: "background 0.15s",
};

const rowContent = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 12,
};

const activeRow = {
  background: "rgba(79,124,255,0.18)",
};

const empty = {
  fontSize: 13,
  color: "var(--muted)",
  padding: 10,
};

const primaryBtn = {
  padding: "8px 14px",
  borderRadius: 8,
  border: "none",
  background: "var(--accent)",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer",
};

const secondaryBtn = {
  padding: "8px 14px",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text)",
  cursor: "pointer",
  fontWeight: 600,
};

const dangerBtn = {
  padding: "6px 10px",
  borderRadius: 8,
  border: "1px solid rgba(255,255,255,0.08)",
  background: "#7f1d1d",
  color: "#fff",
  cursor: "pointer",
  fontWeight: 600,
  fontSize: 12,
};

const smallBtn = {
  padding: "6px 10px",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text)",
  cursor: "pointer",
  fontWeight: 600,
  fontSize: 12,
};

const rowActions = {
  display: "flex",
  gap: 6,
  flexShrink: 0,
};

/* An item that's been deactivated: still listed, so it can be activated again */
const inactiveName = {
  opacity: 0.55,
};

const inactiveTag = {
  fontSize: 12,
  color: "var(--muted)",
};

/* While a change is saving */
const busyBtn = {
  opacity: 0.6,
  cursor: "progress",
};

const errorBox = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  marginBottom: 16,
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid rgba(255,138,138,0.35)",
  background: "rgba(127,29,29,0.18)",
  color: "#ff8a8a",
  fontSize: 13,
};
