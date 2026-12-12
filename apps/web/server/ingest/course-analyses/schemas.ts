/**
 * Shapes for course analyses: what kth.se/kursutveckling embeds, what this
 * ingest keeps from it, and what the language model reads out of the PDFs.
 *
 * Field list and rationale: docs/schema_docs/course-analyses.md.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Source: window.__compressedData__DATA on /kursutveckling/:courseCode
// ---------------------------------------------------------------------------

const numberish = z.union([z.number(), z.string()]).nullish();

/** An analysis published through KTH's admin web, 2019 to VT2025 period 2. A PDF exists. */
export const AdminWebAnalysisSchema = z.object({
  _id: z.string(),
  courseCode: z.string(),
  analysisName: z.string().nullish(),
  semester: z.string(),
  programmeCodes: z.string().nullish(),
  applicationCodes: z.string().nullish(),
  roundIdList: z.string().nullish(),
  ladokUIDs: z.array(z.string()).nullish(),
  examinationRounds: z.array(z.string()).nullish(),
  registeredStudents: numberish,
  registeredStudentsLadok: z.number().nullish(),
  examinationGrade: numberish,
  examinationGradeLadok: z.number().nullish(),
  endDate: z.string().nullish(),
  endDateLadok: z.string().nullish(),
  alterationText: z.string().nullish(),
  examiners: z.string().nullish(),
  responsibles: z.string().nullish(),
  syllabusStartTerm: z.string().nullish(),
  isPublished: z.boolean().nullish(),
  publishedDate: z.string().nullish(),
  analysisFileName: z.string().nullish(),
});

/**
 * An analysis made in Canvas, from VT2025 period 3 on. Only these numbers are
 * public: the analysis text itself sits in the Canvas course room behind a
 * login, and this ingest does not go there.
 */
export const CanvasAnalysisSchema = z.object({
  id: z.string(),
  courseCode: z.string(),
  analysisName: z.string().nullish(),
  semester: z.string(),
  programmeCodes: z.string().nullish(),
  applicationCodes: z.string().nullish(),
  ladokUIDs: z.array(z.string()).nullish(),
  examinationRounds: z.array(z.string()).nullish(),
  registeredStudents: z.number().nullish(),
  totalReportedResults: z.number().nullish(),
  gradingDistribution: z.record(z.number()).nullish(),
  startDate: z.string().nullish(),
  endDate: z.string().nullish(),
  alterationText: z.string().nullish(),
  examiners: z.string().nullish(),
  responsibles: z.string().nullish(),
});

const byYear = <T extends z.ZodTypeAny>(item: T) =>
  z.record(z.array(item)).nullish();

export const KursutvecklingPageSchema = z.object({
  courseCode: z.string(),
  courseData: z
    .object({
      courseTitle: z.string().nullish(),
      /** Start terms of the course's syllabi, e.g. { "20192": {...} }. */
      syllabusPeriods: z.record(z.unknown()).nullish(),
    })
    .passthrough()
    .nullish(),
  analysisDataAdminWeb: byYear(AdminWebAnalysisSchema),
  analysisDataCanvas: byYear(CanvasAnalysisSchema),
  browserConfig: z.object({ storageUri: z.string() }).passthrough().nullish(),
});
export type KursutvecklingPage = z.infer<typeof KursutvecklingPageSchema>;

// ---------------------------------------------------------------------------
// Kept: one row per course analysis, structured fields only (no LLM)
// ---------------------------------------------------------------------------

export const CourseAnalysisSchema = z.object({
  /** `SF1625VT2023_60823` (admin web) or the Canvas analysis uuid. */
  id: z.string(),
  courseCode: z.string(),
  courseTitle: z.string().nullable(),
  source: z.enum(["pdf", "canvas"]),
  /** Start term, `20231` = VT 2023, `20232` = HT 2023. */
  semester: z.string(),
  /** KTH's label for the course round(s), e.g. "CDATE1 m.fl. ( Startdatum 2023-01-17, Svenska )". */
  roundLabel: z.string().nullable(),
  /** Ladok application codes of the course round(s) the analysis covers. */
  applicationCodes: z.array(z.string()),
  ladokRoundIds: z.array(z.string()),
  programmeCodes: z.array(z.string()),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  registeredStudents: z.number().nullable(),
  /** Share of registered students who passed, as KTH reports it. Admin web only. */
  passRatePercent: z.number().nullable(),
  /**
   * The course responsible's text on changes (KTH's `alterationText`). Admin-web
   * rows mostly say what changed for this round; Canvas rows mostly what should
   * change for the next one. Plain text.
   */
  changesText: z.string().nullable(),
  /** "TEN1 Tentamen 7.5", one per examination. */
  examinations: z.array(z.string()),
  publishedDate: z.string().nullable(),
  pdfUrl: z.string().nullable(),
  /** Start term of the syllabus the round ran under. */
  syllabusStartTerm: z.string().nullable(),
  /**
   * True when this term's examiners share no one with the previous term's.
   * Null for the first term, or when either term lists none. Names are used to
   * compute this and are not stored.
   */
  examinerChanged: z.boolean().nullable(),
  /**
   * True when the course responsible shares no one with the earlier round
   * that has the most programmes in common (newest on a tie). Parallel rounds of one course often
   * have different responsibles, so rounds are compared per programme.
   */
  responsibleChanged: z.boolean().nullable(),
});
export type CourseAnalysis = z.infer<typeof CourseAnalysisSchema>;

// ---------------------------------------------------------------------------
// Read by the LLM from an analysis PDF
// ---------------------------------------------------------------------------

/**
 * Every field the report may not state is nullable or an empty list. The
 * prompt says to leave a field empty rather than infer it; a course analysis
 * often answers a question with "Se ovan".
 */
export const FEEDBACK_TOPICS = [
  "teaching",
  "structure",
  "workload",
  "pace",
  "examination",
  "course_material",
  "assignments",
  "prerequisites",
  "support",
  "other",
] as const;

/**
 * Where students agree, and how many of them, as the report words it
 * ("en majoritet", "några", "någon student"). This is the point the site shows,
 * so a single student's remark is never presented as the group's view.
 */
export const StudentConsensusSchema = z
  .object({
    tone: z
      .enum(["positive", "mixed", "negative"])
      .nullable()
      .describe(
        "Students' overall view as the report gives it; null if it gives none.",
      ),
    agreement: z
      .enum(["broad", "split", "unclear"])
      .describe(
        "Among the students who responded: broad = the report says most share the view, split = it reports opposing groups, unclear = the report does not say. Response rates are almost always low; a low rate alone does not make agreement unclear.",
      ),
    headline: z
      .string()
      .nullable()
      .describe(
        "One English sentence a prospective student could read: what most students said. Null if the report gives no student views.",
      ),
    points: z
      .array(
        z.object({
          topic: z.enum(FEEDBACK_TOPICS),
          view: z.enum(["positive", "negative", "mixed"]),
          statement: z.string().describe("Short English phrase."),
          share: z
            .enum(["most", "many", "some", "few", "one", "unstated"])
            .describe(
              "How many students hold it, from the report's own wording: majoritet/most -> most, många -> many, några/flera -> some, ett fåtal -> few, någon student/a student -> one.",
            ),
          heardIn: z
            .enum(["survey", "meetings", "both", "unstated"])
            .describe(
              "Where the view came from: the survey, student meetings (kursnämnd, länkmöte, course committee), or both. 'both' when the report says meetings confirmed the survey.",
            ),
        }),
      )
      .describe("Students' views only, at most 8, most widely held first."),
  })
  .describe(
    "What students agree on, from survey answers and student meetings.",
  );

export const StudentFeedbackSchema = z.object({
  reportLanguage: z.enum(["sv", "en", "mixed"]),
  evaluationMethods: z
    .array(z.string())
    .describe(
      "How students were heard, e.g. 'LEQ survey', 'end-of-course survey', 'course committee meetings'.",
    ),
  surveyRespondents: z.number().int().nullable(),
  surveyInvited: z.number().int().nullable(),
  responseRatePercent: z
    .number()
    .nullable()
    .describe("Only if stated, or computable from respondents and invited."),
  workloadHoursPerWeek: z
    .object({
      min: z.number().nullable(),
      max: z.number().nullable(),
      typical: z.number().nullable(),
    })
    .nullable()
    .describe("Hours per week students report spending, as the report states."),
  workloadVsExpected: z
    .enum(["below", "as_expected", "above"])
    .nullable()
    .describe(
      "Compared to the nominal 40 hours per 1.5 credits, only as the report judges it.",
    ),
  studentConsensus: StudentConsensusSchema,
  examinationFeedback: z
    .string()
    .nullable()
    .describe("What students or the teacher say about the examination."),
  prerequisiteNotes: z
    .string()
    .nullable()
    .describe(
      "Anything said about students' prior knowledge being enough or not.",
    ),
  differencesBetweenGroups: z
    .string()
    .nullable()
    .describe(
      "Differences reported between e.g. female/male, international/national students, or students with/without disabilities.",
    ),
  teacherOverallImpression: z.string().nullable(),
  changesImplemented: z
    .array(z.string())
    .describe("Changes already made for this round, as the report states."),
  plannedChanges: z
    .array(z.string())
    .describe("Changes proposed for the next round."),
  summary: z
    .string()
    .describe(
      "Two or three English sentences on how students experienced this round. No names.",
    ),
  evidence: z
    .array(z.object({ field: z.string(), quote: z.string() }))
    .describe(
      "Up to 6 short verbatim quotes (max 25 words) backing the numeric fields and the summary.",
    ),
});
export type StudentFeedback = z.infer<typeof StudentFeedbackSchema>;

/** One line of feedback.jsonl. */
export type StudentFeedbackRecord = {
  analysisId: string;
  courseCode: string;
  semester: string;
  textHash: string;
  promptVersion: number;
  model: string;
  extractedAt: string;
  feedback: StudentFeedback;
};
