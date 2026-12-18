import {
  IMPORTABLE_KEY,
  isEmptyPlan,
  type PlanState,
  samePlan,
} from "./plan-storage";

/**
 * What to do, once a student is signed in, with a plan this browser still
 * holds (ADR 0013).
 *
 * Two plans can be here: the student's own, saved under their id before plans
 * moved to the account, and a visitor's, made on this browser while signed
 * out. Their own comes first. A visitor's plan is offered, never taken: signing
 * in on a shared browser is not consent to inherit whatever the last person
 * planned on it, as `useGuestSavesImport` reasons for saved courses.
 *
 * - `retire`: the account already holds this plan, so the browser copy goes.
 * - `import`: the student's own plan, into an account with none. It moves
 *   without asking, because nothing is replaced and it was theirs already.
 * - `offer`: ask. `replacing` when the account holds a different plan, which
 *   the student then has to see before it is replaced.
 */
export type Handoff =
  | { action: "none" }
  | { action: "retire"; owner: string }
  | { action: "import"; owner: string }
  | { action: "offer"; owner: string; replacing: boolean };

export function decideHandoff({
  userId,
  own,
  visitor,
  account,
}: {
  userId: string;
  own: PlanState;
  visitor: PlanState;
  account: PlanState;
}): Handoff {
  const candidates: [string, PlanState][] = [
    [userId, own],
    ["", visitor],
  ];
  for (const [owner, plan] of candidates) {
    if (isEmptyPlan(plan)) continue;
    if (samePlan(plan, account)) return { action: "retire", owner };
    if (owner === userId && isEmptyPlan(account))
      return { action: "import", owner };
    return { action: "offer", owner, replacing: !isEmptyPlan(account) };
  }
  return { action: "none" };
}

/**
 * The part of a `snapshotPlanKeys` snapshot a hand-off sends: the keys an
 * exported file may hold. Only these are retired afterwards, so a key the
 * account never received is never deleted.
 */
export function handoffKeys(
  snapshot: Readonly<Record<string, string>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(snapshot).filter(([key]) => IMPORTABLE_KEY.test(key)),
  );
}

/** A snapshot's stored text as the export file's `plan` object. */
export function parseSnapshot(
  snapshot: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(snapshot)) {
    try {
      out[key] = JSON.parse(raw);
    } catch {
      // Unreadable: decodePlan leaves it out, as readPlan does.
    }
  }
  return out;
}
