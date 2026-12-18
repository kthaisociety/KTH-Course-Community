"use client";

import { useIsMutating } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { useStudyPlanWrites } from "../api/mutations";
import { useAccountPlan } from "../api/queries";
import {
  decideHandoff,
  type Handoff,
  handoffKeys,
  parseSnapshot,
} from "../lib/browser-handoff";
import {
  decodePlan,
  planServerSnapshot,
  readPlan,
  retirePlanKeys,
  samePlan,
  snapshotPlanKeys,
  subscribePlan,
} from "../lib/plan-storage";
import { planStateOf, snapshotInputOf } from "./use-plan-store";

/** How far a hand-off this page started has got. */
export type HandoffRun = "idle" | "running" | "done" | "failed";

const NONE: Handoff = { action: "none" };
const readVisitor = () => readPlan("");

/**
 * Moves a plan this browser holds into the signed-in student's account
 * (`lib/browser-handoff.ts` decides which, and whether to ask).
 *
 * The browser's keys go only after the account has answered that it holds the
 * plan, and only the keys the hand-off read, unchanged: a key another tab
 * wrote meanwhile was never sent, so it stays. A plan the student declines
 * stays too. Nothing here runs while a plan write is queued, because the
 * cached plan is then ahead of the server, and a browser copy must not be
 * deleted for matching a plan the server may yet refuse.
 */
export function useBrowserPlanImport({
  userId,
  signedIn,
}: {
  userId: string;
  signedIn: boolean;
}) {
  const readOwn = useCallback(() => readPlan(userId), [userId]);
  const own = useSyncExternalStore(subscribePlan, readOwn, planServerSnapshot);
  const visitor = useSyncExternalStore(
    subscribePlan,
    readVisitor,
    planServerSnapshot,
  );
  const account = useAccountPlan(signedIn);
  const { mutate: replace } = useStudyPlanWrites().replace;
  const writing = useIsMutating({ mutationKey: [["studyPlan"]] }) > 0;
  const [run, setRun] = useState<HandoffRun>("idle");
  const [declined, setDeclined] = useState(false);
  const lastOwner = useRef<string | null>(null);
  const autoStarted = useRef(false);

  const stored = account.data;
  const handoff =
    signedIn && stored !== undefined && run !== "running"
      ? decideHandoff({ userId, own, visitor, account: planStateOf(stored) })
      : NONE;
  const owner = handoff.action === "none" ? null : handoff.owner;
  const revision = stored?.revision ?? null;

  const start = useCallback(
    (from: string, expected: number | null) => {
      const keys = handoffKeys(snapshotPlanKeys(from));
      lastOwner.current = from;
      setRun("running");
      replace(
        {
          plan: snapshotInputOf(decodePlan(parseSnapshot(keys))),
          expected,
          optimistic: true,
        },
        {
          onSuccess: (result) => {
            if (result.status === "conflict") {
              setRun("idle");
              toast(
                "Your account's plan changed meanwhile. Have a look, then choose again.",
              );
              return;
            }
            retirePlanKeys(from, keys);
            setRun("done");
          },
          onError: () => setRun("failed"),
        },
      );
    },
    [replace],
  );

  // The account already holds this browser's plan: its copy here can go.
  // Compared again on what storage holds now, as another tab may have written.
  useEffect(() => {
    if (writing || handoff.action !== "retire" || owner === null) return;
    const keys = handoffKeys(snapshotPlanKeys(owner));
    if (samePlan(decodePlan(parseSnapshot(keys)), planStateOf(stored)))
      retirePlanKeys(owner, keys);
  }, [writing, handoff.action, owner, stored]);

  // The student's own plan, into an account with none: no question to ask.
  useEffect(() => {
    if (writing || handoff.action !== "import" || owner === null) return;
    if (autoStarted.current) return;
    autoStarted.current = true;
    start(owner, revision);
  }, [writing, handoff.action, owner, revision, start]);

  return {
    handoff: declined && handoff.action === "offer" ? NONE : handoff,
    run,
    /** Takes the offered plan into the account. */
    accept: () => {
      if (handoff.action === "offer") start(handoff.owner, revision);
    },
    retry: () => {
      if (lastOwner.current !== null) start(lastOwner.current, revision);
    },
    /** Closes a result, or declines the offer for this visit. */
    dismiss: () => {
      if (run === "done" || run === "failed") setRun("idle");
      else setDeclined(true);
    },
  };
}
