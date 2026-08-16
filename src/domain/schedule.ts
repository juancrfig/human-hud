import { daysBetween, parseYmd, type Ymd } from "./date.ts";
import { scheduleAsOf, type Habit, type ScheduleRev } from "./types.ts";

export function dayMatchesSchedule(date: Ymd, sched: ScheduleRev): boolean {
  if (date < sched.from) return false;
  if (sched.boundFrom && date < sched.boundFrom) return false;
  if (sched.boundUntil && date > sched.boundUntil) return false;
  if (sched.mode === "weekdays") {
    const dow = parseYmd(date).getDay();
    return (sched.weekdays ?? []).includes(dow);
  }
  const interval = sched.interval ?? 0;
  if (interval < 1) return false;
  const origin = sched.boundFrom && sched.boundFrom > sched.from ? sched.boundFrom : sched.from;
  if (date < origin) return false;
  const delta = daysBetween(origin, date);
  return delta % interval === 0;
}

export function habitMatchesDate(habit: Habit, date: Ymd): boolean {
  if (date < habit.createdOn) return false;
  const sched = scheduleAsOf(habit, date);
  if (!sched) return false;
  return dayMatchesSchedule(date, sched);
}
