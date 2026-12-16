// Dates as the filters and the database take them: "YYYY-MM-DD", in local time. toISOString()
// would give yesterday's date just after midnight.

const pad = n => String(n).padStart(2, "0");

export const toIso = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const todayIso = () => toIso(new Date());

// "2026-12-07" -> "07.12.2026", as the tables show dates
export const formatDate = value => {
  const [year, month, day] = String(value || "").split("-");
  return year && month && day ? `${day}.${month}.${year}` : value;
};

// The periods the date filters offer as one-click buttons, each with its first and last day.
// The week starts on Monday. `now` is there for tests.
export function quickPeriods(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const monday = d - ((now.getDay() + 6) % 7);
  return [
    { key: "sot", label: "Sot", fromDate: toIso(now), toDate: toIso(now) },
    { key: "java", label: "Kjo javë", fromDate: toIso(new Date(y, m, monday)), toDate: toIso(new Date(y, m, monday + 6)) },
    { key: "muaji", label: "Ky muaj", fromDate: toIso(new Date(y, m, 1)), toDate: toIso(new Date(y, m + 1, 0)) },
    { key: "muajiKaluar", label: "Muaji i kaluar", fromDate: toIso(new Date(y, m - 1, 1)), toDate: toIso(new Date(y, m, 0)) },
    { key: "viti", label: "Ky vit", fromDate: `${y}-01-01`, toDate: `${y}-12-31` }
  ];
}
