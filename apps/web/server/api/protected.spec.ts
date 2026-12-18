import { describe, expect, it } from "vitest";
import { appRouter } from "./root";

function caller(session: { user: { id: string } } | null) {
  return appRouter.createCaller({
    session: session as never,
    headers: new Headers(),
  });
}

describe("protected procedures", () => {
  it("rejects visitors on user.delete", async () => {
    await expect(caller(null).user.delete()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("rejects visitors on reviews.create", async () => {
    await expect(
      caller(null).reviews.create({
        courseCode: "DD2421",
        examinationDistribution: null,
        approachTheoryPercent: null,
        workloadScore: 3,
        learningScore: 3,
        happyTook: true,
        message: "hi",
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects visitors on reviews.vote", async () => {
    await expect(
      caller(null).reviews.vote({ id: "review-1", voteType: "up" }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it.each([
    ["saved.list", () => caller(null).saved.list()],
    ["saved.save", () => caller(null).saved.save({ courseCode: "DD2421" })],
    ["saved.unsave", () => caller(null).saved.unsave({ courseCode: "DD2421" })],
    ["taken.list", () => caller(null).taken.list()],
    ["taken.add", () => caller(null).taken.add({ courseCode: "DD2421" })],
    ["taken.update", () => caller(null).taken.update({ courseCode: "DD2421" })],
    ["taken.remove", () => caller(null).taken.remove({ courseCode: "DD2421" })],
    ["collections.list", () => caller(null).collections.list()],
    [
      "collections.create",
      () => caller(null).collections.create({ name: "x" }),
    ],
    [
      "collections.rename",
      () => caller(null).collections.rename({ collectionId: "c1", name: "x" }),
    ],
    [
      "collections.delete",
      () => caller(null).collections.delete({ collectionId: "c1" }),
    ],
    [
      "collections.reorder",
      () =>
        caller(null).collections.reorder({
          collectionId: "c1",
          courseCodes: [],
        }),
    ],
    [
      "collections.addCourse",
      () =>
        caller(null).collections.addCourse({
          collectionId: "c1",
          courseCode: "DD2421",
        }),
    ],
    [
      "collections.removeCourse",
      () =>
        caller(null).collections.removeCourse({
          collectionId: "c1",
          courseCode: "DD2421",
        }),
    ],
    [
      "transcript.confirm",
      () =>
        caller(null).transcript.confirm({
          courses: [{ courseCode: "DD2421", grade: "A" }],
        }),
    ],
    ["studyPlan.get", () => caller(null).studyPlan.get()],
    [
      "studyPlan.saveSetup",
      () =>
        caller(null).studyPlan.saveSetup({
          setup: {
            programme: "CDATE",
            intake: "20242",
            master: null,
            track: null,
            masterTrack: null,
            summer: false,
            continuation: null,
          },
        }),
    ],
    [
      "studyPlan.place",
      () =>
        caller(null).studyPlan.place({
          courseCode: "DD2421",
          slot: { ay: 2026, p: 1 },
        }),
    ],
    [
      "studyPlan.leaveOut",
      () =>
        caller(null).studyPlan.leaveOut({ courseCode: "DD2421", out: true }),
    ],
    [
      "studyPlan.dismiss",
      () =>
        caller(null).studyPlan.dismiss({
          key: "DD2421:not-passed",
          slot: { ay: 2026, p: 1 },
        }),
    ],
    [
      "studyPlan.replace",
      () =>
        caller(null).studyPlan.replace({
          expectedRevision: null,
          plan: { setup: null, placements: {}, leftOut: [], dismissed: {} },
        }),
    ],
    ["studyPlan.reset", () => caller(null).studyPlan.reset({ keep: [] })],
    ["studyPlan.clear", () => caller(null).studyPlan.clear()],
  ])("rejects visitors on %s", async (_name, call) => {
    await expect(call()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("allows visitors on search.courses", async () => {
    const result = await caller(null).search.courses({ q: "" });
    // `total` is gone: a de-duplicated union of a keyword ranking and a
    // semantic one has no count to report, and `hasMore` is what a prev/next
    // pager actually asks for.
    expect(result).toMatchObject({ results: [], page: 1, hasMore: false });
  });
});
