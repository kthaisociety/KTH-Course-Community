"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTRPC, useTRPCClient } from "@/trpc/client";
import type {
  PlanSnapshotInput,
  ReplacePlanResult,
  StudyPlan,
} from "@/types/study-plan";

/**
 * Every write to the account's plan shares one scope, and TanStack Query runs
 * the mutations of a scope one at a time, in the order they were made. Two
 * quick moves of one course therefore reach the server in the student's
 * order. The browser store never had to think about this: a localStorage
 * write is over before the next one starts.
 */
const PLAN_SCOPE = { id: "study-plan" };

/**
 * Matches every plan write by its mutation key, as tRPC builds it
 * (`[["studyPlan", "place"]]`), from any component.
 */
const PLAN_WRITES = [["studyPlan"]];

const NO_PLAN: StudyPlan = {
  revision: 0,
  setup: null,
  placements: {},
  leftOut: [],
  dismissed: {},
};

/**
 * What a replacement is checked against:
 * - a number, or null for no plan: the revision the student was shown, so a
 *   plan that changed since is not replaced unseen;
 * - `"latest"`: the plan as it stands once this tab's earlier writes have
 *   landed, for undo and file import, where this tab's own intent is the point.
 */
export type ExpectedRevision = number | null | "latest";

export type ReplaceInput = {
  plan: PlanSnapshotInput;
  expected: ExpectedRevision;
  /** Show the new plan before the server answers. */
  optimistic: boolean;
};

/**
 * The account plan's writes. Each shows its change at once, by writing the
 * cached plan, and then waits its turn in the scope.
 *
 * ## Why a failure does not roll back
 *
 * The same reason as `collections.reorder` in `features/courses`: with
 * several writes queued, a snapshot taken by one is wrong to restore when it
 * fails, because the writes after it changed the plan too. Refetching is the
 * one thing that agrees with the server, so the plan is refetched once the
 * last queued write settles, from whichever component made it. Refetching
 * earlier would pull an older plan back over the writes still queued.
 */
export function useStudyPlanWrites() {
  const trpc = useTRPC();
  const client = useTRPCClient();
  const queryClient = useQueryClient();
  const planKey = trpc.studyPlan.get.queryKey();

  const begin = async (change?: (plan: StudyPlan) => StudyPlan) => {
    await queryClient.cancelQueries({ queryKey: planKey });
    if (change)
      queryClient.setQueryData(planKey, (plan) => change(plan ?? NO_PLAN));
  };
  // Still counted while its own `onSettled` runs, so the last one sees 1.
  const settle = () => {
    if (queryClient.isMutating({ mutationKey: PLAN_WRITES }) === 1)
      void queryClient.invalidateQueries({ queryKey: planKey });
  };

  const saveSetup = useMutation(
    trpc.studyPlan.saveSetup.mutationOptions({
      scope: PLAN_SCOPE,
      onMutate: ({ setup }) =>
        begin((plan) => ({
          ...plan,
          setup: { ...setup, continuation: setup.continuation ?? null },
        })),
      onSettled: settle,
    }),
  );

  const place = useMutation(
    trpc.studyPlan.place.mutationOptions({
      scope: PLAN_SCOPE,
      onMutate: ({ courseCode, slot }) =>
        begin((plan) => {
          const placements = { ...plan.placements };
          if (slot) placements[courseCode] = slot;
          else delete placements[courseCode];
          return { ...plan, placements };
        }),
      onSettled: settle,
    }),
  );

  const leaveOut = useMutation(
    trpc.studyPlan.leaveOut.mutationOptions({
      scope: PLAN_SCOPE,
      onMutate: ({ courseCode, out }) =>
        begin((plan) => ({
          ...plan,
          leftOut: out
            ? [...new Set([...plan.leftOut, courseCode])].sort()
            : plan.leftOut.filter((code) => code !== courseCode),
        })),
      onSettled: settle,
    }),
  );

  const dismiss = useMutation(
    trpc.studyPlan.dismiss.mutationOptions({
      scope: PLAN_SCOPE,
      onMutate: ({ key, slot }) =>
        begin((plan) => ({
          ...plan,
          dismissed: { ...plan.dismissed, [key]: slot },
        })),
      onSettled: settle,
    }),
  );

  const reset = useMutation(
    trpc.studyPlan.reset.mutationOptions({
      scope: PLAN_SCOPE,
      onMutate: ({ keep }) =>
        begin((plan) => ({
          ...plan,
          placements: Object.fromEntries(
            Object.entries(plan.placements).filter(([code]) =>
              keep.includes(code),
            ),
          ),
          leftOut: [],
          dismissed: {},
        })),
      onSettled: settle,
    }),
  );

  const clear = useMutation(
    trpc.studyPlan.clear.mutationOptions({
      scope: PLAN_SCOPE,
      onMutate: () =>
        begin((plan) => ({ ...NO_PLAN, revision: plan.revision })),
      onSettled: settle,
    }),
  );

  const replace = useMutation({
    mutationKey: [["studyPlan", "replace"]],
    scope: PLAN_SCOPE,
    mutationFn: async ({
      plan,
      expected,
    }: ReplaceInput): Promise<ReplacePlanResult> => {
      // Read here, not when the write was made: by now every earlier write
      // of this tab has landed, so only another tab or device can differ.
      const expectedRevision =
        expected === "latest"
          ? ((await client.studyPlan.get.query())?.revision ?? null)
          : expected;
      return client.studyPlan.replace.mutate({ expectedRevision, plan });
    },
    onMutate: ({ plan, optimistic }) =>
      begin(
        optimistic
          ? (current) => ({
              revision: current.revision,
              setup: plan.setup
                ? {
                    ...plan.setup,
                    continuation: plan.setup.continuation ?? null,
                  }
                : null,
              placements: { ...plan.placements },
              leftOut: [...new Set(plan.leftOut)].sort(),
              dismissed: { ...plan.dismissed },
            })
          : undefined,
      ),
    onSuccess: (result) => {
      // The stored plan, until the refetch below confirms it.
      if (result.status === "conflict")
        queryClient.setQueryData(planKey, result.plan);
    },
    onSettled: settle,
  });

  return { saveSetup, place, leaveOut, dismiss, reset, clear, replace };
}
