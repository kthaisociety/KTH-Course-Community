import { cn } from "@/lib/utils";

type Props = {
  /**
   * What the logo sits on. The rail and the page share the white ground in
   * light but part in dark, where the rail is a field of Brand Blue — so the
   * "Course" half and the hairline take the rail's tokens there and the page's
   * here (`--railMark` / `--logoMark` in `rebrand/c.css`).
   */
  ground: "rail" | "page";
};

/**
 * The logo: the society symbol, a hairline, then "Course" in Times over
 * "Community" in Arial Bold — `.logo` in
 * `docs/design_ref/2026-12-08/rebrand/c.css`.
 *
 * The symbol is two images swapped by the `dark:` variant rather than chosen in
 * React, for the reason `ThemeToggle` gives: the theme is unknowable on the
 * server, and the stylesheet already knows it before first paint. Only one is
 * ever displayed, so only one is ever announced.
 *
 * The symbol is named on the rail and silent on the page, which is what each
 * surface did before they shared this component: the rail's home link reads
 * "KTH AI Society Course Community", the landing header's "Course Community"
 * beside a mark that is decoration there.
 */
export function BrandLogo({ ground }: Props) {
  const alt = ground === "rail" ? "KTH AI Society" : "";
  return (
    <>
      {/* biome-ignore lint/performance/noImgElement: a fixed 32px mark; next/image adds a loader for nothing. */}
      <img
        src="/ais-symbol-blue.png"
        alt={alt}
        data-testid="brand-mark-light"
        className="size-[32px] shrink-0 object-contain dark:hidden"
      />
      {/* biome-ignore lint/performance/noImgElement: a fixed 32px mark; next/image adds a loader for nothing. */}
      <img
        src="/ais-symbol-white.png"
        alt={alt}
        data-testid="brand-mark-dark"
        className="hidden size-[32px] shrink-0 object-contain dark:block"
      />
      <span
        aria-hidden
        className={cn(
          "h-[32px] w-px shrink-0",
          ground === "rail" ? "bg-cc-rail-rule" : "bg-cc-rule3",
        )}
      />
      <span className="flex flex-col gap-px">
        <span
          className={cn(
            "font-normal font-serif text-[22px] leading-[0.9] tracking-[-0.02em]",
            ground === "rail"
              ? "text-cc-rail-active-fg"
              : "text-cc-brand dark:text-cc-ink",
          )}
        >
          Course
        </span>{" "}
        <span className="font-bold font-sans text-[15px] leading-none tracking-[-0.035em]">
          Community
        </span>
      </span>
    </>
  );
}
