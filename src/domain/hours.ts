import type { Ymd } from "./date.ts";
import type { Commitment, JourneyState } from "./types.ts";

export function hoursOnDate(state: JourneyState, date: Ymd, commitmentId: string): number | null {
  const v = state.hours[date]?.[commitmentId];
  return v === undefined ? null : v;
}

export function hoursInvestedAsOf(state: JourneyState, c: Commitment, date: Ymd): number {
  let sum = 0;
  for (const [d, by] of Object.entries(state.hours)) {
    if (d < c.createdOn || d > date) continue;
    const h = by[c.id];
    if (h !== undefined) sum += h;
  }
  return sum;
}

export function hoursLoggedOnDate(state: JourneyState, date: Ymd): number {
  const by = state.hours[date];
  if (!by) return 0;
  return Object.values(by).reduce((a, b) => a + b, 0);
}

export function commitmentEverReceivedHours(state: JourneyState, id: string): boolean {
  for (const by of Object.values(state.hours)) {
    if (by[id] !== undefined) return true;
  }
  return false;
}
