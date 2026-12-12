/**
 * What a course page shows from KTH's published course analyses
 * (kth.se/kursutveckling): a handful of lines beside the reviews, not the
 * year-by-year history. Built by `bun run ingest:analyses --stage rollup`
 * (server/ingest/course-analyses/rollup.ts).
 *
 * It rests on the newest period that has student text. A period ends where the
 * examiner or the syllabus changed, since views only pool within one course.
 */
export type CourseAnalysisDigest = {
  courseCode: string;
  /** Terms (`20231` = VT 2023) and volume the lines below rest on. */
  basedOn: {
    from: string;
    to: string;
    /** Analyses whose student text was read; 0 when only numbers exist. */
    analyses: number;
    surveyRespondents: number;
  } | null;
  /** Median share of registered students who passed, in that period. */
  passRatePercent: number | null;
  /** Median hours per week students reported, in that period. */
  workloadHoursPerWeek: number | null;
  /**
   * At most three themes (a topic and a view) raised in at least two rounds,
   * most rounds first. `rounds` counts the theme; `statement` is the newest
   * round's wording of it, one example rather than a quote every round shares.
   */
  highlights: {
    topic: string;
    view: "positive" | "negative" | "mixed";
    statement: string;
    rounds: number;
  }[];
  /** Set when a newer period, after a new examiner or syllabus, has no student text. */
  changedSince: {
    term: string;
    because: ("first" | "examiner" | "syllabus")[];
    /** Every later round is in Canvas, behind a login: there is no text to read. */
    laterNotPublic: boolean;
  } | null;
};
