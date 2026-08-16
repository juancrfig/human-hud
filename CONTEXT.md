# Human HUD

A personal website HUD for seeing the state of one life: current and historical. Three sibling modules sit behind a tiny top navbar; Journey is the only room specified in this effort.

## Language

**Human HUD**:
The product — a personal website that shows the state of one life at a glance.
_Avoid_: Life Journey, dashboard, life OS

**Journey**:
The compass module. It tracks Commitments of Effort, organized into Arcs, and the progress those produce. It is one room in Human HUD, not the name of the product.
_Avoid_: Life Journey, Life progress, Life Goals module, Course, Goals (as the module name)

**Health**:
The navbar sibling that will eventually show biological state. Named and vacant until a later effort.
_Avoid_: Biological State, body, fitness

**Money**:
The navbar sibling that will eventually show financial state. Named and vacant until a later effort.
_Avoid_: Finance, wealth, cash

**Commitment of Effort**:
The thing Journey actually tracks: a concrete, measurable investment of effort (for example, invest X hours studying Module 2 of Book X). Vague intentions are not Commitments.
_Avoid_: Goal, Life Goal, daily goal (as a stored thing)

**Arc**:
A project-style grouping that organizes Commitments of Effort into one view of a long undertaking (a degree, an instrument, a language).
_Avoid_: Journey (for this), project, campaign, path, pursuit

**Daily Goal**:
A visual indicator for a day, derived from a Commitment of Effort, not a stored entity (for example, “Finish Module 2 of Book X”).
_Avoid_: treating Daily Goal as a first-class record

**Selected date**:
The date whose state the HUD shows. Default is today. Set by the day selector in the shell.
_Avoid_: history section, as-of (as a user-facing name)

**Demo**:
The public deployment of Human HUD, meant to be tried without the operator’s real life data.
_Avoid_: production, public app

**Local**:
The operator’s private deployment, holding their real life data.
_Avoid_: production, personal instance
