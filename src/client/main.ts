import { addDays, clampToToday, labelFor, parseYmd, sameDay, todayLocal, ymd, type Ymd } from "../domain/date.ts";
import {
  canDiscardArc,
  canDiscardCommitment,
  canDiscardHabit,
  createArc,
  createCommitment,
  createHabit,
  declareArcStatus,
  declareCommitmentStatus,
  declareHabitStatus,
  discardArc,
  discardCommitment,
  discardHabit,
  DomainError,
  flipHabit,
  pinCommitment,
  removePin,
  reviseArcName,
  reviseCommitment,
  reviseHabit,
  setFreeHours,
  setHours,
} from "../domain/mutations.ts";
import { habitDayChecked } from "../domain/progress.ts";
import { asOf, estimateAsOf, freeHoursAsOf, type JourneyState, type Schedule } from "../domain/types.ts";
import { dailyPins, leftoverLine, pinnableCommitments, progressList, scheduledOpenHabits } from "../domain/views.ts";
import { hoursOnDate } from "../domain/hours.ts";
import { initMesh } from "./mesh.js";
import { activeStore, isLocal } from "./store.ts";

const ROOMS = ["Health", "Journey", "Money"] as const;
type Room = (typeof ROOMS)[number];
const ICONS: Record<Room, string> = {
  Health:
    '<svg class="icon" viewBox="0 0 24 24"><path d="M4 13c2-5 4-7 8-3 4-4 6-2 8 3-1 5-5 8-8 8s-7-3-8-8z"/></svg>',
  Journey:
    '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 8l3 7-7-3 4-4z"/></svg>',
  Money:
    '<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 7v10M9.5 9.5c.6-1 4-1.4 4 .6s-4 1.2-4 2.6 3.4 1.6 4 .5"/></svg>',
};

const mesh = initMesh(document.getElementById("mesh") as HTMLCanvasElement);
const store = activeStore();

let state: JourneyState;
let room: Room = "Journey";
let selected: Ymd = ymd(todayLocal());
let calOpen = false;
let calMonth: Date | null = null;
let err = "";
let form: "none" | "arc" | "commitment" | "habit" | "free" | "pin" = "none";
let inspect: { type: "arc" | "commitment" | "habit"; id: string } | null = null;

function scheme(): "dark" | "light" {
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function calendarHTML(sel: Date, monthDate: Date): string {
  const t = todayLocal();
  const y = monthDate.getFullYear(),
    m = monthDate.getMonth();
  const start = new Date(y, m, 1).getDay();
  const days = new Date(y, m + 1, 0).getDate();
  const cells: string[] = [];
  for (const d of ["S", "M", "T", "W", "T", "F", "S"]) cells.push(`<div class="dow">${d}</div>`);
  for (let i = 0; i < start; i++) cells.push(`<div class="d off"></div>`);
  for (let day = 1; day <= days; day++) {
    const dt = new Date(y, m, day);
    const future = dt > t;
    const selDay = sameDay(dt, sel);
    cells.push(
      `<button class="d ${future ? "future" : ""} ${selDay ? "sel" : ""}" data-pick="${ymd(dt)}" ${future ? "disabled" : ""}>${day}</button>`,
    );
  }
  const title = monthDate.toLocaleString(undefined, { month: "long", year: "numeric" });
  const prevM = new Date(y, m - 1, 1);
  const nextM = new Date(y, m + 1, 1);
  const nextDisabled = nextM > new Date(t.getFullYear(), t.getMonth(), 1);
  return `<div class="cal" role="dialog" aria-label="Past dates">
    <div class="cal-head">
      <button data-cm="${ymd(prevM)}">‹</button>
      <span>${title}</span>
      <button data-cm="${ymd(nextM)}" ${nextDisabled ? "disabled" : ""}>›</button>
    </div>
    <div class="cal-grid">${cells.join("")}</div>
  </div>`;
}

function fmt(p: { have: number; of: number }): string {
  return `${p.have} / ${p.of}`;
}

function renderJourney(): string {
  const pins = dailyPins(state, selected);
  const habits = scheduledOpenHabits(state, selected);
  const leftover = leftoverLine(state, selected);
  const rows: string[] = [];
  for (const c of pins) {
    const h = hoursOnDate(state, selected, c.id);
    const st = asOf(c.status, selected);
    rows.push(`<div class="row" data-inspect-c="${c.id}">
      <span class="name">${esc(c.name)}</span>
      <span class="meta">${st}</span>
      <input class="hours" type="number" min="0" step="0.25" data-hours="${c.id}" value="${h ?? ""}" placeholder="Hours" />
      <button class="tiny" data-unpin="${c.id}">Remove</button>
    </div>`);
  }
  for (const h of habits) {
    const checked = habitDayChecked(h, selected);
    rows.push(`<div class="row" data-inspect-h="${h.id}">
      <span class="name">${esc(h.name)} · ${h.kind === "wanted" ? "Wanted" : "Unwanted"}</span>
      <input type="checkbox" data-flip="${h.id}" ${checked ? "checked" : ""} />
    </div>`);
  }
  const left =
    leftover === null
      ? `<div class="leftover">Leftover — set weekday and weekend Free hours</div>`
      : `<div class="leftover">Leftover ${leftover}</div>`;

  const prog = progressList(state, selected)
    .map((r) => {
      if (r.kind === "journey") {
        return `<div class="prog-journey"><strong>Journey</strong><div>Hours ${fmt(r.hours)}</div><div>Habits ${fmt(r.habits)}</div></div>`;
      }
      if (r.kind === "arc") {
        return `<div class="prog-arc" data-inspect-a="${r.arcId}"><strong>${esc(r.name)}</strong><div>Hours ${fmt(r.hours)}</div><div>Habits ${fmt(r.habits)}</div></div>`;
      }
      if (r.kind === "commitment") {
        return `<div class="prog-item" data-inspect-c="${r.id}"><span>${esc(r.name)}</span><span>${fmt(r.hours)}</span></div>`;
      }
      return `<div class="prog-item ${r.unlinked ? "unlinked" : ""}" data-inspect-h="${r.id}"><span>${esc(r.name)}</span><span>${fmt(r.habits)}</span></div>`;
    })
    .join("");

  return `<div class="journey">
    <div class="panel">
      ${rows.join("") || `<div class="meta">Nothing pinned. Open Habits scheduled this Selected date appear here.</div>`}
      ${left}
      <div class="actions">
        <button data-form="pin">Pin</button>
        <button data-form="arc">Arc</button>
        <button data-form="commitment">Commitment of Effort</button>
        <button data-form="habit">Habit</button>
        <button data-form="free">Free hours</button>
      </div>
      ${formHtml()}
      ${inspectHtml()}
      <p class="err">${esc(err)}</p>
    </div>
    <div class="panel">
      <h2>Progress</h2>
      ${prog}
    </div>
  </div>`;
}

function formHtml(): string {
  if (form === "none") return "";
  if (form === "arc") {
    return `<form class="form" data-create="arc">
      <label>Name <input name="name" required /></label>
      <button type="submit">Create Arc</button>
    </form>`;
  }
  if (form === "commitment") {
    const opts = state.arcs.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join("");
    return `<form class="form" data-create="commitment">
      <label>Name <input name="name" required /></label>
      <label>Arc <select name="arcId" required>${opts}</select></label>
      <label>Estimate (Hours) <input name="estimate" type="number" min="0.25" step="0.25" required /></label>
      <button type="submit">Create Commitment of Effort</button>
    </form>`;
  }
  if (form === "habit") {
    const opts = `<option value="">Unlinked</option>` + state.arcs.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join("");
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
      .map((n, i) => `<label><input type="checkbox" name="wd" value="${i}" /> ${n}</label>`)
      .join("");
    return `<form class="form" data-create="habit">
      <label>Name <input name="name" required /></label>
      <label>Kind <select name="kind"><option value="wanted">Wanted</option><option value="unwanted">Unwanted</option></select></label>
      <label>Arc <select name="arcId">${opts}</select></label>
      <label>Schedule <select name="mode"><option value="weekdays">Named weekdays</option><option value="every">Every X days</option></select></label>
      <div class="weekdays">${days}</div>
      <label>Every X days <input name="interval" type="number" min="1" value="1" /></label>
      <label>From <input name="boundFrom" type="date" /></label>
      <label>Until <input name="boundUntil" type="date" /></label>
      <button type="submit">Create Habit</button>
    </form>`;
  }
  if (form === "free") {
    const cur = freeHoursAsOf(state, selected);
    return `<form class="form" data-create="free">
      <label>Weekday Free hours <input name="weekday" type="number" min="0" step="0.25" value="${cur?.weekday ?? ""}" required /></label>
      <label>Weekend Free hours <input name="weekend" type="number" min="0" step="0.25" value="${cur?.weekend ?? ""}" required /></label>
      <button type="submit">Set Free hours from this Selected date</button>
    </form>`;
  }
  if (form === "pin") {
    const list = pinnableCommitments(state, selected);
    if (!list.length) return `<div class="detail">No Open Commitment of Effort left to Pin.</div>`;
    return `<form class="form" data-create="pin">
      <label>Open Commitment of Effort
        <select name="id">${list.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
      </label>
      <button type="submit">Pin</button>
    </form>`;
  }
  return "";
}

function inspectHtml(): string {
  if (!inspect) return "";
  if (inspect.type === "arc") {
    const a = state.arcs.find((x) => x.id === inspect!.id);
    if (!a) return "";
    const st = asOf(a.status, selected);
    return `<div class="detail">
      <form data-revise="arc" data-id="${a.id}">
        <label>Arc name <input name="name" value="${esc(a.name)}" /></label>
        <button type="submit">Revise name</button>
      </form>
      <div class="actions">
        ${st !== "open" ? `<button data-arc-st="${a.id}" data-st="open">Open</button>` : ""}
        ${st !== "complete" ? `<button data-arc-st="${a.id}" data-st="complete">Complete</button>` : ""}
        ${st !== "abandoned" ? `<button data-arc-st="${a.id}" data-st="abandoned">Abandoned</button>` : ""}
        ${canDiscardArc(state, a.id) ? `<button data-discard-arc="${a.id}">Discard</button>` : ""}
      </div>
    </div>`;
  }
  if (inspect.type === "commitment") {
    const c = state.commitments.find((x) => x.id === inspect!.id);
    if (!c) return "";
    const st = asOf(c.status, selected);
    const opts = state.arcs.map((a) => `<option value="${a.id}" ${a.id === c.arcId ? "selected" : ""}>${esc(a.name)}</option>`).join("");
    const unpinnedHours =
      !(state.pins[selected] ?? []).includes(c.id)
        ? `<label>Hours this Selected date <input name="hours" type="number" min="0" step="0.25" value="${hoursOnDate(state, selected, c.id) ?? ""}" /></label>`
        : "";
    return `<div class="detail">
      First estimate ${c.firstEstimate}
      <form data-revise="commitment" data-id="${c.id}">
        <label>Name <input name="name" value="${esc(c.name)}" /></label>
        <label>Arc <select name="arcId">${opts}</select></label>
        <label>Estimate <input name="estimate" type="number" min="0.25" step="0.25" value="${estimateAsOf(c, selected)}" /></label>
        ${unpinnedHours}
        <button type="submit">Revise</button>
      </form>
      <div class="actions">
        ${st !== "open" ? `<button data-c-st="${c.id}" data-st="open">Open</button>` : ""}
        ${st !== "complete" ? `<button data-c-st="${c.id}" data-st="complete">Complete</button>` : ""}
        ${st !== "abandoned" ? `<button data-c-st="${c.id}" data-st="abandoned">Abandoned</button>` : ""}
        ${canDiscardCommitment(state, c.id) ? `<button data-discard-c="${c.id}">Discard</button>` : ""}
      </div>
    </div>`;
  }
  const h = state.habits.find((x) => x.id === inspect.id);
  if (!h) return "";
  const st = asOf(h.status, selected);
  const opts = `<option value="">Unlinked</option>` + state.arcs.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join("");
  return `<div class="detail">
    <form data-revise="habit" data-id="${h.id}">
      <label>Name <input name="name" value="${esc(h.name)}" /></label>
      <label>Arc <select name="arcId">${opts}</select></label>
      <label>Schedule <select name="mode"><option value="weekdays">Named weekdays</option><option value="every">Every X days</option></select></label>
      <div class="weekdays">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((n, i) => `<label><input type="checkbox" name="wd" value="${i}" /> ${n}</label>`).join("")}</div>
      <label>Every X days <input name="interval" type="number" min="1" value="1" /></label>
      <button type="submit">Revise (schedule from this Selected date)</button>
    </form>
    <div class="actions">
      ${st !== "open" ? `<button data-h-st="${h.id}" data-st="open">Open</button>` : ""}
      ${st !== "abandoned" ? `<button data-h-st="${h.id}" data-st="abandoned">Abandoned</button>` : ""}
      ${canDiscardHabit(h) ? `<button data-discard-h="${h.id}">Discard</button>` : ""}
    </div>
  </div>`;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function render() {
  selected = clampToToday(selected);
  mesh.setScheme(scheme());
  const d = parseYmd(selected);
  const t = todayLocal();
  const month = calMonth ?? new Date(d.getFullYear(), d.getMonth(), 1);
  const rooms = ROOMS.map(
    (r) =>
      `<button class="room" data-room="${r}" ${room === r ? 'aria-current="page"' : ""} aria-label="${r}">${ICONS[r]}</button>`,
  ).join("");
  let stage: string;
  if (room === "Journey") stage = renderJourney();
  else stage = `<div class="copy"><h1>${room}</h1><p>Not built.</p></div>`;
  const cal = calOpen ? calendarHTML(d, month) : "";
  document.getElementById("app")!.innerHTML = `
    <div class="hud">
      <nav class="nav" aria-label="Human HUD">${rooms}</nav>
      <div class="stage">
        ${stage}
        <div class="day">
          <button class="arr" data-shift="-1" aria-label="Previous day">‹</button>
          <button class="label" data-toggle-cal>${labelFor(selected)}</button>
          <button class="arr" data-shift="1" aria-label="Next day" ${sameDay(d, t) ? "disabled" : ""}>›</button>
        </div>
        ${cal}
      </div>
    </div>`;
  document.title = isLocal() ? "Human HUD · Local" : "Human HUD · Demo";
}

async function apply(fn: (s: JourneyState) => JourneyState) {
  err = "";
  try {
    state = fn(state);
    await store.save(state);
  } catch (e) {
    err = e instanceof DomainError ? e.message : String(e);
  }
  render();
}

function scheduleFromForm(fd: FormData): Schedule {
  const mode = String(fd.get("mode") ?? "weekdays") as "weekdays" | "every";
  const boundFrom = String(fd.get("boundFrom") || "") || undefined;
  const boundUntil = String(fd.get("boundUntil") || "") || undefined;
  if (mode === "every") {
    return { mode, interval: Number(fd.get("interval")), boundFrom, boundUntil };
  }
  const weekdays = fd.getAll("wd").map((x) => Number(x));
  return { mode: "weekdays", weekdays, boundFrom, boundUntil };
}

document.addEventListener("click", async (e) => {
  const t = e.target as HTMLElement;
  const roomBtn = t.closest("[data-room]") as HTMLElement | null;
  if (roomBtn) {
    room = roomBtn.dataset.room as Room;
    form = "none";
    inspect = null;
    render();
    return;
  }
  const shift = t.closest("[data-shift]") as HTMLElement | null;
  if (shift) {
    const next = addDays(parseYmd(selected), Number(shift.dataset.shift));
    if (next > todayLocal()) return;
    selected = ymd(next);
    calOpen = false;
    render();
    return;
  }
  if (t.closest("[data-toggle-cal]")) {
    calOpen = !calOpen;
    calMonth = null;
    render();
    return;
  }
  const cm = t.closest("[data-cm]") as HTMLElement | null;
  if (cm) {
    calMonth = parseYmd(cm.dataset.cm!);
    calOpen = true;
    render();
    return;
  }
  const pick = t.closest("[data-pick]") as HTMLButtonElement | null;
  if (pick && !pick.disabled) {
    selected = pick.dataset.pick!;
    calOpen = false;
    calMonth = null;
    render();
    return;
  }
  if (calOpen && !t.closest(".cal")) {
    calOpen = false;
    calMonth = null;
    render();
    return;
  }
  const f = t.closest("[data-form]") as HTMLElement | null;
  if (f) {
    form = f.dataset.form as typeof form;
    render();
    return;
  }
  const unpin = t.closest("[data-unpin]") as HTMLElement | null;
  if (unpin) {
    await apply((s) => removePin(s, selected, unpin.dataset.unpin!));
    return;
  }
  const ia = t.closest("[data-inspect-a]") as HTMLElement | null;
  if (ia) {
    inspect = { type: "arc", id: ia.dataset.inspectA! };
    render();
    return;
  }
  const ic = t.closest("[data-inspect-c]") as HTMLElement | null;
  if (ic && !t.closest("input,button")) {
    inspect = { type: "commitment", id: ic.dataset.inspectC! };
    render();
    return;
  }
  const ih = t.closest("[data-inspect-h]") as HTMLElement | null;
  if (ih && !t.closest("input,button")) {
    inspect = { type: "habit", id: ih.dataset.inspectH! };
    render();
    return;
  }
  const ast = t.closest("[data-arc-st]") as HTMLElement | null;
  if (ast) {
    await apply((s) => declareArcStatus(s, selected, ast.dataset.arcSt!, ast.dataset.st as "open" | "complete" | "abandoned"));
    return;
  }
  const cst = t.closest("[data-c-st]") as HTMLElement | null;
  if (cst) {
    await apply((s) => declareCommitmentStatus(s, selected, cst.dataset.cSt!, cst.dataset.st as "open" | "complete" | "abandoned"));
    return;
  }
  const hst = t.closest("[data-h-st]") as HTMLElement | null;
  if (hst) {
    await apply((s) => declareHabitStatus(s, selected, hst.dataset.hSt!, hst.dataset.st as "open" | "abandoned"));
    return;
  }
  const da = t.closest("[data-discard-arc]") as HTMLElement | null;
  if (da) {
    await apply((s) => discardArc(s, da.dataset.discardArc!));
    inspect = null;
    return;
  }
  const dc = t.closest("[data-discard-c]") as HTMLElement | null;
  if (dc) {
    await apply((s) => discardCommitment(s, dc.dataset.discardC!));
    inspect = null;
    return;
  }
  const dh = t.closest("[data-discard-h]") as HTMLElement | null;
  if (dh) {
    await apply((s) => discardHabit(s, dh.dataset.discardH!));
    inspect = null;
    return;
  }
});

document.addEventListener("change", async (e) => {
  const el = e.target as HTMLElement;
  if (el instanceof HTMLInputElement && el.dataset.hours) {
    const raw = el.value.trim();
    const val = raw === "" ? null : Number(raw);
    await apply((s) => setHours(s, selected, el.dataset.hours!, val));
    return;
  }
  if (el instanceof HTMLInputElement && el.dataset.flip) {
    await apply((s) => flipHabit(s, selected, el.dataset.flip!));
  }
});

document.addEventListener("submit", async (e) => {
  const formEl = e.target as HTMLFormElement;
  e.preventDefault();
  const fd = new FormData(formEl);
  if (formEl.dataset.create === "arc") {
    await apply((s) => createArc(s, selected, String(fd.get("name"))));
    form = "none";
    return;
  }
  if (formEl.dataset.create === "commitment") {
    await apply((s) =>
      createCommitment(s, selected, {
        name: String(fd.get("name")),
        arcId: String(fd.get("arcId")),
        estimate: Number(fd.get("estimate")),
      }),
    );
    form = "none";
    return;
  }
  if (formEl.dataset.create === "habit") {
    const arcId = String(fd.get("arcId") || "") || null;
    await apply((s) =>
      createHabit(s, selected, {
        name: String(fd.get("name")),
        kind: fd.get("kind") === "unwanted" ? "unwanted" : "wanted",
        schedule: scheduleFromForm(fd),
        arcId,
      }),
    );
    form = "none";
    return;
  }
  if (formEl.dataset.create === "free") {
    await apply((s) => setFreeHours(s, selected, Number(fd.get("weekday")), Number(fd.get("weekend"))));
    form = "none";
    return;
  }
  if (formEl.dataset.create === "pin") {
    await apply((s) => pinCommitment(s, selected, String(fd.get("id"))));
    form = "none";
    return;
  }
  if (formEl.dataset.revise === "arc") {
    await apply((s) => reviseArcName(s, formEl.dataset.id!, String(fd.get("name"))));
    return;
  }
  if (formEl.dataset.revise === "commitment") {
    const hoursRaw = fd.get("hours");
    await apply((s) => {
      let n = reviseCommitment(s, selected, formEl.dataset.id!, {
        name: String(fd.get("name")),
        arcId: String(fd.get("arcId")),
        estimate: Number(fd.get("estimate")),
      });
      if (hoursRaw !== null) {
        const raw = String(hoursRaw).trim();
        n = setHours(n, selected, formEl.dataset.id!, raw === "" ? null : Number(raw));
      }
      return n;
    });
    return;
  }
  if (formEl.dataset.revise === "habit") {
    const arcRaw = String(fd.get("arcId") || "");
    const wd = fd.getAll("wd");
    const mode = String(fd.get("mode"));
    await apply((s) =>
      reviseHabit(s, selected, formEl.dataset.id!, {
        name: String(fd.get("name")),
        arcId: arcRaw || null,
        ...(mode === "every" || wd.length ? { schedule: scheduleFromForm(fd) } : {}),
      }),
    );
  }
});

document.addEventListener("keydown", (e) => {
  const el = document.activeElement as HTMLElement | null;
  const tag = el?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
  if (e.key === "Escape" && calOpen) {
    calOpen = false;
    render();
    return;
  }
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const next = addDays(parseYmd(selected), e.key === "ArrowRight" ? 1 : -1);
  if (next > todayLocal()) return;
  selected = ymd(next);
  calOpen = false;
  render();
});

matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => render());

function rollToday() {
  const t = ymd(todayLocal());
  if (selected > t) selected = t;
}

setInterval(rollToday, 30_000);

state = await store.load();
render();
