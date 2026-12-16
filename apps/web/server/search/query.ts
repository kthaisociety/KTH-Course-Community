const FINAL_EXAM_ABSENCE_PATTERN =
  /\b(?:without|no|lack(?:ing)?|don't\s+have|do\s+not\s+have)\s+(?:(?:any|a|an|the|their|its|one|single|written|oral|final)\s+){0,4}exams?\b/i;

const QUERY_FRAMING_WORDS = new Set(
  "a all an any are class classes course courses do find for have having in list me no not of on please show that the what which with about".split(
    " ",
  ),
);

const QUERY_FRAMING_PREFIX =
  /^(?:(?:please\s+)?(?:find|show|list)\s+(?:me\s+)?|(?:please\s+)?search\s+for\s+|(?:what|which)\s+(?:are|is)\s+)/i;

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

  const topicWords = query
    .replace(FINAL_EXAM_ABSENCE_PATTERN, " ")
    .replace(/[,:;.!?]+/g, " ")
    .replace(QUERY_FRAMING_PREFIX, " ")
    .split(/\s+/)
    .filter(Boolean);

  while (
    topicWords.length > 0 &&
    QUERY_FRAMING_WORDS.has(topicWords[0].toLowerCase())
  ) {
    topicWords.shift();
  }
  while (topicWords.length > 0) {
    const lastWord = topicWords.at(-1);
    if (!lastWord || !QUERY_FRAMING_WORDS.has(lastWord.toLowerCase())) break;
    topicWords.pop();
  }

  const topicQuery = topicWords.join(" ");

  return { topicQuery, withoutFinalExam: true };
}
