import { ArrowUpRight } from "lucide-react";
import { motion, type Variants } from "motion/react";
import { useEffect, useRef } from "react";

/**
 * Where the landing says what happens to a student's grades (#279).
 *
 * A visitor deciding whether to hand over a Ladok transcript had one sentence
 * to go on, and only once they were on Taken courses with the file in hand.
 * This is the same promise, readable before anybody signs up.
 *
 * It is drawn from the "Landing with 'Your data'" sketches on the issue, which
 * are not yet exported to `docs/design_ref/`. Keep it this small: a longer draft
 * with upload steps and a visibility table was rejected as too much.
 *
 * Each line is a claim about the code, checked against it when written. The
 * issue's first wording overpromised in two places, and these lines are the
 * narrower claims the code actually backs:
 *
 * 1. "Never save the file", not "never saved": the PDF is parsed in memory and
 *    dropped, but what is read from it is not. A guest's proposal (grades too,
 *    with the switch on) waits in this browser's `localStorage` for sign-in
 *    (`features/taken/lib/guest-proposal.ts`), and an unexpected parse failure
 *    is rethrown and logged by Next with whatever its message carries.
 * 2. "Other students can't see them", not "only you": every read of grades is
 *    scoped to the session user (`server/taken/router.ts`), and other users
 *    only ever see a count (`countByCourseCodes`). The guest copy above sits on
 *    this browser, behind a one-time handoff token.
 * 3. "Delete grades" on My Page clears the column; deleting the account
 *    cascades to the rows (`server/db/schema.ts`).
 *
 * Change one of those and this copy is wrong.
 */

/** Taken courses links here, beside the switch that decides what is kept. */
const YOUR_DATA_ID = "your-data";
export const YOUR_DATA_HREF = `/#${YOUR_DATA_ID}`;

const LINES = [
  "We read your PDF once and never save the file.",
  "Saving grades is optional. Other students can't see them.",
  "Delete your grades or your account at any time.",
] as const;

/**
 * The route a transcript is read by: where line one can be checked. A spec
 * fails if the file moves, so the promise never ends on a 404.
 */
export const TRANSCRIPT_ROUTE_PATH =
  "apps/web/app/api/user/transcript/route.ts";
const TRANSCRIPT_ROUTE_URL = `https://github.com/kthaisociety/KTH-Course-Community/blob/main/${TRANSCRIPT_ROUTE_PATH}`;

export function YourData({ variants }: { variants: Variants }) {
  const ref = useRef<HTMLElement>(null);

  // Arriving on `/#your-data` has to be done by hand. On a wide frame the page
  // scrolls inside the landing's own `h-dvh` root rather than the window, and
  // neither the browser's fragment scroll nor Next's reaches it: the reader
  // would land on the hero with the section they asked for out of sight.
  // `scrollIntoView` scrolls whichever ancestor actually scrolls.
  useEffect(() => {
    const reveal = () => {
      if (window.location.hash === `#${YOUR_DATA_ID}`) {
        ref.current?.scrollIntoView({ block: "start" });
        // And the focus with it, so the next Tab reaches the code link rather
        // than starting again from the header.
        ref.current?.focus({ preventScroll: true });
      }
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);

  return (
    <motion.section
      ref={ref}
      id={YOUR_DATA_ID}
      // Focusable from script only, for the arrival above.
      tabIndex={-1}
      variants={variants}
      aria-labelledby={`${YOUR_DATA_ID}-title`}
      // `scroll-mt` so a reader arriving from Taken courses' link lands with
      // the label in view rather than flush against the top edge.
      className="scroll-mt-6 border-cc-rule outline-none border-t px-4 py-10 @lg:px-7 @lg:py-[46px] lg:shrink-0"
    >
      <div className="mx-auto flex max-w-[960px] flex-col gap-6 @3xl:grid @3xl:grid-cols-2 @3xl:gap-x-[60px]">
        <div>
          <p className="m-0 font-medium font-mono text-[11px] text-cc-dim uppercase">
            Your data
          </p>
          <h2
            id={`${YOUR_DATA_ID}-title`}
            className="mt-[9px] mb-0 font-normal font-serif text-[28px] leading-[1.15] tracking-[-0.02em] @lg:text-[30px]"
          >
            Your grades <span className="text-cc-brand">stay yours</span>
          </h2>
        </div>

        <div>
          <ul className="m-0 list-none border-cc-rule border-t p-0">
            {LINES.map((line) => (
              <li
                key={line}
                className="text-pretty border-cc-rule border-b py-[14px] text-[14.5px] text-cc-ink leading-[1.45]"
              >
                {line}
              </li>
            ))}
          </ul>
          <a
            href={TRANSCRIPT_ROUTE_URL}
            target="_blank"
            rel="noreferrer"
            // `relative` holds the `sr-only` note below inside the link. Left
            // to the initial containing block, its static position sits below
            // the desktop scroller's fold and the document grows a second
            // scrollbar for one invisible pixel.
            className="relative mt-[9px] inline-flex min-h-6 items-center py-1 gap-1 text-[13px] text-cc-brand underline underline-offset-2 hover:no-underline"
          >
            See how it works in the code
            <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </div>
    </motion.section>
  );
}
