/**
 * Reads student feedback out of a course analysis with a language model.
 *
 * Goes through the Vercel AI Gateway like the embeddings in `server/ai.ts`
 * (`AI_GATEWAY_API_KEY`). The model is `COURSE_ANALYSIS_MODEL`, a gateway id.
 */
import { gateway, generateText, Output } from "ai";
import type { CourseAnalysis, StudentFeedback } from "./schemas";
import { StudentFeedbackSchema } from "./schemas";

/** Bump when the prompt or schema changes; cached extractions with an older version are redone. */
export const PROMPT_VERSION = 3;

export const DEFAULT_MODEL =
  process.env.COURSE_ANALYSIS_MODEL ?? "anthropic/claude-haiku-4.5";

/** Course analyses run 300-1,500 words; this cap only guards against an odd PDF. */
const MAX_TEXT_CHARS = 30_000;

const SYSTEM = `You read KTH course analyses ("kursanalys"): reports a course responsible writes after a course round, based on the student survey (often LEQ), course committee meetings and exam results.

Extract only what the report states. Rules:
- If the report does not say something, return null or an empty list. Never guess, never fill in from general knowledge. "Se ovan" or "see above" answers nothing on its own.
- Write all output in English, translating from Swedish where needed.
- Never include names of people, usernames or e-mail addresses in any field. Inside an evidence quote, replace a person's name with [name].
- Separate what students said from what the teacher thinks. studentConsensus holds students' views only, never the teacher's.
- For each consensus point, take "share" from the report's own wording about how many students said it. Never turn a remark by "någon student" or "a few" into a majority view. Response rates are almost always low: describe agreement among those who did respond, and do not mark it "unclear" for a low rate alone. The response numbers are recorded separately.
- Evidence quotes are verbatim from the report, in its original language, at most 25 words each.`;

export function buildPrompt(analysis: CourseAnalysis, text: string): string {
  const meta = [
    `Course: ${analysis.courseCode}`,
    `Term: ${analysis.semester}`,
    analysis.roundLabel && `Round: ${analysis.roundLabel}`,
    analysis.registeredStudents != null &&
      `Registered students: ${analysis.registeredStudents}`,
    analysis.passRatePercent != null &&
      `Pass rate: ${analysis.passRatePercent}%`,
  ]
    .filter(Boolean)
    .join("\n");
  return `${meta}\n\n<report>\n${text.slice(0, MAX_TEXT_CHARS)}\n</report>`;
}

export async function extractStudentFeedback(
  analysis: CourseAnalysis,
  text: string,
  model = DEFAULT_MODEL,
): Promise<StudentFeedback> {
  const { output } = await generateText({
    model: gateway(model),
    system: SYSTEM,
    prompt: buildPrompt(analysis, text),
    output: Output.object({ schema: StudentFeedbackSchema }),
    temperature: 0,
    maxRetries: 3,
  });
  if (!output) throw new Error(`${analysis.id}: model returned no object`);
  return output;
}
