import { isWeekend, type Ymd } from "./date.ts";
import { hoursLoggedOnDate } from "./hours.ts";
import { freeHoursAsOf, type JourneyState } from "./types.ts";

export function leftoverOnDate(state: JourneyState, date: Ymd): number | null {
  const fh = freeHoursAsOf(state, date);
  if (!fh) return null;
  const cap = isWeekend(date) ? fh.weekend : fh.weekday;
  return cap - hoursLoggedOnDate(state, date);
}
