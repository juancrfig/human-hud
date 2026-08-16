import { describe, expect, it } from "vitest";
import { leftoverOnDate } from "./leftover.ts";
import {
  canDiscardArc,
  canDiscardCommitment,
  canDiscardHabit,
  createArc,
  createCommitment,
  createHabit,
  declareArcStatus,
  declareCommitmentStatus,
  discardArc,
  discardCommitment,
  discardHabit,
  DomainError,
  emptyState,
  flipHabit,
  pinCommitment,
  removePin,
  reviseCommitment,
  setFreeHours,
  setHours,
} from "./mutations.ts";
import { habitMatchesDate } from "./schedule.ts";
import { asOf, estimateAsOf } from "./types.ts";
import { parseYmd } from "./date.ts";
import { progressList } from "./views.ts";
import {
  arcHoursProgress,
  commitmentProgress,
  habitProgress,
  journeyHabitProgress,
  journeyHoursProgress,
} from "./progress.ts";
import { reviseHabit } from "./mutations.ts";

const D = "2026-08-10";
const D2 = "2026-08-11";
const D3 = "2026-08-12";

function seeded() {
  let s = emptyState();
  s = createArc(s, D, "Degree");
  const arc = s.arcs[0]!;
  s = createCommitment(s, D, { name: "Thesis chapter", arcId: arc.id, estimate: 10 });
  return { s, arc, c: s.commitments[0]! };
}

describe("Arc", () => {
  it("creates with a name only and may be empty", () => {
    const s = createArc(emptyState(), D, "Piano");
    expect(s.arcs[0]!.name).toBe("Piano");
    expect(asOf(s.arcs[0]!.status, D)).toBe("open");
    expect(canDiscardArc(s, s.arcs[0]!.id)).toBe(true);
  });

  it("declares Open, Complete, or Abandoned (not from children)", () => {
    let { s, arc, c } = seeded();
    s = declareCommitmentStatus(s, D, c.id, "complete");
    expect(asOf(s.arcs[0]!.status, D)).toBe("open");
    s = declareArcStatus(s, D, arc.id, "complete");
    expect(asOf(s.arcs[0]!.status, D)).toBe("complete");
  });

  it("refuses discard when it has a Commitment", () => {
    const { s, arc } = seeded();
    expect(canDiscardArc(s, arc.id)).toBe(false);
    expect(() => discardArc(s, arc.id)).toThrow(DomainError);
  });
});

describe("Commitment of Effort", () => {
  it("sets First estimate at create and keeps it when revised", () => {
    let { s, c } = seeded();
    s = reviseCommitment(s, D2, c.id, { estimate: 20 });
    const next = s.commitments[0]!;
    expect(next.firstEstimate).toBe(10);
    expect(estimateAsOf(next, D)).toBe(10);
    expect(estimateAsOf(next, D2)).toBe(20);
  });

  it("rejects a vague intention", () => {
    const s = createArc(emptyState(), D, "X");
    expect(() => createCommitment(s, D, { name: "  ", arcId: s.arcs[0]!.id, estimate: 4 })).toThrow(DomainError);
  });

  it("does not auto-complete at the estimate", () => {
    let { s, c } = seeded();
    s = setHours(s, D, c.id, 10);
    expect(asOf(s.commitments[0]!.status, D)).toBe("open");
  });

  it("discards only if it never received Hours", () => {
    let { s, c } = seeded();
    expect(canDiscardCommitment(s, c.id)).toBe(true);
    s = setHours(s, D, c.id, 1);
    expect(canDiscardCommitment(s, c.id)).toBe(false);
    expect(() => discardCommitment(s, c.id)).toThrow(DomainError);
    s = setHours(s, D, c.id, null);
    expect(canDiscardCommitment(s, c.id)).toBe(true);
    s = discardCommitment(s, c.id);
    expect(s.commitments).toHaveLength(0);
  });

  it("refuses Hours before the Commitment exists", () => {
    const { s, c } = seeded();
    expect(() => setHours(s, "2026-08-01", c.id, 1)).toThrow(DomainError);
  });

  it("freezes Hours while Complete", () => {
    let { s, c } = seeded();
    s = setHours(s, D, c.id, 2);
    s = declareCommitmentStatus(s, D2, c.id, "complete");
    const now = parseYmd(D3);
    expect(() => setHours(s, D2, c.id, 3, now)).toThrow(DomainError);
    expect(() => setHours(s, D, c.id, 9, now)).toThrow(DomainError);
    s = declareCommitmentStatus(s, D3, c.id, "open");
    s = setHours(s, D3, c.id, 1, now);
    expect(s.hours[D3]![c.id]).toBe(1);
  });
});

describe("Pin", () => {
  it("pins Open Commitments in add order and remove is not abandon", () => {
    let { s, arc, c } = seeded();
    s = createCommitment(s, D, { name: "Lab", arcId: arc.id, estimate: 4 });
    const c2 = s.commitments[1]!;
    s = pinCommitment(s, D, c.id);
    s = pinCommitment(s, D, c2.id);
    expect(s.pins[D]).toEqual([c.id, c2.id]);
    s = removePin(s, D, c.id);
    expect(s.pins[D]).toEqual([c2.id]);
    expect(asOf(s.commitments[0]!.status, D)).toBe("open");
  });

  it("keeps the pin when declared Complete that day", () => {
    let { s, c } = seeded();
    s = pinCommitment(s, D, c.id);
    s = declareCommitmentStatus(s, D, c.id, "complete");
    expect(s.pins[D]).toContain(c.id);
  });

  it("cannot pin onto a later day while not Open", () => {
    let { s, c } = seeded();
    s = declareCommitmentStatus(s, D, c.id, "complete");
    expect(() => pinCommitment(s, D2, c.id)).toThrow(DomainError);
  });

  it("does not require a Pin to log Hours", () => {
    let { s, c } = seeded();
    s = setHours(s, D, c.id, 3);
    expect(s.hours[D]![c.id]).toBe(3);
    expect(s.pins[D]).toBeUndefined();
  });
});

describe("Habit", () => {
  it("Wanted starts unchecked; Unwanted starts checked; scheduled day never opened still counts", () => {
    let s = createArc(emptyState(), D, "Life");
    s = createHabit(s, D, {
      name: "Walk",
      kind: "wanted",
      schedule: { mode: "weekdays", weekdays: [1, 2, 3, 4, 5, 6, 0] },
    });
    s = createHabit(s, D, {
      name: "Smoke",
      kind: "unwanted",
      schedule: { mode: "weekdays", weekdays: [1, 2, 3, 4, 5, 6, 0] },
    });
    const walk = s.habits[0]!;
    const smoke = s.habits[1]!;
    expect(habitProgress(walk, D)).toEqual({ have: 0, of: 1 });
    expect(habitProgress(smoke, D)).toEqual({ have: 1, of: 1 });
    s = flipHabit(s, D, walk.id);
    expect(habitProgress(s.habits[0]!, D)).toEqual({ have: 1, of: 1 });
  });

  it("schedule change applies from that Selected date forward", () => {
    let s = emptyState();
    s = createHabit(s, D, {
      name: "Practice",
      kind: "wanted",
      schedule: { mode: "weekdays", weekdays: [1] },
    });
    const hid = s.habits[0]!.id;
    s = reviseHabit(s, D2, hid, { schedule: { mode: "weekdays", weekdays: [2] } });
    expect(habitMatchesDate(s.habits[0]!, D)).toBe(parseYmdDow(D) === 1);
    expect(habitMatchesDate(s.habits[0]!, D2)).toBe(parseYmdDow(D2) === 2);
  });

  it("is never Complete; discard only if it never hit a matching day", () => {
    let s = emptyState();
    s = createHabit(s, D, {
      name: "Later",
      kind: "wanted",
      schedule: { mode: "weekdays", weekdays: [1], boundFrom: "2099-01-01" },
    });
    expect(canDiscardHabit(s.habits[0]!, parseYmd(D))).toBe(true);
    s = discardHabit(s, s.habits[0]!.id, parseYmd(D));
    expect(s.habits).toHaveLength(0);
    s = createHabit(s, D, {
      name: "Daily",
      kind: "wanted",
      schedule: { mode: "every", interval: 1 },
    });
    expect(canDiscardHabit(s.habits[0]!, parseYmd(D))).toBe(false);
  });

  it("refuses Discard from a past Selected date if a later day already matched", () => {
    const today = parseYmd("2026-08-16");
    let s = emptyState();
    s = createHabit(s, "2026-08-16", {
      name: "Daily",
      kind: "wanted",
      schedule: { mode: "every", interval: 1 },
    });
    const hid = s.habits[0]!.id;
    expect(canDiscardHabit(s.habits[0]!, today)).toBe(false);
    expect(() => discardHabit(s, hid, today)).toThrow(DomainError);
  });

  it("every X days matches from the version origin", () => {
    let s = emptyState();
    s = createHabit(s, D, {
      name: "Interval",
      kind: "wanted",
      schedule: { mode: "every", interval: 3 },
    });
    const h = s.habits[0]!;
    expect(habitMatchesDate(h, D)).toBe(true);
    expect(habitMatchesDate(h, D2)).toBe(false);
    expect(habitMatchesDate(h, "2026-08-13")).toBe(true);
  });
});

function parseYmdDow(s: string): number {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

describe("Free hours and Leftover", () => {
  it("has no Leftover until both numbers are set", () => {
    const { s } = seeded();
    expect(leftoverOnDate(s, D)).toBeNull();
  });

  it("Leftover is Free hours minus Hours that day and may go below zero", () => {
    let { s, c } = seeded();
    s = setFreeHours(s, D, 8, 4);
    s = setHours(s, D, c.id, 10);
    // 2026-08-10 is Monday
    expect(leftoverOnDate(s, D)).toBe(-2);
  });

  it("edit applies from that Selected date forward", () => {
    let { s, c } = seeded();
    s = setFreeHours(s, D, 8, 4);
    s = setFreeHours(s, D2, 2, 2);
    s = setHours(s, D, c.id, 1);
    s = setHours(s, D2, c.id, 1);
    expect(leftoverOnDate(s, D)).toBe(7);
    expect(leftoverOnDate(s, D2)).toBe(1);
  });
});

describe("Progress", () => {
  it("never blends hours and habits; Arc has no estimate of its own", () => {
    let { s, arc, c } = seeded();
    s = setHours(s, D, c.id, 4);
    s = createHabit(s, D, {
      name: "Read",
      kind: "wanted",
      schedule: { mode: "every", interval: 1 },
      arcId: arc.id,
    });
    const hours = commitmentProgress(s, s.commitments[0]!, D);
    expect(hours).toEqual({ have: 4, of: 10 });
    const arcH = arcHoursProgress(s, arc.id, D);
    expect(arcH).toEqual({ have: 4, of: 10 });
    const jh = journeyHoursProgress(s, D);
    expect(jh).toEqual({ have: 4, of: 10 });
    expect(journeyHabitProgress(s, D).of).toBe(1);
  });

  it("drops Abandoned children's Hours from the Arc fraction", () => {
    let { s, arc, c } = seeded();
    s = setHours(s, D, c.id, 5);
    s = createCommitment(s, D, { name: "Side", arcId: arc.id, estimate: 20 });
    const side = s.commitments[1]!;
    s = setHours(s, D, side.id, 8);
    s = declareCommitmentStatus(s, D, side.id, "abandoned");
    expect(arcHoursProgress(s, arc.id, D)).toEqual({ have: 5, of: 10 });
  });

  it("omits Arcs, Commitments, and Habits that did not exist yet", () => {
    let s = emptyState();
    s = createArc(s, D2, "Later");
    const arc = s.arcs[0]!;
    s = createCommitment(s, D2, { name: "After", arcId: arc.id, estimate: 5 });
    s = createHabit(s, D2, {
      name: "New",
      kind: "wanted",
      schedule: { mode: "every", interval: 1 },
    });
    expect(asOf(arc.status, D)).toBeUndefined();
    const earlier = progressList(s, D);
    expect(earlier.filter((r) => r.kind !== "journey")).toHaveLength(0);
    const later = progressList(s, D2);
    expect(later.some((r) => r.kind === "arc" && r.name === "Later")).toBe(true);
    expect(later.some((r) => r.kind === "commitment" && r.name === "After")).toBe(true);
    expect(later.some((r) => r.kind === "habit" && r.name === "New")).toBe(true);
  });

  it("Journey hours use Open Arcs only", () => {
    let { s, arc, c } = seeded();
    s = setHours(s, D, c.id, 3);
    s = declareArcStatus(s, D, arc.id, "abandoned");
    expect(journeyHoursProgress(s, D)).toEqual({ have: 0, of: 0 });
  });
});
