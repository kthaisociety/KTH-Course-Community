import { and, eq, inArray, notInArray, type SQL, sql } from "drizzle-orm";
import type { PlanSetup } from "@/types/study-plan";
import { db } from "../db";
import * as schema from "../db/schema";

/**
 * Every write runs in one transaction that first raises the plan's revision.
 * That statement locks the `study_plans` row, so writes to one plan run one
 * at a time and each leaves a revision no other write shares. A write that
 * adds a fact creates the plan if the account has none; a write that only
 * removes facts leaves an account without a plan untouched and returns null.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface SlotColumns {
  academicYear: number;
  period: number;
}

export interface PlacementRow extends SlotColumns {
  courseCode: string;
}

export interface DismissalRow extends SlotColumns {
  courseCode: string;
  ruleKey: string;
}

/** A plan as its rows hold it. */
export interface PlanRows {
  setup: PlanSetup;
  placements: PlacementRow[];
  leftOut: string[];
  dismissed: DismissalRow[];
}

export interface StoredPlanRows extends PlanRows {
  revision: number;
}

export type RevisionWrite =
  | { written: true; revision: number }
  | { written: false };

const EMPTY_SETUP: PlanSetup = {
  programme: null,
  intake: null,
  master: null,
  track: null,
  masterTrack: null,
  summer: false,
  continuation: null,
};

const plans = schema.studyPlans;
const placements = schema.studyPlanCourses;
const leftOut = schema.studyPlanLeftOut;
const dismissals = schema.studyPlanDismissedChecks;

const nextRevision = sql`${plans.revision} + 1`;

/** The code itself if the catalogue holds it, else null, in the same statement. */
const catalogueCode = (courseCode: string): SQL =>
  sql`(select ${schema.courses.code} from ${schema.courses} where ${schema.courses.code} = ${courseCode})`;

/**
 * The plan and every row beside it, read in one snapshot so the revision is
 * the revision of exactly these rows.
 */
export function readPlan(userId: string): Promise<StoredPlanRows | null> {
  return db.transaction(
    async (tx) => {
      const [plan] = await tx
        .select({
          programme: plans.programme,
          intake: plans.intake,
          master: plans.master,
          track: plans.track,
          masterTrack: plans.masterTrack,
          summer: plans.summer,
          continuation: plans.continuation,
          revision: plans.revision,
        })
        .from(plans)
        .where(eq(plans.userId, userId))
        .limit(1);
      if (!plan) return null;

      const placed = await tx
        .select({
          courseCode: placements.courseCode,
          academicYear: placements.academicYear,
          period: placements.period,
        })
        .from(placements)
        .where(eq(placements.userId, userId));
      const out = await tx
        .select({ courseCode: leftOut.courseCode })
        .from(leftOut)
        .where(eq(leftOut.userId, userId));
      const dismissed = await tx
        .select({
          courseCode: dismissals.courseCode,
          ruleKey: dismissals.ruleKey,
          academicYear: dismissals.academicYear,
          period: dismissals.period,
        })
        .from(dismissals)
        .where(eq(dismissals.userId, userId));

      const { revision, ...setup } = plan;
      return {
        revision,
        setup,
        placements: placed,
        leftOut: out.map((row) => row.courseCode),
        dismissed,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/** Creates the plan if there is none, and raises its revision. */
async function touch(tx: Tx, userId: string): Promise<number> {
  const [row] = await tx
    .insert(plans)
    .values({ userId })
    .onConflictDoUpdate({
      target: plans.userId,
      set: { revision: nextRevision, updatedAt: new Date() },
    })
    .returning({ revision: plans.revision });
  if (!row) throw new Error("study_plans upsert returned no row");
  return row.revision;
}

/** Raises the revision of the plan if there is one. */
async function bump(tx: Tx, userId: string): Promise<number | null> {
  const [row] = await tx
    .update(plans)
    .set({ revision: nextRevision, updatedAt: new Date() })
    .where(eq(plans.userId, userId))
    .returning({ revision: plans.revision });
  return row?.revision ?? null;
}

async function deleteFacts(tx: Tx, userId: string): Promise<void> {
  await tx.delete(placements).where(eq(placements.userId, userId));
  await tx.delete(leftOut).where(eq(leftOut.userId, userId));
  await tx.delete(dismissals).where(eq(dismissals.userId, userId));
}

/** One statement: it creates the plan or replaces its setup. */
export async function saveSetup(
  userId: string,
  setup: PlanSetup,
): Promise<number> {
  const [row] = await db
    .insert(plans)
    .values({ userId, ...setup })
    .onConflictDoUpdate({
      target: plans.userId,
      set: { ...setup, revision: nextRevision, updatedAt: new Date() },
    })
    .returning({ revision: plans.revision });
  if (!row) throw new Error("study_plans upsert returned no row");
  return row.revision;
}

/**
 * Places a course, or moves it. A move also re-links the row to the
 * catalogue, which may hold the course by now.
 */
export function placeCourse(
  userId: string,
  courseCode: string,
  slot: SlotColumns,
): Promise<number> {
  return db.transaction(async (tx) => {
    const revision = await touch(tx, userId);
    await tx
      .insert(placements)
      .values({
        userId,
        courseCode,
        catalogueCourseCode: catalogueCode(courseCode),
        ...slot,
      })
      .onConflictDoUpdate({
        target: [placements.userId, placements.courseCode],
        set: {
          ...slot,
          catalogueCourseCode: catalogueCode(courseCode),
          updatedAt: new Date(),
        },
      });
    return revision;
  });
}

export function unplaceCourse(
  userId: string,
  courseCode: string,
): Promise<number | null> {
  return db.transaction(async (tx) => {
    const revision = await bump(tx, userId);
    if (revision === null) return null;
    await tx
      .delete(placements)
      .where(
        and(
          eq(placements.userId, userId),
          eq(placements.courseCode, courseCode),
        ),
      );
    return revision;
  });
}

export function leaveOutCourse(
  userId: string,
  courseCode: string,
): Promise<number> {
  return db.transaction(async (tx) => {
    const revision = await touch(tx, userId);
    await tx
      .insert(leftOut)
      .values({
        userId,
        courseCode,
        catalogueCourseCode: catalogueCode(courseCode),
      })
      .onConflictDoNothing({ target: [leftOut.userId, leftOut.courseCode] });
    return revision;
  });
}

export function includeCourse(
  userId: string,
  courseCode: string,
): Promise<number | null> {
  return db.transaction(async (tx) => {
    const revision = await bump(tx, userId);
    if (revision === null) return null;
    await tx
      .delete(leftOut)
      .where(
        and(eq(leftOut.userId, userId), eq(leftOut.courseCode, courseCode)),
      );
    return revision;
  });
}

/** Records the slot a check was dismissed at, replacing any earlier one. */
export function dismissCheck(
  userId: string,
  dismissal: DismissalRow,
): Promise<number> {
  const { courseCode, ruleKey, academicYear, period } = dismissal;
  return db.transaction(async (tx) => {
    const revision = await touch(tx, userId);
    await tx
      .insert(dismissals)
      .values({
        userId,
        courseCode,
        ruleKey,
        catalogueCourseCode: catalogueCode(courseCode),
        academicYear,
        period,
      })
      .onConflictDoUpdate({
        target: [dismissals.userId, dismissals.courseCode, dismissals.ruleKey],
        set: {
          academicYear,
          period,
          catalogueCourseCode: catalogueCode(courseCode),
          updatedAt: new Date(),
        },
      });
    return revision;
  });
}

/**
 * Back to the syllabus: every placement goes except those of `keep`, and every
 * course left out and every dismissed check goes. The setup stays.
 */
export function resetPlan(
  userId: string,
  keep: string[],
): Promise<number | null> {
  return db.transaction(async (tx) => {
    const revision = await bump(tx, userId);
    if (revision === null) return null;
    await tx
      .delete(placements)
      .where(
        and(
          eq(placements.userId, userId),
          keep.length > 0 ? notInArray(placements.courseCode, keep) : undefined,
        ),
      );
    await tx.delete(leftOut).where(eq(leftOut.userId, userId));
    await tx.delete(dismissals).where(eq(dismissals.userId, userId));
    return revision;
  });
}

/**
 * Empties the plan, setup included. The row itself stays, so its revision
 * keeps rising: a replacement that read the plan before it was cleared is
 * refused, rather than matching a revision counted again from zero.
 */
export function clearPlan(userId: string): Promise<number | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(plans)
      .set({ ...EMPTY_SETUP, revision: nextRevision, updatedAt: new Date() })
      .where(eq(plans.userId, userId))
      .returning({ revision: plans.revision });
    if (!row) return null;
    await deleteFacts(tx, userId);
    return row.revision;
  });
}

/**
 * Replaces the whole plan, but only if it is still at `expected` — null meaning
 * the account has no plan yet. Otherwise writes nothing and says so: another
 * write came first, and the caller decides what that means.
 */
export function writePlanAtRevision(
  userId: string,
  expected: number | null,
  plan: PlanRows,
): Promise<RevisionWrite> {
  return db.transaction(async (tx) => {
    let revision: number;
    if (expected === null) {
      const [row] = await tx
        .insert(plans)
        .values({ userId, ...plan.setup })
        .onConflictDoNothing({ target: plans.userId })
        .returning({ revision: plans.revision });
      if (!row) return { written: false };
      revision = row.revision;
    } else {
      const [row] = await tx
        .update(plans)
        .set({ ...plan.setup, revision: nextRevision, updatedAt: new Date() })
        .where(and(eq(plans.userId, userId), eq(plans.revision, expected)))
        .returning({ revision: plans.revision });
      if (!row) return { written: false };
      revision = row.revision;
      await deleteFacts(tx, userId);
    }

    const codes = new Set([
      ...plan.placements.map((row) => row.courseCode),
      ...plan.leftOut,
      ...plan.dismissed.map((row) => row.courseCode),
    ]);
    const known =
      codes.size > 0
        ? new Set(
            (
              await tx
                .select({ code: schema.courses.code })
                .from(schema.courses)
                .where(inArray(schema.courses.code, [...codes]))
            ).map((row) => row.code),
          )
        : new Set<string>();
    const link = (courseCode: string) =>
      known.has(courseCode) ? courseCode : null;

    if (plan.placements.length > 0)
      await tx.insert(placements).values(
        plan.placements.map((row) => ({
          userId,
          ...row,
          catalogueCourseCode: link(row.courseCode),
        })),
      );
    if (plan.leftOut.length > 0)
      await tx.insert(leftOut).values(
        plan.leftOut.map((courseCode) => ({
          userId,
          courseCode,
          catalogueCourseCode: link(courseCode),
        })),
      );
    if (plan.dismissed.length > 0)
      await tx.insert(dismissals).values(
        plan.dismissed.map((row) => ({
          userId,
          ...row,
          catalogueCourseCode: link(row.courseCode),
        })),
      );

    return { written: true, revision };
  });
}
