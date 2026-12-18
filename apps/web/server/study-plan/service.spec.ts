import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanSnapshotInput } from "@/types/study-plan";
import { ValidationError } from "../errors";
import * as planRepo from "./repository";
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

vi.mock("./repository");

const SETUP = {
  programme: "CDATE",
  intake: "20242",
  master: null,
  track: null,
  masterTrack: null,
  summer: false,
  continuation: null,
};

const NO_SETUP = {
  programme: null,
  intake: null,
  master: null,
  track: null,
  masterTrack: null,
  summer: false,
  continuation: null,
};

/** A stored plan as the repository returns it. */
function stored(
  revision: number,
  overrides: Partial<planRepo.PlanRows> = {},
): planRepo.StoredPlanRows {
  return {
    revision,
    setup: SETUP,
    placements: [{ courseCode: "SF1625", academicYear: 2024, period: 1 }],
    leftOut: ["DD1337"],
    dismissed: [
      {
        courseCode: "SF1625",
        ruleKey: "not-passed",
        academicYear: 2024,
        period: 1,
      },
    ],
    ...overrides,
  };
}

/** The same plan as a browser snapshot. */
const SNAPSHOT: PlanSnapshotInput = {
  setup: SETUP,
  placements: { SF1625: { ay: 2024, p: 1 } },
  leftOut: ["DD1337"],
  dismissed: { "SF1625:not-passed": { ay: 2024, p: 1 } },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("reading a plan", () => {
  it("returns null for an account that has never had a plan", async () => {
    vi.mocked(planRepo.readPlan).mockResolvedValue(null);

    await expect(getPlan("u1")).resolves.toBeNull();
  });

  it("reads rows back in the browser store's shape", async () => {
    vi.mocked(planRepo.readPlan).mockResolvedValue(
      stored(4, { leftOut: ["SF1625", "DD1337"] }),
    );

    await expect(getPlan("u1")).resolves.toEqual({
      revision: 4,
      setup: SETUP,
      placements: { SF1625: { ay: 2024, p: 1 } },
      leftOut: ["DD1337", "SF1625"],
      dismissed: { "SF1625:not-passed": { ay: 2024, p: 1 } },
    });
  });

  it("reads an empty setup row as no setup", async () => {
    vi.mocked(planRepo.readPlan).mockResolvedValue(
      stored(0, { setup: NO_SETUP }),
    );

    await expect(getPlan("u1")).resolves.toMatchObject({ setup: null });
  });
});

describe("writing one fact", () => {
  it("stores empty setup text as no value, and a missing continuation as null", async () => {
    vi.mocked(planRepo.saveSetup).mockResolvedValue(1);

    const { continuation: _, ...legacy } = SETUP;
    await expect(
      saveSetup("u1", { ...legacy, master: "", track: "" }),
    ).resolves.toEqual({ revision: 1 });

    expect(planRepo.saveSetup).toHaveBeenCalledWith("u1", {
      ...SETUP,
      master: null,
      track: null,
      continuation: null,
    });
  });

  it("places a course in a slot", async () => {
    vi.mocked(planRepo.placeCourse).mockResolvedValue(3);

    await expect(
      placeCourse("u1", "SF1625", { ay: 2025, p: 5 }),
    ).resolves.toEqual({ revision: 3 });
    expect(planRepo.placeCourse).toHaveBeenCalledWith("u1", "SF1625", {
      academicYear: 2025,
      period: 5,
    });
    expect(planRepo.unplaceCourse).not.toHaveBeenCalled();
  });

  it("takes a placement away when the slot is null", async () => {
    vi.mocked(planRepo.unplaceCourse).mockResolvedValue(null);

    await expect(placeCourse("u1", "SF1625", null)).resolves.toEqual({
      revision: null,
    });
    expect(planRepo.unplaceCourse).toHaveBeenCalledWith("u1", "SF1625");
    expect(planRepo.placeCourse).not.toHaveBeenCalled();
  });

  it("leaves a course out, and counts it again", async () => {
    vi.mocked(planRepo.leaveOutCourse).mockResolvedValue(1);
    vi.mocked(planRepo.includeCourse).mockResolvedValue(2);

    await expect(leaveOutCourse("u1", "DD1337", true)).resolves.toEqual({
      revision: 1,
    });
    await expect(leaveOutCourse("u1", "DD1337", false)).resolves.toEqual({
      revision: 2,
    });
    expect(planRepo.leaveOutCourse).toHaveBeenCalledWith("u1", "DD1337");
    expect(planRepo.includeCourse).toHaveBeenCalledWith("u1", "DD1337");
  });

  it("splits a dismissed check into its course and rule", async () => {
    vi.mocked(planRepo.dismissCheck).mockResolvedValue(5);

    await dismissCheck("u1", "SF1625:not-passed", { ay: 2024, p: 2 });

    expect(planRepo.dismissCheck).toHaveBeenCalledWith("u1", {
      courseCode: "SF1625",
      ruleKey: "not-passed",
      academicYear: 2024,
      period: 2,
    });
  });

  it("keeps the numeric suffix an imported dismissal carries", async () => {
    vi.mocked(planRepo.dismissCheck).mockResolvedValue(1);

    await dismissCheck("u1", "SF1625:prerequisite:2", { ay: 2024, p: 2 });

    expect(planRepo.dismissCheck).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({
        courseCode: "SF1625",
        ruleKey: "prerequisite:2",
      }),
    );
  });

  it("refuses a key that is not a dismissed check", async () => {
    await expect(
      dismissCheck("u1", "sf1625:Not Passed", { ay: 2024, p: 1 }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(planRepo.dismissCheck).not.toHaveBeenCalled();
  });

  it("resets with each kept course named once", async () => {
    vi.mocked(planRepo.resetPlan).mockResolvedValue(7);

    await expect(
      resetPlan("u1", ["SF1625", "DD1337", "SF1625"]),
    ).resolves.toEqual({ revision: 7 });
    expect(planRepo.resetPlan).toHaveBeenCalledWith("u1", ["DD1337", "SF1625"]);
  });

  it("clears the plan", async () => {
    vi.mocked(planRepo.clearPlan).mockResolvedValue(8);

    await expect(clearPlan("u1")).resolves.toEqual({ revision: 8 });
  });
});

describe("replacing the whole plan", () => {
  it("writes a plan into an account that has none", async () => {
    vi.mocked(planRepo.readPlan).mockResolvedValue(null);
    vi.mocked(planRepo.writePlanAtRevision).mockResolvedValue({
      written: true,
      revision: 0,
    });

    await expect(replacePlan("u1", null, SNAPSHOT)).resolves.toEqual({
      status: "saved",
      revision: 0,
    });
    expect(planRepo.writePlanAtRevision).toHaveBeenCalledWith("u1", null, {
      setup: SETUP,
      placements: [{ courseCode: "SF1625", academicYear: 2024, period: 1 }],
      leftOut: ["DD1337"],
      dismissed: [
        {
          courseCode: "SF1625",
          ruleKey: "not-passed",
          academicYear: 2024,
          period: 1,
        },
      ],
    });
  });

  it("replaces the plan at the revision the caller read", async () => {
    vi.mocked(planRepo.readPlan).mockResolvedValue(
      stored(3, { placements: [] }),
    );
    vi.mocked(planRepo.writePlanAtRevision).mockResolvedValue({
      written: true,
      revision: 4,
    });

    await expect(replacePlan("u1", 3, SNAPSHOT)).resolves.toEqual({
      status: "saved",
      revision: 4,
    });
    expect(planRepo.writePlanAtRevision).toHaveBeenCalledWith(
      "u1",
      3,
      expect.anything(),
    );
  });

  it("writes nothing when the plan already holds the snapshot, whatever its revision", async () => {
    vi.mocked(planRepo.readPlan).mockResolvedValue(stored(9));

    await expect(
      replacePlan("u1", 2, {
        ...SNAPSHOT,
        leftOut: ["DD1337", "DD1337"],
        setup: { ...SETUP, master: "" },
      }),
    ).resolves.toEqual({ status: "unchanged", revision: 9 });
    expect(planRepo.writePlanAtRevision).not.toHaveBeenCalled();
  });

  it("treats an empty snapshot as what an account without a plan holds", async () => {
    vi.mocked(planRepo.readPlan).mockResolvedValue(null);

    await expect(
      replacePlan("u1", null, {
        setup: NO_SETUP,
        placements: {},
        leftOut: [],
        dismissed: {},
      }),
    ).resolves.toEqual({ status: "unchanged", revision: null });
    expect(planRepo.writePlanAtRevision).not.toHaveBeenCalled();
  });

  it("refuses a different plan when another write came after the caller's read", async () => {
    const current = stored(5, { leftOut: [] });
    vi.mocked(planRepo.readPlan).mockResolvedValue(current);

    const result = await replacePlan("u1", 4, SNAPSHOT);

    expect(result).toEqual({
      status: "conflict",
      plan: expect.objectContaining({ revision: 5, leftOut: [] }),
    });
    expect(planRepo.writePlanAtRevision).not.toHaveBeenCalled();
  });

  it("refuses to claim an account's plan as if it had none", async () => {
    vi.mocked(planRepo.readPlan).mockResolvedValue(stored(0, { leftOut: [] }));

    await expect(replacePlan("u1", null, SNAPSHOT)).resolves.toMatchObject({
      status: "conflict",
      plan: { revision: 0 },
    });
    expect(planRepo.writePlanAtRevision).not.toHaveBeenCalled();
  });

  it("reports a conflict when a write lands between the read and the replacement", async () => {
    vi.mocked(planRepo.readPlan)
      .mockResolvedValueOnce(stored(3, { leftOut: [] }))
      .mockResolvedValueOnce(stored(4, { leftOut: ["SF1624"] }));
    vi.mocked(planRepo.writePlanAtRevision).mockResolvedValue({
      written: false,
    });

    await expect(replacePlan("u1", 3, SNAPSHOT)).resolves.toMatchObject({
      status: "conflict",
      plan: { revision: 4, leftOut: ["SF1624"] },
    });
  });

  it("acknowledges a write that lands first with the same plan", async () => {
    vi.mocked(planRepo.readPlan)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(stored(0));
    vi.mocked(planRepo.writePlanAtRevision).mockResolvedValue({
      written: false,
    });

    await expect(replacePlan("u1", null, SNAPSHOT)).resolves.toEqual({
      status: "unchanged",
      revision: 0,
    });
  });

  it("refuses a snapshot whose dismissed check is malformed, before writing", async () => {
    await expect(
      replacePlan("u1", null, {
        ...SNAPSHOT,
        dismissed: { "SF1625:": { ay: 2024, p: 1 } },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(planRepo.readPlan).not.toHaveBeenCalled();
    expect(planRepo.writePlanAtRevision).not.toHaveBeenCalled();
  });
});
