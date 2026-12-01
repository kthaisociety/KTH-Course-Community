const FINAL_EXAM_ABSENCE_PATTERN =
  /\b(?:without|no|lack(?:ing)?|don't\s+have|do\s+not\s+have)\s+(?:(?:any|a|an|the|their|its|one|single|written|oral|final)\s+){0,4}exams?\b/i;

const QUERY_FRAMING_WORDS = new Set(
  "a all an any are class classes course courses do find for have having in list me no not of on please search show that the what which with about".split(
    " ",
  ),
);

export type ParsedSearchQuery = {
  topicQuery: string;
  withoutFinalExam: boolean;
};

/** Preserve topic terms while separating the structured final-exam request. */
export function parseSearchQuery(query: string): ParsedSearchQuery {
  const withoutFinalExam = FINAL_EXAM_ABSENCE_PATTERN.test(query);
  if (!withoutFinalExam) {
    return { topicQuery: query.trim(), withoutFinalExam: false };
  }

  const topicQuery = query
    .replace(FINAL_EXAM_ABSENCE_PATTERN, " ")
    .replace(/[,:;.!?]+/g, " ")
    .split(/\s+/)
    .filter((word) => !QUERY_FRAMING_WORDS.has(word.toLowerCase()))
    .join(" ")
    .trim();

  return { topicQuery, withoutFinalExam: true };
}
