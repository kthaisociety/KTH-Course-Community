import { beforeEach, describe, expect, it, vi } from "vitest";

const generateText = vi.fn();
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: (...args: unknown[]) => generateText(...args),
  gateway: (id: string) => ({ id }),
}));

const { buildPrompt, extractStudentFeedback } = await import("./extract");

import type { CourseAnalysis } from "./schemas";

const analysis: CourseAnalysis = {
  id: "XX1000VT2024_1",
  courseCode: "XX1000",
  courseTitle: null,
  source: "pdf",
  semester: "20241",
  roundLabel: "CDATE1",
  applicationCodes: ["1"],
  ladokRoundIds: [],
  programmeCodes: [],
  startDate: null,
  endDate: null,
  registeredStudents: 321,
  passRatePercent: 73,
  changesText: null,
  examinations: [],
  publishedDate: null,
  pdfUrl: "https://x/a.pdf",
  syllabusStartTerm: null,
  examinerChanged: null,
  responsibleChanged: null,
};

describe("course analysis extraction", () => {
  beforeEach(() => generateText.mockReset());

  it("puts the round's numbers and the report into the prompt", () => {
    const prompt = buildPrompt(analysis, "25 svar från 321");
    expect(prompt).toContain("Registered students: 321");
    expect(prompt).toContain("Pass rate: 73%");
    expect(prompt).toContain("<report>\n25 svar från 321\n</report>");
  });

  it("returns the model's object", async () => {
    generateText.mockResolvedValue({ output: { summary: "ok" } });
    await expect(
      extractStudentFeedback(analysis, "text", "test/model"),
    ).resolves.toEqual({ summary: "ok" });
    expect(generateText.mock.calls[0][0]).toMatchObject({
      model: { id: "test/model" },
      temperature: 0,
    });
  });

  it("fails when the model returns nothing", async () => {
    generateText.mockResolvedValue({ output: undefined });
    await expect(extractStudentFeedback(analysis, "text")).rejects.toThrow(
      "no object",
    );
  });
});
