import { z } from "zod";
import {
  MAX_PLAN_COURSES,
  planCourseCodeSchema,
  planDismissalKeySchema,
  planSetupSchema,
  planSlotSchema,
  planSnapshotSchema,
} from "@/types/study-plan";
import { createTRPCRouter, protectedProcedure } from "../api/trpc";
import {
  clearPlan,
  dismissCheck,
  getPlan,
  leaveOutCourse,
  placeCourse,
  replacePlan,
  resetPlan,
  saveSetup,
} from "./service";

/**
 * Every procedure is protected: a visitor's plan stays in their browser, and
 * nothing a signed-out caller does writes a row.
 */
export const studyPlanRouter = createTRPCRouter({
  get: protectedProcedure.query(({ ctx }) => getPlan(ctx.session.user.id)),
  saveSetup: protectedProcedure
    .input(z.object({ setup: planSetupSchema }))
    .mutation(({ ctx, input }) => saveSetup(ctx.session.user.id, input.setup)),
  place: protectedProcedure
    .input(
      z.object({
        courseCode: planCourseCodeSchema,
        slot: planSlotSchema.nullable(),
      }),
    )
    .mutation(({ ctx, input }) =>
      placeCourse(ctx.session.user.id, input.courseCode, input.slot),
    ),
  leaveOut: protectedProcedure
    .input(z.object({ courseCode: planCourseCodeSchema, out: z.boolean() }))
    .mutation(({ ctx, input }) =>
      leaveOutCourse(ctx.session.user.id, input.courseCode, input.out),
    ),
  dismiss: protectedProcedure
    .input(z.object({ key: planDismissalKeySchema, slot: planSlotSchema }))
    .mutation(({ ctx, input }) =>
      dismissCheck(ctx.session.user.id, input.key, input.slot),
    ),
  replace: protectedProcedure
    .input(
      z.object({
        expectedRevision: z.number().int().min(0).nullable(),
        plan: planSnapshotSchema,
      }),
    )
    .mutation(({ ctx, input }) =>
      replacePlan(ctx.session.user.id, input.expectedRevision, input.plan),
    ),
  reset: protectedProcedure
    .input(
      z.object({ keep: z.array(planCourseCodeSchema).max(MAX_PLAN_COURSES) }),
    )
    .mutation(({ ctx, input }) => resetPlan(ctx.session.user.id, input.keep)),
  clear: protectedProcedure.mutation(({ ctx }) =>
    clearPlan(ctx.session.user.id),
  ),
});
