import { eachDay, todayLocal, ymd, type Ymd } from "./date.ts";
import { commitmentEverReceivedHours } from "./hours.ts";
import { habitMatchesDate } from "./schedule.ts";
import {
  asOf,
  emptyState,
  linkAsOf,
  upsertRev,
  type Commitment,
  type Habit,
  type HabitKind,
  type JourneyState,
  type LifeStatus,
  type Schedule,
} from "./types.ts";

export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

function id(): string {
  return crypto.randomUUID();
}

function requireArc(state: JourneyState, arcId: string) {
  const a = state.arcs.find((x) => x.id === arcId);
  if (!a) throw new DomainError("Arc not found");
  return a;
}

function requireCommitment(state: JourneyState, cid: string) {
  const c = state.commitments.find((x) => x.id === cid);
  if (!c) throw new DomainError("Commitment of Effort not found");
  return c;
}

function requireHabit(state: JourneyState, hid: string) {
  const h = state.habits.find((x) => x.id === hid);
  if (!h) throw new DomainError("Habit not found");
  return h;
}

function validName(name: string): string {
  const n = name.trim();
  if (!n) throw new DomainError("Vague intention is not a Commitment of Effort");
  return n;
}

function validEstimate(hours: number): number {
  if (!Number.isFinite(hours) || hours <= 0) throw new DomainError("Estimate must be a positive number of Hours");
  return hours;
}

export function createArc(state: JourneyState, date: Ymd, name: string): JourneyState {
  const n = name.trim();
  if (!n) throw new DomainError("Arc needs a name");
  return {
    ...state,
    arcs: [
      ...state.arcs,
      { id: id(), name: n, createdOn: date, status: [{ from: date, status: "open" }] },
    ],
  };
}

export function reviseArcName(state: JourneyState, arcId: string, name: string): JourneyState {
  const n = name.trim();
  if (!n) throw new DomainError("Arc needs a name");
  requireArc(state, arcId);
  return {
    ...state,
    arcs: state.arcs.map((a) => (a.id === arcId ? { ...a, name: n } : a)),
  };
}

export function declareArcStatus(state: JourneyState, date: Ymd, arcId: string, status: LifeStatus): JourneyState {
  requireArc(state, arcId);
  return {
    ...state,
    arcs: state.arcs.map((a) =>
      a.id === arcId ? { ...a, status: upsertRev(a.status, { from: date, status }) } : a,
    ),
  };
}

function habitNamesArc(state: JourneyState, arcId: string): boolean {
  for (const h of state.habits) {
    for (const link of h.links) {
      if (link.arcId === arcId) return true;
    }
    for (const mark of Object.values(h.marks)) {
      if (mark.arcId === arcId) return true;
    }
  }
  return false;
}

export function canDiscardArc(state: JourneyState, arcId: string): boolean {
  if (state.commitments.some((c) => c.arcId === arcId)) return false;
  if (habitNamesArc(state, arcId)) return false;
  return true;
}

export function discardArc(state: JourneyState, arcId: string): JourneyState {
  requireArc(state, arcId);
  if (!canDiscardArc(state, arcId)) {
    throw new DomainError("Discard an Arc only when it has no Commitments and is named on no Habit day");
  }
  return { ...state, arcs: state.arcs.filter((a) => a.id !== arcId) };
}

export function createCommitment(
  state: JourneyState,
  date: Ymd,
  input: { name: string; arcId: string; estimate: number },
): JourneyState {
  requireArc(state, input.arcId);
  const name = validName(input.name);
  const estimate = validEstimate(input.estimate);
  const c: Commitment = {
    id: id(),
    name,
    arcId: input.arcId,
    createdOn: date,
    firstEstimate: estimate,
    estimates: [{ from: date, hours: estimate }],
    status: [{ from: date, status: "open" }],
  };
  return { ...state, commitments: [...state.commitments, c] };
}

export function reviseCommitment(
  state: JourneyState,
  date: Ymd,
  id_: string,
  patch: { name?: string; arcId?: string; estimate?: number },
): JourneyState {
  const c = requireCommitment(state, id_);
  if (date < c.createdOn) throw new DomainError("No Hours or revise before the Commitment of Effort exists");
  let next = { ...c };
  if (patch.name !== undefined) next = { ...next, name: validName(patch.name) };
  if (patch.arcId !== undefined) {
    requireArc(state, patch.arcId);
    next = { ...next, arcId: patch.arcId };
  }
  if (patch.estimate !== undefined) {
    const hours = validEstimate(patch.estimate);
    next = { ...next, estimates: upsertRev(next.estimates, { from: date, hours }) };
  }
  return { ...state, commitments: state.commitments.map((x) => (x.id === id_ ? next : x)) };
}

export function declareCommitmentStatus(
  state: JourneyState,
  date: Ymd,
  id_: string,
  status: LifeStatus,
): JourneyState {
  const c = requireCommitment(state, id_);
  if (date < c.createdOn) throw new DomainError("Cannot declare before the Commitment of Effort exists");
  return {
    ...state,
    commitments: state.commitments.map((x) =>
      x.id === id_ ? { ...x, status: upsertRev(x.status, { from: date, status }) } : x,
    ),
  };
}

export function canDiscardCommitment(state: JourneyState, id_: string): boolean {
  return !commitmentEverReceivedHours(state, id_);
}

export function discardCommitment(state: JourneyState, id_: string): JourneyState {
  requireCommitment(state, id_);
  if (!canDiscardCommitment(state, id_)) {
    throw new DomainError("Discard a Commitment of Effort only if it never received Hours");
  }
  const pins: JourneyState["pins"] = {};
  for (const [d, ids] of Object.entries(state.pins)) {
    const next = ids.filter((x) => x !== id_);
    if (next.length) pins[d] = next;
  }
  return { ...state, commitments: state.commitments.filter((c) => c.id !== id_), pins };
}

export function pinCommitment(state: JourneyState, date: Ymd, id_: string): JourneyState {
  const c = requireCommitment(state, id_);
  if (date < c.createdOn) throw new DomainError("Cannot Pin before the Commitment of Effort exists");
  if (asOf(c.status, date) !== "open") {
    throw new DomainError("Cannot Pin onto a day while the Commitment of Effort is not Open");
  }
  const existing = state.pins[date] ?? [];
  if (existing.includes(id_)) throw new DomainError("Already pinned that day");
  return { ...state, pins: { ...state.pins, [date]: [...existing, id_] } };
}

export function removePin(state: JourneyState, date: Ymd, id_: string): JourneyState {
  const existing = state.pins[date] ?? [];
  return { ...state, pins: { ...state.pins, [date]: existing.filter((x) => x !== id_) } };
}

export function setHours(
  state: JourneyState,
  date: Ymd,
  id_: string,
  hours: number | null,
  now: Date = new Date(),
): JourneyState {
  const c = requireCommitment(state, id_);
  if (date < c.createdOn) throw new DomainError("No Hours before the Commitment of Effort exists");
  if (asOf(c.status, ymd(todayLocal(now))) === "complete") {
    throw new DomainError("Hours on a Complete Commitment of Effort freeze unless it is reopened");
  }
  const day = { ...(state.hours[date] ?? {}) };
  if (hours === null || hours === undefined || Number.isNaN(hours)) {
    delete day[id_];
  } else {
    if (hours < 0) throw new DomainError("Hours cannot be negative");
    day[id_] = hours;
  }
  const hoursAll = { ...state.hours };
  if (Object.keys(day).length === 0) delete hoursAll[date];
  else hoursAll[date] = day;
  return { ...state, hours: hoursAll };
}

function validSchedule(s: Schedule): Schedule {
  if (s.mode === "weekdays") {
    if (!s.weekdays || s.weekdays.length === 0) throw new DomainError("Schedule needs named weekdays");
    return { mode: "weekdays", weekdays: [...s.weekdays], boundFrom: s.boundFrom, boundUntil: s.boundUntil };
  }
  if (!s.interval || s.interval < 1) throw new DomainError("Schedule needs every X days");
  return { mode: "every", interval: s.interval, boundFrom: s.boundFrom, boundUntil: s.boundUntil };
}

export function createHabit(
  state: JourneyState,
  date: Ymd,
  input: { name: string; kind: HabitKind; schedule: Schedule; arcId?: string | null },
): JourneyState {
  const name = input.name.trim();
  if (!name) throw new DomainError("Habit needs a name");
  if (input.arcId) requireArc(state, input.arcId);
  const sched = validSchedule(input.schedule);
  const h: Habit = {
    id: id(),
    name,
    kind: input.kind,
    createdOn: date,
    status: [{ from: date, status: "open" }],
    schedules: [{ from: date, ...sched }],
    links: [{ from: date, arcId: input.arcId ?? null }],
    marks: {},
  };
  return { ...state, habits: [...state.habits, h] };
}

export function reviseHabit(
  state: JourneyState,
  date: Ymd,
  hid: string,
  patch: { name?: string; kind?: HabitKind; schedule?: Schedule; arcId?: string | null },
): JourneyState {
  const h = requireHabit(state, hid);
  let next = { ...h };
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) throw new DomainError("Habit needs a name");
    next = { ...next, name };
  }
  if (patch.kind !== undefined) next = { ...next, kind: patch.kind };
  if (patch.schedule !== undefined) {
    const sched = validSchedule(patch.schedule);
    next = { ...next, schedules: upsertRev(next.schedules, { from: date, ...sched }) };
  }
  if (patch.arcId !== undefined) {
    if (patch.arcId) requireArc(state, patch.arcId);
    next = { ...next, links: upsertRev(next.links, { from: date, arcId: patch.arcId }) };
  }
  return { ...state, habits: state.habits.map((x) => (x.id === hid ? next : x)) };
}

export function declareHabitStatus(
  state: JourneyState,
  date: Ymd,
  hid: string,
  status: "open" | "abandoned",
): JourneyState {
  requireHabit(state, hid);
  return {
    ...state,
    habits: state.habits.map((h) =>
      h.id === hid ? { ...h, status: upsertRev(h.status, { from: date, status }) } : h,
    ),
  };
}

export function flipHabit(state: JourneyState, date: Ymd, hid: string): JourneyState {
  const h = requireHabit(state, hid);
  if (!habitMatchesDate(h, date)) throw new DomainError("Habit is not scheduled that Selected date");
  const existing = h.marks[date];
  const defaultChecked = h.kind === "unwanted";
  const checked = existing ? !existing.checked : !defaultChecked;
  const arcId = existing?.arcId ?? linkAsOf(h, date);
  const marks = { ...h.marks, [date]: { checked, arcId } };
  return { ...state, habits: state.habits.map((x) => (x.id === hid ? { ...x, marks } : x)) };
}

export function habitEverMatched(habit: Habit, through: Ymd): boolean {
  for (const d of eachDay(habit.createdOn, through)) {
    if (habitMatchesDate(habit, d)) return true;
  }
  return false;
}

export function canDiscardHabit(habit: Habit, now: Date = new Date()): boolean {
  return !habitEverMatched(habit, ymd(todayLocal(now)));
}

export function discardHabit(state: JourneyState, hid: string, now: Date = new Date()): JourneyState {
  const h = requireHabit(state, hid);
  if (!canDiscardHabit(h, now)) {
    throw new DomainError("Discard a Habit only if it never hit a matching Selected date");
  }
  return { ...state, habits: state.habits.filter((x) => x.id !== hid) };
}

export function setFreeHours(
  state: JourneyState,
  date: Ymd,
  weekday: number,
  weekend: number,
): JourneyState {
  if (!Number.isFinite(weekday) || weekday < 0 || !Number.isFinite(weekend) || weekend < 0) {
    throw new DomainError("Free hours must be set for weekday and weekend");
  }
  return {
    ...state,
    freeHours: upsertRev(state.freeHours, { from: date, weekday, weekend }),
  };
}

export { emptyState };
