import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_REVIEW_DRAFT,
  type ReviewDraft,
} from "@/features/reviews/lib/review-draft";
import { sanitizeHtml } from "@/lib/sanitize-html";
import type { CourseDetails, CourseStats } from "@/types";
import { useWorkspacePane } from "../hooks/use-workspace-pane";
import type { OpenCourse } from "../lib/open-courses";
import {
  markAwaitingSignIn,
  readDrafts,
  writeDrafts,
} from "../lib/workspace-storage";
import { MobileWorkspaceSheetHost } from "./mobile-workspace-sheet-host";
import { WorkspacePane } from "./workspace-pane";

const useCourseDetails = vi.fn();
const useCourseSummaries = vi.fn();
const useCourseAnalysisDigest = vi.fn();
const useReviewList = vi.fn();
const addReview = vi.fn();
const editReview = vi.fn();
const useMe = vi.fn();
const useSessionData = vi.fn();

/** The signed-in account these tests run as, matching the `useMe` mock. */
const OWNER = "u1";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { signIn: { social: vi.fn() } },
}));

vi.mock("@/features/courses", () => ({
  useCourseDetails: (code: string) => useCourseDetails(code),
  useCourseSummaries: (codes: string[]) => useCourseSummaries(codes),
  useCourseAnalysisDigest: (code: string) => useCourseAnalysisDigest(code),
}));

// `ReviewList` is the reviews feature's own list of designed Review Cards.
// The pane's job is to hand it that course's reviews, which is what this
// asserts; how a card draws itself is that feature's test.
// The palette, the review-draft model and the editor itself are the real ones —
// the form under test *is* `ReviewDraftEditor`, and the pane's draft carries no
// copy of the model, so `toReviewFormData` is what turns what the writer typed
// into what is sent. Faking any of them would test a fake.
// Only the two write hooks are stubs, because a mutation is not this suite's
// subject: what it asserts is what they are handed.
vi.mock("@/features/reviews", async () => ({
  ...(await import("@/features/reviews/lib/examination-palette")),
  ...(await import("@/features/reviews/lib/review-draft")),
  ...(await import("@/features/reviews/lib/review-answers")),
  ...(await import("@/features/reviews/components/review-draft-editor")),
  // The real score controls. They are presentation with no data behind them,
  // and this suite asserts on what the slider renders — "counts the sections as
  // they are answered" reads its value pill — so a stub would test the stub.
  ...(await import("@/features/reviews/components/score-controls")),
  useReviewList: (code: string | undefined) => useReviewList(code),
  useAddReview: () => addReview,
  useEditReview: () => editReview,
  ReviewList: ({ reviews }: { reviews: { id: string }[] }) => (
    <div data-testid="review-list">
      {reviews.map((review) => (
        <article key={review.id} data-testid="review-card">
          {review.id}
        </article>
      ))}
    </div>
  ),
}));

// Only the session is faked; AuthReasonDialog stays real, because "a visitor is
// asked to sign in before publishing" is the state under test.
vi.mock("@/features/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth")>()),
  useMe: () => useMe(),
  // The pane hydrates the bucket belonging to whoever is signed in, so the
  // account is a fixture here rather than a constant: one test below changes
  // it mid-mount.
  useSessionData: () => useSessionData(),
}));

const DETAILS: CourseDetails = {
  courseCode: "DD2380",
  titleEng: "Artificial Intelligence",
  titleSwe: "Artificiell intelligens",
  department: "EECS",
  departmentCode: "JJ",
  credits: 6,
  creditUnit: "hp",
  educationalLevel: "ADVANCED",
  gradeScale: "AF",
  goals: null,
  content: "<p>Search, planning and machine learning.</p>",
  eligibility: null,
  rounds: [
    {
      id: 1,
      startTerm: 20252,
      formattedPeriodsAndCredits: "P2 (6,0 hp)",
      studyPace: 50,
      language: "English",
      tutoringForm: "Normal",
      tutoringTime: "DAG",
      isProgrammeCourse: true,
      schemaURL: null,
    },
  ],
  examinations: [],
};

const REVIEWED: CourseStats = {
  takenCount: 12,
  reviews: {
    reviewCount: 4,
    happyCount: 3,
    happyPercent: 75,
    workloadMean: 7.6,
    learningMean: 8.2,
    approachTheoryPercent: 70,
    approachTheoryAnswerCount: 3,
    examinationDistribution: {
      exam: 60,
      assignments: 0,
      labs: 40,
      projects: 0,
      seminars: 0,
      other: 0,
    },
    examinationAnswerCount: 3,
    examLabel: "Exam 60% · Labs 40%",
  },
};

const UNREVIEWED: CourseStats = { takenCount: 0, reviews: null };

function openCourse(kind: OpenCourse["kind"], code = "DD2380"): OpenCourse {
  return { id: `${kind}:${code}`, courseCode: code, kind };
}

type ReviewRow = {
  id: string;
  courseCode: string;
  userId?: string;
  examinationDistribution?: Record<string, number> | null;
  approachTheoryPercent?: number | null;
  workloadScore?: number;
  learningScore?: number;
  happyTook?: boolean;
  message?: string | null;
  upvoteCount?: number;
  downvoteCount?: number;
};

/**
 * A review already published by the signed-in account, as `reviews.list` hands
 * it over.
 *
 * Complete rather than partial, because the panel now reads one back into the
 * form: a row missing `workloadScore` would put `undefined` on a slider and
 * assert nothing about the mapping this suite exists to check.
 */
function publishedReview(over: Partial<ReviewRow> = {}): ReviewRow {
  return {
    id: "rev-1",
    courseCode: "DD2380",
    userId: OWNER,
    examinationDistribution: {
      exam: 60,
      assignments: 0,
      labs: 40,
      projects: 0,
      seminars: 0,
      other: 0,
    },
    approachTheoryPercent: 70,
    workloadScore: 8,
    learningScore: 6,
    happyTook: true,
    message: "<p>Do the labs early.</p>",
    upvoteCount: 0,
    downvoteCount: 0,
    ...over,
  };
}

/**
 * What a `reviews.list` refetch would answer with, which is a separate thing
 * from what the panel has in hand.
 *
 * The panel confirms a publication by asking the list again — a request it
 * starts itself, so it is known to have begun after the write. These stand in
 * for the server's answer to that request: `reviewListNow` is what the next
 * refetch resolves with, `reviewListStaysPending` never answers, and
 * `reviewListRefetchFails` answers with a failure.
 */
type RefetchAnswer = () => Promise<{ isSuccess: boolean; data: ReviewRow[] }>;

let refetchAnswer: RefetchAnswer = () =>
  Promise.resolve({ isSuccess: true, data: [] });

function reviewListNow(rows: ReviewRow[]) {
  refetchAnswer = () => Promise.resolve({ isSuccess: true, data: rows });
}

function reviewListStaysPending() {
  refetchAnswer = () => new Promise(() => {});
}

function reviewListRefetchFails() {
  refetchAnswer = () => Promise.resolve({ isSuccess: false, data: [] });
}

/** `reviews.list` as the panel reads it: what is there, and whether it is sure. */
function setReviewList(rows: ReviewRow[], over: Record<string, unknown> = {}) {
  reviewListNow(rows);
  useReviewList.mockReturnValue({
    data: rows,
    isLoading: false,
    isFetching: false,
    isSuccess: true,
    isError: false,
    refetch: () => refetchAnswer(),
    ...over,
  });
}

function setStats(stats: CourseStats) {
  useCourseSummaries.mockReturnValue([
    {
      data: { courseCode: "DD2380", stats },
      isSuccess: true,
      isError: false,
    },
  ]);
}

/** The summary is its own request and can still be in flight, or fail. */
function setStatsUnanswered(over: Record<string, unknown> = {}) {
  useCourseSummaries.mockReturnValue([
    { data: undefined, isSuccess: false, isError: false, ...over },
  ]);
}

function renderPane(
  open: OpenCourse[],
  over: Partial<React.ComponentProps<typeof WorkspacePane>> = {},
) {
  const props = {
    openCourses: open,
    activeId: open[0]?.id ?? null,
    onActivate: vi.fn(),
    onClose: vi.fn(),
    onOpen: vi.fn(),
    ...over,
  };
  return { ...render(<WorkspacePane {...props} />), props };
}

/** The open and close controls drive the same tab state as Explore. */
function CourseResults({ sheet = false }: { sheet?: boolean }) {
  const workspace = useWorkspacePane("explore");
  const props = {
    openCourses: workspace.openCourses,
    activeId: workspace.activeId,
    onClose: workspace.close,
    onOpen: workspace.open,
  };
  return (
    <>
      {["DD2380", "SF1626"].map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => workspace.open(code, "details")}
        >
          Open {code}
        </button>
      ))}
      {!workspace.hasOpenCourses ? null : sheet ? (
        <MobileWorkspaceSheetHost {...props} />
      ) : (
        <WorkspacePane {...props} onActivate={workspace.activate} />
      )}
    </>
  );
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  useSessionData.mockReturnValue({ userId: OWNER, isPending: false });
  useCourseDetails.mockReturnValue({
    data: DETAILS,
    isLoading: false,
    error: null,
  });
  setStats(REVIEWED);
  useCourseAnalysisDigest.mockReturnValue({ data: null });
  setReviewList([]);
  useMe.mockReturnValue({
    isAuthenticated: true,
    isLoading: false,
    userId: "u1",
  });
  addReview.mockResolvedValue(true);
});

describe("WorkspacePane", () => {
  it("shows nothing when no course is open", () => {
    const { container } = renderPane([]);

    expect(container).toBeEmptyDOMElement();
  });

  it("gives every open course a tab and closes the one in front", async () => {
    const user = userEvent.setup({ delay: null });
    const { props } = renderPane([
      openCourse("details"),
      openCourse("review", "SF1626"),
    ]);

    expect(
      screen.getByRole("button", { name: "DD2380 · Details" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "SF1626 · Review draft" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "SF1626 · Review draft" }),
    );
    expect(props.onActivate).toHaveBeenCalledWith("review:SF1626");

    await user.click(
      screen.getByRole("button", { name: "Close DD2380 · Details" }),
    );
    expect(props.onClose).toHaveBeenCalledWith("details:DD2380");
  });

  it("lists every open course in the switcher, whatever the tabs can fit", async () => {
    const user = userEvent.setup({ delay: null });
    const codes = ["DD2380", "SF1626", "DH2642", "DD1337", "SF1625", "DD2434"];
    renderPane(codes.map((code) => openCourse("details", code)));

    await user.click(screen.getByRole("button", { name: "All open panes" }));

    const menu = screen.getByRole("menu");
    for (const code of codes) {
      expect(
        within(menu).getByRole("menuitem", { name: `${code} · Details` }),
      ).toBeInTheDocument();
    }
  });

  it("drops the tab strip when the host owns the switcher", () => {
    renderPane([openCourse("details")], { hideTabs: true });

    expect(
      screen.queryByRole("button", { name: "All open panes" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Artificial Intelligence")).toBeInTheDocument();
  });

  it("still says which of the two things a sheet opened to", () => {
    // The mobile sheet hides the strip, so the header is the only thing left
    // saying whether this course opened to its details or to a review draft.
    const { unmount } = renderPane([openCourse("details")], {
      hideTabs: true,
    });
    expect(screen.getByText("Course details")).toBeInTheDocument();
    unmount();

    renderPane([openCourse("review")], { hideTabs: true });
    expect(screen.getByText("Review draft")).toBeInTheDocument();
  });
});

describe("the details tab", () => {
  describe("KTH's course evaluations", () => {
    const digest = {
      courseCode: "DD2380",
      basedOn: {
        from: "20231",
        to: "20241",
        analyses: 4,
        surveyRespondents: 80,
      },
      passRatePercent: 69.7,
      workloadHoursPerWeek: null,
      highlights: [
        {
          topic: "structure",
          view: "positive",
          statement: "Clear course structure",
          rounds: 4,
        },
        {
          topic: "workload",
          view: "negative",
          statement: "Too much content",
          rounds: 2,
        },
        {
          topic: "assignments",
          view: "positive",
          statement: "Good labs",
          rounds: 1,
        },
      ],
      changedSince: {
        term: "20242",
        because: ["examiner"],
        laterNotPublic: true,
      },
    };

    it("shows them beside the reviews, from their own source", () => {
      useCourseAnalysisDigest.mockReturnValue({ data: digest });
      renderPane([openCourse("details")]);

      expect(screen.getByText("Course evaluations")).toBeInTheDocument();
      expect(screen.getByText("VT23 – VT24")).toBeInTheDocument();
      expect(screen.getByText("70%")).toBeInTheDocument();
      expect(screen.getByText("every time")).toBeInTheDocument();
      // Colour and the word "often" are backed by text a screen reader reads.
      expect(
        screen.getByText("Raised in 4 of 4 course evaluations"),
      ).toBeInTheDocument();
      expect(screen.getAllByText("Positive:")).toHaveLength(2);
      expect(screen.getByText(/Structure ·/)).toBeInTheDocument();
      expect(screen.getByText("sometimes")).toBeInTheDocument();
      expect(
        screen.getByText(
          /New examiner since HT24\. Later analyses are not public/,
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /4 reports · 80 survey answers/ }),
      ).toHaveAttribute("href", "https://www.kth.se/kursutveckling/DD2380");
      // The reviews link is still there, once.
      expect(
        screen.getAllByRole("button", { name: /Read all \d+ reviews/ }),
      ).toHaveLength(1);
    });

    it("does not call later analyses private when they are PDFs it could not read", () => {
      useCourseAnalysisDigest.mockReturnValue({
        data: {
          ...digest,
          changedSince: { ...digest.changedSince, laterNotPublic: false },
        },
      });
      renderPane([openCourse("details")]);
      expect(screen.getByText(/New examiner since HT24/)).toBeInTheDocument();
      expect(screen.queryByText(/not public/)).not.toBeInTheDocument();
    });

    it("still shows them on a course nobody here has reviewed", () => {
      setStats(UNREVIEWED);
      useCourseAnalysisDigest.mockReturnValue({ data: digest });
      renderPane([openCourse("details")]);
      expect(
        screen.getByText("No reviews yet — be the first to write one."),
      ).toBeInTheDocument();
      expect(screen.getByText("Course evaluations")).toBeInTheDocument();
    });

    it("draws nothing of theirs for a course KTH published none for", () => {
      renderPane([openCourse("details")]);
      expect(screen.queryByText("Course evaluations")).not.toBeInTheDocument();
    });
  });

  it("renders the catalogue entry and its offerings", () => {
    renderPane([openCourse("details")]);

    expect(screen.getByText("Artificial Intelligence")).toBeInTheDocument();
    expect(screen.getByText(/6 hp · DD2380 · EECS/)).toBeInTheDocument();
    expect(screen.getByText(/P2 \(6,0 hp\)/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Open on KTH.se/ }),
    ).toHaveAttribute("href", "https://www.kth.se/student/kurser/kurs/DD2380");
  });

  /**
   * Two rounds of one course, in one term, identical in every field this list
   * draws. ADR 0004 counted 77 such groups over the catalogue's 2320 rows —
   * only KOPPS' `ladokUID` ever separated them, and that API is closed — so
   * this is the data rather than a defect in it.
   *
   * The old key was `${startTerm}-${formattedPeriodsAndCredits ?? index}`,
   * whose `index` fallback only fired on a null label. These two therefore both
   * keyed on "20252-P2 (6,0 hp)", and React warned that it "may cause children
   * to be duplicated and/or omitted".
   *
   * Both halves are asserted, because the warning and the loss are different
   * failures: React logs the first even when it happens to render both rows,
   * and a future key that is merely *quieter* without being unique would pass a
   * test that only counted the lines.
   */
  it("draws both of two rounds that differ only by id, and keys them apart", () => {
    const identical = DETAILS.rounds[0];
    if (!identical) throw new Error("fixture has no round to duplicate");
    useCourseDetails.mockReturnValue({
      data: {
        ...DETAILS,
        rounds: [identical, { ...identical, id: identical.id + 1 }],
      },
      isLoading: false,
      error: null,
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    renderPane([openCourse("details")]);

    expect(screen.getAllByText(/P2 \(6,0 hp\)/)).toHaveLength(2);
    // Read off every argument of every call rather than matched positionally:
    // React formats this one as `("…same key, `%s`…", key, …)` and the arity
    // has moved between versions, so a positional matcher would go quietly
    // green against a warning that did fire.
    const warnedAboutKeys = consoleError.mock.calls.some((call) =>
      call.some(
        (argument) =>
          typeof argument === "string" && argument.includes("same key"),
      ),
    );
    consoleError.mockRestore();
    expect(warnedAboutKeys).toBe(false);
  });

  it("renders the review means raw on the 1-10 scale", () => {
    renderPane([openCourse("details")]);

    expect(screen.getByText("7.6 / 10")).toBeInTheDocument();
    expect(screen.getByText("8.2 / 10")).toBeInTheDocument();
    expect(screen.getByText("60 / 40")).toBeInTheDocument();
    expect(screen.getByText("Exam · Labs")).toBeInTheDocument();
  });

  it("says a course has no reviews rather than scoring it zero", () => {
    setStats(UNREVIEWED);
    renderPane([openCourse("details")]);

    expect(
      screen.getByText("No reviews yet — be the first to write one."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/\/ 10$/)).not.toBeInTheDocument();
  });

  it("does not call a course unreviewed while its summary is in flight", () => {
    setStatsUnanswered();
    renderPane([openCourse("details")]);

    expect(screen.getByText("Artificial Intelligence")).toBeInTheDocument();
    expect(
      screen.queryByText("No reviews yet — be the first to write one."),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Reviews · /)).not.toBeInTheDocument();
  });

  it("says so when the review summary cannot be loaded", () => {
    setStatsUnanswered({ isError: true });
    renderPane([openCourse("details")]);

    expect(
      screen.getByText("Could not load what reviewers said about this course."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("No reviews yet — be the first to write one."),
    ).not.toBeInTheDocument();
  });

  it("opens the review draft in its own tab", async () => {
    const user = userEvent.setup({ delay: null });
    const { props } = renderPane([openCourse("details")]);

    await user.click(screen.getByRole("button", { name: "Write a review" }));

    expect(props.onOpen).toHaveBeenCalledWith("DD2380", "review");
  });

  it("loads the written reviews only once they are asked for", async () => {
    const user = userEvent.setup({ delay: null });
    renderPane([openCourse("details")]);

    expect(useReviewList).toHaveBeenCalledWith(undefined);

    setReviewList([{ id: "rev-1", courseCode: "DD2380" }]);
    await user.click(screen.getByRole("button", { name: /Reviews · 4/ }));

    expect(useReviewList).toHaveBeenLastCalledWith("DD2380");
    expect(screen.getByTestId("review-card")).toHaveTextContent("rev-1");
  });

  it.each([
    {
      label: "one review",
      reviewCount: 1,
      rows: [{ id: "rev-1", courseCode: "DD2380" }],
    },
    {
      label: "multiple reviews",
      reviewCount: 2,
      rows: [
        { id: "rev-1", courseCode: "DD2380" },
        { id: "rev-2", courseCode: "DD2380" },
      ],
    },
  ])(
    "keeps $label revealed when Read all is activated repeatedly",
    async ({ reviewCount, rows }) => {
      const user = userEvent.setup({ delay: null });
      setStats({
        ...REVIEWED,
        reviews: REVIEWED.reviews ? { ...REVIEWED.reviews, reviewCount } : null,
      });
      setReviewList(rows);
      renderPane([openCourse("details")]);

      const readAll = screen.getByRole("button", {
        name:
          reviewCount === 1
            ? "Read the review →"
            : `Read all ${reviewCount} reviews →`,
      });
      await user.dblClick(readAll);

      expect(readAll).toBeDisabled();
      expect(
        screen.getByRole("button", { name: `Reviews · ${reviewCount}` }),
      ).toHaveAttribute("aria-expanded", "true");
      expect(screen.getAllByTestId("review-card")).toHaveLength(rows.length);
    },
  );

  it.each(["column", "sheet"])(
    "scrolls only the current %s when revealing reviews after reopening a course",
    async (presentation) => {
      const user = userEvent.setup({ delay: null });
      setStats({
        ...REVIEWED,
        reviews: REVIEWED.reviews
          ? { ...REVIEWED.reviews, reviewCount: 1 }
          : null,
      });
      setReviewList([publishedReview()]);
      render(<CourseResults sheet={presentation === "sheet"} />);

      for (const top of [600, 750, 650]) {
        await user.click(screen.getByRole("button", { name: "Open DD2380" }));
        const pane = screen.getByRole("region", { name: "DD2380 · Details" });
        const toggle = within(pane).getByRole("button", {
          name: "Reviews · 1",
        });
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        expect(pane.scrollTop).toBe(0);

        // jsdom has no layout. Give each visit a different heading position
        // and start partway down the course, as on a small screen.
        Object.defineProperty(toggle, "offsetTop", { value: top });
        pane.scrollTop = 100;
        pane.scrollTo = vi.fn();
        await user.click(
          within(pane).getByRole("button", { name: "Read the review →" }),
        );
        expect(within(pane).getByText("rev-1")).toBeVisible();
        await waitFor(() =>
          expect(pane.scrollTo).toHaveBeenCalledWith({
            top: top - 12,
            behavior: "smooth",
          }),
        );

        await user.click(
          screen.getByRole("button", { name: "Close DD2380 · Details" }),
        );
        expect(pane).not.toBeInTheDocument();
      }
    },
  );

  it("starts at the top when switching between reviewed courses", async () => {
    const user = userEvent.setup({ delay: null });
    render(<CourseResults />);
    for (const code of ["DD2380", "SF1626"]) {
      setReviewList([publishedReview({ courseCode: code })]);
      await user.click(screen.getByRole("button", { name: `Open ${code}` }));
      const pane = screen.getByRole("region", { name: `${code} · Details` });
      expect(pane.scrollTop).toBe(0);
      await user.click(
        within(pane).getByRole("button", { name: /Read all 4 reviews/ }),
      );
      pane.scrollTop = 300;
    }

    await user.click(screen.getByRole("button", { name: "DD2380 · Details" }));
    expect(
      screen.getByRole("region", { name: "DD2380 · Details" }).scrollTop,
    ).toBe(0);
    expect(
      screen.getByRole("button", { name: /Read all 4 reviews/ }),
    ).toBeEnabled();
  });

  it("does not put the summary's count over a list that failed", async () => {
    const user = userEvent.setup({ delay: null });
    renderPane([openCourse("details")]);

    // The count comes from `course.summary` and the list from `reviews.list`.
    // Four reviews over an empty list would read as four reviews deleted.
    setReviewList([], { isSuccess: false, isError: true });
    await user.click(screen.getByRole("button", { name: /Reviews · 4/ }));

    expect(screen.queryByTestId("review-list")).not.toBeInTheDocument();
    expect(
      screen.getByText(/Could not load the reviews for this course/),
    ).toBeInTheDocument();
  });
});

describe("the review draft tab", () => {
  it("counts the sections as they are answered", async () => {
    const user = userEvent.setup({ delay: null });
    renderPane([openCourse("review")]);

    expect(screen.getByText("0 of 3 sections done")).toBeInTheDocument();

    await user.click(
      screen.getByRole("checkbox", {
        name: "I don't remember how it was examined",
      }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "I don't remember the approach" }),
    );

    expect(screen.getByText("1 of 3 sections done")).toBeInTheDocument();
  });

  it("splits the examination bar evenly as formats are picked", async () => {
    const user = userEvent.setup({ delay: null });
    renderPane([openCourse("review")]);

    expect(
      screen.getByText("Click the formats this course used"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Exam" }));
    await user.click(screen.getByRole("button", { name: "Labs" }));

    expect(screen.getByText("50 / 50")).toBeInTheDocument();
  });

  it("will not publish until happy took and both scores are answered", async () => {
    const user = userEvent.setup({ delay: null });
    renderPane([openCourse("review")]);

    const publish = screen.getByRole("button", { name: "Post review" });
    expect(publish).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    expect(publish).toBeDisabled();

    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);

    expect(publish).toBeEnabled();
  });

  it("publishes the draft as the wire contract, absent answers and all", async () => {
    const user = userEvent.setup({ delay: null });
    renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    await user.type(
      screen.getByRole("textbox", { name: "Write your review" }),
      "Hard but worth it.",
    );
    await user.click(screen.getByRole("button", { name: "Post review" }));

    expect(addReview).toHaveBeenCalledWith("DD2380", {
      examinationDistribution: null,
      approachTheoryPercent: null,
      workloadScore: 8,
      learningScore: 6,
      happyTook: true,
      message: "<p>Hard but worth it.</p>",
    });
    /*
     * `Course Community - Workspace Pane.dc.html` paints this banner
     * `var(--successTint)` with `var(--successInk)`. It used to derive the fill
     * from `--cc-success` at 12% in an inline `style` and take the solid for
     * the text, which no mix could reach in dark, where the design states the
     * tint as alpha over the page. Classes rather than computed
     * colours: jsdom runs no Tailwind, so what is assertable is the token the
     * component asked for — and that the derivation is not back in a `style`.
     */
    const banner = await screen.findByText(/Published. Thanks/);
    expect(banner).toHaveClass("bg-cc-success-tint", "text-cc-success-ink");
    expect(banner.getAttribute("style")).toBeNull();
  });

  /*
   * The write-up leaves a plain `<textarea>` and lands in `reviews.message`,
   * which has exactly one renderer: `parse(sanitizeHtml(...))` on the Review
   * Card, configured with `stripIgnoreTag`. A raw plain string therefore loses
   * everything tag-shaped *on the way to the screen*, after it was stored and
   * with nothing to show the reviewer it happened — "use <vector> from STL"
   * arrives as "use from STL". The pane escapes it first, through the reviews
   * feature's own `toReviewFormData`.
   */
  it("keeps a write-up that mentions something tag-shaped", async () => {
    const user = userEvent.setup({ delay: null });
    renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    await user.type(
      screen.getByRole("textbox", { name: "Write your review" }),
      "use <vector> from STL",
    );
    await user.click(screen.getByRole("button", { name: "Post review" }));

    const sent = addReview.mock.calls.at(-1)?.[1].message as string;
    expect(sent).toBe("<p>use &lt;vector&gt; from STL</p>");
    // The renderer that used to eat it, run for real.
    expect(sanitizeHtml(sent)).toContain("&lt;vector&gt;");
  });

  it("asks a visitor to sign in instead of publishing", async () => {
    const user = userEvent.setup({ delay: null });
    useMe.mockReturnValue({ isAuthenticated: false, isLoading: false });
    renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    await user.click(screen.getByRole("button", { name: "Post review" }));

    expect(
      await screen.findByText("Sign in to publish your review"),
    ).toBeInTheDocument();
    expect(addReview).not.toHaveBeenCalled();
  });
});

describe("what survives a page load", () => {
  it("keeps a draft across a remount, because signing in reloads the page", async () => {
    const user = userEvent.setup({ delay: null });
    const { unmount } = renderPane([openCourse("review")]);

    await user.type(
      screen.getByRole("textbox", { name: "Write your review" }),
      "Half a thought",
    );
    expect(screen.getByText("Saved just now")).toBeInTheDocument();
    unmount();

    renderPane([openCourse("review")]);
    expect(
      screen.getByRole("textbox", { name: "Write your review" }),
    ).toHaveValue("Half a thought");
  });

  it("says nothing is saved until there is something to save", () => {
    renderPane([openCourse("review")]);

    expect(screen.getByText("Not saved yet")).toBeInTheDocument();
  });

  it("welcomes the writer back with the draft they left", async () => {
    const user = userEvent.setup({ delay: null });
    useMe.mockReturnValue({ isAuthenticated: false, isLoading: false });
    const { unmount } = renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    await user.click(screen.getByRole("button", { name: "Post review" }));
    unmount();

    useMe.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { name: "Elsa Lindqvist" },
    });
    renderPane([openCourse("review")]);

    expect(
      await screen.findByText(/Signed in as Elsa Lindqvist/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Publish review" }),
    ).toBeEnabled();
  });

  it("opens the review already published, rather than a second empty form", async () => {
    const user = userEvent.setup({ delay: null });
    const { unmount } = renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    await user.click(screen.getByRole("button", { name: "Post review" }));
    await screen.findByText(/Published. Thanks/);
    unmount();

    // What `reviews.create` invalidated into the list, and equally what a
    // review published last week or from another browser would look like.
    setReviewList([publishedReview()]);
    renderPane([openCourse("review")]);

    // The row, in the form that wrote it: the answers are the stored ones and
    // the only offer is to change them.
    expect(screen.getByRole("slider", { name: /How demanding/ })).toHaveValue(
      "8",
    );
    expect(screen.getByDisplayValue("Do the labs early.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Post review" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(addReview).toHaveBeenCalledTimes(1);
  });

  it("saves a change to a published review as the wire contract", async () => {
    const user = userEvent.setup({ delay: null });
    editReview.mockResolvedValue(true);
    setReviewList([publishedReview()]);
    renderPane([openCourse("review")]);

    setScore("How demanding was this course?", 3);
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeEnabled();
    await user.click(save);

    expect(editReview).toHaveBeenCalledWith("rev-1", {
      happyTook: true,
      workloadScore: 3,
      learningScore: 6,
      // Read out of the stored column in the catalogue's order, zeroes dropped.
      examinationDistribution: {
        exam: 60,
        assignments: 0,
        labs: 40,
        projects: 0,
        seminars: 0,
        other: 0,
      },
      approachTheoryPercent: 70,
      // Into the textarea as plain text, back out as the markup
      // `reviews.message` holds. A one-paragraph write-up therefore comes back
      // byte for byte; anything the retired rich-text dialog could produce and
      // this cannot — a list, a bold run — does not.
      message: "<p>Do the labs early.</p>",
    });
    // Nothing was published: rewriting a review is `reviews.update`.
    expect(addReview).not.toHaveBeenCalled();
  });

  it("gives an abandoned edit back to the row it came from", async () => {
    const user = userEvent.setup({ delay: null });
    setReviewList([publishedReview()]);
    renderPane([openCourse("review")]);

    setScore("How demanding was this course?", 3);
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Discard changes" }));

    expect(screen.getByRole("slider", { name: /How demanding/ })).toHaveValue(
      "8",
    );
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(editReview).not.toHaveBeenCalled();
  });

  it("ticks I don't remember for an answer the reviewer never gave", () => {
    setReviewList([
      publishedReview({
        examinationDistribution: null,
        approachTheoryPercent: null,
      }),
    ]);
    renderPane([openCourse("review")]);

    expect(
      screen.getByRole("checkbox", {
        name: "I don't remember how it was examined",
      }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "I don't remember the approach" }),
    ).toBeChecked();
  });

  it("refuses a second review while the list is still being asked again", async () => {
    const user = userEvent.setup({ delay: null });
    const { unmount } = renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    // The request that would confirm the publication never answers, so the
    // workspace's own note that it published is all there is to go on — and
    // it has to be enough.
    reviewListStaysPending();
    await user.click(screen.getByRole("button", { name: "Post review" }));
    await screen.findByText(/Published. Thanks/);
    unmount();

    // The response in hand was fetched before the write and says nothing
    // about it. A filled-in draft still cannot publish.
    setReviewList([]);
    reviewListStaysPending();
    renderPane([openCourse("review")]);
    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 4);
    setScore("How much did you learn in this course?", 4);

    expect(
      screen.getByText(/You have already reviewed this course/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post review" })).toBeDisabled();
    expect(addReview).toHaveBeenCalledTimes(1);
  });

  it("keeps the note when the list cannot be asked again", async () => {
    const user = userEvent.setup({ delay: null });
    const { unmount } = renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    reviewListRefetchFails();
    await user.click(screen.getByRole("button", { name: "Post review" }));
    await screen.findByText(/Published. Thanks/);
    unmount();

    // A request that failed is not evidence the review is gone.
    setReviewList([]);
    reviewListRefetchFails();
    renderPane([openCourse("review")]);
    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 4);
    setScore("How much did you learn in this course?", 4);

    expect(
      await screen.findByText(/You have already reviewed this course/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post review" })).toBeDisabled();
  });

  it("lets a reviewer write again when the review was deleted before this pane saw it", async () => {
    const user = userEvent.setup({ delay: null });
    const first = renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    reviewListStaysPending();
    await user.click(screen.getByRole("button", { name: "Post review" }));
    await screen.findByText(/Published. Thanks/);
    first.unmount();

    // Deleted from another surface before this pane ever saw it in a list.
    // The request this panel starts itself began after the write, so its
    // answer is the authority even though the review never appeared in one.
    setReviewList([]);
    renderPane([openCourse("review")]);
    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 4);
    setScore("How much did you learn in this course?", 4);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Post review" })).toBeEnabled(),
    );
  });

  it("lets a reviewer write again after deleting the review they published", async () => {
    const user = userEvent.setup({ delay: null });
    const first = renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    // What the list holds once the write has landed in it.
    reviewListNow([{ id: "rev-1", courseCode: "DD2380", userId: "u1" }]);
    await user.click(screen.getByRole("button", { name: "Post review" }));
    await screen.findByText(/Published. Thanks/);
    first.unmount();

    // The list has caught up, which is what the workspace's note was covering:
    // the tab is now an editor for the review that arrived.
    setReviewList([publishedReview()]);
    const second = renderPane([openCourse("review")]);
    expect(
      await screen.findByRole("button", { name: "Save changes" }),
    ).toBeInTheDocument();
    second.unmount();

    // The reviewer deletes it from the course's reviews. Nothing should stand
    // between them and writing another — least of all a stale note.
    setReviewList([]);
    renderPane([openCourse("review")]);
    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 4);
    setScore("How much did you learn in this course?", 4);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Post review" })).toBeEnabled(),
    );
    expect(
      screen.queryByText(/You have already reviewed this course/),
    ).not.toBeInTheDocument();
  });

  it("forgets a draft once it is a published review", async () => {
    const user = userEvent.setup({ delay: null });
    const { unmount } = renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    await user.type(
      screen.getByRole("textbox", { name: "Write your review" }),
      "Worth it.",
    );
    await user.click(screen.getByRole("button", { name: "Post review" }));
    await screen.findByText(/Published. Thanks/);
    unmount();

    renderPane([openCourse("review")]);

    expect(
      screen.getByRole("textbox", { name: "Write your review" }),
    ).toHaveValue("");
  });

  it("drops the welcome when the visitor backs out of signing in", async () => {
    const user = userEvent.setup({ delay: null });
    useMe.mockReturnValue({ isAuthenticated: false, isLoading: false });
    const { unmount } = renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    await user.click(screen.getByRole("button", { name: "Post review" }));
    await screen.findByText("Sign in to publish your review");
    await user.click(screen.getByRole("button", { name: "Back to my draft" }));
    unmount();

    useMe.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { name: "Elsa Lindqvist" },
    });
    renderPane([openCourse("review")]);

    expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
  });

  it("keeps a published review in the tab it was published from", async () => {
    const user = userEvent.setup({ delay: null });
    const open = [openCourse("review"), openCourse("review", "SF1626")];
    const { rerender, props } = renderPane(open);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    await user.click(screen.getByRole("button", { name: "Post review" }));
    await screen.findByText(/Published. Thanks/);

    rerender(
      <WorkspacePane {...props} openCourses={open} activeId="review:SF1626" />,
    );

    expect(screen.queryByText(/Published. Thanks/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post review" })).toBeDisabled();
    expect(screen.getByText("Not saved yet")).toBeInTheDocument();
  });

  it("leaves the welcome for the course that asked for the sign-in", async () => {
    const user = userEvent.setup({ delay: null });
    useMe.mockReturnValue({ isAuthenticated: false, isLoading: false });
    const { unmount } = renderPane([openCourse("review")]);

    await user.click(screen.getByRole("button", { name: "Yes, I am" }));
    setScore("How demanding was this course?", 8);
    setScore("How much did you learn in this course?", 6);
    await user.click(screen.getByRole("button", { name: "Post review" }));
    unmount();

    useMe.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { name: "Elsa Lindqvist" },
    });
    renderPane([openCourse("review", "SF1626")]);

    expect(screen.queryByText(/Signed in as/)).not.toBeInTheDocument();
  });
});

/*
 * The bug this block exists for, and why the round trip above never caught it.
 *
 * The pane mirrors its drafts into storage in an effect, gated on having
 * restored them first. That gate used to be a ref, set synchronously inside the
 * restore effect while the state it described was still `{}` — so for one
 * render the mirror was armed over nothing and wrote `{}` over every stored
 * draft. It healed on the next commit, and anything reading storage in between
 * adopted the blank. Strict Mode's replayed mount reads exactly there:
 *
 *     GET drafts -> {"DD2380":{... "message":"Half a thought"}}
 *     SET drafts = {}
 *     GET drafts -> {}
 *     SET drafts = {}
 *
 * "keeps a draft across a remount" never caught it because it unmounts and
 * mounts again — one mount each, and this needs two in a row. Every test in
 * this file now runs in Strict Mode (`vitest.setup.ts`), so a mount here is the
 * mount a developer gets. These assert on what is left in storage rather than
 * on what is on screen, because the screen recovers a render later and storage
 * does not.
 */
describe("a stored draft, and what mounting does to it", () => {
  it("does not blank a draft belonging to a course the pane never shows", () => {
    storeDraft({
      SF1626: { ...EMPTY_REVIEW_DRAFT, message: "Half a thought" },
    });

    renderPane([openCourse("details")]);

    expect(readDrafts(OWNER).SF1626?.message).toBe("Half a thought");
  });

  it("hands a stored draft back to its tab, and leaves it in storage", async () => {
    storeDraft({
      DD2380: { ...EMPTY_REVIEW_DRAFT, message: "Half a thought" },
    });

    renderPane([openCourse("review")]);

    expect(
      await screen.findByRole("textbox", { name: "Write your review" }),
    ).toHaveValue("Half a thought");
    await waitFor(() =>
      expect(readDrafts(OWNER).DD2380?.message).toBe("Half a thought"),
    );
  });

  /*
   * The same failure with no Strict Mode in it. Two panes mounting in one
   * commit is the second pane restoring from storage that the first pane's
   * premature mirror has already emptied. It is unreachable through Explore and
   * Saved today, which gate their column and their mobile sheet on one mutually
   * exclusive ternary — so this test is the conditional, not the screens.
   */
  it("does not blank a draft when two panes mount in the same commit", async () => {
    storeDraft({
      DD2380: { ...EMPTY_REVIEW_DRAFT, message: "Half a thought" },
    });
    const props = {
      openCourses: [openCourse("review")],
      activeId: "review:DD2380",
      onActivate: vi.fn(),
      onClose: vi.fn(),
      onOpen: vi.fn(),
    };

    render(
      <>
        <WorkspacePane {...props} />
        <WorkspacePane {...props} hideTabs />
      </>,
    );

    await waitFor(() =>
      expect(readDrafts(OWNER).DD2380?.message).toBe("Half a thought"),
    );
  });
});

/*
 * "Your draft came back untouched" used to render on `justSignedIn` alone, with
 * nothing in the condition that had looked at the draft — so the writer whose
 * draft had just been destroyed was told, on the empty form, that it had come
 * back untouched. Publishing only ever reaches the sign-in prompt with an
 * answered draft, so an empty one on the way back is not somebody who typed
 * nothing.
 */
describe("what the writer is told on the way back", () => {
  function comeBackSignedIn(stored?: string) {
    if (stored !== undefined) {
      storeDraft({ DD2380: { ...EMPTY_REVIEW_DRAFT, message: stored } });
    }
    markAwaitingSignIn("DD2380");
    useMe.mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      userId: "u1",
      user: { name: "Elsa Lindqvist" },
    });
    renderPane([openCourse("review")]);
  }

  it("says the draft came back when it did", async () => {
    comeBackSignedIn("Half a thought");

    expect(
      await screen.findByText(/Your draft came back untouched/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/did not come back/)).not.toBeInTheDocument();
  });

  it("says the draft did not come back rather than claiming it did", async () => {
    comeBackSignedIn();

    expect(
      await screen.findByText(/your draft did not come back/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/came back untouched/)).not.toBeInTheDocument();
  });
});

/**
 * A draft already in the browser when the pane mounts — another tab's, or this
 * one's from before the sign-in. The empty baseline says "nothing synchronised
 * yet", which is what a first write is.
 */
/*
 * Signing out and in again without a reload leaves the pane mounted, holding
 * the previous account's drafts in state. Storage refuses to *read* across
 * accounts on its own; nothing but the pane's own gate stops it writing what
 * it is still holding into the account that just arrived.
 */
describe("an account change while the pane is mounted", () => {
  const NEXT = "u2";

  it("does not write one account's drafts into the next account's bucket", async () => {
    storeDraft({ DD2380: { ...EMPTY_REVIEW_DRAFT, message: "Written by u1" } });

    const { rerender, props } = renderPane([openCourse("review")]);
    await waitFor(() =>
      expect(readDrafts(OWNER).DD2380?.message).toBe("Written by u1"),
    );

    useSessionData.mockReturnValue({ userId: NEXT, isPending: false });
    rerender(<WorkspacePane {...props} />);

    await waitFor(() => expect(readDrafts(NEXT)).toEqual({}));
    expect(readDrafts(OWNER).DD2380?.message).toBe("Written by u1");
  });

  it("hydrates the arriving account's own draft instead", async () => {
    storeDraft({ DD2380: { ...EMPTY_REVIEW_DRAFT, message: "Written by u1" } });
    writeDrafts(
      { DD2380: { ...EMPTY_REVIEW_DRAFT, message: "Written by u2" } },
      {},
      NEXT,
    );

    const { rerender, props } = renderPane([openCourse("review")]);
    expect(
      await screen.findByRole("textbox", { name: "Write your review" }),
    ).toHaveValue("Written by u1");

    useSessionData.mockReturnValue({ userId: NEXT, isPending: false });
    rerender(<WorkspacePane {...props} />);

    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: "Write your review" }),
      ).toHaveValue("Written by u2"),
    );
    expect(readDrafts(OWNER).DD2380?.message).toBe("Written by u1");
  });
});

function storeDraft(drafts: Record<string, ReviewDraft>) {
  writeDrafts(drafts, {}, OWNER);
}

/** The score tracks are range inputs behind the design's own bar. */
function setScore(label: string, value: number) {
  const slider = screen.getByRole("slider", { name: label });
  fireEvent.change(slider, { target: { value: String(value) } });
}
