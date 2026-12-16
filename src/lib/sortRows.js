/**
 * Table rows sorted by `sort` = { key, dir }, with dir "asc" or "desc", as the sortable tables
 * (Produktet, Blerësit/Shitësit) order them when a column header is clicked. Without a key they
 * go by name, `nameKey`. Rows with nothing in the sorted column (null, shown as "—") come last
 * either way, and equal rows keep the name order.
 */
export function sortRows(rows, { key, dir }, nameKey) {
  const byName = (a, b) => String(a[nameKey]).localeCompare(String(b[nameKey]));
  const sorted = [...rows];
  if (!key) return sorted.sort(byName);
  const sign = dir === "asc" ? 1 : -1;
  return sorted.sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (x == null || y == null) return (x == null) - (y == null) || byName(a, b);
    const order = typeof x === "string" ? x.localeCompare(y) : x - y;
    return order * sign || byName(a, b);
  });
}

// Clicking a column header: A to Z (or smallest first), then Z to A, then back to the original order.
export const nextSort = (prev, key) =>
  prev.key !== key ? { key, dir: "asc" } : prev.dir === "asc" ? { key, dir: "desc" } : { key: null, dir: "asc" };
