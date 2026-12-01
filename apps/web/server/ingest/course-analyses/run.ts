/**
 * The course-analysis pipeline, in two stages that each resume where they stopped.
 *
 * scrape  (no key needed)
 *   for each course: /kursutveckling/:code -> analyses.jsonl
 *   for each analysis with a PDF: download, extract text -> text/<id>.txt (redacted; the PDF is not kept)
 * extract (needs AI_GATEWAY_API_KEY)
 *   for each text: LLM -> feedback.jsonl, keyed by text hash + prompt version + model
 *
 * Everything lands in `outDir` (gitignored). Nothing is written to the database.
 */
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { mapPolitely } from "../programmes/kth-page";
import {
  DEFAULT_MODEL,
  extractStudentFeedback,
  PROMPT_VERSION,
} from "./extract";
import { renderCoursePreview } from "./preview";
import { buildCourseRollup, toCourseDigest } from "./rollup";
import type { CourseAnalysis, StudentFeedbackRecord } from "./schemas";
import {
  decodeKursutvecklingPage,
  hashText,
  kursutvecklingUrl,
  redactPersonalData,
  toCourseAnalyses,
} from "./source";

const USER_AGENT =
  "Mozilla/5.0 (compatible; KTH Course Community course-analysis ingest; read-only)";
const TIMEOUT_MS = 30_000;
/** A course analysis PDF is 1-5 pages; anything this large is not one. */
const MAX_PDF_BYTES = 15 * 1024 * 1024;

type Log = (line: string) => void;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(url: string): Promise<Response | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 404) return null;
      if (res.ok) return res;
    } catch {
      // retry below
    }
    await sleep(1500 * 2 ** attempt);
  }
  throw new Error(`failed after 3 tries: ${url}`);
}

async function readJsonl<T>(file: string): Promise<T[]> {
  if (!existsSync(file)) return [];
  return (await readFile(file, "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}

const safeName = (id: string) => id.replace(/[^\w.-]/g, "_");

async function pdfToText(bytes: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}

export type ScrapeOptions = {
  outDir: string;
  courseCodes: string[];
  concurrency?: number;
  log?: Log;
};

/** Stage 1. Re-running skips courses already in scraped-courses.txt and PDFs already on disk. */
export async function scrapeCourseAnalyses({
  outDir,
  courseCodes,
  concurrency = 4,
  log = console.log,
}: ScrapeOptions) {
  await mkdir(path.join(outDir, "text"), { recursive: true });
  const analysesFile = path.join(outDir, "analyses.jsonl");
  const doneFile = path.join(outDir, "scraped-courses.txt");
  const done = new Set(
    existsSync(doneFile)
      ? (await readFile(doneFile, "utf8")).split("\n").filter(Boolean)
      : [],
  );
  const todo = courseCodes.filter((c) => !done.has(c));
  log(`scrape: ${todo.length} courses to read (${done.size} already done)`);

  let withAnalyses = 0;
  let analysisCount = 0;
  let pdfCount = 0;
  let failures = 0;

  await mapPolitely(
    todo,
    concurrency,
    async (code) => {
      try {
        const res = await fetchWithRetry(kursutvecklingUrl(code));
        const analyses = res
          ? toCourseAnalyses(decodeKursutvecklingPage(await res.text()))
          : [];
        // One bad PDF must not lose the course's rows. It does withhold the
        // done marker, so the next run retries it (rows dedupe by id on read,
        // and PDFs already on disk are skipped).
        let pdfFailed = false;
        for (const a of analyses) {
          if (!a.pdfUrl) continue;
          try {
            const unreadable = await savePdfText(outDir, a);
            if (unreadable)
              log(`  ${a.id}: PDF unreadable, kept as empty: ${unreadable}`);
            pdfCount++;
          } catch (error) {
            failures++;
            pdfFailed = true;
            log(`  ${a.id}: PDF failed: ${String(error)}`);
          }
        }
        if (analyses.length > 0) {
          withAnalyses++;
          analysisCount += analyses.length;
          await appendFile(
            analysesFile,
            `${analyses.map((a) => JSON.stringify(a)).join("\n")}\n`,
          );
        }
        if (!pdfFailed) await appendFile(doneFile, `${code}\n`);
      } catch (error) {
        failures++;
        log(`  ${code}: ${String(error)}`);
      }
    },
    250,
  );

  log(
    `scrape: ${withAnalyses}/${todo.length} courses had analyses, ${analysisCount} analyses, ${pdfCount} PDFs, ${failures} failures`,
  );
}

async function savePdfText(outDir: string, a: CourseAnalysis) {
  const textFile = path.join(outDir, "text", `${safeName(a.id)}.txt`);
  if (existsSync(textFile) || !a.pdfUrl) return;
  // The PDF itself is not kept: it names its author and their e-mail, and
  // fetching it again is cheap. Only the redacted text is written.
  const res = await fetchWithRetry(a.pdfUrl);
  if (!res) return; // listed but gone from storage
  const bytes = new Uint8Array(await res.arrayBuffer());
  // From here on the bytes are in hand, so a failure is the file's own and
  // would repeat on every run: record it as empty text, like a scan, and say
  // why. Download errors above throw and are retried on the next run.
  let raw = "";
  let unreadable: string | undefined;
  if (bytes.byteLength > MAX_PDF_BYTES) unreadable = "PDF too large";
  else {
    try {
      raw = await pdfToText(bytes);
    } catch (error) {
      unreadable = String(error);
    }
  }
  // An empty text layer means a scanned PDF; extract skips short texts.
  await writeFile(textFile, redactPersonalData(raw).trim());
  return unreadable;
}

export type ExtractOptions = {
  outDir: string;
  courseCodes?: string[];
  model?: string;
  concurrency?: number;
  limit?: number;
  log?: Log;
};

/** Stage 2. Skips analyses whose text hash, prompt version and model are already in feedback.jsonl. */
export async function extractCourseAnalyses({
  outDir,
  courseCodes,
  model = DEFAULT_MODEL,
  concurrency = 3,
  limit,
  log = console.log,
}: ExtractOptions) {
  if (!process.env.AI_GATEWAY_API_KEY) {
    throw new Error(
      "AI_GATEWAY_API_KEY is not set. Add it to apps/web/.env.local (see .env.example).",
    );
  }
  const only = courseCodes ? new Set(courseCodes) : null;
  // Deduped by id: a run killed mid-course can leave a course's rows twice.
  const analyses = [
    ...new Map(
      (
        await readJsonl<CourseAnalysis>(path.join(outDir, "analyses.jsonl"))
      ).map((a) => [a.id, a]),
    ).values(),
  ].filter((a) => a.source === "pdf" && (!only || only.has(a.courseCode)));
  const feedbackFile = path.join(outDir, "feedback.jsonl");
  const seen = new Set(
    (await readJsonl<StudentFeedbackRecord>(feedbackFile)).map(
      (r) => `${r.analysisId}|${r.textHash}|${r.promptVersion}|${r.model}`,
    ),
  );

  const jobs: { analysis: CourseAnalysis; text: string; hash: string }[] = [];
  let emptyText = 0;
  for (const analysis of analyses) {
    const file = path.join(outDir, "text", `${safeName(analysis.id)}.txt`);
    if (!existsSync(file)) continue;
    // Redacted again: texts scraped before a redaction fix still get it.
    const text = redactPersonalData(await readFile(file, "utf8"));
    if (text.length < 200) {
      emptyText++;
      continue;
    }
    const hash = hashText(text);
    if (seen.has(`${analysis.id}|${hash}|${PROMPT_VERSION}|${model}`)) continue;
    jobs.push({ analysis, text, hash });
  }
  const run = limit ? jobs.slice(0, limit) : jobs;
  log(
    `extract: ${run.length} analyses to read with ${model} (${emptyText} skipped: no text layer)`,
  );

  let ok = 0;
  await mapPolitely(
    run,
    concurrency,
    async ({ analysis, text, hash }) => {
      try {
        const feedback = await extractStudentFeedback(analysis, text, model);
        const record: StudentFeedbackRecord = {
          analysisId: analysis.id,
          courseCode: analysis.courseCode,
          semester: analysis.semester,
          textHash: hash,
          promptVersion: PROMPT_VERSION,
          model,
          extractedAt: new Date().toISOString(),
          feedback,
        };
        await appendFile(feedbackFile, `${JSON.stringify(record)}\n`);
        ok++;
      } catch (error) {
        log(`  ${analysis.id}: ${String(error)}`);
      }
    },
    0,
  );
  log(`extract: ${ok}/${run.length} done`);
}

export type RollupOptions = {
  outDir: string;
  courseCodes?: string[];
  /** The app's digest file; this run's courses are merged into it. */
  digestFile?: string;
  log?: Log;
};

/**
 * Stage 3. Per course: periods, pooled consensus, change history.
 * Writes courses.jsonl (all courses) and preview/<CODE>.html. Needs no key;
 * rounds without extracted feedback show as such.
 */
export async function rollupCourseAnalyses({
  outDir,
  courseCodes,
  digestFile,
  log = console.log,
}: RollupOptions) {
  const analyses = [
    ...new Map(
      (
        await readJsonl<CourseAnalysis>(path.join(outDir, "analyses.jsonl"))
      ).map((a) => [a.id, a]),
    ).values(),
  ];
  // Latest extraction per analysis wins.
  const feedback = [
    ...new Map(
      (
        await readJsonl<StudentFeedbackRecord>(
          path.join(outDir, "feedback.jsonl"),
        )
      ).map((r) => [r.analysisId, r]),
    ).values(),
  ];
  const byCourse = Map.groupBy(analyses, (a) => a.courseCode);

  await mkdir(path.join(outDir, "preview"), { recursive: true });
  const doneFile = path.join(outDir, "scraped-courses.txt");
  const scraped = new Set(
    existsSync(doneFile)
      ? (await readFile(doneFile, "utf8")).split("\n").filter(Boolean)
      : [],
  );
  // Scraped courses with no analysis are visited too, so a digest whose
  // analyses KTH has withdrawn is removed by the default run.
  const codes =
    courseCodes ?? [...new Set([...byCourse.keys(), ...scraped])].sort();
  const rollups = [];
  /** Scraped, and KTH lists no analysis for it (any more): its digest goes. */
  const gone: string[] = [];
  for (const code of codes) {
    const rows = byCourse.get(code);
    if (!rows) {
      if (scraped.has(code)) gone.push(code);
      // Named courses only: the default run visits every scraped course.
      if (courseCodes) log(`  ${code}: no analyses scraped`);
      continue;
    }
    const rollup = buildCourseRollup(
      rows,
      feedback.filter((f) => f.courseCode === code),
    );
    rollups.push(rollup);
    await writeFile(
      path.join(outDir, "preview", `${safeName(code)}.html`),
      renderCoursePreview(rollup),
    );
  }
  if (!courseCodes) {
    await writeFile(
      path.join(outDir, "courses.jsonl"),
      `${rollups.map((r) => JSON.stringify(r)).join("\n")}\n`,
    );
  }
  if (digestFile) {
    const existing = existsSync(digestFile)
      ? (JSON.parse(await readFile(digestFile, "utf8")) as {
          digests: Record<string, unknown>;
        })
      : { digests: {} };
    for (const r of rollups) {
      const digest = toCourseDigest(r);
      // Canvas-only courses publish no pass rate and no text: nothing to show,
      // so leave them out rather than ship empty rows in the file.
      if (digest.basedOn) existing.digests[r.courseCode] = digest;
      else delete existing.digests[r.courseCode];
    }
    // A course not scraped here is left as it was: this run knows nothing of it.
    for (const code of gone) delete existing.digests[code];
    const sorted = Object.fromEntries(
      Object.entries(existing.digests).sort(([a], [b]) => a.localeCompare(b)),
    );
    await mkdir(path.dirname(digestFile), { recursive: true });
    await writeFile(
      digestFile,
      `${JSON.stringify({ builtAt: new Date().toISOString().slice(0, 10), digests: sorted }, null, 2)}\n`,
    );
    log(`rollup: ${rollups.length} digests merged into ${digestFile}`);
  }
  log(
    `rollup: ${rollups.length} courses, previews in ${path.join(outDir, "preview")}`,
  );
}
