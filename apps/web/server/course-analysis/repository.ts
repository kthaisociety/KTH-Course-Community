import { readFile } from "node:fs/promises";
import path from "node:path";
import type { CourseAnalysisDigest } from "@/types/course-analysis";

/**
 * The digests `bun run ingest:analyses --stage rollup` writes from
 * kth.se/kursutveckling. Files, not tables, as the programme data is
 * (server/programme/repository.ts): public, regenerated rather than edited,
 * and versioned with the code. `next.config.ts` traces this folder into the
 * standalone build, because nothing imports it statically.
 */
const DIGEST_FILE = path.join(
  process.cwd(),
  "server/course-analysis/data/digests.json",
);

export type DigestFile = {
  builtAt: string;
  digests: Record<string, CourseAnalysisDigest>;
};

let cached: Promise<DigestFile | null> | undefined;

function load(): Promise<DigestFile | null> {
  if (!cached) {
    cached = readFile(DIGEST_FILE, "utf8")
      .then((text) => JSON.parse(text) as DigestFile)
      .catch(() => {
        // A missing file stays missing only until the ingest writes it.
        cached = undefined;
        return null;
      });
  }
  return cached;
}

export async function findDigest(
  courseCode: string,
): Promise<CourseAnalysisDigest | null> {
  return (await load())?.digests[courseCode] ?? null;
}
