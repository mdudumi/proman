import { Spinner } from "./Loading";

/** "Eksporto Excel" and "Eksporto PDF"; the one being prepared (useExport) shows a spinner. */
export default function ExportButtons({ exporting, disabled, onExport }) {
  return (
    <div className="dtExportActions">
      {[["excel", "Eksporto Excel"], ["pdf", "Eksporto PDF"]].map(([kind, label]) => (
        <button className="dtExportBtn" key={kind} onClick={() => onExport(kind)} disabled={disabled || Boolean(exporting)}>
          {exporting === kind ? <><Spinner />Duke përgatitur…</> : label}
        </button>
      ))}
    </div>
  );
}
