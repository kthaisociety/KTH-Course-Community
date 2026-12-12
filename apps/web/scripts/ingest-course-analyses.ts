/**
 * Scrapes KTH course analyses and reads student feedback out of them.
 *
 *   bun run ingest:analyses --codes SF1625,DD1310        # scrape a few courses
 *   bun run ingest:analyses --limit 50                   # first 50 courses KTH lists
 *   bun run ingest:analyses                              # every current course (~4,800)
 *   bun run ingest:analyses --stage extract --limit 20   # LLM on 20 scraped analyses
 *   bun run ingest:analyses --stage rollup --codes SF1625  # periods + preview/SF1625.html
 *   bun run ingest:analyses --stage all --codes SF1625
 *
 * Options: --out <dir> (default .course-analyses), --model <gateway id>,
 * --concurrency <n>. Both stages resume; rerunning costs nothing for work done.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  extractCourseAnalyses,
  rollupCourseAnalyses,
  scrapeCourseAnalyses,
} from "../server/ingest/course-analyses/run";
import { getCourses } from "../server/ingest/kth-web";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const stage = flag("--stage") ?? "scrape";
if (!["scrape", "extract", "rollup", "all"].includes(stage)) {
  throw new Error(
    `--stage must be scrape, extract, rollup or all, not ${stage}`,
  );
}
const limit = flag("--limit") ? Number(flag("--limit")) : undefined;
const concurrency = flag("--concurrency")
  ? Number(flag("--concurrency"))
  : undefined;
const outDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  flag("--out") ?? ".course-analyses",
);
const explicitCodes = flag("--codes")
  ?.split(",")
  .map((c) => c.trim().toUpperCase())
  .filter(Boolean);

if (stage === "scrape" || stage === "all") {
  let codes = explicitCodes;
  if (!codes) {
    codes = (await getCourses()).map((c) => c.code).sort();
    if (limit) codes = codes.slice(0, limit);
  }
  await scrapeCourseAnalyses({ outDir, courseCodes: codes, concurrency });
}

if (stage === "extract" || stage === "all") {
  await extractCourseAnalyses({
    outDir,
    courseCodes: explicitCodes,
    model: flag("--model"),
    concurrency,
    limit: explicitCodes ? undefined : limit,
  });
}

if (stage === "rollup" || stage === "all") {
  await rollupCourseAnalyses({
    outDir,
    courseCodes: explicitCodes,
    // Committed, like server/programme/data: the app reads it from disk.
    digestFile: path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../server/course-analysis/data/digests.json",
    ),
  });
}

console.log(`output: ${outDir}`);
