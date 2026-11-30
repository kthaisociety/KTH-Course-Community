import type { CourseAnalysisDigest } from "@/types/course-analysis";
import * as digestRepo from "./repository";

/**
 * A course's digest, or null when KTH has published no analysis for it, or
 * none with anything to show.
 */
export async function getDigest(
  courseCode: string,
): Promise<CourseAnalysisDigest | null> {
  const digest = await digestRepo.findDigest(courseCode);
  if (!digest?.basedOn) return null;
  if (
    digest.passRatePercent === null &&
    digest.workloadHoursPerWeek === null &&
    digest.highlights.length === 0
  ) {
    return null;
  }
  return digest;
}
