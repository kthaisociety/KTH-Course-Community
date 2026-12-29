"use client";

import { type RefObject, useRef, useState } from "react";
import { Kicker } from "@/components/ui/kicker";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useCourseAnalysisDigest,
  useCourseDetails,
  useCourseSummaries,
} from "@/features/courses";
import {
  APPLIED_FILL,
  examinationSegments,
  ReviewList,
  useReviewList,
} from "@/features/reviews";
import { formatHp, formatTerm, kthCourseUrl } from "@/lib/kth";
import { sanitizeCourseHtml } from "@/lib/sanitize-html";
import { cn } from "@/lib/utils";
import type { CourseReviewStats } from "@/types";
import { EXAMINATION_DISTRIBUTION_LABELS, MAX_REVIEW_SCORE } from "@/types";
import type { CourseAnalysisDigest } from "@/types/course-analysis";

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-[11.5px] text-cc-ink">
      <span>{label}</span>
      <span className="flex-none whitespace-nowrap rounded-full bg-cc-pill px-2 py-0.5 font-semibold text-[11px] text-cc-dim tabular-nums">
        {value}
      </span>
    </div>
  );
}

/** A 1–10 mean, drawn raw: a course averaging 7.6 reads "7.6 / 10". */
function ScoreBar({
  label,
  mean,
  fill,
}: {
  label: string;
  mean: number;
  fill: string;
}) {
  return (
    <div>
      <Figure
        label={label}
        value={`${mean.toFixed(1)} / ${MAX_REVIEW_SCORE}`}
      />
      <div className="mt-[7px] h-1.5 overflow-hidden rounded-[3px] bg-cc-pill">
        <div
          className="h-full"
          style={{
            width: `${(mean / MAX_REVIEW_SCORE) * 100}%`,
            background: fill,
          }}
        />
      </div>
    </div>
  );
}

function ReviewsIcon({ className }: { className?: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--cc-warn-ink)"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <title>Reviews</title>
      <path d="M12 3l1.7 4.8L18.5 9.5l-4.8 1.7L12 16l-1.7-4.8L5.5 9.5l4.8-1.7L12 3z" />
      <path d="M18.6 15.4l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z" />
    </svg>
  );
}

/** "20231" -> "VT23". */
function termLabel(term: string): string {
  return `${term.endsWith("1") ? "VT" : "HT"}${term.slice(2, 4)}`;
}

/**
 * How often a point came up, in words: a fraction like "3/4" reads as a score.
 * Only points raised in two or more evaluations reach the page at all.
 */
function howOften(rounds: number, of: number): string {
  if (rounds >= of) return "every time";
  if (rounds * 2 >= of) return "often";
  return "sometimes";
}

const TOPIC_LABEL: Record<string, string> = {
  teaching: "Teaching",
  structure: "Structure",
  workload: "Workload",
  pace: "Pace",
  examination: "Exam",
  course_material: "Material",
  assignments: "Assignments",
  prerequisites: "Prerequisites",
  support: "Support",
};

/** Said in words too: the dot's colour alone is lost on a screen reader and to colour blindness. */
const VIEW_LABEL: Record<
  CourseAnalysisDigest["highlights"][number]["view"],
  string
> = {
  positive: "Positive",
  negative: "Negative",
  mixed: "Mixed",
};

const VIEW_DOT: Record<
  CourseAnalysisDigest["highlights"][number]["view"],
  string
> = {
  positive: "bg-cc-success",
  negative: "bg-cc-danger",
  mixed: "bg-cc-warn-ink",
};

/**
 * KTH's own course analyses, in a few lines beside the reviews: what the
 * teachers' reports and their student surveys say, from the newest period of
 * the course that has any (server/ingest/course-analyses/rollup.ts).
 */
export function CourseAnalysisDigestBlock({
  digest,
}: {
  digest: CourseAnalysisDigest;
}) {
  const { basedOn, changedSince } = digest;
  return (
    <div className="rounded-[4px] border border-cc-rule bg-cc-surface/55 px-[15px] py-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <Kicker>From KTH</Kicker>
        {basedOn && (
          <span className="whitespace-nowrap text-[10.5px] text-cc-dim">
            {basedOn.from === basedOn.to
              ? termLabel(basedOn.from)
              : `${termLabel(basedOn.from)} – ${termLabel(basedOn.to)}`}
          </span>
        )}
      </div>
      <div className="mt-[5px] mb-3 font-semibold text-[14.5px]">
        Course evaluations
      </div>

      <div className="flex flex-col gap-2.5">
        {digest.passRatePercent !== null && (
          <div>
            <Figure
              label="Pass rate"
              value={`${Math.round(digest.passRatePercent)}%`}
            />
            <div className="mt-[7px] h-1.5 overflow-hidden rounded-[3px] bg-cc-pill">
              <div
                className="h-full bg-cc-success"
                style={{ width: `${digest.passRatePercent}%` }}
              />
            </div>
          </div>
        )}
        {digest.workloadHoursPerWeek !== null && (
          <Figure
            label="Reported workload"
            value={`~${Math.round(digest.workloadHoursPerWeek)} h/week`}
          />
        )}
      </div>

      {digest.highlights.length > 0 && basedOn && (
        <>
          <div className="mt-3 text-[10.5px] text-cc-dim">
            What students keep saying in KTH's course evaluations
          </div>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {digest.highlights.map((h) => (
              <li
                key={h.statement}
                className="flex items-baseline gap-2 text-[11.5px] text-cc-ink2 leading-[1.4]"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 flex-none translate-y-[-1px] rounded-full",
                    VIEW_DOT[h.view],
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="sr-only">{VIEW_LABEL[h.view]}: </span>
                  {TOPIC_LABEL[h.topic] && (
                    <span className="text-cc-dim">
                      {TOPIC_LABEL[h.topic]} ·{" "}
                    </span>
                  )}
                  {h.statement}
                </span>
                <span className="flex-none text-[10.5px] text-cc-dim">
                  <span aria-hidden="true">
                    {howOften(h.rounds, basedOn.analyses)}
                  </span>
                  <span className="sr-only">
                    Raised in {h.rounds} of {basedOn.analyses} course
                    evaluations
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {changedSince && (
        <p className="mt-2.5 text-[11px] text-cc-warn-ink leading-[1.4]">
          {changedSince.because.includes("examiner")
            ? "New examiner"
            : "New syllabus"}{" "}
          since {termLabel(changedSince.term)}.
          {changedSince.laterNotPublic && " Later analyses are not public."}
        </p>
      )}

      <a
        href={`https://www.kth.se/kursutveckling/${encodeURIComponent(digest.courseCode)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-block font-semibold text-[11px] text-cc-dim hover:underline"
      >
        {basedOn && basedOn.analyses > 0
          ? `${basedOn.analyses} reports · ${basedOn.surveyRespondents} survey answers →`
          : "Course analyses on KTH.se →"}
      </a>
    </div>
  );
}

function ReviewsSummary({
  stats,
  digest,
  onReadReviews,
  reviewsOpen,
}: {
  stats: CourseReviewStats;
  digest: CourseAnalysisDigest | null;
  onReadReviews: () => void;
  reviewsOpen: boolean;
}) {
  // The same slices the Review Card draws, from the reviews feature's own
  // palette — one examination bar in the app, not two that drift apart.
  const shares = examinationSegments(stats.examinationDistribution);
  const readReviewsLabel =
    stats.reviewCount === 1
      ? "Read the review →"
      : `Read all ${stats.reviewCount} reviews →`;
  const theory = stats.approachTheoryPercent;

  return (
    <div className="rounded-[4px] border border-cc-rule bg-cc-pg p-4">
      <div className="grid items-stretch gap-[30px] @md:grid-cols-[1fr_0.82fr]">
        <div>
          <Kicker>Reviews summary</Kicker>
          <div className="mt-[5px] mb-3.5 font-semibold text-[14.5px]">
            What students report
          </div>

          <Figure
            label="Examination"
            value={
              shares.length > 0
                ? shares.map((share) => share.percent).join(" / ")
                : "—"
            }
          />
          <div className="mt-[7px] flex h-3.5 overflow-hidden rounded-[4px] bg-cc-pill">
            {shares.map((share) => (
              <div
                key={share.key}
                style={{ width: `${share.percent}%`, background: share.color }}
              />
            ))}
          </div>
          <div className="mt-1.5 text-[11px] text-cc-dim">
            {shares.length > 0
              ? shares
                  .map((share) => EXAMINATION_DISTRIBUTION_LABELS[share.key])
                  .join(" · ")
              : "No examination breakdown yet"}
          </div>

          <div className="mt-[18px]">
            <Figure
              label="Approach"
              value={theory === null ? "—" : `${theory} / ${100 - theory}`}
            />
            <div className="mt-[7px] flex h-1.5 overflow-hidden rounded-[3px] bg-cc-pill">
              <div
                style={{
                  width: `${theory ?? 0}%`,
                  background: "var(--cc-bar)",
                }}
              />
              <div
                style={{
                  width: `${theory === null ? 0 : 100 - theory}%`,
                  background: APPLIED_FILL,
                }}
              />
            </div>
            <div className="mt-1.5 flex justify-between text-[11px] text-cc-dim">
              <span>Theoretical</span>
              <span>Applied</span>
            </div>
          </div>

          <div className="my-[18px] h-px bg-cc-pill" />

          <ScoreBar
            label="Workload"
            mean={stats.workloadMean}
            fill="var(--cc-score-workload)"
          />
          <div className="mt-[18px]">
            <ScoreBar
              label="Learning experience"
              mean={stats.learningMean}
              fill="var(--cc-bar)"
            />
          </div>

          {digest && (
            <button
              type="button"
              onClick={onReadReviews}
              disabled={reviewsOpen}
              className="mt-[18px] flex w-full cursor-pointer items-center gap-2 rounded-[4px] border border-cc-rule bg-cc-surface/55 px-3 py-2.5 text-left font-semibold text-[12px] text-cc-ink hover:bg-cc-surface disabled:cursor-default disabled:opacity-60"
            >
              <ReviewsIcon className="flex-none" />
              <span className="flex-1">{readReviewsLabel}</span>
            </button>
          )}
        </div>

        {digest ? (
          // KTH's evaluations take the right column. The reviews link moves
          // under the reviewers' numbers it belongs to, so the two sources
          // never sit in one column.
          <div className="self-start">
            <CourseAnalysisDigestBlock digest={digest} />
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 self-center rounded-[4px] border border-cc-rule bg-cc-surface/55 px-[17px] py-4">
            <ReviewsIcon className="self-center" />
            <button
              type="button"
              onClick={onReadReviews}
              disabled={reviewsOpen}
              className="cursor-pointer text-left font-semibold text-[11.5px] text-cc-dim hover:underline disabled:cursor-default disabled:no-underline disabled:opacity-60"
            >
              {readReviewsLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export interface CourseDetailsPanelProps {
  courseCode: string;
  panelRef: RefObject<HTMLElement | null>;
  /** Opens a review draft for this course in its own tab. */
  onWriteReview: () => void;
}

/**
 * One open course, read: what KOPPS says about it and what its reviewers said.
 *
 * The catalogue half comes from `course.details` and the numbers from
 * `course.summary`'s stats, which is `null` for a course nobody has reviewed —
 * that is a different thing from a course that scored nothing, and it is what
 * decides between the summary and "No reviews yet".
 */
export function CourseDetailsPanel({
  courseCode,
  panelRef,
  onWriteReview,
}: Readonly<CourseDetailsPanelProps>) {
  const [contentOpen, setContentOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const reviewsHeadingRef = useRef<HTMLButtonElement>(null);

  function revealReviews() {
    setReviewsOpen(true);
    // Wait for the list to lay out. scrollIntoView can also scroll the
    // surrounding workspace when the reviews are already cached.
    requestAnimationFrame(() => {
      const heading = reviewsHeadingRef.current;
      if (!heading) return;
      panelRef.current?.scrollTo({
        top: Math.max(0, heading.offsetTop - 12),
        behavior: "smooth",
      });
    });
  }

  const details = useCourseDetails(courseCode);
  const [summary] = useCourseSummaries([courseCode]);
  const digest = useCourseAnalysisDigest(courseCode).data ?? null;
  const reviews = useReviewList(reviewsOpen ? courseCode : undefined);

  const course = details.data;
  /**
   * "Nobody has reviewed this" is `stats.reviews === null` on a summary that
   * came back — a different thing from a summary that has not arrived. The
   * two queries resolve independently, so collapsing them would tell a
   * reader a well-reviewed course has no reviews for as long as the second
   * request is in flight, and for good if it fails.
   */
  const statsAnswered = summary?.isSuccess === true;
  const statsFailed = summary?.isError === true;
  const stats = summary?.data?.stats.reviews ?? null;

  if (details.isLoading || !course) {
    return (
      <div className="flex flex-col gap-3 p-5">
        {details.error ? (
          <p className="text-[13px] text-cc-danger">
            Could not load {courseCode}. Try again.
          </p>
        ) : (
          <>
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-24 w-full" />
          </>
        )}
      </div>
    );
  }

  return (
    <div className="@container">
      {/* The solid tint, not the `--cc-info` wash: on mobile this header is
          what tints the sheet a course opens into, and two stacked sheets in a
          low-alpha wash cannot be told apart. Details blue, review draft
          amber — the distinction that survives when the tab strip is hidden. */}
      <div className="border-cc-rule border-b bg-cc-info-solid px-5 pt-[18px] pb-[15px]">
        <div className="font-medium font-mono text-[11px] text-cc-brand uppercase tracking-[0.06em]">
          Course details
        </div>
        <h2 className="mt-1.5 font-normal font-serif text-[22px] text-cc-brand leading-[1.15] tracking-[-0.01em]">
          {course.titleEng}
        </h2>
        <p className="mt-[3px] text-[13px] text-cc-muted">
          {formatHp(course.credits)} hp · {course.courseCode}
          {course.department ? ` · ${course.department}` : ""}
        </p>
        <div className="mt-3 flex gap-2">
          <a
            href={kthCourseUrl(course.courseCode)}
            target="_blank"
            rel="noreferrer"
            className="flex h-[34px] items-center gap-[7px] whitespace-nowrap rounded-[4px] border border-cc-rule3 bg-cc-surface px-3 text-[13px] text-cc-chip-ink hover:border-cc-hov"
          >
            Open on KTH.se ↗
          </a>
        </div>
        <div className="mt-3.5 border-cc-rule border-t pt-3">
          <Kicker>Offerings</Kicker>
          <div className="mt-[7px] flex flex-col gap-[5px] text-[13px] text-cc-muted">
            {course.rounds.length === 0 ? (
              <div className="text-cc-dim2">No offering on file.</div>
            ) : (
              /*
                Keyed on the round's own id, because nothing it *displays*
                identifies it. This used to be
                `${startTerm}-${formattedPeriodsAndCredits ?? index}`, and the
                `?? index` only ever helped when the label was null: two rounds
                of one course in one term with the same periods and credits —
                "20252-P2 (6,0 hp)" twice — got the same key and React said so.

                That is the data rather than a defect in it. On the exact key
                this list was building, 126 groups of rounds collide and 152
                rows are in excess of one per key — DD2380 among them. And a
                *maximal* label-derived key does no better: ADR 0004 counted 77
                groups that still collide once language, tutoring form,
                tutoring time and the programme flags are added, which is every
                field this list draws. Only `ladokUID` ever separated those, and
                KOPPS is closed. So there is nothing to fall back to, and the id
                is carried through `findRoundDetails` → `getDetails` →
                `CourseRoundSummary` for this.

                Those same 77 groups are why some courses draw two identical
                lines here. That is a display question, not a key one, and it is
                deliberately not answered by this.
              */
              course.rounds.map((round) => (
                <div key={round.id}>
                  <span className="font-semibold text-cc-ink">
                    {formatTerm(round.startTerm)}{" "}
                    {round.formattedPeriodsAndCredits ?? "—"}
                  </span>{" "}
                  · {round.language ?? "—"} · {round.tutoringForm ?? "—"}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3.5 bg-cc-surface px-5 pt-4 pb-5">
        <div className="rounded-[4px] border border-cc-rule bg-cc-pg p-4">
          <Kicker>Content</Kicker>
          {course.content ? (
            <>
              <div
                className={cn(
                  "mt-[9px] text-[14px] text-cc-ink2 leading-[1.6] [&_p]:m-0",
                  !contentOpen && "line-clamp-3",
                )}
                // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized HTML
                dangerouslySetInnerHTML={{
                  __html: sanitizeCourseHtml(course.content),
                }}
              />
              <button
                type="button"
                onClick={() => setContentOpen((open) => !open)}
                aria-expanded={contentOpen}
                className="cursor-pointer mt-[7px] font-medium text-[13px] text-cc-brand hover:underline"
              >
                {contentOpen ? "Show less" : "Read more"}
              </button>
            </>
          ) : (
            <p className="mt-[9px] text-[14px] text-cc-dim leading-[1.6]">
              No description on file yet. Open the course on KTH.se for the
              official syllabus.
            </p>
          )}
        </div>

        {!statsAnswered && (
          <div className="rounded-[4px] border border-cc-rule bg-cc-pg p-4">
            {statsFailed ? (
              <p className="text-[13px] text-cc-dim">
                Could not load what reviewers said about this course.
              </p>
            ) : (
              <Skeleton className="h-24 w-full" />
            )}
          </div>
        )}
        {statsAnswered && stats === null && (
          <div className="rounded-[4px] border border-cc-rule bg-cc-pg p-4 text-[13px] text-cc-dim">
            No reviews yet — be the first to write one.
            {digest && (
              <div className="mt-3 @md:max-w-[50%]">
                <CourseAnalysisDigestBlock digest={digest} />
              </div>
            )}
          </div>
        )}
        {statsAnswered && stats !== null && (
          <ReviewsSummary
            stats={stats}
            digest={digest}
            onReadReviews={revealReviews}
            reviewsOpen={reviewsOpen}
          />
        )}

        <div className="flex items-center justify-between gap-3 rounded-[4px] border border-cc-rule bg-cc-info px-[13px] py-[11px]">
          <p className="font-medium text-[12.5px] text-cc-brand leading-[1.45]">
            Taken this course? Your review helps the next student decide.
          </p>
          <button
            type="button"
            onClick={onWriteReview}
            className="cursor-pointer flex h-[34px] flex-none items-center gap-[7px] whitespace-nowrap rounded-[4px] bg-cc-btn px-[13px] font-medium text-[13px] text-cc-btn-fg hover:opacity-[0.88]"
          >
            Write a review
          </button>
        </div>

        {statsAnswered && stats !== null && (
          <div>
            <div className="flex border-cc-rule border-b">
              <button
                ref={reviewsHeadingRef}
                type="button"
                onClick={() => setReviewsOpen((open) => !open)}
                aria-expanded={reviewsOpen}
                className={cn(
                  "-mb-px flex cursor-pointer items-center gap-[7px] border-b-2 pb-[9px] font-semibold text-[13px]",
                  reviewsOpen
                    ? "border-cc-brand text-cc-brand"
                    : "border-transparent text-cc-muted",
                )}
              >
                Reviews · {stats.reviewCount}
                <span aria-hidden="true" className="text-[9px]">
                  {reviewsOpen ? "▴" : "▾"}
                </span>
              </button>
            </div>

            {/* `stats.reviewCount` above is the summary's count, and the list
                is its own request. An errored list rendered as `[]` would put
                "Reviews · 4" over an empty list and read as four reviews that
                are gone, so a list that failed says so instead. */}
            {reviewsOpen && (
              <div className="mt-[13px]">
                {reviews.isError ? (
                  <p className="text-[13px] text-cc-dim">
                    Could not load the reviews for this course. Try again.
                  </p>
                ) : reviews.isSuccess ? (
                  <ReviewList
                    reviews={reviews.data}
                    // The author's pencil opens this course's review tab,
                    // which is where the form lives. `onWriteReview` is the
                    // same call the "Write a review" button makes: the tab it
                    // opens loads whatever review the viewer already has.
                    onEditReview={onWriteReview}
                  />
                ) : (
                  <Skeleton className="h-24 w-full" />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
