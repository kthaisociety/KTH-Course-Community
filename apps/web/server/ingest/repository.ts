import { inArray, sql } from "drizzle-orm";
import { db } from "../db";
import {
  courseExaminations,
  courseExplore,
  courses,
  type InsertCourseExamination,
} from "../db/schema";

/** Every course code in the catalogue, whatever its state. */
export async function findAllCourseCodes(): Promise<string[]> {
  const rows = await db.select({ code: courses.code }).from(courses);
  return rows.map((row) => row.code);
}

export async function findCourseExploreSourceHashes(
  courseCodes: string[],
): Promise<Map<string, string | null>> {
  if (courseCodes.length === 0) return new Map();

  const rows = await db
    .select({
      courseCode: courseExplore.courseCode,
      sourceHash: courseExplore.sourceHash,
    })
    .from(courseExplore)
    .where(inArray(courseExplore.courseCode, courseCodes));

  return new Map(rows.map((row) => [row.courseCode, row.sourceHash]));
}

export async function upsertCourseExploreSearchState(input: {
  courseCode: string;
  embedding: number[];
  sourceHash: string;
  searchText: string;
  embeddingModel: string;
}): Promise<void> {
  await db
    .insert(courseExplore)
    .values({
      courseCode: input.courseCode,
      embedding: sql`${JSON.stringify(input.embedding)}::vector`,
      sourceHash: input.sourceHash,
      searchVector: sql`to_tsvector('simple', ${input.searchText})`,
      embeddingModel: input.embeddingModel,
      embeddedAt: sql`now()`,
    })
    .onConflictDoUpdate({
      target: courseExplore.courseCode,
      set: {
        embedding: sql`excluded.embedding`,
        sourceHash: sql`excluded.source_hash`,
        searchVector: sql`excluded.search_vector`,
        embeddingModel: sql`excluded.embedding_model`,
        embeddedAt: sql`excluded.embedded_at`,
        updatedAt: sql`now()`,
      },
    });
}

/** Replace examination rows only for courses with a successfully ingested current syllabus. */
export async function replaceCourseExaminations(
  courseCodes: string[],
  examinations: InsertCourseExamination[],
): Promise<void> {
  const courseChunkSize = 500;
  const examinationChunkSize = 1000;

  for (let i = 0; i < courseCodes.length; i += courseChunkSize) {
    const courseChunk = courseCodes.slice(i, i + courseChunkSize);
    const coveredCourses = new Set(courseChunk);
    const currentExaminations = examinations.filter((examination) =>
      coveredCourses.has(examination.courseCode),
    );

    await db.transaction(async (tx) => {
      await tx
        .delete(courseExaminations)
        .where(inArray(courseExaminations.courseCode, courseChunk));

      for (
        let j = 0;
        j < currentExaminations.length;
        j += examinationChunkSize
      ) {
        await tx
          .insert(courseExaminations)
          .values(currentExaminations.slice(j, j + examinationChunkSize))
          .onConflictDoUpdate({
            target: [
              courseExaminations.courseCode,
              courseExaminations.examCode,
            ],
            set: {
              title: sql`excluded.title`,
              credits: sql`excluded.credits`,
              gradeScaleCode: sql`excluded.grade_scale_code`,
            },
          });
      }
    });
  }
}
