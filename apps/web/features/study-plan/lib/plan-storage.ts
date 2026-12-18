"use client";

import type { Period, Slot } from "./slots";

/**
 * A visitor's study plan, kept in this browser (ADR 0013). A signed-in
 * student's plan lives in the account (`api/mutations.ts`); what this browser
 * still holds under their id is from before that, and `use-browser-plan-import`
 * moves it over.
 *
 * One key per fact, never one JSON blob: two tabs editing different courses
 * must not overwrite each other, which is the lesson `saved/lib/guest-saves.ts`
 * records. The owner comes first in every key because a browser is shared —
 * the empty owner is the visitor, as in `workspace-storage.ts`.
 *
 *   kth-cc:plan:<owner>:setup             {"v":1,"programme":"CDATE","intake":"20252",…}
 *   kth-cc:plan:<owner>:at:<code>         {"v":1,"ay":2027,"p":3}   a placement, or a moved course
 *   kth-cc:plan:<owner>:out:<code>        {"v":1}                   left out of the plan
 *   kth-cc:plan:<owner>:ok:<code>:<rule>  {"v":1,"ay":2027,"p":3}   a dismissed check, for that slot only
 *
 * Nothing from Taken is written here — no grades, no credits. The plan stores
 * only the student's own intentions.
 */

export const PLAN_PREFIX = "kth-cc:plan:";

/** The keys an imported plan may write. Rule names carry hyphens ("not-passed"). */
export const IMPORTABLE_KEY =
  /^(setup|at:[A-Z0-9ÅÄÖ]+|out:[A-Z0-9ÅÄÖ]+|ok:[A-Z0-9ÅÄÖ]+:[a-z-]+(:\d+)?)$/;

export interface PlanSetup {
  programme: string | null;
  /** Admission term, e.g. "20242". */
  intake: string | null;
  /** Chosen master's programme: years 4–5 of a civilingenjör plan, or the next step after a bachelor's. */
  master: string | null;
  /** The programme's track (inriktning), as the plan heads it. */
  track: string | null;
  /** The master's track. */
  masterTrack: string | null;
  summer: boolean;
  /**
   * An open entrance's (Öppen ingång) programme for years 2–5, which the
   * student applies for during year 1. Absent in plans saved before it existed.
   */
  continuation?: string | null;
}

export interface PlanState {
  setup: PlanSetup | null;
  placements: Readonly<Record<string, Slot>>;
  leftOut: readonly string[];
  /** `<code>:<rule>` → the slot the check was dismissed for. */
  dismissed: Readonly<Record<string, Slot>>;
}

const EMPTY: PlanState = Object.freeze({
  setup: null,
  placements: {},
  leftOut: [],
  dismissed: {},
});

const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string; state: PlanState }>();

const isPeriod = (p: unknown): p is Period =>
  p === 1 || p === 2 || p === 3 || p === 4 || p === 5;

function slotFrom(value: unknown): Slot | null {
  if (!value || typeof value !== "object") return null;
  const { ay, p } = value as { ay?: unknown; p?: unknown };
  return typeof ay === "number" &&
    Number.isInteger(ay) &&
    ay > 1990 &&
    ay < 2100 &&
    isPeriod(p)
    ? { ay, p }
    : null;
}

function setupFrom(value: unknown): PlanSetup | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const text = (x: unknown) => (typeof x === "string" && x ? x : null);
  return {
    programme: text(v.programme),
    intake: text(v.intake),
    master: text(v.master),
    track: text(v.track),
    masterTrack: text(v.masterTrack),
    summer: v.summer === true,
    continuation: text(v.continuation),
  };
}

function parse(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Every key of one owner's plan, as one string, so an unchanged plan returns the same snapshot. */
function rawFor(owner: string): string {
  const prefix = `${PLAN_PREFIX}${owner}:`;
  const parts: string[] = [];
  try {
    const store = window.localStorage;
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(prefix))
        parts.push(
          `${key.slice(prefix.length)}\u0000${store.getItem(key) ?? ""}`,
        );
    }
  } catch {
    return "";
  }
  return parts.sort().join("\u0001");
}

/** A plan from its keys (`setup`, `at:<code>`, …) and their parsed values. */
function decode(entries: Iterable<readonly [string, unknown]>): PlanState {
  let setup: PlanSetup | null = null;
  const placements: Record<string, Slot> = {};
  const leftOut: string[] = [];
  const dismissed: Record<string, Slot> = {};
  for (const [key, value] of entries) {
    if (key === "setup") setup = setupFrom(value);
    else if (key.startsWith("at:")) {
      const slot = slotFrom(value);
      if (slot) placements[key.slice(3)] = slot;
    } else if (key.startsWith("out:")) leftOut.push(key.slice(4));
    else if (key.startsWith("ok:")) {
      const slot = slotFrom(value);
      if (slot) dismissed[key.slice(3)] = slot;
    }
  }
  return { setup, placements, leftOut: leftOut.sort(), dismissed };
}

export function readPlan(owner: string): PlanState {
  const raw = rawFor(owner);
  const hit = cache.get(owner);
  if (hit && hit.raw === raw) return hit.state;
  if (!raw) {
    cache.set(owner, { raw, state: EMPTY });
    return EMPTY;
  }
  const state = decode(
    raw.split("\u0001").map((part) => {
      const [key, value] = part.split("\u0000");
      return [key, parse(value)] as const;
    }),
  );
  cache.set(owner, { raw, state });
  return state;
}

/**
 * A plan from an exported file's `plan` object, by the rules `importPlan`
 * keeps keys by. The account's store reads a file through this.
 */
export function decodePlan(data: Record<string, unknown>): PlanState {
  return decode(
    Object.entries(data).filter(
      ([key, value]) =>
        IMPORTABLE_KEY.test(key) && !!value && typeof value === "object",
    ),
  );
}

/** A plan as an exported file's `plan` object: the keys `exportPlan` writes. */
export function encodePlan(state: PlanState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (state.setup) out.setup = { v: 1, ...state.setup };
  for (const [code, slot] of Object.entries(state.placements))
    out[`at:${code}`] = { v: 1, ...slot };
  for (const code of state.leftOut) out[`out:${code}`] = { v: 1 };
  for (const [key, slot] of Object.entries(state.dismissed))
    out[`ok:${key}`] = { v: 1, ...slot };
  return out;
}

/** A setup that names nothing, which the account stores as no setup. */
function blankSetup(setup: PlanSetup | null): boolean {
  return (
    !setup ||
    (!setup.summer &&
      !setup.programme &&
      !setup.intake &&
      !setup.master &&
      !setup.track &&
      !setup.masterTrack &&
      !setup.continuation)
  );
}

/** Nothing to keep: no setup, no placement, nothing left out or dismissed. */
export function isEmptyPlan(state: PlanState): boolean {
  return (
    blankSetup(state.setup) &&
    Object.keys(state.placements).length === 0 &&
    state.leftOut.length === 0 &&
    Object.keys(state.dismissed).length === 0
  );
}

function sameSlots(
  a: Readonly<Record<string, Slot>>,
  b: Readonly<Record<string, Slot>>,
): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => a[key]?.ay === b[key]?.ay && a[key]?.p === b[key]?.p)
  );
}

/** Whether two plans hold the same facts, by the account's rules for a setup. */
export function samePlan(a: PlanState, b: PlanState): boolean {
  const sa = blankSetup(a.setup) ? null : a.setup;
  const sb = blankSetup(b.setup) ? null : b.setup;
  const sameSetup =
    sa === null || sb === null
      ? sa === sb
      : sa.programme === sb.programme &&
        sa.intake === sb.intake &&
        sa.master === sb.master &&
        sa.track === sb.track &&
        sa.masterTrack === sb.masterTrack &&
        sa.summer === sb.summer &&
        (sa.continuation ?? null) === (sb.continuation ?? null);
  const outA = [...new Set(a.leftOut)].sort();
  const outB = [...new Set(b.leftOut)].sort();
  return (
    sameSetup &&
    sameSlots(a.placements, b.placements) &&
    outA.length === outB.length &&
    outA.every((code, i) => code === outB[i]) &&
    sameSlots(a.dismissed, b.dismissed)
  );
}

/**
 * Every key of one owner's plan with its stored text, exactly. Taken before a
 * hand-off to the account, so `retirePlanKeys` can tell what was handed off
 * from what changed afterwards.
 */
export function snapshotPlanKeys(owner: string): Record<string, string> {
  const out: Record<string, string> = {};
  const prefix = `${PLAN_PREFIX}${owner}:`;
  try {
    const store = window.localStorage;
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(prefix))
        out[key.slice(prefix.length)] = store.getItem(key) ?? "";
    }
  } catch {
    /* storage blocked: nothing to hand off */
  }
  return out;
}

/**
 * Removes the keys of a snapshot that still hold what the snapshot read. A key
 * another tab wrote since, or added, stays: it was never handed off.
 */
export function retirePlanKeys(
  owner: string,
  snapshot: Readonly<Record<string, string>>,
) {
  const prefix = `${PLAN_PREFIX}${owner}:`;
  try {
    const store = window.localStorage;
    for (const [key, raw] of Object.entries(snapshot))
      if (store.getItem(prefix + key) === raw) store.removeItem(prefix + key);
  } catch {
    /* storage blocked */
  }
  announce();
}

export const planServerSnapshot = (): PlanState => EMPTY;

function announce() {
  for (const l of listeners) l();
}

export function subscribePlan(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key.startsWith(PLAN_PREFIX)) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function write(owner: string, key: string, value: object | null) {
  try {
    const full = `${PLAN_PREFIX}${owner}:${key}`;
    if (value === null) window.localStorage.removeItem(full);
    else window.localStorage.setItem(full, JSON.stringify({ v: 1, ...value }));
  } catch {
    // Storage is full or blocked: the plan simply doesn't remember this change.
  }
  announce();
}

export const planStore = {
  saveSetup: (owner: string, setup: PlanSetup) => write(owner, "setup", setup),
  place: (owner: string, code: string, slot: Slot | null) =>
    write(owner, `at:${code}`, slot),
  leaveOut: (owner: string, code: string, out: boolean) =>
    write(owner, `out:${code}`, out ? {} : null),
  dismiss: (owner: string, key: string, slot: Slot) =>
    write(owner, `ok:${key}`, slot),
  /** Every key of the owner's plan, for export. */
  exportPlan(owner: string): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const prefix = `${PLAN_PREFIX}${owner}:`;
    try {
      const store = window.localStorage;
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (key?.startsWith(prefix))
          out[key.slice(prefix.length)] = parse(store.getItem(key));
      }
    } catch {
      /* nothing to export */
    }
    return out;
  },
  /** Replaces the owner's plan with an exported one, keeping only keys this store understands. */
  importPlan(owner: string, data: Record<string, unknown>) {
    const prefix = `${PLAN_PREFIX}${owner}:`;
    try {
      const store = window.localStorage;
      for (const key of Object.keys(store))
        if (key.startsWith(prefix)) store.removeItem(key);
      for (const [key, value] of Object.entries(data)) {
        if (!IMPORTABLE_KEY.test(key)) continue;
        if (!value || typeof value !== "object") continue;
        store.setItem(prefix + key, JSON.stringify(value));
      }
    } catch {
      /* storage blocked */
    }
    announce();
  },
  /**
   * Back to the syllabus: every placement, left-out mark and dismissed check
   * goes, except the setup and the placements of `keep` — the courses already
   * passed, whose period records when they were taken rather than a plan.
   */
  reset(owner: string, keep: ReadonlySet<string>) {
    const prefix = `${PLAN_PREFIX}${owner}:`;
    try {
      const store = window.localStorage;
      for (const key of Object.keys(store)) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        if (rest === "setup") continue;
        if (rest.startsWith("at:") && keep.has(rest.slice(3))) continue;
        store.removeItem(key);
      }
    } catch {
      /* storage blocked */
    }
    announce();
  },
  /** Removes the owner's whole plan. */
  clear(owner: string) {
    const prefix = `${PLAN_PREFIX}${owner}:`;
    try {
      const store = window.localStorage;
      for (const key of Object.keys(store))
        if (key.startsWith(prefix)) store.removeItem(key);
    } catch {
      /* storage blocked */
    }
    announce();
  },
};
