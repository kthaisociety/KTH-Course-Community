# 13. A signed-in student's study plan lives in the account

Date: 2026-12-18

## Status

Accepted. Supersedes the first decision of ADR 0011, that the plan lives in
`localStorage`, for signed-in students. Its decision on programme syllabi
stands.

## Context

ADR 0011 kept the plan in the browser because the schema was frozen. A plan
was therefore per browser: a student who signed in on another device started
empty until they imported a file (#271). The schema is open again, and
migration `0017_study_plans` adds `study_plans`, `study_plan_courses`,
`study_plan_left_out` and `study_plan_dismissed_checks`, one row per fact the
browser kept as one key.

## Decision

**A signed-in student's plan is read from and written to the account**, through
the `studyPlan` tRPC router. A visitor's plan stays in the browser, as
before: nothing a signed-out caller does writes a row.

**Single-fact writes are sent as they are made**, one at a time per tab, and
shown before the server answers (`features/study-plan/api/mutations.ts`). Two
devices editing different courses never conflict, because each write touches
one row.

**Replacing the whole plan is checked against a revision.** Every write bumps
`study_plans.revision`. Undo, file import and the hand-off below send the plan
with the revision they expect, and the server refuses a stale one rather than
overwrite changes the student hasn't seen. Undo and file import read that
revision when their turn comes, after this tab's earlier writes, so only
another tab or device can make them conflict.

**A plan the browser still holds is handed to the account at sign-in**
(`hooks/use-browser-plan-import.ts`):

- the student's own plan, saved under their id before this change, moves
  without asking when the account has none;
- a visitor's plan, made on this browser while signed out, is offered, never
  taken. Signing in on a shared browser is not consent to inherit someone
  else's plan, as with Saved's guest import;
- a plan that would replace a different one in the account is offered, and
  asked again in a dialog.

The browser's keys are removed only after the account answers that it holds
the plan, and only the keys that were sent, unchanged since.

Export and import of a JSON file stay, in the same format, as a backup and as
the way to move a plan between accounts.

## Consequences

- **A plan follows the student to every device.** The plan page now waits for
  the account's plan before it draws, so the setup screen doesn't flash.
- **An offline write is lost.** A write that fails shows "That didn't save" and
  the page refetches. The browser store never failed this way.
- **A declined offer comes back.** The browser copy stays until the student
  takes it, so the banner asks again on the next visit.
- **The browser format is now an import format.** `lib/plan-storage.ts` keeps
  the key layout for visitors, for files and for the hand-off. A change to it
  has to stay readable by `decodePlan`.
