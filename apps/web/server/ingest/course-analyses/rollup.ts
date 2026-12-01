/**
 * One course's analyses over the years, split into periods.
 *
 * Response rates are low in every round, so a single round says little. What
 * holds up is a view that recurs across rounds. But a course is not the same
 * course for ever: a new examiner or a new syllabus can change it, so views
 * are only pooled within a period. The newest period is the one a student
 * choosing the course today should read.
 *
 * Pure: no I/O, no LLM. Consensus themes group the per-round points by topic
 * and view; merging differently worded statements is left to a later step.
 */
import type { CourseAnalysisDigest } from "@/types/course-analysis";
import type {
  CourseAnalysis,
  StudentFeedback,
  StudentFeedbackRecord,
} from "./schemas";

export type PeriodBoundary = "first" | "examiner" | "syllabus";

export type ConsensusTheme = {
  topic: string;
  view: "positive" | "negative" | "mixed";
  /** Rounds in the period whose feedback raised it. */
  rounds: number;
  /** Rounds where it was confirmed in student meetings. */
  roundsHeardInMeetings: number;
  statements: string[];
};

export type RoundSummary = {
  id: string;
  semester: string;
  source: CourseAnalysis["source"];
  roundLabel: string | null;
  programmeCodes: string[];
  registeredStudents: number | null;
  passRatePercent: number | null;
  responsibleChanged: boolean | null;
  changesText: string | null;
  pdfUrl: string | null;
  feedback: StudentFeedback | null;
};

export type CoursePeriod = {
  from: string;
  to: string;
  startsBecause: PeriodBoundary[];
  syllabusStartTerm: string | null;
  rounds: RoundSummary[];
  roundsWithFeedback: number;
  registeredStudents: number;
  passRatePercent: { min: number; median: number; max: number } | null;
  surveyRespondents: number;
  surveyInvited: number;
  workloadHoursPerWeek: { median: number; rounds: number } | null;
  themes: ConsensusTheme[];
  plannedChanges: { semester: string; text: string }[];
};

export type CourseRollup = {
  courseCode: string;
  courseTitle: string | null;
  rounds: number;
  periods: CoursePeriod[];
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Splits sorted analyses into periods at examiner and syllabus changes. */
export function splitIntoPeriods(
  analyses: CourseAnalysis[],
): { boundary: PeriodBoundary[]; rows: CourseAnalysis[] }[] {
  const terms = [...new Set(analyses.map((a) => a.semester))].sort();
  const periods: { boundary: PeriodBoundary[]; rows: CourseAnalysis[] }[] = [];
  let lastSyllabus: string | null | undefined;

  for (const term of terms) {
    const rows = analyses.filter((a) => a.semester === term);
    const syllabus =
      rows.map((r) => r.syllabusStartTerm).find(Boolean) ?? lastSyllabus;
    const boundary: PeriodBoundary[] = [];
    if (periods.length === 0) boundary.push("first");
    else {
      if (rows.some((r) => r.examinerChanged)) boundary.push("examiner");
      if (syllabus && lastSyllabus && syllabus !== lastSyllabus) {
        boundary.push("syllabus");
      }
    }
    if (boundary.length > 0) periods.push({ boundary, rows: [] });
    periods[periods.length - 1].rows.push(...rows);
    lastSyllabus = syllabus;
  }
  return periods;
}

function themesOf(feedback: StudentFeedback[]): ConsensusTheme[] {
  const byKey = new Map<string, ConsensusTheme>();
  for (const f of feedback) {
    const seenThisRound = new Set<string>();
    for (const p of f.studentConsensus.points) {
      // One student's remark, or a few, is not what students keep saying,
      // however many rounds it turns up in.
      if (p.share === "one" || p.share === "few") continue;
      const key = `${p.topic}|${p.view}`;
      const theme = byKey.get(key) ?? {
        topic: p.topic,
        view: p.view,
        rounds: 0,
        roundsHeardInMeetings: 0,
        statements: [],
      };
      if (!seenThisRound.has(key)) {
        theme.rounds++;
        if (p.heardIn === "meetings" || p.heardIn === "both") {
          theme.roundsHeardInMeetings++;
        }
        seenThisRound.add(key);
      }
      // Oldest first, a repeated wording moving to where it was last said,
      // so the last entry is always the newest round's wording.
      theme.statements = theme.statements.filter((s) => s !== p.statement);
      theme.statements.push(p.statement);
      byKey.set(key, theme);
    }
  }
  return [...byKey.values()].sort((a, b) => b.rounds - a.rounds);
}

export function buildCourseRollup(
  analyses: CourseAnalysis[],
  feedback: StudentFeedbackRecord[],
): CourseRollup {
  const sorted = [...analyses].sort(
    (x, y) => x.semester.localeCompare(y.semester) || x.id.localeCompare(y.id),
  );
  const feedbackById = new Map(feedback.map((r) => [r.analysisId, r.feedback]));

  const periods = splitIntoPeriods(sorted).map(({ boundary, rows }) => {
    const rounds: RoundSummary[] = rows.map((a) => ({
      id: a.id,
      semester: a.semester,
      source: a.source,
      roundLabel: a.roundLabel,
      programmeCodes: a.programmeCodes,
      registeredStudents: a.registeredStudents,
      passRatePercent: a.passRatePercent,
      responsibleChanged: a.responsibleChanged,
      changesText: a.changesText,
      pdfUrl: a.pdfUrl,
      feedback: feedbackById.get(a.id) ?? null,
    }));
    const fb = rounds.flatMap((r) => (r.feedback ? [r.feedback] : []));
    const passRates = rows.flatMap((r) =>
      isPercent(r.passRatePercent) ? [r.passRatePercent] : [],
    );
    const workload = fb.flatMap((f) => {
      const w = f.workloadHoursPerWeek;
      if (!w) return [];
      if (w.typical != null) return [w.typical];
      if (w.min != null && w.max != null) return [(w.min + w.max) / 2];
      return [];
    });

    return {
      from: rows[0].semester,
      to: rows[rows.length - 1].semester,
      startsBecause: boundary,
      syllabusStartTerm:
        rows.map((r) => r.syllabusStartTerm).find(Boolean) ?? null,
      rounds,
      roundsWithFeedback: fb.length,
      registeredStudents: rows.reduce(
        (n, r) => n + (r.registeredStudents ?? 0),
        0,
      ),
      passRatePercent:
        passRates.length > 0
          ? {
              min: Math.min(...passRates),
              median: round1(median(passRates)),
              max: Math.max(...passRates),
            }
          : null,
      surveyRespondents: fb.reduce((n, f) => n + (f.surveyRespondents ?? 0), 0),
      surveyInvited: fb.reduce((n, f) => n + (f.surveyInvited ?? 0), 0),
      workloadHoursPerWeek:
        workload.length > 0
          ? { median: round1(median(workload)), rounds: workload.length }
          : null,
      themes: themesOf(fb),
      plannedChanges: rounds.flatMap((r) =>
        (r.feedback?.plannedChanges ?? []).map((text) => ({
          semester: r.semester,
          text,
        })),
      ),
    } satisfies CoursePeriod;
  });

  return {
    courseCode: sorted[0]?.courseCode ?? "",
    courseTitle: sorted.find((a) => a.courseTitle)?.courseTitle ?? null,
    rounds: sorted.length,
    periods,
  };
}

const MIN_ROUNDS_FOR_HIGHLIGHT = 2;

/**
 * KTH's data holds values such as -1 for some rounds' examination rate.
 * Outside 0-100 it is not a rate: it would show as "-1%" and pull the median.
 * Checked here too, so analyses scraped before source.ts checked it are safe.
 */
export function isPercent(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value >= 0 && value <= 100;
}

/**
 * The digest is shown in the app, so nothing in it may name a person. The
 * prompt forbids names, and this drops any statement that slipped one through:
 * a placeholder left in, a title, or two capitalised words in a row anywhere,
 * the start included ("Great lectures by Anna Berg", "Anna Berg was helpful").
 * Course names written in title case are dropped too; losing a line is the
 * cheap side of that trade.
 */
export function mentionsPerson(statement: string): boolean {
  if (/\[(?:name|redacted|e-mail|phone)\]/i.test(statement)) return true;
  if (/\b(?:prof|professor|dr|docent|lektor)\b\.?/i.test(statement))
    return true;
  if (/@/.test(statement)) return true;
  return /\p{Lu}\p{Ll}+[ \t]+\p{Lu}\p{Ll}+/u.test(statement);
}

export function toCourseDigest(rollup: CourseRollup): CourseAnalysisDigest {
  const periods = rollup.periods;
  const withText = [...periods].reverse().find((p) => p.roundsWithFeedback > 0);
  const withPassRate = [...periods].reverse().find((p) => p.passRatePercent);
  const source = withText ?? withPassRate ?? null;
  const later = source ? periods.slice(periods.indexOf(source) + 1) : [];

  const highlights = (withText?.themes ?? [])
    // "other" pools unrelated remarks, so its count says nothing.
    .filter((t) => t.rounds >= MIN_ROUNDS_FOR_HIGHLIGHT && t.topic !== "other")
    .flatMap((t) => {
      // Newest wording first; the first one that names nobody.
      const statement = [...t.statements]
        .reverse()
        .find((s) => !mentionsPerson(s));
      return statement
        ? [{ topic: t.topic, view: t.view, statement, rounds: t.rounds }]
        : [];
    })
    .slice(0, 3);

  return {
    courseCode: rollup.courseCode,
    basedOn: source
      ? {
          from: source.from,
          to: source.to,
          analyses: withText ? source.roundsWithFeedback : 0,
          surveyRespondents: source.surveyRespondents,
        }
      : null,
    passRatePercent: source?.passRatePercent?.median ?? null,
    workloadHoursPerWeek: source?.workloadHoursPerWeek?.median ?? null,
    highlights,
    changedSince: later[0]
      ? {
          term: later[0].from,
          because: later[0].startsBecause,
          laterNotPublic: later.every((p) =>
            p.rounds.every((r) => r.source === "canvas"),
          ),
        }
      : null,
  };
}
