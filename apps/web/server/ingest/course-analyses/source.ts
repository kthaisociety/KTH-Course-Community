/**
 * Reads course analyses from kth.se/kursutveckling/:courseCode.
 *
 * The page embeds everything it shows as `window.__compressedData__DATA`, a
 * URL-encoded JSON string, the same pattern the course pages use (ADR 0012).
 * Two lists matter:
 *
 * - `analysisDataAdminWeb`: analyses up to VT2025 period 2, each with a PDF on
 *   KTH's public blob storage. The PDF is the course analysis the course
 *   responsible wrote from the student survey (LEQ) and student meetings.
 * - `analysisDataCanvas`: from VT2025 period 3 the analysis is written in the
 *   Canvas course room, readable only with a login. The page still publishes
 *   registrations, the grade distribution and the changes text.
 *
 * The archive page (`/arkiv`) lists the same analyses, so it is not read.
 */
import { createHash } from "node:crypto";
import { plainText } from "../../text/html";
import {
  type CourseAnalysis,
  type KursutvecklingPage,
  KursutvecklingPageSchema,
} from "./schemas";

export const KURSUTVECKLING_BASE = "https://www.kth.se/kursutveckling";
const DEFAULT_STORAGE_URI =
  "https://kursinfostorageprod.blob.core.windows.net/kursutveckling-blob-container/";

export function kursutvecklingUrl(courseCode: string): string {
  return `${KURSUTVECKLING_BASE}/${encodeURIComponent(courseCode)}`;
}

export function decodeKursutvecklingPage(html: string): KursutvecklingPage {
  const match = html.match(/window\.__compressedData__DATA\s*=\s*"([^"]*)"/);
  if (!match) throw new Error("no __compressedData__DATA on page");
  return KursutvecklingPageSchema.parse(
    JSON.parse(decodeURIComponent(match[1])),
  );
}

/** Some file names hold `:` (`...-20200116-15:23.pdf`); the blob store wants it escaped. */
export function analysisPdfUrl(
  fileName: string,
  storageUri = DEFAULT_STORAGE_URI,
): string {
  return storageUri + encodeURIComponent(fileName);
}

const split = (value: string | null | undefined) =>
  (value ?? "")
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);

const toNumber = (value: unknown): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const n = Number.parseFloat(value.replace(",", ".").replace("%", ""));
  return Number.isFinite(n) ? n : null;
};

/** A share in percent, or null: KTH's data holds values such as -1. */
const percentOrNull = (value: number | null | undefined): number | null =>
  value != null && Number.isFinite(value) && value >= 0 && value <= 100
    ? value
    : null;

const textOrNull = (html: string | null | undefined) => {
  const text = plainText(html ?? "").trim();
  return text.length > 0 ? text : null;
};

/** "TEN1;Tentamen;7,5;hp;Betygsskala;A, B, ..." -> "TEN1 Tentamen 7.5" */
export function formatExamination(raw: string): string {
  const [code, name, credits] = raw.split(";").map((s) => s.trim());
  return [code, name, credits?.replace(",", ".")].filter(Boolean).join(" ");
}

/** "Anna A, Bo B" -> lower-cased set of names. */
export function people(value: string | null | undefined): Set<string> {
  return new Set(
    (value ?? "")
      .split(/\s*[,;]\s*|\s+(?:och|and)\s+/)
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean),
  );
}

const shareNoOne = (a: Set<string>, b: Set<string>) =>
  [...a].every((n) => !b.has(n));

/** The newest syllabus that started on or before `semester`. */
export function syllabusFor(
  semester: string,
  syllabusTerms: string[],
): string | null {
  const started = syllabusTerms.filter((t) => t <= semester).sort();
  return started.at(-1) ?? null;
}

type Draft = Omit<
  CourseAnalysis,
  "syllabusStartTerm" | "examinerChanged" | "responsibleChanged"
> & {
  syllabusStartTerm: string | null;
  examiners: Set<string>;
  responsibles: Set<string>;
};

/**
 * Adds the change flags. Examiners are compared per term (they are shared by
 * a term's parallel rounds); responsibles per programme. Rows must be sorted.
 */
export function withChangeFlags(
  drafts: Draft[],
  syllabusTerms: string[],
): CourseAnalysis[] {
  const examinersByTerm = new Map<string, Set<string>>();
  for (const d of drafts) {
    if (d.examiners.size === 0) continue;
    const set = examinersByTerm.get(d.semester) ?? new Set<string>();
    for (const n of d.examiners) set.add(n);
    examinersByTerm.set(d.semester, set);
  }
  const terms = [...examinersByTerm.keys()].sort();

  return drafts.map((d, i) => {
    const { examiners: _e, responsibles, ...row } = d;
    const thisTerm = examinersByTerm.get(d.semester);
    const prevTerm = terms.filter((t) => t < d.semester).at(-1);
    const examinerChanged =
      thisTerm && prevTerm
        ? shareNoOne(thisTerm, examinersByTerm.get(prevTerm) ?? new Set())
        : null;

    let responsibleChanged: boolean | null = null;
    if (responsibles.size > 0) {
      // The earlier round with the most programmes in common, newest on a tie:
      // CLGYM rides along in several groups, so one shared code is a weak match.
      const overlap = (p: Draft) =>
        p.programmeCodes.filter((c) => d.programmeCodes.includes(c)).length;
      const candidates = drafts
        .slice(0, i)
        .filter(
          (p) =>
            p.semester < d.semester &&
            p.responsibles.size > 0 &&
            overlap(p) > 0,
        );
      const best = Math.max(0, ...candidates.map(overlap));
      const earlier = candidates.filter((p) => overlap(p) === best).at(-1);
      if (earlier)
        responsibleChanged = shareNoOne(responsibles, earlier.responsibles);
    }

    return {
      ...row,
      syllabusStartTerm:
        d.syllabusStartTerm ?? syllabusFor(d.semester, syllabusTerms),
      examinerChanged,
      responsibleChanged,
    };
  });
}

/**
 * The page's analyses as rows. Unpublished admin-web rows are skipped.
 * Names of examiners and course responsibles are read only to set the change
 * flags; they are not part of the row. Editors' usernames are never read.
 */
export function toCourseAnalyses(page: KursutvecklingPage): CourseAnalysis[] {
  const storageUri = page.browserConfig?.storageUri ?? DEFAULT_STORAGE_URI;
  const syllabusTerms = Object.keys(page.courseData?.syllabusPeriods ?? {});
  const courseTitle = page.courseData?.courseTitle?.trim() || null;
  const out: Draft[] = [];

  for (const rows of Object.values(page.analysisDataAdminWeb ?? {})) {
    for (const a of rows) {
      if (a.isPublished === false) continue;
      out.push({
        id: a._id,
        courseCode: a.courseCode,
        courseTitle,
        source: "pdf",
        semester: a.semester,
        roundLabel: a.analysisName?.trim() || null,
        applicationCodes: split(a.applicationCodes),
        ladokRoundIds: a.ladokUIDs ?? [],
        programmeCodes: split(a.programmeCodes),
        startDate: null,
        endDate: a.endDateLadok || a.endDate || null,
        registeredStudents:
          a.registeredStudentsLadok ?? toNumber(a.registeredStudents),
        passRatePercent: percentOrNull(
          a.examinationGradeLadok ?? toNumber(a.examinationGrade),
        ),
        changesText: textOrNull(a.alterationText),
        examinations: (a.examinationRounds ?? []).map(formatExamination),
        publishedDate: a.publishedDate?.slice(0, 10) || null,
        pdfUrl: a.analysisFileName
          ? analysisPdfUrl(a.analysisFileName, storageUri)
          : null,
        syllabusStartTerm: a.syllabusStartTerm || null,
        examiners: people(a.examiners),
        responsibles: people(a.responsibles),
      });
    }
  }

  for (const rows of Object.values(page.analysisDataCanvas ?? {})) {
    for (const a of rows) {
      out.push({
        id: a.id,
        courseCode: a.courseCode,
        courseTitle,
        source: "canvas",
        semester: a.semester,
        roundLabel: a.analysisName?.trim() || null,
        applicationCodes: split(a.applicationCodes),
        ladokRoundIds: a.ladokUIDs ?? [],
        programmeCodes: split(a.programmeCodes),
        startDate: a.startDate || null,
        endDate: a.endDate || null,
        registeredStudents: a.registeredStudents ?? null,
        passRatePercent: null,
        changesText: textOrNull(a.alterationText),
        examinations: (a.examinationRounds ?? []).map(formatExamination),
        publishedDate: null,
        pdfUrl: null,
        syllabusStartTerm: null,
        examiners: people(a.examiners),
        responsibles: people(a.responsibles),
      });
    }
  }

  out.sort(
    (x, y) => x.semester.localeCompare(y.semester) || x.id.localeCompare(y.id),
  );
  return withChangeFlags(out, syllabusTerms);
}

// The domain part may be cut by a PDF line break (`name@maskinsektione` / `n.se`).
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)*/g;
/**
 * A label built only from role words: "Kursansvarig lärare", "Examinator och
 * kursansvarig", "Course responsible teacher", "Lärare i kursen". Seen across
 * schools on 2026-11-22; each template words it differently.
 */
const ROLE_WORDS = [
  "kursansvarig",
  "kursansvariga",
  "examinator",
  "examinatorer",
  "examiner",
  "examiners",
  "undervisande",
  "övriga",
  "lärare",
  "lärarna",
  "föreläsare",
  "kursledare",
  "assistenter",
  "handledare",
  "teacher",
  "teachers",
  "lecturer",
  "lecturers",
  "instructor",
  "instructors",
  "course",
  "responsible",
  "coordinator",
  "och",
  "and",
  "i",
  "in",
  "kursen",
  "the",
];
// Case-insensitive by hand: the no-colon pattern cannot use the `i` flag,
// which would let its capital-letter test match lower case too.
const anyCase = (w: string) => `[${w[0].toUpperCase()}${w[0]}]${w.slice(1)}`;
const ROLE_WORD = `(?:${ROLE_WORDS.map(anyCase).join("|")})`;
/**
 * Words that make a label a role. The fillers above ("course", "the", "i",
 * "och") may pad a label but never make one: "Course: Linear Algebra" keeps its value.
 */
const ROLE_HEAD = `(?:${[
  "kursansvarig",
  "examinator",
  "examiner",
  "lärar",
  "föreläsare",
  "kursledare",
  "assistenter",
  "handledare",
  "teacher",
  "lecturer",
  "instructor",
  "responsible",
  "coordinator",
]
  .map(anyCase)
  .join("|")})`;
// Roles joined by a space, a separator, or one short non-role word: typos of
// "och"/"and" ("Kursansvarig ch examinator"). The filler must not itself be a
// role word, or "och och och ..." can be split exponentially many ways.
const ROLE_JOIN = `(?:[ \\t]*[,/&][ \\t]*|[ \\t]+(?:(?!${ROLE_WORD}[ \\t])[A-Za-zåäöÅÄÖ]{1,4}[ \\t]+)?)`;
const ROLE_LABEL = `(?=[^:\\n]{0,60}?${ROLE_HEAD})${ROLE_WORD}(?:${ROLE_JOIN}${ROLE_WORD}){0,5}`;
/** "Label: value" where the label is a role: the value is replaced, the label kept. */
const PERSON_LABELS = new RegExp(
  `^([ \\t]*${ROLE_LABEL}[ \\t]*:)(.*)$|^([ \\t]*(?:kursanalysen?[^:\\n]*?(?:genomförd|utförd) av|course analysis carried out by)[^:\\n]*:)(.*)$`,
  "gim",
);
/**
 * "Lärare Bo Test, Cia Prov": a role word, no colon, then capitalised names.
 * Table headers ("Lärare Email Telefon") look the same and are excluded by word.
 */
const TABLE_HEADER_WORD =
  "(?:Email|E-mail|E-post|Epost|Telefon|Phone|Namn|Name|Roll|Role|Timmar|Hours|Activities|Aktiviteter)\\b";
const PERSON_LABEL_NO_COLON = new RegExp(
  `^([ \\t]*${ROLE_LABEL}[ \\t]+)(?!${TABLE_HEADER_WORD})((?:\\p{Lu}[\\p{L}-]+[ \\t]+\\p{Lu}[\\p{L}-]+)(?:(?:[ \\t]*,[ \\t]*|[ \\t]+)\\p{Lu}[\\p{L}-]+){0,8}[ \\t]*)$`,
  "gmu",
);
/**
 * Looser: a role word starts a short label ("Course responsible and examinor:",
 * "Teacher and organizer:") and the value opens with "Firstname Lastname".
 * "Teacher comment: All students ..." is left alone: its second word is lower case.
 */
const ROLE_NOUN = `(?:${[
  "kursansvarig",
  "kursansvariga",
  "kursledare",
  "examinator",
  "examinor",
  "examiner",
  "lärare",
  "föreläsare",
  "teacher",
  "lecturer",
  "instructor",
]
  .map(anyCase)
  .join("|")}|[Cc]ourse (?:[Rr]esponsible|[Cc]oordinator|[Ll]eader))`;
const PERSON_LABEL_LOOSE = new RegExp(
  `^([ \\t]*${ROLE_NOUN}[^:\\n]{0,40}:)[ \\t]*\\p{Lu}[\\p{L}-]+[ \\t]+\\p{Lu}[\\p{L}-]+.*$`,
  "gmu",
);
/** Form headers where the name sits on the line after the question. */
const PERSON_QUESTION =
  /^(\s*(?:course analysis carried out by|kursanalys(?:en)? (?:genomförd|utförd) av)[^\n]*\n)[^\n]*/gim;

/** "Kursanalysen är genomförd av <name>, examinator ..." on one line. */
const PERSON_INLINE =
  /((?:kursanalys\w*|course analysis)[^\n:]*?\b(?:genomförd|utförd|carried out)\s+(?:av|by)\s+)([^,\n:(]+)/gi;

/**
 * Removes the personal data a course analysis names outright: e-mail
 * addresses, and the names on its "carried out by" / examiner / teacher lines.
 * Best effort: names inside free text, or under a label worded some new way,
 * are not caught here. The prompt forbids repeating any name.
 */
/** A contact line (one that held an e-mail): its capitalised name pairs and phone numbers go too. */
const NAME_ON_CONTACT_LINE = /\p{Lu}[\p{L}'-]+(?:[ \t]+\p{Lu}[\p{L}'-]+)+/gu;
const PHONE_ON_CONTACT_LINE = /\+?\d[\d \t-]{5,}\d/g;

function redactContactLines(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      line.includes("[e-mail]")
        ? line
            .replace(NAME_ON_CONTACT_LINE, "[redacted]")
            .replace(PHONE_ON_CONTACT_LINE, "[phone]")
        : line,
    )
    .join("\n");
}

/**
 * Some PDFs (LaTeX) give an umlaut as a separate diaeresis: "l¨arare". Joined
 * here so both the patterns below and the model read real words.
 */
export function normalizePdfText(text: string): string {
  return text
    .replace(/¨\s?([aouAOU])|([aouAOU])\s?¨/g, (_m, a, b) => `${a ?? b}\u0308`)
    .replace(/˚\s?([aA])|([aA])\s?˚/g, (_m, a, b) => `${a ?? b}\u030A`)
    .normalize("NFC");
}

export function redactPersonalData(text: string): string {
  const redacted = normalizePdfText(text)
    .replace(PERSON_QUESTION, "$1[redacted]")
    .replace(PERSON_LABELS, (_m, a, _v, b) => `${a ?? b} [redacted]`)
    .replace(PERSON_LABEL_NO_COLON, "$1[redacted]")
    .replace(PERSON_LABEL_LOOSE, "$1 [redacted]")
    .replace(PERSON_INLINE, "$1[redacted]")
    .replace(EMAIL, "[e-mail]");
  return redactContactLines(redacted);
}

export function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}
