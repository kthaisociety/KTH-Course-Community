import { z } from "zod";

/**
 * A study plan as the server stores it and the browser reads it.
 *
 * The shape is the browser store's `PlanState`
 * (`features/study-plan/lib/plan-storage.ts`) plus the plan's revision, so the
 * plan reads the same from either store. Each rule below is the browser
 * store's rule for that fact, so a plan it holds is a plan the server accepts.
 */

/** A course code as a plan key holds it (`IMPORTABLE_KEY` in plan-storage). */
export const PLAN_COURSE_CODE = /^[A-Z0-9ÅÄÖ]+$/;

/** A dismissed check, `<code>:<rule>`, with the `:<n>` an imported file may add. */
export const PLAN_DISMISSAL_KEY = /^([A-Z0-9ÅÄÖ]+):([a-z-]+(?::\d+)?)$/;

/** The academic years a slot may name, by the autumn each starts in. */
export const MIN_PLAN_YEAR = 1991;
export const MAX_PLAN_YEAR = 2099;

/**
 * Upper bounds on one plan, far above what any programme needs (a five-year
 * plan places about 60 courses). They bound what one request can write.
 */
export const MAX_PLAN_COURSES = 400;
export const MAX_PLAN_DISMISSALS = 800;

const MAX_SETUP_TEXT = 200;

export const planCourseCodeSchema = z
  .string()
  .max(16)
  .regex(PLAN_COURSE_CODE, "Not a course code");

export const planDismissalKeySchema = z
  .string()
  .max(64)
  .regex(PLAN_DISMISSAL_KEY, "Not a dismissed check");

/** KTH's periods: P1–P2 in the autumn, P3–P4 in the spring, P5 the summer. */
export const planPeriodSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);

export const planSlotSchema = z.object({
  ay: z.number().int().min(MIN_PLAN_YEAR).max(MAX_PLAN_YEAR),
  p: planPeriodSchema,
});

const setupText = z.string().max(MAX_SETUP_TEXT).nullable();

export const planSetupSchema = z.object({
  programme: setupText,
  /** Admission term, e.g. "20242". */
  intake: setupText,
  master: setupText,
  track: setupText,
  masterTrack: setupText,
  summer: z.boolean(),
  /** Absent in browser plans saved before open entrances were supported. */
  continuation: setupText.optional(),
});

/** Everything a plan holds, without its revision: what a replacement writes. */
export const planSnapshotSchema = z.object({
  setup: planSetupSchema.nullable(),
  placements: z
    .record(planCourseCodeSchema, planSlotSchema)
    .refine((r) => Object.keys(r).length <= MAX_PLAN_COURSES, {
      message: `At most ${MAX_PLAN_COURSES} placements`,
    }),
  leftOut: z.array(planCourseCodeSchema).max(MAX_PLAN_COURSES),
  dismissed: z
    .record(planDismissalKeySchema, planSlotSchema)
    .refine((r) => Object.keys(r).length <= MAX_PLAN_DISMISSALS, {
      message: `At most ${MAX_PLAN_DISMISSALS} dismissed checks`,
    }),
});

export type PlanPeriod = z.infer<typeof planPeriodSchema>;
export type PlanSlot = z.infer<typeof planSlotSchema>;
export type PlanSetupInput = z.infer<typeof planSetupSchema>;
export type PlanSnapshotInput = z.infer<typeof planSnapshotSchema>;

/** A setup as stored: every text field is a value or null, never empty or absent. */
export interface PlanSetup {
  programme: string | null;
  intake: string | null;
  master: string | null;
  track: string | null;
  masterTrack: string | null;
  summer: boolean;
  continuation: string | null;
}

export interface PlanSnapshot {
  setup: PlanSetup | null;
  /** Course code → the slot it is placed in. */
  placements: Record<string, PlanSlot>;
  /** Sorted, without repeats. */
  leftOut: string[];
  /** `<code>:<rule>` → the slot the check was dismissed for. */
  dismissed: Record<string, PlanSlot>;
}

/** A stored plan. Every write raises `revision`. */
export interface StudyPlan extends PlanSnapshot {
  revision: number;
}

/**
 * What a write leaves the plan at. Null only when the write removed something
 * from an account that has no plan, so there was nothing to change.
 */
export interface PlanWriteResult {
  revision: number | null;
}

/**
 * The outcome of replacing a whole plan.
 *
 * - `saved`: the plan was at the expected revision and now holds the snapshot.
 * - `unchanged`: the plan already held the snapshot, so nothing was written.
 *   A retry of a replacement that succeeded ends here.
 * - `conflict`: another write came first and the plan differs. `plan` is what
 *   is stored now (null if the account has none), for the student to compare.
 */
export type ReplacePlanResult =
  | { status: "saved"; revision: number }
  | { status: "unchanged"; revision: number | null }
  | { status: "conflict"; plan: StudyPlan | null };
