import { describe, expect, it } from "vitest";
import { renderCoursePreview, termLabel } from "./preview";
import { buildCourseRollup, mentionsPerson, toCourseDigest } from "./rollup";
import type {
  CourseAnalysis,
  FEEDBACK_TOPICS,
  StudentFeedback,
  StudentFeedbackRecord,
} from "./schemas";

const row = (
  id: string,
  semester: string,
  over: Partial<CourseAnalysis> = {},
): CourseAnalysis => ({
  id,
  courseCode: "XX1000",
  courseTitle: "Testkurs",
  source: "pdf",
  semester,
  roundLabel: null,
  applicationCodes: [],
  ladokRoundIds: [],
  programmeCodes: ["CDATE"],
  startDate: null,
  endDate: null,
  registeredStudents: 100,
  passRatePercent: 70,
  changesText: null,
  examinations: [],
  publishedDate: null,
  pdfUrl: "https://x/a.pdf",
  syllabusStartTerm: "20192",
  examinerChanged: false,
  responsibleChanged: null,
  ...over,
});

const feedback = (
  analysisId: string,
  points: StudentFeedback["studentConsensus"]["points"],
): StudentFeedbackRecord => ({
  analysisId,
  courseCode: "XX1000",
  semester: "",
  textHash: "h",
  promptVersion: 3,
  model: "m",
  extractedAt: "",
  feedback: {
    reportLanguage: "sv",
    evaluationMethods: [],
    surveyRespondents: 20,
    surveyInvited: 200,
    responseRatePercent: 10,
    workloadHoursPerWeek: { min: null, max: null, typical: 12 },
    workloadVsExpected: "below",
    studentConsensus: {
      tone: "positive",
      agreement: "broad",
      headline: "Students liked it.",
      points,
    },
    examinationFeedback: null,
    prerequisiteNotes: null,
    differencesBetweenGroups: null,
    teacherOverallImpression: null,
    changesImplemented: [],
    plannedChanges: ["More exercises"],
    summary: "",
    evidence: [],
  },
});

const structure = {
  topic: "structure" as const,
  view: "positive" as const,
  statement: "Clear structure",
  share: "most" as const,
  heardIn: "both" as const,
};

describe("buildCourseRollup", () => {
  const analyses = [
    row("a", "20192", { examinerChanged: null }),
    row("b", "20201"),
    row("c", "20202", { examinerChanged: true }),
    row("d", "20211", { syllabusStartTerm: "20212", passRatePercent: 50 }),
    row("e", "20211", { programmeCodes: ["CMETE"], passRatePercent: 60 }),
  ];
  const rollup = buildCourseRollup(analyses, [
    feedback("a", [structure]),
    feedback("b", [structure, { ...structure, heardIn: "survey" }]),
    feedback("c", [{ ...structure, view: "negative", statement: "Messy" }]),
  ]);

  it("starts a period at an examiner change and at a syllabus change", () => {
    expect(rollup.periods.map((p) => [p.from, p.to, p.startsBecause])).toEqual([
      ["20192", "20201", ["first"]],
      ["20202", "20202", ["examiner"]],
      ["20211", "20211", ["syllabus"]],
    ]);
  });

  it("counts a theme once per round and pools it within the period only", () => {
    const [first, second] = rollup.periods;
    expect(first.themes).toEqual([
      {
        topic: "structure",
        view: "positive",
        rounds: 2,
        roundsHeardInMeetings: 2,
        statements: ["Clear structure"],
      },
    ]);
    expect(second.themes.map((t) => t.view)).toEqual(["negative"]);
    expect(first.surveyRespondents).toBe(40);
    expect(first.workloadHoursPerWeek).toEqual({ median: 12, rounds: 2 });
  });

  it("summarises parallel rounds' pass rates", () => {
    expect(rollup.periods[2].passRatePercent).toEqual({
      min: 50,
      median: 55,
      max: 60,
    });
    expect(rollup.periods[2].roundsWithFeedback).toBe(0);
  });

  it("renders a preview that escapes report text", () => {
    const html = renderCoursePreview(
      buildCourseRollup(
        [row("x", "20231", { changesText: "<script>x</script>" })],
        [],
      ),
    );
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>x");
    expect(termLabel("20231")).toBe("VT 2023");
    expect(termLabel("20232")).toBe("HT 2023");
  });
});

describe("toCourseDigest", () => {
  const point = {
    topic: "structure" as const,
    view: "positive" as const,
    statement: "Clear structure",
    share: "most" as const,
    heardIn: "survey" as const,
  };
  const digest = toCourseDigest(
    buildCourseRollup(
      [
        row("a", "20231"),
        row("b", "20232"),
        row("c", "20242", {
          source: "canvas",
          examinerChanged: true,
          passRatePercent: null,
        }),
      ],
      [
        feedback("a", [
          point,
          { ...point, topic: "pace", view: "negative", statement: "Fast" },
        ]),
        feedback("b", [point]),
      ],
    ),
  );

  it("rests on the newest period with student text and says what changed after", () => {
    expect(digest.basedOn).toEqual({
      from: "20231",
      to: "20232",
      analyses: 2,
      surveyRespondents: 40,
    });
    expect(digest.changedSince).toEqual({
      term: "20242",
      because: ["examiner"],
      laterNotPublic: true,
    });
    expect(digest.passRatePercent).toBe(70);
    expect(digest.workloadHoursPerWeek).toBe(12);
  });

  it("highlights only themes raised in two rounds or more", () => {
    expect(digest.highlights).toEqual([
      {
        topic: "structure",
        view: "positive",
        statement: "Clear structure",
        rounds: 2,
      },
    ]);
  });

  const twoRounds = (
    a: string,
    b: string,
    topic: (typeof FEEDBACK_TOPICS)[number] = "teaching",
  ) =>
    toCourseDigest(
      buildCourseRollup(
        [row("a", "20231"), row("b", "20232")],
        [
          feedback("a", [{ ...point, topic, statement: a }]),
          feedback("b", [{ ...point, topic, statement: b }]),
        ],
      ),
    ).highlights;

  it("shows the newest wording of a theme, and never one naming a person", () => {
    expect(twoRounds("Engaging lectures", "Clear lectures")).toMatchObject([
      { topic: "teaching", statement: "Clear lectures", rounds: 2 },
    ]);
    expect(
      twoRounds("Engaging lectures", "Great lectures by Anna Berg"),
    ).toMatchObject([{ statement: "Engaging lectures" }]);
    expect(twoRounds("Prof. Berg was great", "[name] was great")).toEqual([]);
  });

  it("leaves out the catch-all topic, whose rounds share nothing", () => {
    expect(twoRounds("Parking", "Room too cold", "other")).toEqual([]);
  });

  it("says later rounds are not public only when they are all in Canvas", () => {
    const d = toCourseDigest(
      buildCourseRollup(
        [row("a", "20231"), row("b", "20242", { examinerChanged: true })],
        [],
      ),
    );
    // b is a PDF round nobody has read yet: newest pass rate period is b itself.
    expect(d.basedOn?.from).toBe("20242");
    expect(d.changedSince).toBeNull();

    const withText = toCourseDigest(
      buildCourseRollup(
        [row("a", "20231"), row("b", "20242", { examinerChanged: true })],
        [feedback("a", [point])],
      ),
    );
    expect(withText.changedSince).toEqual({
      term: "20242",
      because: ["examiner"],
      laterNotPublic: false,
    });
  });
});

describe("buildCourseRollup, review fixes", () => {
  it("leaves out pass rates outside 0-100", () => {
    const r = buildCourseRollup(
      [
        row("a", "20231", { passRatePercent: -1 }),
        row("b", "20231", { passRatePercent: 80 }),
      ],
      [],
    );
    expect(r.periods[0].passRatePercent).toEqual({
      min: 80,
      median: 80,
      max: 80,
    });
  });

  it("does not count one student's remark as a theme", () => {
    const one = { ...structure, share: "one" as const };
    const r = buildCourseRollup(
      [row("a", "20231"), row("b", "20232")],
      [feedback("a", [one]), feedback("b", [{ ...one, share: "few" }])],
    );
    expect(r.periods[0].themes).toEqual([]);
  });

  it("keeps the newest round's wording last, even when repeated", () => {
    const r = buildCourseRollup(
      [row("a", "20231"), row("b", "20232"), row("c", "20241")],
      [
        feedback("a", [{ ...structure, statement: "A" }]),
        feedback("b", [{ ...structure, statement: "B" }]),
        feedback("c", [{ ...structure, statement: "A" }]),
      ],
    );
    expect(r.periods[0].themes[0].statements).toEqual(["B", "A"]);
    expect(toCourseDigest(r).highlights[0].statement).toBe("A");
  });
});

describe("mentionsPerson", () => {
  it.each([
    ["Clear course structure", false],
    ["Labs in Python were useful", false],
    ["Lectures by Anna Berg were great", true],
    ["Dr Berg explained well", true],
    ["[name] was helpful", true],
    ["Anna Berg was helpful", true],
  ])("%j -> %s", (statement, expected) => {
    expect(mentionsPerson(statement)).toBe(expected);
  });
});
