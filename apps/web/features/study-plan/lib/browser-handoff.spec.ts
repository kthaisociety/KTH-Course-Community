import { describe, expect, it } from "vitest";
import { decideHandoff, handoffKeys, parseSnapshot } from "./browser-handoff";
import type { PlanState } from "./plan-storage";

const NONE: PlanState = {
  setup: null,
  placements: {},
  leftOut: [],
  dismissed: {},
};

const SETUP = {
  programme: "CDATE",
  intake: "20242",
  master: null,
  track: null,
  masterTrack: null,
  summer: false,
  continuation: null,
};

const PLAN: PlanState = {
  setup: SETUP,
  placements: { SF1625: { ay: 2024, p: 1 } },
  leftOut: [],
  dismissed: {},
};

const OTHER: PlanState = {
  ...PLAN,
  placements: { SF1625: { ay: 2025, p: 3 } },
};

describe("what to do with a plan this browser holds", () => {
  it("does nothing when the browser holds no plan", () => {
    expect(
      decideHandoff({ userId: "u1", own: NONE, visitor: NONE, account: PLAN }),
    ).toEqual({ action: "none" });
  });

  it("moves the student's own plan into an account with none, without asking", () => {
    expect(
      decideHandoff({ userId: "u1", own: PLAN, visitor: NONE, account: NONE }),
    ).toEqual({ action: "import", owner: "u1" });
  });

  it("asks before taking a visitor's plan, even into an account with none", () => {
    expect(
      decideHandoff({ userId: "u1", own: NONE, visitor: PLAN, account: NONE }),
    ).toEqual({ action: "offer", owner: "", replacing: false });
  });

  it("asks before replacing a different plan the account holds", () => {
    expect(
      decideHandoff({ userId: "u1", own: PLAN, visitor: NONE, account: OTHER }),
    ).toEqual({ action: "offer", owner: "u1", replacing: true });
    expect(
      decideHandoff({ userId: "u1", own: NONE, visitor: PLAN, account: OTHER }),
    ).toEqual({ action: "offer", owner: "", replacing: true });
  });

  it("retires a browser copy the account already holds", () => {
    expect(
      decideHandoff({
        userId: "u1",
        own: { ...PLAN, setup: { ...SETUP, continuation: undefined } },
        visitor: NONE,
        account: PLAN,
      }),
    ).toEqual({ action: "retire", owner: "u1" });
  });

  it("deals with the student's own plan before a visitor's", () => {
    expect(
      decideHandoff({ userId: "u1", own: PLAN, visitor: OTHER, account: NONE }),
    ).toEqual({ action: "import", owner: "u1" });
  });

  it("treats a setup that names nothing as no plan at all", () => {
    const blank: PlanState = {
      ...NONE,
      setup: { ...SETUP, programme: null, intake: null },
    };
    expect(
      decideHandoff({ userId: "u1", own: blank, visitor: NONE, account: PLAN }),
    ).toEqual({ action: "none" });
  });
});

describe("the keys a hand-off sends", () => {
  it("keeps only keys an exported file may hold, and parses their text", () => {
    const keys = handoffKeys({
      setup: JSON.stringify({ v: 1, ...SETUP }),
      "at:SF1625": JSON.stringify({ v: 1, ay: 2024, p: 1 }),
      "at:lowercase": JSON.stringify({ v: 1, ay: 2024, p: 1 }),
      "evil:key": "{}",
    });
    expect(Object.keys(keys).sort()).toEqual(["at:SF1625", "setup"]);
    expect(parseSnapshot({ ...keys, "at:BROKEN1": "{not json" })).toEqual({
      setup: { v: 1, ...SETUP },
      "at:SF1625": { v: 1, ay: 2024, p: 1 },
    });
  });
});
