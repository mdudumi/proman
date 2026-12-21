import { useState } from "react";

/**
 * An export that takes a moment (Excel or PDF): `exporting` says which one is being prepared,
 * "excel" or "pdf", or "" when none is; `run(kind, work)` runs it, and says so if it fails.
 */
export default function useExport() {
  const [exporting, setExporting] = useState("");
  async function run(kind, work) {
    setExporting(kind);
    try {
      await work();
    } catch (err) {
      console.error(err);
      alert(`Eksporti nuk u krye: ${err.message || err}`);
    } finally {
      setExporting("");
    }
  }
  return [exporting, run];
}
