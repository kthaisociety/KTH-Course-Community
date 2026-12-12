import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseAnalysisDigest } from "@/types/course-analysis";

vi.mock("./repository", () => ({ findDigest: vi.fn() }));
const repo = await import("./repository");
const { getDigest } = await import("./service");

const digest: CourseAnalysisDigest = {
  courseCode: "SF1625",
  basedOn: { from: "20231", to: "20241", analyses: 0, surveyRespondents: 0 },
  passRatePercent: 69.7,
  workloadHoursPerWeek: null,
  highlights: [],
  changedSince: { term: "20242", because: ["examiner"], laterNotPublic: true },
};

describe("getDigest", () => {
  beforeEach(() => vi.mocked(repo.findDigest).mockReset());

  it("returns a digest that has something to show", async () => {
    vi.mocked(repo.findDigest).mockResolvedValue(digest);
    await expect(getDigest("SF1625")).resolves.toEqual(digest);
  });

  it("returns null for a course without analyses", async () => {
    vi.mocked(repo.findDigest).mockResolvedValue(null);
    await expect(getDigest("XX1000")).resolves.toBeNull();
  });

  it("returns null when the digest has nothing to show", async () => {
    vi.mocked(repo.findDigest).mockResolvedValue({
      ...digest,
      passRatePercent: null,
    });
    await expect(getDigest("SF1625")).resolves.toBeNull();
  });
});
