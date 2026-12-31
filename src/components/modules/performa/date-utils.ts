import { formatMonthLabel } from "@/lib/feed-analytics";

export function buildYearMonthOptions(year: string): Array<{ key: string; label: string; shortLabel: string }> {
  const out: Array<{ key: string; label: string; shortLabel: string }> = [];
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, "0")}`;
    out.push({
      key,
      label: formatMonthLabel(key, false),
      shortLabel: formatMonthLabel(key, true),
    });
  }
  return out;
}

export function shiftMonthsBack(ym: string, monthsBack: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, (m - 1) - monthsBack, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function enumerateMonths(fromMonth: string, toMonth: string): string[] {
  const start = fromMonth <= toMonth ? fromMonth : toMonth;
  const end = fromMonth <= toMonth ? toMonth : fromMonth;
  const [sy, sm] = start.split("-").map(Number);
  const [ey, em] = end.split("-").map(Number);
  const list: string[] = [];
  let y = sy;
  let m = sm;
  while (y < ey || (y === ey && m <= em)) {
    list.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    if (list.length >= 24) break;
  }
  return list;
}
