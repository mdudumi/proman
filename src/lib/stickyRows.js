// The Totali rows sit at the top of a table, in a section marked data-sticky just under the
// column names, so the results show without scrolling down. Their cells stick there while the
// rows scroll, each row just below the ones above it: this keeps that offset in the row's
// --sticky-top, measured again when the table changes size or its rows change.
// Use it as the table's ref: <table ref={stickyRows}>.
export default function stickyRows(table) {
  if (!table) return undefined;
  const update = () => {
    let top = 0;
    for (const row of table.querySelectorAll(":scope > thead > tr, :scope > [data-sticky] > tr")) {
      row.style.setProperty("--sticky-top", `${top}px`);
      top += row.offsetHeight;
    }
  };
  update();
  const resized = new ResizeObserver(update);
  resized.observe(table);
  // New totals rows (after loading, or for a selection) need their offset too.
  const changed = new MutationObserver(update);
  changed.observe(table, { childList: true, subtree: true });
  return () => {
    resized.disconnect();
    changed.disconnect();
  };
}
