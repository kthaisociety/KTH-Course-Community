import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { rollupCourseAnalyses } from "./run";
import type { CourseAnalysis } from "./schemas";

const row = (
  id: string,
  courseCode: string,
  semester: string,
): CourseAnalysis => ({
  id,
  courseCode,
  courseTitle: null,
  source: "pdf",
  semester,
  roundLabel: null,
  applicationCodes: [],
  ladokRoundIds: [],
  programmeCodes: [],
  startDate: null,
  endDate: null,
  registeredStudents: 50,
  passRatePercent: 80,
  changesText: null,
  examinations: [],
  publishedDate: null,
  pdfUrl: null,
  syllabusStartTerm: null,
  examinerChanged: null,
  responsibleChanged: null,
});

describe("rollupCourseAnalyses", () => {
  it("dedupes rows by id and merges this run's courses into the digest file", async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), "analyses-"));
    const digestFile = path.join(outDir, "digests.json");
    const a = row("a", "AA1000", "20231");
    // A run killed mid-course can leave a course's rows twice.
    await writeFile(
      path.join(outDir, "analyses.jsonl"),
      [a, a, row("b", "AA1000", "20232")]
        .map((r) => JSON.stringify(r))
        .join("\n"),
    );
    await writeFile(
      path.join(outDir, "scraped-courses.txt"),
      "AA1000\nGONE01\n",
    );
    await writeFile(
      digestFile,
      JSON.stringify({
        builtAt: "x",
        digests: {
          GONE01: { courseCode: "GONE01" },
          KEEP01: { courseCode: "KEEP01" },
        },
      }),
    );

    await rollupCourseAnalyses({
      outDir,
      courseCodes: ["AA1000", "GONE01", "KEEP01"],
      digestFile,
      log: () => {},
    });

    const { digests } = JSON.parse(await readFile(digestFile, "utf8"));
    // Scraped with no analyses left: dropped. Never scraped here: untouched.
    expect(Object.keys(digests)).toEqual(["AA1000", "KEEP01"]);
    expect(digests.AA1000.basedOn).toEqual({
      from: "20231",
      to: "20232",
      analyses: 0,
      surveyRespondents: 0,
    });
  });

  it("drops a withdrawn course's digest in the default run, without --codes", async () => {
    const outDir = await mkdtemp(path.join(tmpdir(), "analyses-"));
    const digestFile = path.join(outDir, "digests.json");
    await writeFile(
      path.join(outDir, "analyses.jsonl"),
      JSON.stringify(row("a", "AA1000", "20231")),
    );
    await writeFile(
      path.join(outDir, "scraped-courses.txt"),
      "AA1000\nGONE01\n",
    );
    await writeFile(
      digestFile,
      JSON.stringify({
        builtAt: "x",
        digests: { GONE01: { courseCode: "GONE01" } },
      }),
    );

    await rollupCourseAnalyses({ outDir, digestFile, log: () => {} });

    const { digests } = JSON.parse(await readFile(digestFile, "utf8"));
    expect(Object.keys(digests)).toEqual(["AA1000"]);
  });
});
