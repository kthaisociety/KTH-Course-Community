import type { ReactNode } from "react";

type Props = {
  /**
   * A plain string gets the brand's two-tone treatment — see `AccentTitle`. A
   * node is drawn as given, for the page whose title is a person's name.
   */
  title: ReactNode;
  /** Omitted entirely when there is nothing to say — the artboard renders no empty line. */
  subtitle?: ReactNode;
  /**
   * Drawn to the left of the title block, vertically centred against it.
   *
   * Only `/profile` passes one, and passes an avatar: the page's subject is the
   * reader themselves, so their picture belongs beside their name rather than
   * in a second block underneath. The slot takes a finished node so this
   * component stays domain-neutral — it is shared by six routes and must not
   * learn what a user is.
   */
  leading?: ReactNode;
};

/**
 * A page title in the brand's two tones: the first word in ink, the rest in
 * `--cc-brand`. "Taken courses", "My Page", "Study plan".
 *
 * `docs/design_ref/2026-12-08/rebrand/c.css` draws it as `.pg-title` with an
 * `.acc` span. The split is on the first space so a caller passes the title it
 * already has, and a one-word title ("Collections") stays one colour rather
 * than turning entirely blue. A screen reader hears one string either way: the
 * accent is a `span` inside the heading, not a second element.
 */
export function AccentTitle({ children }: { children: string }) {
  const space = children.indexOf(" ");
  if (space === -1) return children;
  return (
    <>
      {children.slice(0, space)}{" "}
      <span className="text-cc-brand">{children.slice(space + 1)}</span>
    </>
  );
}

/**
 * The one page-title block every wide-shell page uses — same padding, size and
 * spacing everywhere, so no page hand-writes its own header markup.
 *
 * The block is `docs/design_ref/2026-12-08/Course Community - Page Header.dc.html`,
 * which is the whole of that artboard; the title's face is the rebrand's —
 * Times New Roman at 40px, `.pg-title` in
 * `docs/design_ref/2026-12-08/rebrand/c.css`.
 */
export function PageHeader({ title, subtitle, leading }: Props) {
  return (
    // The named shell container is deliberately used here instead of this
    // component's nearest PageColumn container. It is the same breakpoint the
    // rail and top-bar heading use, so nested page containers cannot create a
    // tablet interval with zero (or two) route headings.
    <div className="hidden px-7 pt-[26px] @3xl/shell:block">
      {/*
        A flex row even with no `leading`, which is why the title block carries
        `flex-1`: a lone flex child that fills its line lays out exactly as the
        block element this used to be, so the five pages that pass no slot keep
        the header they had. `gap` only applies between items, so it costs them
        nothing either.
      */}
      <div className="flex items-center gap-3.5">
        {leading}
        <div className="min-w-0 flex-1">
          <h1 className="m-0 font-normal font-serif text-[40px] leading-[1.05] tracking-[-0.02em]">
            {typeof title === "string" ? (
              <AccentTitle>{title}</AccentTitle>
            ) : (
              title
            )}
          </h1>
          {subtitle ? (
            <div className="mt-1.5 text-[13.5px] text-cc-muted leading-[1.5]">
              {subtitle}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
