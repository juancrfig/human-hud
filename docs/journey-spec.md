# Human HUD — Journey spec

Build-ready. Desktop website. One operator. Health and Money are named empty rooms.

## What it is

A HUD of one life. Three rooms behind a tiny top strip: Health, Journey, Money. This spec is Journey only.

**Demo** is the public site: empty first visit, data in the browser, never Local’s file. **Local** is a process on this machine: serves the page, holds a SQLite file, loopback only, Chromium for now. Same product, two stores.

## Chrome (good enough)

- Top-left: Health / Journey / Money icons. Vacant rooms say the name and “Not built.”
- Bottom center: day selector. Arrows move one day and stop at today. Label is Today, Yesterday, then `DD/MM/YYYY`. Click opens a small calendar of past days only.
- OS light/dark. Full-bleed square mesh. Iterate look in use.
- Journey progress: a list on the **right** — Journey totals, then each Open Arc, then its items, plus unlinked Habits. Two numbers, never one score. First estimate is not on this list.

## Selected date

This machine’s calendar day, today or earlier. Never tomorrow.

Today is live. A past day is that date at local end-of-day. Writes attach to the Selected date — same kinds on a past day as today.

Today jumps if the timezone changes. Past days are dates. They do not rewrite.

## Objects

**Arc** — name only. Open / complete / abandoned. Flat. Empty allowed. Discard only when it has no Commitments and is named on no Habit day.

**Commitment of Effort** — name, exactly one Arc, revisable hour estimate, First estimate (never changes), invested hours (may pass the estimate). Open / complete / abandoned. Vague intention is invalid. Unplanned work is still a Commitment. Discard only if it never received hours. Complete/abandon does not auto-fire from the numbers.

**Habit** — name, Wanted or Unwanted, schedule, optional Arc. Open or abandoned, never complete. Check, not hours. Discard only if it never hit a matching day.

**Create:** Arc = name. Commitment = name + Arc + estimate. Habit = name + Wanted/Unwanted + schedule; Arc optional. Revise those fields on the object. Complete/abandon is a declare.

## A day

**Daily Goal** is a view, not a stored type: that day’s pins plus Open Habits scheduled that day.

**Pin** — add from the day’s list (Open Commitments not already on that day). Remove on the row. That is not abandon. Order is add-order. Complete or abandon that day: the pin stays. You cannot pin it onto later days while it is not Open.

**Hours** — one revisable number per Commitment per Selected date. Type it on the pinned row, or on the Commitment if unpinned. Blank means none that day. No hours before the Commitment exists. Pin is not required to log hours.

**Habit mark** — one flip. Wanted starts unchecked; Unwanted starts checked. Same on a past day. A scheduled day that was never opened still counts (Wanted missed, Unwanted kept).

**Schedule** — named weekdays, or every X days, optional from/until. A change applies from that Selected date forward.

**Free hours** — two approximate numbers: weekday and weekend. No leftover until both are set. No default. Edit from the day; applies from that date forward.

**Leftover** — that day’s Free hours minus hours logged that day. May go below zero. One line on the day’s list, not on the right-hand Journey list.

## Progress (as of the Selected date)

Never one score.

- Commitment: hours invested / estimate as it stood that day. First estimate sits on the Commitment.
- Habit: kept days / matching days.
- Arc hours: living sum of Open and Complete children (no Arc estimate). Abandoned children’s hours are history, out of the fraction. Arc habits: days tagged with that Arc.
- Journey hours: Open Arcs only, same rule. Journey habits: every Open Habit, linked or not.

## Out of this spec

Health interior. Money interior. Mobile. Multi-user. A mid-layer under an Arc. Exact pixel placement of the day’s list. Building is the next effort, not this page.
