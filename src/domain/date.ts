/** Local calendar day as YYYY-MM-DD. */

export type Ymd = string;

export function todayLocal(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function ymd(d: Date): Ymd {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseYmd(s: Ymd): Date {
  const [y, m, da] = s.split("-").map(Number);
  return new Date(y, m - 1, da);
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function clampToToday(date: Ymd, now: Date = new Date()): Ymd {
  const t = ymd(todayLocal(now));
  return date > t ? t : date;
}

export function isWeekend(date: Ymd): boolean {
  const day = parseYmd(date).getDay();
  return day === 0 || day === 6;
}

export function daysBetween(a: Ymd, b: Ymd): number {
  const ms = parseYmd(b).getTime() - parseYmd(a).getTime();
  return Math.round(ms / 86400000);
}

export function eachDay(from: Ymd, to: Ymd): Ymd[] {
  if (from > to) return [];
  const out: Ymd[] = [];
  let d = parseYmd(from);
  const end = parseYmd(to);
  while (d <= end) {
    out.push(ymd(d));
    d = addDays(d, 1);
  }
  return out;
}

export function labelFor(date: Ymd, now: Date = new Date()): string {
  const d = parseYmd(date);
  const t = todayLocal(now);
  if (sameDay(d, t)) return "Today";
  if (sameDay(d, addDays(t, -1))) return "Yesterday";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

export function cmpYmd(a: Ymd, b: Ymd): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
