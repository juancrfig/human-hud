import type { Ymd } from "./date.ts";

export type LifeStatus = "open" | "complete" | "abandoned";
export type HabitStatus = "open" | "abandoned";
export type HabitKind = "wanted" | "unwanted";

export type StatusRev<T extends string> = { from: Ymd; status: T };

export type EstimateRev = { from: Ymd; hours: number };

export type Schedule = {
  mode: "weekdays" | "every";
  weekdays?: number[];
  interval?: number;
  boundFrom?: Ymd;
  boundUntil?: Ymd;
};

export type ScheduleRev = { from: Ymd } & Schedule;

export type LinkRev = { from: Ymd; arcId: string | null };

export type Arc = {
  id: string;
  name: string;
  createdOn: Ymd;
  status: StatusRev<LifeStatus>[];
};

export type Commitment = {
  id: string;
  name: string;
  arcId: string;
  createdOn: Ymd;
  firstEstimate: number;
  estimates: EstimateRev[];
  status: StatusRev<LifeStatus>[];
};

export type HabitMark = {
  checked: boolean;
  arcId: string | null;
};

export type Habit = {
  id: string;
  name: string;
  kind: HabitKind;
  createdOn: Ymd;
  status: StatusRev<HabitStatus>[];
  schedules: ScheduleRev[];
  links: LinkRev[];
  marks: Record<Ymd, HabitMark>;
};

export type FreeHoursRev = {
  from: Ymd;
  weekday: number;
  weekend: number;
};

export type JourneyState = {
  arcs: Arc[];
  commitments: Commitment[];
  habits: Habit[];
  pins: Record<Ymd, string[]>;
  hours: Record<Ymd, Record<string, number>>;
  freeHours: FreeHoursRev[];
};

export function emptyState(): JourneyState {
  return {
    arcs: [],
    commitments: [],
    habits: [],
    pins: {},
    hours: {},
    freeHours: [],
  };
}

export function asOf<T extends string>(revs: StatusRev<T>[], date: Ymd): T | undefined {
  let cur: T | undefined;
  for (const r of revs) {
    if (r.from <= date) cur = r.status;
  }
  return cur;
}

export function estimateAsOf(c: Commitment, date: Ymd): number {
  let h = c.firstEstimate;
  for (const r of c.estimates) {
    if (r.from <= date) h = r.hours;
  }
  return h;
}

export function scheduleAsOf(h: Habit, date: Ymd): ScheduleRev | null {
  let cur: ScheduleRev | null = null;
  for (const r of h.schedules) {
    if (r.from <= date) cur = r;
  }
  return cur;
}

export function linkAsOf(h: Habit, date: Ymd): string | null {
  let cur: string | null = null;
  for (const r of h.links) {
    if (r.from <= date) cur = r.arcId;
  }
  return cur;
}

export function freeHoursAsOf(state: JourneyState, date: Ymd): FreeHoursRev | null {
  let cur: FreeHoursRev | null = null;
  for (const r of state.freeHours) {
    if (r.from <= date) cur = r;
  }
  return cur;
}

export function upsertRev<T extends { from: Ymd }>(list: T[], next: T): T[] {
  const i = list.findIndex((r) => r.from === next.from);
  if (i >= 0) {
    const copy = list.slice();
    copy[i] = next;
    return copy.sort((a, b) => (a.from < b.from ? -1 : 1));
  }
  return [...list, next].sort((a, b) => (a.from < b.from ? -1 : 1));
}
