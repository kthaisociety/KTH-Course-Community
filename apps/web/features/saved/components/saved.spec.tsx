import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseStats } from "@/types";
// The real store, not a mock: it is the page's data source for a guest, and a
// stub would leave the reads and the writes agreeing with each other and with
// nothing else.
import {
  readGuestSaves,
  resetGuestSavesCache,
  setGuestSave,
  writeGuestSaves,
} from "../lib/guest-saves";
import { Saved } from "./saved";

const push = vi.fn();
const replace = vi.fn();
const collections = vi.fn();
const renameCollection = vi.fn();
const deleteCollection = vi.fn();
const useMe = vi.fn();
const setSaved = vi.fn();
const takenCourses = vi.fn();
const markTaken = vi.fn();
const addCourse = vi.fn();
const removeCourse = vi.fn();
const summariesPending = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace }),
  usePathname: () => "/saved",
}));
// `SignInPrompt` is the real component rather than a stub: the band's guest
// state *is* that component now, so stubbing it would leave these specs
// asserting against markup no reader ever sees. It is imported from its module
// rather than from the barrel this factory is replacing, and inside the factory
// because `vi.mock` is hoisted above the imports at the top of this file.
vi.mock("@/features/auth", async () => ({
  useMe: () => useMe(),
  AuthReasonDialog: () => null,
  authHref: (to: string) => `/auth?next=${encodeURIComponent(to)}`,
  SignInPrompt: (await import("@/features/auth/components/sign-in-prompt"))
    .SignInPrompt,
}));
vi.mock("@/features/courses/api/queries", () => ({
  useCourseDetails: () => ({ data: undefined }),
  useCourseSummaries: (codes: string[]) =>
    codes.map((courseCode) => ({
      data: summariesPending() ? undefined : CATALOGUE[courseCode],
      isPending: summariesPending(),
    })),
  useCourseStats: () => ({ data: {}, isPending: false }),
  useCollections: () => ({
    data: collections(),
    isPending: false,
    isFetching: false,
  }),
  useTakenCourses: () => ({ data: takenCourses() }),
}));
vi.mock("@/features/courses/api/mutations", () => ({
  useCollectionMutations: () => ({
    create: { mutateAsync: vi.fn() },
    rename: { mutateAsync: renameCollection },
    deleteCollection: { mutateAsync: deleteCollection },
    reorder: { mutateAsync: vi.fn() },
    addCourse: { mutateAsync: addCourse },
    removeCourse: { mutateAsync: removeCourse },
  }),
  useMarkCourseTaken: () => ({ mutateAsync: markTaken }),
}));
vi.mock("../api/mutations", () => ({
  useSetCourseSaved: () => ({ setSaved }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

// Saved owns the host contract; the pane's own content is covered in its
// suite. Stubbing it also keeps the review editor's CSS out of this screen
// test, which is what Explore's suite does for the same reason.
vi.mock("@/features/workspace/components/workspace-pane", () => ({
  WorkspacePane: () => <section aria-label="Open courses" />,
}));

/**
 * `course.summary` as both readers of it see it: Saved takes the catalogue
 * fields, and the embedded Collections section also reads `stats` off the same
 * object for the cards in a collection's detail.
 */
const CATALOGUE: Record<
  string,
  {
    courseCode: string;
    titleEng: string;
    credits: number;
    department: string;
    stats: CourseStats;
  }
> = {
  DD2380: {
    courseCode: "DD2380",
    titleEng: "Artificial Intelligence",
    credits: 6,
    department: "EECS",
    stats: { reviews: null, takenCount: 0 },
  },
  DD2421: {
    courseCode: "DD2421",
    titleEng: "Machine Learning",
    credits: 7.5,
    department: "EECS",
    stats: { reviews: null, takenCount: 0 },
  },
};

/** One collection as `collections.list` returns it. */
function collection(name: string, ...courseCodes: string[]) {
  return { id: `col-${name}`, name, courseCodes };
}

function saved(...courseCodes: string[]) {
  useMe.mockReturnValue({
    user: { userId: "u1", savedCourseCodes: courseCodes },
    isLoading: false,
  });
}

/** Nobody signed in, with these codes saved in the browser instead. */
function guest(...courseCodes: string[]) {
  useMe.mockReturnValue({ user: null, isLoading: false });
  writeGuestSaves(courseCodes);
}

function cardFor(courseCode: string): HTMLElement {
  const card = screen
    .getAllByRole("article")
    .find((article) => within(article).queryByText(new RegExp(courseCode)));
  if (!card) throw new Error(`No card rendered for ${courseCode}`);
  return card;
}

function removeButtonFor(courseCode: string) {
  return within(cardFor(courseCode)).getByRole("button", {
    name: `Remove ${courseCode} from saved courses`,
  });
}

beforeEach(() => {
  window.localStorage.clear();
  resetGuestSavesCache();
  saved();
  collections.mockReturnValue([]);
  takenCourses.mockReturnValue([]);
  summariesPending.mockReturnValue(false);
  setSaved.mockResolvedValue(undefined);
});

/**
 * The whole suite runs in about a second and a half warm. Cold — a fresh Vite
 * cache, or a machine running several of these at once — the *first* render of
 * a real `CourseCard` into jsdom has overrun the 5s default on its own while
 * every test after it stayed under a second. The budget is here so a loaded
 * machine reports itself as slow rather than as a broken page.
 */
describe("Saved", { timeout: 20_000 }, () => {
  describe("the list", () => {
    it("renders one card per saved course", () => {
      saved("DD2380", "DD2421");
      render(<Saved />);

      expect(screen.getAllByRole("article")).toHaveLength(2);
      expect(
        screen.getByRole("heading", { name: "DD2380 Artificial Intelligence" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: "DD2421 Machine Learning" }),
      ).toBeInTheDocument();
    });

    // `reviews` is empty, so this is the state nearly every card is in.
    it("says a course has no reviews rather than scoring it zero", () => {
      saved("DD2380");
      render(<Saved />);

      // The card says it twice: once where the examination split would be, and
      // once where the happy-took percentage would be. Neither becomes a zero.
      expect(screen.getAllByText("No reviews yet")).not.toHaveLength(0);
      expect(screen.queryByText("0%")).toBeNull();
    });

    // Explore's split Save button has nothing to offer on a page where every
    // card is already saved, so the picker stands alone (#68, #90).
    it("gives each card the picker rather than a Save button", () => {
      saved("DD2380");
      render(<Saved />);

      expect(screen.queryByRole("button", { name: "Save course" })).toBeNull();
      expect(
        screen.getByRole("button", { name: "Add to collection" }),
      ).toBeInTheDocument();
    });

    // #68's settled decision 1: there is no AI-comparison feature, so the word
    // is gone from the copy as well as from the identifiers. The whole page is
    // checked, embedded collections strip included — that strip is the last
    // place the substitution was half-finished, and it renders here rather than
    // on a route of its own.
    it("never offers to compare anything", () => {
      saved("DD2380");
      const { container } = render(<Saved />);

      expect(container.textContent).not.toMatch(/compar/i);
    });

    /**
     * #156, and `CONTEXT.md`'s **Collection**: a collection is a view over saved
     * courses, never a place they move to. The 2026-09-05 artboard says the same
     * — `savedCards` over every saved code, and no "Every saved course is in a
     * collection" panel, because there is no state where this list can be empty
     * while saves exist.
     */
    it("lists a course that is already in a collection", () => {
      saved("DD2380", "DD2421");
      collections.mockReturnValue([collection("Spring picks", "DD2380")]);
      render(<Saved />);

      expect(screen.getAllByRole("article")).toHaveLength(2);
      expect(
        screen.getByRole("heading", { name: "DD2380 Artificial Intelligence" }),
      ).toBeInTheDocument();
    });

    it("lists every saved course even when all of them are filed", () => {
      saved("DD2380", "DD2421");
      collections.mockReturnValue([
        collection("Spring picks", "DD2380"),
        collection("Maybe", "DD2421", "DD2380"),
      ]);
      render(<Saved />);

      expect(screen.getAllByRole("article")).toHaveLength(2);
      expect(
        screen.queryByText("Every saved course is in a collection"),
      ).toBeNull();
    });

    /**
     * #208 took the artboard's `h2` and its line out, and it is an alignment
     * decision rather than an editorial one: Explore has nothing between its
     * band and its results, so a heading here would push this list one row
     * below Explore's and undo the levelling the band above it just bought.
     *
     * The region keeps its name — a landmark that loses its heading has to gain
     * a label, or it stops being findable at all.
     */
    it("names the list rather than heading it", () => {
      saved("DD2380");
      render(<Saved />);

      expect(
        screen.queryByRole("heading", { level: 2, name: "Saved courses" }),
      ).toBeNull();
      expect(
        screen.queryByText(
          /All the courses you have saved, including any already grouped/,
        ),
      ).toBeNull();
      expect(
        screen.getByRole("region", { name: "Saved courses" }),
      ).toBeInTheDocument();
    });

    /** The other `h2` #208 removed, and its section's replacement name. */
    it("names the collections region rather than heading it", () => {
      saved("DD2380");
      collections.mockReturnValue([collection("Spring picks", "DD2380")]);
      render(<Saved openCollectionId="col-Spring picks" />);

      expect(
        screen.queryByRole("heading", { level: 2, name: "Collections" }),
      ).toBeNull();
      expect(
        screen.getByRole("region", { name: "Collections" }),
      ).toBeInTheDocument();
    });

    /**
     * The 2026-09-05 artboard added `if (this.savedState.pickerFor) this.sv({
     * pickerFor: null })` to its document handler: a pointer down outside the
     * picker closes it, where before only the taken and overflow menus were
     * dismissed that way. The app already behaves this way — the picker's state
     * is per card, so `useDismissOnOutside` in `CourseCard` defines "elsewhere"
     * from the card's own DOM — and this holds it, because the artboard now
     * names it as a requirement rather than leaving it to the implementation.
     */
    it("closes an open collection picker when the reader points elsewhere", async () => {
      saved("DD2380");
      render(<Saved />);

      const trigger = screen.getByRole("button", { name: "Add to collection" });
      await userEvent.click(trigger);
      expect(trigger).toHaveAttribute("aria-expanded", "true");

      // Anywhere outside the card. The page's own `h1` since #208 took the
      // section headings out.
      await userEvent.click(
        screen.getByRole("heading", { level: 1, name: "Saved courses" }),
      );
      expect(trigger).toHaveAttribute("aria-expanded", "false");
    });

    it("shows placeholders rather than an empty list while loading", () => {
      saved("DD2380");
      summariesPending.mockReturnValue(true);
      render(<Saved />);

      expect(screen.queryByRole("article")).toBeNull();
      expect(screen.queryByText("No saved courses yet")).toBeNull();
    });
  });

  /**
   * A save whose `course.summary` does not answer is still a save: the row is
   * in `user_saved_courses` and only the catalogue read failed. Dropping it
   * would make the page under-report what the reader has, and a page where
   * every read failed would claim they have saved nothing at all.
   */
  describe("a course whose details will not load", () => {
    it("says so, and keeps the courses that did load", () => {
      saved("DD2380", "ZZ9999");
      render(<Saved />);

      expect(screen.getAllByRole("article")).toHaveLength(1);
      expect(
        screen.getByText(/1 saved course could not be loaded/),
      ).toBeInTheDocument();
      expect(screen.getByText(/It is still saved/)).toBeInTheDocument();
    });

    it("never falls through to the empty state when every one failed", () => {
      saved("ZZ9999", "ZZ8888");
      render(<Saved />);

      expect(screen.queryByText("No saved courses yet")).toBeNull();
      expect(
        screen.getByText(/2 saved courses could not be loaded/),
      ).toBeInTheDocument();
    });
  });

  /**
   * `Course Community - Saved.dc.html` imports the Collections artboard as a
   * section of itself. That embedding is the design's only way in to
   * collections — the artboard's rail has no entry for them — so it is part of
   * this page rather than a link away from it.
   *
   * Since #208 it arrives in two pieces: the chips are the page's band, above
   * the workspace row, and an open collection's detail is inside the scrolling
   * column below. See `the band above the row` for what that buys.
   */
  describe("the collections section", () => {
    it("is a row of chips in the band, with the create button beside them", () => {
      saved("DD2380");
      collections.mockReturnValue([collection("Spring picks", "DD2380")]);
      render(<Saved />);

      const band = screen.getByTestId("collections-band");
      expect(
        within(band).getByRole("button", { name: "New collection" }),
      ).toBeInTheDocument();
      expect(
        within(band).getByRole("button", {
          name: "Open collection Spring picks",
        }),
      ).toBeInTheDocument();
    });

    /**
     * The chips persist while a detail is open, with the open one marked — they
     * are the design's only way into collections, so they stay as navigation
     * rather than being replaced by a back control. Nothing needed an active
     * chip before #208, because opening one used to replace the row.
     */
    it("keeps the chips while a collection is open, and marks the open one", async () => {
      saved("DD2380");
      collections.mockReturnValue([
        collection("Spring picks", "DD2380"),
        collection("Autumn", "DD2380"),
      ]);
      render(<Saved />);

      const chip = screen.getByRole("button", {
        name: "Open collection Spring picks",
      });
      await userEvent.click(chip);

      const band = screen.getByTestId("collections-band");
      expect(
        within(band).getByRole("button", {
          name: "Open collection Spring picks",
        }),
      ).toHaveAttribute("aria-current", "true");
      expect(
        within(band).getByRole("button", { name: "Open collection Autumn" }),
      ).not.toHaveAttribute("aria-current");
    });

    /**
     * The regression `saved.tsx` has recorded since it was built: the row owns
     * the page's only scroll, so a fixed-height block above it clips a long
     * collection. #208 moves the chips up and leaves the detail down here, and
     * this is the half that must not follow them.
     */
    it("opens the detail in the results column, never in the band", async () => {
      saved("DD2380");
      collections.mockReturnValue([collection("Spring picks", "DD2380")]);
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Open collection Spring picks" }),
      );

      const detail = screen.getByRole("heading", { name: "Spring picks" });
      expect(screen.getByTestId("saved-results").contains(detail)).toBe(true);
      expect(screen.getByTestId("collections-band").contains(detail)).toBe(
        false,
      );
    });

    // The artboard's own `showSavedSection: !collectionsOpenDetail`. The detail
    // is itself a list of these cards, so leaving both up would show one course
    // twice on one page.
    it("opens a collection here, and the saved list gets out of the way", async () => {
      saved("DD2380", "DD2421");
      collections.mockReturnValue([collection("Spring picks", "DD2380")]);
      render(<Saved />);

      expect(screen.getAllByRole("article")).toHaveLength(2);

      await userEvent.click(
        screen.getByRole("button", { name: "Open collection Spring picks" }),
      );

      expect(
        screen.getByRole("heading", { name: "Spring picks" }),
      ).toBeInTheDocument();
      // Only the one course in the collection, from the detail below the chips.
      expect(screen.getAllByRole("article")).toHaveLength(1);
      expect(
        screen.queryByRole("heading", { name: "DD2421 Machine Learning" }),
      ).toBeNull();
    });

    // The detail is shareable from the page it was opened on, not from
    // `/collections`: this is where the design puts the way in.
    it("keeps the open collection in this route's query", async () => {
      saved("DD2380");
      collections.mockReturnValue([collection("Spring picks", "DD2380")]);
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Open collection Spring picks" }),
      );

      expect(replace).toHaveBeenCalledWith(
        "/saved?collection=col-Spring%20picks",
        {
          scroll: false,
        },
      );
    });

    it("opens the collection the route names, on the first paint", () => {
      saved("DD2380");
      collections.mockReturnValue([collection("Spring picks", "DD2380")]);
      render(<Saved openCollectionId="col-Spring picks" />);

      expect(
        screen.getByRole("heading", { name: "Spring picks" }),
      ).toBeInTheDocument();
      expect(screen.queryByText("No saved courses yet")).toBeNull();
    });
  });

  /**
   * #68 §5 deleted the course page, and #127 §3 mounts the pane here: a course
   * opened from this screen — from a card, or named by the route because a
   * collection detail sent it back — opens as a tab beside the list rather than
   * navigating away from it.
   */
  describe("the workspace pane", () => {
    it("opens a course from a card without leaving the page", async () => {
      saved("DD2380");
      render(<Saved />);

      expect(screen.queryByTestId("workspace-pane-host")).toBeNull();

      await userEvent.click(
        within(cardFor("DD2380")).getByRole("button", {
          name: /Artificial Intelligence/,
        }),
      );

      expect(screen.getByTestId("workspace-pane-host")).toBeInTheDocument();
      expect(screen.getByLabelText("Open courses")).toBeInTheDocument();
      expect(push).not.toHaveBeenCalled();
    });

    it("opens a review draft from the card's own control", async () => {
      saved("DD2380");
      render(<Saved />);

      await userEvent.click(
        within(cardFor("DD2380")).getByRole("button", {
          name: "Write a review",
        }),
      );

      expect(screen.getByTestId("workspace-pane-host")).toBeInTheDocument();
      expect(push).not.toHaveBeenCalled();
    });

    it("opens the course the route names, and spends the instruction", () => {
      saved("DD2380");
      render(<Saved openCourse={{ courseCode: "DD2380", kind: "review" }} />);

      expect(screen.getByTestId("workspace-pane-host")).toBeInTheDocument();
      expect(replace).toHaveBeenCalledWith("/saved", { scroll: false });
    });

    // A course opened from inside a collection comes back through this route,
    // so clearing `?open=` must not close the detail it was opened from.
    it("keeps the open collection when it clears the instruction", () => {
      saved("DD2380");
      collections.mockReturnValue([collection("Spring picks", "DD2380")]);
      render(
        <Saved
          openCollectionId="col-Spring picks"
          openCourse={{ courseCode: "DD2380", kind: "details" }}
        />,
      );

      expect(replace).toHaveBeenCalledWith(
        "/saved?collection=col-Spring%20picks",
        { scroll: false },
      );
      expect(
        screen.getByRole("heading", { name: "Spring picks" }),
      ).toBeInTheDocument();
    });
  });

  describe("the empty state", () => {
    it("is the designed one, not a blank list", () => {
      render(<Saved />);

      expect(screen.getByText("No saved courses yet")).toBeInTheDocument();
      expect(
        screen.getByText(
          "Explore courses and save the ones you want to revisit.",
        ),
      ).toBeInTheDocument();
      expect(screen.queryByRole("article")).toBeNull();
    });

    it("sends the reader to Explore", async () => {
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Explore courses" }),
      );
      expect(push).toHaveBeenCalledWith("/search");
    });
  });

  /**
   * #155: deleting is confirmed *before* the write, not announced after it.
   * The artboards ask afterwards; the product decision overrides them, because
   * an unsave cascades the course out of every collection it was in and their
   * stored orders cannot be replayed back (`reorderCollectionCourses` refuses a
   * code that is not already a member).
   */
  describe("unsaving", () => {
    it("asks before it writes anything", async () => {
      saved("DD2380", "DD2421");
      render(<Saved />);

      await userEvent.click(removeButtonFor("DD2380"));

      expect(
        screen.getByText("Remove DD2380 from your saved courses?"),
      ).toBeVisible();
      expect(setSaved).not.toHaveBeenCalled();
    });

    it("removes the save once the reader confirms", async () => {
      saved("DD2380", "DD2421");
      render(<Saved />);

      await userEvent.click(removeButtonFor("DD2380"));
      await userEvent.click(
        screen.getByRole("button", { name: "Remove course" }),
      );

      expect(setSaved).toHaveBeenCalledExactlyOnceWith("DD2380", false);
    });

    it("writes nothing when the reader keeps the course", async () => {
      saved("DD2380", "DD2421");
      render(<Saved />);

      await userEvent.click(removeButtonFor("DD2380"));
      await userEvent.click(
        screen.getByRole("button", { name: "Keep it saved" }),
      );

      expect(setSaved).not.toHaveBeenCalled();
      expect(
        screen.queryByText("Remove DD2380 from your saved courses?"),
      ).toBeNull();
      expect(cardFor("DD2380")).toBeInTheDocument();
    });

    // Dismissing is answering "keep it": the destructive half of the question
    // is never the one a stray Escape reaches.
    it("writes nothing when the question is dismissed", async () => {
      saved("DD2380");
      render(<Saved />);

      await userEvent.click(removeButtonFor("DD2380"));
      await userEvent.keyboard("{Escape}");

      expect(setSaved).not.toHaveBeenCalled();
    });

    /**
     * The confirmation names the one thing that really does go with the save —
     * the course's place in the collections holding it, cascaded off
     * `user_saved_courses` — and promises the two relationships that do not.
     */
    it("names the collections it cascades, and clears reviews and taken", async () => {
      saved("DD2380");
      render(<Saved />);

      await userEvent.click(removeButtonFor("DD2380"));

      const question = screen.getByText(/leaves this list and any collection/);
      expect(question).toBeVisible();
      expect(question.textContent).toMatch(
        /reviews and the courses you have marked as taken are untouched/i,
      );
    });

    /**
     * The independence rule. Saving, taking and reviewing are three separate
     * relationships (`CONTEXT.md`), and `saved.unsave` deletes one row that
     * neither taken history nor reviews has a foreign key to. The screen must
     * not imply otherwise, in copy or in writes.
     */
    it("leaves taken state alone", async () => {
      saved("DD2380", "DD2421");
      takenCourses.mockReturnValue([{ courseCode: "DD2421" }]);
      render(<Saved />);

      const takenPill = within(cardFor("DD2421")).getByTitle(
        /you marked it as taken/,
      );
      expect(takenPill).toBeInTheDocument();

      await userEvent.click(removeButtonFor("DD2380"));
      await userEvent.click(
        screen.getByRole("button", { name: "Remove course" }),
      );

      // The only write is the unsave; nothing reaches taken or the collections
      // the course may have been in.
      expect(setSaved).toHaveBeenCalledExactlyOnceWith("DD2380", false);
      expect(markTaken).not.toHaveBeenCalled();
      expect(removeCourse).not.toHaveBeenCalled();
      // And the course the reader kept is still marked taken.
      expect(
        within(cardFor("DD2421")).getByTitle(/you marked it as taken/),
      ).toBeInTheDocument();
    });

    it("never warns that unsaving takes anything else with it", async () => {
      saved("DD2380");
      takenCourses.mockReturnValue([{ courseCode: "DD2380" }]);
      const { container } = render(<Saved />);

      expect(container.textContent).not.toMatch(/will also|also remove/i);

      // Including inside the confirmation, which is the one place on this page
      // that could plausibly overclaim what an unsave reaches.
      await userEvent.click(removeButtonFor("DD2380"));
      expect(document.body.textContent).not.toMatch(/will also|also remove/i);
      expect(document.body.textContent).not.toMatch(/delete your review/i);
    });
  });

  /**
   * The page a signed-out reader gets.
   *
   * `Saved.dc.html` draws this as a working page rather than a locked one: the
   * list is the browser's and the hand-off into an account is
   * offered afterwards (119-124). Until this, `/saved` redirected a guest to
   * `/auth` from two places at once and none of it was reachable.
   */
  describe("a guest", () => {
    it("sees the courses saved in this browser", () => {
      guest("DD2380", "DD2421");
      render(<Saved />);

      expect(cardFor("DD2380")).toBeInTheDocument();
      expect(cardFor("DD2421")).toBeInTheDocument();
    });

    it("is not sent to the sign-in page", () => {
      guest("DD2380");
      render(<Saved />);

      expect(replace).not.toHaveBeenCalledWith("/auth");
      expect(push).not.toHaveBeenCalledWith("/auth");
    });

    it("gets the same empty state as a member, not a locked page", () => {
      guest();
      render(<Saved />);

      expect(screen.getByText("No saved courses yet")).toBeVisible();
    });

    it("unsaves into the browser rather than through the account", async () => {
      guest("DD2380");
      render(<Saved />);

      await userEvent.click(removeButtonFor("DD2380"));
      await userEvent.click(
        screen.getByRole("button", { name: "Remove course" }),
      );

      expect(readGuestSaves()).toEqual([]);
      expect(setSaved).not.toHaveBeenCalled();
    });

    // There is no account to move the list into yet, so the offer would be
    // asking them to press a button that cannot do anything.
    it("is not offered the hand-off into an account", () => {
      guest("DD2380");
      render(<Saved />);

      expect(
        screen.queryByRole("button", { name: "Add to my account" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("the hand-off from browser to account", () => {
    it("offers the browser list once there is an account to put it in", () => {
      saved();
      writeGuestSaves(["DD2380", "DD2421"]);
      render(<Saved />);

      expect(
        screen.getByText(
          "2 courses saved in this browser are ready to add to your account.",
        ),
      ).toBeVisible();
    });

    it("says nothing when the browser is holding nothing", () => {
      saved("DD2380");
      render(<Saved />);

      expect(
        screen.queryByRole("button", { name: "Add to my account" }),
      ).not.toBeInTheDocument();
    });

    it("writes each course to the account and then clears the browser", async () => {
      saved();
      writeGuestSaves(["DD2380", "DD2421"]);
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Add to my account" }),
      );

      expect(setSaved).toHaveBeenCalledWith("DD2380", true);
      expect(setSaved).toHaveBeenCalledWith("DD2421", true);
      expect(readGuestSaves()).toEqual([]);
      expect(
        await screen.findByText("2 saved courses added to your account"),
      ).toBeVisible();
    });

    // Nothing new reaches the account, and that is not a failure to report as
    // one. The write still goes out — `saved.save` is idempotent, and the
    // account's own answer is the only thing that may retire a browser copy.
    it("adds nothing when the account already holds them all", async () => {
      saved("DD2380");
      writeGuestSaves(["DD2380"]);
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Add to my account" }),
      );

      expect(setSaved).toHaveBeenCalledExactlyOnceWith("DD2380", true);
      expect(readGuestSaves()).toEqual([]);
      expect(
        await screen.findByText("Your saved courses are already up to date"),
      ).toBeVisible();
    });

    /**
     * Found by review on #194. The import holds a snapshot across awaited
     * account writes, and `localStorage` is shared by every tab on the origin
     * — so a save made in a second tab while the first is importing is in
     * storage and is not in the snapshot. Retiring the whole list deleted it
     * without any account ever having received it, which is the one way this
     * feature can lose a course outright.
     */
    it("keeps a course saved in another tab while the import runs", async () => {
      saved();
      writeGuestSaves(["DD2380"]);
      // The second tab writes while the first is waiting on its account write.
      setSaved.mockImplementationOnce(async () => {
        setGuestSave("DD1337", true);
      });
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Add to my account" }),
      );

      // DD2380 went to the account and left the browser; DD1337 never did, so
      // it is still here and still offered.
      expect(setSaved).toHaveBeenCalledExactlyOnceWith("DD2380", true);
      expect(readGuestSaves()).toEqual(["DD1337"]);
    });

    /**
     * The same finding a turn further in. The second tab can unsave and re-save
     * the *same* course while the first is awaiting its account write, and the
     * course code alone cannot tell that replacement apart from the save this
     * run imported — so retirement deleted it, and a course the reader had just
     * saved vanished on the next repaint. Each snapshotted save carries the
     * marker it was stored under, and a key whose marker has moved is kept.
     */
    it("keeps a course another tab re-saved while the import runs", async () => {
      saved();
      writeGuestSaves(["DD2380"]);
      setSaved.mockImplementationOnce(async () => {
        setGuestSave("DD2380", false);
        setGuestSave("DD2380", true);
      });
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Add to my account" }),
      );

      // The account holds the save this run imported; the browser holds the
      // newer one, which no account has been told about.
      expect(setSaved).toHaveBeenCalledExactlyOnceWith("DD2380", true);
      expect(readGuestSaves()).toEqual(["DD2380"]);
    });

    // A run that fails half way has still imported the half that answered.
    // Leaving those in the browser makes the retry rewrite them.
    it("retires what landed before a failure, and keeps what did not", async () => {
      saved();
      writeGuestSaves(["DD2380", "DD2421"]);
      setSaved
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error("offline"));
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Add to my account" }),
      );

      expect(readGuestSaves()).toEqual(["DD2421"]);
      expect(
        await screen.findByRole("button", { name: "Try again" }),
      ).toBeVisible();
    });

    /**
     * Found by review on #194, and the premise `retireGuestSaves` leans on when
     * it accepts that its marker compare is two operations rather than one:
     * nothing leaves the browser that the account is not already holding.
     *
     * The run used to establish that from `user.me`, which is the wrong source
     * — `useSetCourseSaved` writes a code into that cache before the account
     * has answered and takes it back out if the write is rejected. So a course
     * the cache listed was retired from the browser with no write of this run's
     * own behind it, and a rollback moments later left it saved in neither
     * place: the one way this feature can still lose a course outright.
     *
     * Every snapshotted code now gets its own write, and only a resolved one
     * retires anything. This test is that invariant: the cache says the account
     * has DD2380, the write for it fails, and the browser keeps its copy.
     */
    it("keeps a course the account cache lists but the write does not land", async () => {
      saved("DD2380");
      writeGuestSaves(["DD2380", "DD2421"]);
      setSaved.mockRejectedValueOnce(new Error("offline"));
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Add to my account" }),
      );

      // The run stops at the first rejection, so DD2421 is never attempted and
      // neither course is retired on a promise nobody kept.
      expect(setSaved).toHaveBeenCalledExactlyOnceWith("DD2380", true);
      expect(readGuestSaves()).toEqual(["DD2380", "DD2421"]);
      expect(
        await screen.findByRole("button", { name: "Try again" }),
      ).toBeVisible();
    });

    /**
     * The same premise on the path that succeeds. `retireGuestSaves` may only
     * ever be handed codes with a resolved account write behind them, so a
     * course the cache already lists is written anyway rather than retired on
     * the cache's word.
     */
    it("writes even the courses the account cache already lists", async () => {
      saved("DD2380");
      writeGuestSaves(["DD2380", "DD2421"]);
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Add to my account" }),
      );

      expect(setSaved).toHaveBeenCalledWith("DD2380", true);
      expect(setSaved).toHaveBeenCalledWith("DD2421", true);
      expect(readGuestSaves()).toEqual([]);
      // One course was new to the account; the cache's copy of DD2380 is what
      // the count reports against, and reporting is all it decides.
      expect(
        await screen.findByText("1 saved course added to your account"),
      ).toBeVisible();
    });

    // Retiring before the writes land is what would lose the list outright.
    it("keeps the browser list when a write fails, and offers a retry", async () => {
      saved();
      writeGuestSaves(["DD2380"]);
      setSaved.mockRejectedValueOnce(new Error("offline"));
      render(<Saved />);

      await userEvent.click(
        screen.getByRole("button", { name: "Add to my account" }),
      );

      expect(readGuestSaves()).toEqual(["DD2380"]);
      expect(
        await screen.findByRole("button", { name: "Try again" }),
      ).toBeVisible();
    });
  });

  /**
   * The band this page spends where Explore spends its search block.
   *
   * Explore spends `--cc-search-block-h` between its header and the row the
   * workspace pane sits in. The tab strip lives in that row on both pages, so
   * without something of the same height here the two strips started 74px apart
   * — 118px before Explore's block came down to one row. #205 held the height
   * blank; #208 fills it with the reader's collections. Both sides read the one
   * token, so neither can be edited to a literal without the other noticing.
   *
   * jsdom lays nothing out, so this reads the declaration rather than the
   * pixels, as `workspace-pane-host.spec.tsx` does for its own `@3xl` gate. The
   * pixels were measured in a browser: on a 1920px viewport both pages put
   * their workspace pane at the same y, with the band 74px tall (229 and
   * 155→229 before the rebrand's 40px title, about 12px lower now).
   */
  describe("the band above the row", () => {
    function row() {
      return screen.getByTestId("saved-results").parentElement;
    }

    function band() {
      return screen.getByTestId("collections-band");
    }

    it("spends what Explore spends on its search block", () => {
      saved("DD2380");
      render(<Saved />);

      expect(band()).toHaveClass("@3xl:h-[var(--cc-search-block-h)]");
    });

    /**
     * The reservation #205 put on the row is gone, because the band above it is
     * the reservation now. Left in place it would be spent twice and the strips
     * would part company by 74px the other way.
     */
    it("no longer reserves the height on the row as well", () => {
      saved("DD2380");
      render(<Saved />);

      expect(row()).not.toHaveClass("@3xl:pt-[var(--cc-search-block-h)]");
      expect(row()).not.toHaveClass("pt-[var(--cc-search-block-h)]");
    });

    /**
     * Permanent, not conditional on tabs being open: a page that jumped down
     * 74px when the reader opened their first tab would be worse than a page
     * that never moves, and it would shift the chips under a reader mid-scroll.
     */
    it("holds its height whether or not anything is open", async () => {
      saved("DD2380");
      render(<Saved />);
      expect(band()).toHaveClass("@3xl:h-[var(--cc-search-block-h)]");

      await userEvent.click(
        within(cardFor("DD2380")).getByRole("button", {
          name: /Artificial Intelligence/,
        }),
      );

      expect(screen.getByTestId("workspace-pane-host")).toBeInTheDocument();
      expect(band()).toHaveClass("@3xl:h-[var(--cc-search-block-h)]");
    });

    /**
     * The fixed height is `@3xl`, which is `WorkspacePaneHost`'s own condition.
     * Below it the workspace is a sheet, there is no side-by-side column and no
     * tab strip to line up with, so the band takes its natural height there.
     *
     * The **band itself** is not gated, which is the change from #205's blank
     * reservation: it carries the create button and the chips now, and those
     * have to be reachable on a phone.
     */
    it("takes its natural height where there is no tab strip to line up with", () => {
      saved("DD2380");
      render(<Saved />);

      expect(band()).not.toHaveClass("h-[var(--cc-search-block-h)]");
      expect(band()).toBeInTheDocument();
    });

    /**
     * The same query Explore spends its block on — unqualified, so it resolves
     * against `PageColumn` rather than against the shell's named container. The
     * rail's `@3xl/shell` is a whole rail width of viewport away from this one,
     * and a band sized on that threshold would part company with Explore
     * between roughly 1004 and 1024px. See `explore.tsx` for the measurements.
     */
    it("sizes on the pane's threshold, not the rail's", () => {
      saved("DD2380");
      render(<Saved />);

      expect(band()).not.toHaveClass("@3xl/shell:h-[var(--cc-search-block-h)]");
    });

    /**
     * Explore's band carries `@3xl:mr-[236px]` and this one must not. The
     * margin moves a *centred* bar onto the viewport's centre line by
     * cancelling the rail's width; this band is left-aligned, so the same
     * margin would centre nothing and only cut 236px off its right-hand end,
     * when the two bands are meant to occupy the same box. Measured: the row
     * runs 490→1666 on a 1920px viewport, and so does this.
     */
    it("does not take Explore's rail correction", () => {
      saved("DD2380");
      render(<Saved />);

      expect(band()).not.toHaveClass("@3xl:mr-[236px]");
    });

    /**
     * The band's height is what levels the two pages, so nothing inside it may
     * be allowed to change that height. A wrapping chip row would do exactly
     * that once the reader has enough collections — the defect this whole
     * change exists to fix, re-triggered by user data instead of by page.
     */
    it("scrolls its chips sideways rather than wrapping them", () => {
      saved("DD2380");
      collections.mockReturnValue([
        collection("Spring picks", "DD2380"),
        collection("Autumn", "DD2380"),
      ]);
      render(<Saved />);

      const scroller = screen.getByTestId("collections-scroller");
      expect(scroller).toHaveClass("flex-nowrap");
      expect(scroller).toHaveClass("overflow-x-auto");
      expect(scroller).not.toHaveClass("flex-wrap");
    });

    /**
     * The 3-second confirmation must never resize the band — it would shift
     * both pages' tab strips for its lifetime. It goes above the list, in the
     * column that scrolls.
     */
    it("keeps the confirmation note out of the band", async () => {
      saved("DD2380");
      collections.mockReturnValue([collection("Spring picks", "DD2380")]);
      // The note is what says the deletion happened, so the write has to land.
      deleteCollection.mockResolvedValue({ id: "col-Spring picks" });
      render(<Saved />);

      await userEvent.click(
        within(band()).getByRole("button", {
          name: "More actions for Spring picks",
        }),
      );
      await userEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      await userEvent.click(
        screen.getByRole("button", { name: "Delete collection" }),
      );

      const note = await screen.findAllByText(
        'Collection "Spring picks" deleted',
      );
      for (const element of note) {
        expect(band().contains(element)).toBe(false);
      }
    });
  });

  /**
   * A visitor's band has to be the same height as a member's, or the two pages'
   * strips sit level for one and 46px out for the other — on a page Explore
   * does not mirror, so nothing would correct it. The card this replaces was
   * three rows and about 120px.
   */
  describe("the band a visitor sees", () => {
    it("is one line, and still offers both ways in", () => {
      useMe.mockReturnValue({ user: null, isLoading: false });
      render(<Saved />);

      const band = screen.getByTestId("collections-band");
      expect(
        within(band).getByText("Organize your saved courses into collections"),
      ).toBeVisible();
      expect(
        within(band).getByRole("button", { name: "Sign up" }),
      ).toBeVisible();
      expect(
        within(band).getByRole("button", { name: "Log in" }),
      ).toBeVisible();
      // The sync promise is dropped knowingly: one line has no room for it.
      expect(screen.queryByText(/sync across devices/)).toBeNull();
    });
  });
});
