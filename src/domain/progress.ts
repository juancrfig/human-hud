import { eachDay, type Ymd } from "./date.ts";
import { hoursInvestedAsOf } from "./hours.ts";
import { habitMatchesDate } from "./schedule.ts";
import {
  asOf,
  estimateAsOf,
  linkAsOf,
  type Commitment,
  type Habit,
  type JourneyState,
} from "./types.ts";

export type TwoNumbers = { have: number; of: number };

export function commitmentProgress(state: JourneyState, c: Commitment, date: Ymd): TwoNumbers {
  return { have: hoursInvestedAsOf(state, c, date), of: estimateAsOf(c, date) };
}

export function habitDayChecked(habit: Habit, date: Ymd): boolean {
  const mark = habit.marks[date];
  if (mark) return mark.checked;
  return habit.kind === "unwanted";
}

export function habitProgress(habit: Habit, through: Ymd): TwoNumbers {
  const start = habit.createdOn;
  let matching = 0;
  let kept = 0;
  for (const d of eachDay(start, through)) {
    if (!habitMatchesDate(habit, d)) continue;
    matching += 1;
    if (habitDayChecked(habit, d)) kept += 1;
  }
  return { have: kept, of: matching };
}

function livingCommitments(state: JourneyState, arcId: string, date: Ymd): Commitment[] {
  return state.commitments.filter((c) => {
    if (c.arcId !== arcId) return false;
    const st = asOf(c.status, date);
    return st === "open" || st === "complete";
  });
}

export function arcHoursProgress(state: JourneyState, arcId: string, date: Ymd): TwoNumbers {
  let have = 0;
  let of = 0;
  for (const c of livingCommitments(state, arcId, date)) {
    const p = commitmentProgress(state, c, date);
    have += p.have;
    of += p.of;
  }
  return { have, of };
}

export function arcHabitProgress(state: JourneyState, arcId: string, date: Ymd): TwoNumbers {
  let matching = 0;
  let kept = 0;
  for (const h of state.habits) {
    for (const d of eachDay(h.createdOn, date)) {
      if (!habitMatchesDate(h, d)) continue;
      const tagged = h.marks[d]?.arcId ?? linkAsOf(h, d);
      if (tagged !== arcId) continue;
      matching += 1;
      if (habitDayChecked(h, d)) kept += 1;
    }
  }
  return { have: kept, of: matching };
}

export function journeyHoursProgress(state: JourneyState, date: Ymd): TwoNumbers {
  let have = 0;
  let of = 0;
  for (const arc of state.arcs) {
    if (asOf(arc.status, date) !== "open") continue;
    const p = arcHoursProgress(state, arc.id, date);
    have += p.have;
    of += p.of;
  }
  return { have, of };
}

export function journeyHabitProgress(state: JourneyState, date: Ymd): TwoNumbers {
  let have = 0;
  let of = 0;
  for (const h of state.habits) {
    if (asOf(h.status, date) !== "open") continue;
    const p = habitProgress(h, date);
    have += p.have;
    of += p.of;
  }
  return { have, of };
}
