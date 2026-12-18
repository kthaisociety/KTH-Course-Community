import {
  PLAN_DISMISSAL_KEY,
  type PlanPeriod,
  type PlanSetup,
  type PlanSetupInput,
  type PlanSlot,
  type PlanSnapshot,
  type PlanSnapshotInput,
  type PlanWriteResult,
  type ReplacePlanResult,
  type StudyPlan,
} from "@/types/study-plan";
import { ValidationError } from "../errors";
import * as planRepo from "./repository";

/**
 * One app user's study plan (CONTEXT.md, "Study plan"), stored in the account
 * so it is the same on every device.
 *
 * Each fact is its own row, as it was its own key in the browser (ADR 0011):
 * placing, leaving out and dismissing touch one course each, so two tabs
 * editing different courses never undo each other, and none of those writes
 * is checked against a revision. Only a whole-plan replacement is, because it
 * states what is absent too: a course missing from it is a course removed, and
 * that may be a course another tab placed a moment ago.
 */

const EMPTY: PlanSnapshot = {
  setup: null,
  placements: {},
  leftOut: [],
  dismissed: {},
};

const text = (value: string | null | undefined) => (value ? value : null);

/**
 * A setup as stored: empty text is no value, as the browser store reads it,
 * and a setup with nothing in it is no setup — the rows of a plan that has
 * only placements read back the same way.
 */
function toSetup(input: PlanSetupInput | PlanSetup | null): PlanSetup | null {
  if (!input) return null;
  const setup: PlanSetup = {
    programme: text(input.programme),
    intake: text(input.intake),
    master: text(input.master),
    track: text(input.track),
    masterTrack: text(input.masterTrack),
    summer: input.summer,
    continuation: text(input.continuation),
  };
  const blank =
    !setup.summer &&
    !setup.programme &&
    !setup.intake &&
    !setup.master &&
    !setup.track &&
    !setup.masterTrack &&
    !setup.continuation;
  return blank ? null : setup;
}

const EMPTY_SETUP: PlanSetup = {
  programme: null,
  intake: null,
  master: null,
  track: null,
  masterTrack: null,
  summer: false,
  continuation: null,
};

const toSlot = (row: planRepo.SlotColumns): PlanSlot => ({
  ay: row.academicYear,
  // The table's check keeps `period` within 1–5.
  p: row.period as PlanPeriod,
});

const toColumns = (slot: PlanSlot): planRepo.SlotColumns => ({
  academicYear: slot.ay,
  period: slot.p,
});

function splitDismissalKey(key: string): {
  courseCode: string;
  ruleKey: string;
} {
  const match = PLAN_DISMISSAL_KEY.exec(key);
  if (!match) throw new ValidationError(`Not a dismissed check: ${key}`);
  return { courseCode: match[1], ruleKey: match[2] };
}

const uniqueSorted = (codes: readonly string[]) => [...new Set(codes)].sort();

function toPlan(rows: planRepo.StoredPlanRows): StudyPlan {
  return {
    revision: rows.revision,
    setup: toSetup(rows.setup),
    placements: Object.fromEntries(
      rows.placements.map((row) => [row.courseCode, toSlot(row)]),
    ),
    leftOut: uniqueSorted(rows.leftOut),
    dismissed: Object.fromEntries(
      rows.dismissed.map((row) => [
        `${row.courseCode}:${row.ruleKey}`,
        toSlot(row),
      ]),
    ),
  };
}

function toSnapshot(input: PlanSnapshotInput): PlanSnapshot {
  return {
    setup: toSetup(input.setup),
    placements: { ...input.placements },
    leftOut: uniqueSorted(input.leftOut),
    dismissed: { ...input.dismissed },
  };
}

function toRows(snapshot: PlanSnapshot): planRepo.PlanRows {
  return {
    setup: snapshot.setup ?? EMPTY_SETUP,
    placements: Object.entries(snapshot.placements).map(
      ([courseCode, slot]) => ({ courseCode, ...toColumns(slot) }),
    ),
    leftOut: snapshot.leftOut,
    dismissed: Object.entries(snapshot.dismissed).map(([key, slot]) => ({
      ...splitDismissalKey(key),
      ...toColumns(slot),
    })),
  };
}

const sameSlot = (a: PlanSlot | undefined, b: PlanSlot | undefined) =>
  a !== undefined && b !== undefined && a.ay === b.ay && a.p === b.p;

function sameSlots(
  a: Record<string, PlanSlot>,
  b: Record<string, PlanSlot>,
): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => sameSlot(a[key], b[key]))
  );
}

function sameSetup(a: PlanSetup | null, b: PlanSetup | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.programme === b.programme &&
    a.intake === b.intake &&
    a.master === b.master &&
    a.track === b.track &&
    a.masterTrack === b.masterTrack &&
    a.summer === b.summer &&
    a.continuation === b.continuation
  );
}

/** Whether the stored plan already holds `next`. No plan holds the empty one. */
function holds(stored: PlanSnapshot | null, next: PlanSnapshot): boolean {
  const plan = stored ?? EMPTY;
  return (
    sameSetup(plan.setup, next.setup) &&
    sameSlots(plan.placements, next.placements) &&
    plan.leftOut.length === next.leftOut.length &&
    plan.leftOut.every((code, i) => code === next.leftOut[i]) &&
    sameSlots(plan.dismissed, next.dismissed)
  );
}

/** The account's plan, or null if it has never had one. */
export async function getPlan(userId: string): Promise<StudyPlan | null> {
  const rows = await planRepo.readPlan(userId);
  return rows ? toPlan(rows) : null;
}

export async function saveSetup(
  userId: string,
  setup: PlanSetupInput,
): Promise<PlanWriteResult> {
  const revision = await planRepo.saveSetup(
    userId,
    toSetup(setup) ?? EMPTY_SETUP,
  );
  return { revision };
}

/** Places or moves a course; a null slot takes the placement away. */
export async function placeCourse(
  userId: string,
  courseCode: string,
  slot: PlanSlot | null,
): Promise<PlanWriteResult> {
  const revision = slot
    ? await planRepo.placeCourse(userId, courseCode, toColumns(slot))
    : await planRepo.unplaceCourse(userId, courseCode);
  return { revision };
}

/** Leaves a course out of the plan's credits, or counts it again. */
export async function leaveOutCourse(
  userId: string,
  courseCode: string,
  out: boolean,
): Promise<PlanWriteResult> {
  const revision = out
    ? await planRepo.leaveOutCourse(userId, courseCode)
    : await planRepo.includeCourse(userId, courseCode);
  return { revision };
}

/** Dismisses one check, `<code>:<rule>`, for the slot its course is in. */
export async function dismissCheck(
  userId: string,
  key: string,
  slot: PlanSlot,
): Promise<PlanWriteResult> {
  const revision = await planRepo.dismissCheck(userId, {
    ...splitDismissalKey(key),
    ...toColumns(slot),
  });
  return { revision };
}

/**
 * Back to the syllabus. `keep` names the placements that stay: the courses
 * already passed, whose period records when they were taken.
 */
export async function resetPlan(
  userId: string,
  keep: readonly string[],
): Promise<PlanWriteResult> {
  const revision = await planRepo.resetPlan(userId, uniqueSorted(keep));
  return { revision };
}

/** Empties the plan, setup included. */
export async function clearPlan(userId: string): Promise<PlanWriteResult> {
  return { revision: await planRepo.clearPlan(userId) };
}

/**
 * Replaces the whole plan with `input`, as importing a file or claiming this
 * browser's plan does.
 *
 * `expectedRevision` is the revision the caller read, or null if it read no
 * plan. A plan that already holds `input` is left alone and reported as
 * unchanged, whatever its revision, so a retry after a lost response
 * succeeds. Otherwise the plan is replaced only if it is still at
 * `expectedRevision`; if another write came first, nothing is written and the
 * stored plan is returned for the student to compare.
 */
export async function replacePlan(
  userId: string,
  expectedRevision: number | null,
  input: PlanSnapshotInput,
): Promise<ReplacePlanResult> {
  const next = toSnapshot(input);
  const rows = toRows(next);

  const current = await getPlan(userId);
  if (holds(current, next))
    return { status: "unchanged", revision: current?.revision ?? null };
  if ((current?.revision ?? null) !== expectedRevision)
    return { status: "conflict", plan: current };

  const write = await planRepo.writePlanAtRevision(
    userId,
    expectedRevision,
    rows,
  );
  if (write.written) return { status: "saved", revision: write.revision };

  // Another write landed between the read above and this one.
  const latest = await getPlan(userId);
  if (holds(latest, next))
    return { status: "unchanged", revision: latest?.revision ?? null };
  return { status: "conflict", plan: latest };
}
