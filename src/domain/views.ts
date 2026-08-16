import type { Ymd } from "./date.ts";
import { leftoverOnDate } from "./leftover.ts";
import {
  arcHabitProgress,
  arcHoursProgress,
  commitmentProgress,
  habitProgress,
  journeyHabitProgress,
  journeyHoursProgress,
} from "./progress.ts";
import { habitMatchesDate } from "./schedule.ts";
import { asOf, linkAsOf, type Commitment, type Habit, type JourneyState } from "./types.ts";
import { hoursOnDate } from "./hours.ts";

export function dailyPins(state: JourneyState, date: Ymd): Commitment[] {
  const ids = state.pins[date] ?? [];
  return ids
    .map((id) => state.commitments.find((c) => c.id === id))
    .filter((c): c is Commitment => !!c);
}

export function scheduledOpenHabits(state: JourneyState, date: Ymd): Habit[] {
  return state.habits.filter((h) => asOf(h.status, date) === "open" && habitMatchesDate(h, date));
}

export function pinnableCommitments(state: JourneyState, date: Ymd): Commitment[] {
  const pinned = new Set(state.pins[date] ?? []);
  return state.commitments.filter((c) => {
    if (pinned.has(c.id)) return false;
    if (date < c.createdOn) return false;
    return asOf(c.status, date) === "open";
  });
}

export type ProgressRow =
  | { kind: "journey"; hours: { have: number; of: number }; habits: { have: number; of: number } }
  | {
      kind: "arc";
      arcId: string;
      name: string;
      hours: { have: number; of: number };
      habits: { have: number; of: number };
    }
  | {
      kind: "commitment";
      id: string;
      arcId: string;
      name: string;
      hours: { have: number; of: number };
      status: string;
    }
  | {
      kind: "habit";
      id: string;
      name: string;
      habits: { have: number; of: number };
      unlinked: boolean;
    };

export function progressList(state: JourneyState, date: Ymd): ProgressRow[] {
  const rows: ProgressRow[] = [
    {
      kind: "journey",
      hours: journeyHoursProgress(state, date),
      habits: journeyHabitProgress(state, date),
    },
  ];
  const openArcs = state.arcs.filter((a) => a.createdOn <= date && asOf(a.status, date) === "open");
  for (const arc of openArcs) {
    rows.push({
      kind: "arc",
      arcId: arc.id,
      name: arc.name,
      hours: arcHoursProgress(state, arc.id, date),
      habits: arcHabitProgress(state, arc.id, date),
    });
    for (const c of state.commitments.filter((x) => x.arcId === arc.id && x.createdOn <= date)) {
      const st = asOf(c.status, date);
      if (!st) continue;
      rows.push({
        kind: "commitment",
        id: c.id,
        arcId: arc.id,
        name: c.name,
        hours: commitmentProgress(state, c, date),
        status: st,
      });
    }
    for (const h of state.habits.filter(
      (x) => x.createdOn <= date && asOf(x.status, date) === "open" && linkAsOf(x, date) === arc.id,
    )) {
      rows.push({
        kind: "habit",
        id: h.id,
        name: h.name,
        habits: habitProgress(h, date),
        unlinked: false,
      });
    }
  }
  for (const h of state.habits.filter(
    (x) => x.createdOn <= date && asOf(x.status, date) === "open" && linkAsOf(x, date) === null,
  )) {
    rows.push({
      kind: "habit",
      id: h.id,
      name: h.name,
      habits: habitProgress(h, date),
      unlinked: true,
    });
  }
  return rows;
}

export function leftoverLine(state: JourneyState, date: Ymd): number | null {
  return leftoverOnDate(state, date);
}

export function hoursFor(state: JourneyState, date: Ymd, commitmentId: string): number | null {
  return hoursOnDate(state, date, commitmentId);
}
