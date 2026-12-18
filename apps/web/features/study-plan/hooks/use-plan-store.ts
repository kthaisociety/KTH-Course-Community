"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/trpc/client";
import type { PlanSnapshotInput, StudyPlan } from "@/types/study-plan";
import { useStudyPlanWrites } from "../api/mutations";
import { useAccountPlan } from "../api/queries";
import {
  decodePlan,
  encodePlan,
  type PlanSetup,
  type PlanState,
  planServerSnapshot,
  planStore,
  readPlan,
  subscribePlan,
} from "../lib/plan-storage";
import type { Slot } from "../lib/slots";

/** One plan, wherever it is kept, and the writes the page makes to it. */
export interface PlanStore {
  state: PlanState;
  /** The plan isn't known yet: the session, or the account's plan, is loading. */
  loading: boolean;
  /** The account's plan did not load, so there is no plan to show. */
  failed: boolean;
  retry: () => void;
  saveSetup: (setup: PlanSetup) => void;
  place: (code: string, slot: Slot | null) => void;
  leaveOut: (code: string, out: boolean) => void;
  dismiss: (key: string, slot: Slot) => void;
  /** The plan in the export file's shape, for a file or for undo. */
  exportPlan: () => Record<string, unknown>;
  /** Replaces the whole plan with an exported one. */
  importPlan: (data: Record<string, unknown>) => void;
  clear: () => void;
  reset: (keep: ReadonlySet<string>) => void;
}

const NO_PLAN: PlanState = Object.freeze({
  setup: null,
  placements: {},
  leftOut: [],
  dismissed: {},
});

export function planStateOf(plan: StudyPlan | null | undefined): PlanState {
  return plan
    ? {
        setup: plan.setup,
        placements: plan.placements,
        leftOut: plan.leftOut,
        dismissed: plan.dismissed,
      }
    : NO_PLAN;
}

/** A plan as `studyPlan.replace` takes it. */
export function snapshotInputOf(state: PlanState): PlanSnapshotInput {
  return {
    setup: state.setup
      ? { ...state.setup, continuation: state.setup.continuation ?? null }
      : null,
    placements: { ...state.placements },
    leftOut: [...state.leftOut],
    dismissed: { ...state.dismissed },
  };
}

const didNotSave = () => toast("That didn't save. Try again.");
const noRetry = () => {};

/**
 * The study plan as React state: the account's for a signed-in student, this
 * browser's for a visitor (ADR 0013). The page writes to both the same way and
 * cannot tell them apart, except that the account's plan has to load first.
 *
 * The browser plan is read through `useSyncExternalStore`, as `useGuestSaves`
 * does, because it lives outside React and must not tear during a concurrent
 * render. The account plan is the `studyPlan.get` query, which each write
 * updates before the server answers (`api/mutations.ts`).
 */
export function usePlanStore(session: {
  userId: string;
  signedIn: boolean;
  pending: boolean;
}): PlanStore {
  const { userId: owner, signedIn, pending } = session;

  const read = useCallback(() => readPlan(owner), [owner]);
  const local = useSyncExternalStore(subscribePlan, read, planServerSnapshot);

  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const account = useAccountPlan(signedIn);
  const writes = useStudyPlanWrites();
  const accountState = useMemo(() => planStateOf(account.data), [account.data]);

  if (!signedIn)
    return {
      state: local,
      loading: pending,
      failed: false,
      retry: noRetry,
      saveSetup: (setup) => planStore.saveSetup(owner, setup),
      place: (code, slot) => planStore.place(owner, code, slot),
      leaveOut: (code, out) => planStore.leaveOut(owner, code, out),
      dismiss: (key, slot) => planStore.dismiss(owner, key, slot),
      exportPlan: () => planStore.exportPlan(owner),
      importPlan: (data) => planStore.importPlan(owner, data),
      clear: () => planStore.clear(owner),
      reset: (keep) => planStore.reset(owner, keep),
    };

  return {
    state: accountState,
    loading: pending || account.isPending,
    failed: account.isError && account.data === undefined,
    retry: () => void account.refetch(),
    saveSetup: (setup) =>
      writes.saveSetup.mutate(
        { setup: { ...setup, continuation: setup.continuation ?? null } },
        { onError: didNotSave },
      ),
    place: (code, slot) =>
      writes.place.mutate({ courseCode: code, slot }, { onError: didNotSave }),
    leaveOut: (code, out) =>
      writes.leaveOut.mutate(
        { courseCode: code, out },
        { onError: didNotSave },
      ),
    dismiss: (key, slot) =>
      writes.dismiss.mutate({ key, slot }, { onError: didNotSave }),
    // From the cache, which holds every write already made in this tab, even
    // one the server hasn't answered yet: an undo must restore what was shown.
    exportPlan: () =>
      encodePlan(
        planStateOf(queryClient.getQueryData(trpc.studyPlan.get.queryKey())),
      ),
    importPlan: (data) =>
      writes.replace.mutate(
        {
          plan: snapshotInputOf(decodePlan(data)),
          expected: "latest",
          optimistic: true,
        },
        {
          onSuccess: (result) => {
            if (result.status === "conflict")
              toast(
                "Your plan changed on another device, so this wasn't applied. Have a look and try again.",
              );
          },
          onError: didNotSave,
        },
      ),
    clear: () => writes.clear.mutate(undefined, { onError: didNotSave }),
    reset: (keep) =>
      writes.reset.mutate({ keep: [...keep] }, { onError: didNotSave }),
  };
}
