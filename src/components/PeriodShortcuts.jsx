import { quickPeriods } from "../lib/dates";
import "./PeriodShortcuts.css";

/**
 * One-click periods for the Nga/Në filters: Sot, Kjo javë, Ky muaj, Muaji i kaluar, Ky vit.
 * The button whose dates are the ones set shows as pressed; clicking it again clears the dates.
 * `onChange` gets { fromDate, toDate }.
 */
export default function PeriodShortcuts({ fromDate, toDate, onChange }) {
  return (
    <div className="periodShortcuts" role="group" aria-label="Periudha">
      {quickPeriods().map(period => {
        const active = period.fromDate === fromDate && period.toDate === toDate;
        return (
          <button
            key={period.key}
            type="button"
            className="periodShortcut"
            aria-pressed={active}
            title={active ? "Hiq periudhën" : undefined}
            onClick={() =>
              onChange(active ? { fromDate: "", toDate: "" } : { fromDate: period.fromDate, toDate: period.toDate })
            }
          >
            {period.label}
          </button>
        );
      })}
    </div>
  );
}
