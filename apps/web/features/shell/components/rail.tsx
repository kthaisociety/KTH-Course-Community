"use client";

import {
  Bookmark,
  BookOpen,
  CalendarRange,
  CircleCheck,
  LogOut,
  Search,
  UserRound,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AuthReason } from "@/features/auth";
import { UserAvatar, useLogout, useMe, useSessionData } from "@/features/auth";
import { BrandLogo } from "@/features/shell/components/brand-logo";
import { displayNameOf } from "@/lib/identity";
import { cn } from "@/lib/utils";

/**
 * The rail: the column every page renders beside.
 *
 * `--cc-rail` changes ground between the themes — white in light, a field of
 * Brand Blue in dark (`.rail` in `docs/design_ref/2026-12-08/rebrand/c.css`) —
 * so nothing on it is painted with a fixed colour. Text, dividers, the outer
 * edge, the current item and the "Sign up" button each read a `--cc-rail-*`
 * token, and those flip with the ground. The avatar's initials take the
 * current item's pair, as `.av` does, so they read on both.
 *
 * The drawer renders this same component rather than a second one, so it keeps
 * the rail's metrics. The Mobile Preview draws slightly different ones — 56px of
 * top padding, a 28px mark — but that padding is the iOS device frame's status
 * bar, not a web value, and one rail is what keeps the two in step.
 */

type NavItem = {
  href: string;
  label: string;
  icon: typeof Search;
  strokeWidth: number;
};

/**
 * The artboard's four items, in the artboard's order. "Taken courses" is
 * **fourth**, after "My Page": `Course Community - Explore.dc.html` and
 * `Course Community - Taken Courses.dc.html` both order the group Explore,
 * Saved courses, My Page, Taken courses.
 *
 * "Collections" is deliberately *not* here. The artboard's rail has no such
 * link: `Saved.dc.html` reaches Collections by importing that artboard as a
 * section of itself, and Saved does the same, so the design's own way in
 * exists. `/collections` stays as the route a `?collection=` permalink resolves
 * to; nothing needs a second door.
 *
 * Exported because the landing header links from it too (#252): it reads this
 * list rather than keeping its own, so the two cannot drift apart.
 */
export const NAV: readonly NavItem[] = [
  { href: "/search", label: "Explore", icon: Search, strokeWidth: 2.4 },
  {
    href: "/saved",
    label: "Saved courses",
    icon: Bookmark,
    strokeWidth: 2,
  },
  { href: "/profile", label: "My Page", icon: UserRound, strokeWidth: 2 },
  {
    href: "/taken",
    label: "Taken courses",
    icon: CircleCheck,
    strokeWidth: 1.8,
  },
  // Drawn in `docs/design_ref/2026-12-08/rebrand/C-App.dc.html` only: the
  // carried-over artboards predate the study plan.
  { href: "/plan", label: "Study plan", icon: CalendarRange, strokeWidth: 2 },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The shape of every item in the rail's two link groups. */
const LINK =
  "flex items-center gap-2.5 rounded-[4px] px-2.5 py-[9px] no-underline hover:bg-cc-rail-active";

type Props = {
  /** Ask the shell to open the sign-in dialog. */
  onRequestAuth: (reason: AuthReason) => void;
  /** Set when the rail is the mobile drawer: closes it after a tap. */
  onDismiss?: () => void;
};

export function Rail({ onRequestAuth, onDismiss }: Props) {
  const pathname = usePathname() ?? "";
  const { user, isPending } = useSessionData();
  const { user: me } = useMe();
  const logout = useLogout();

  const savedCount = me?.savedCourseCodes.length ?? 0;
  const name = displayNameOf(user?.name ?? "", user?.email ?? "");

  return (
    // `data-cc-sidebar` is the hook `globals.css` scopes the on-rail focus ring
    // to. It is here rather than a class because it marks what this surface *is*
    // — the region that turns Brand Blue in dark — and the page's own focus
    // pair is invisible against it there.
    <div
      data-cc-sidebar
      className="flex h-full w-full flex-col gap-1.5 border-cc-rail-border border-r bg-cc-rail px-2.5 py-3.5 text-cc-rail-fg"
    >
      <div className="flex items-center justify-between gap-2 pr-1">
        <Link
          href="/"
          onClick={onDismiss}
          className="flex items-center gap-2.5 px-2 pt-1.5 pb-3.5 text-cc-rail-fg no-underline"
        >
          <BrandLogo ground="rail" />
        </Link>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close menu"
            className="flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-cc-rail-fg hover:bg-cc-rail-active"
          >
            <X size={15} strokeWidth={2} aria-hidden />
          </button>
        ) : null}
      </div>

      <nav aria-label="Main" className="mt-3.5 flex flex-col gap-0.5">
        {NAV.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onDismiss}
              aria-current={active ? "page" : undefined}
              className={cn(
                LINK,
                active
                  ? "bg-cc-rail-active font-bold text-cc-rail-active-fg"
                  : "font-normal text-cc-rail-fg",
              )}
            >
              <item.icon
                size={16}
                strokeWidth={item.strokeWidth}
                className="shrink-0"
                aria-hidden
              />
              <span className="flex-1">{item.label}</span>
              {item.href === "/saved" && savedCount > 0 ? (
                <span
                  className={cn(
                    "rounded-[9px] px-[7px] py-px font-medium font-mono text-[11px]",
                    !active && "bg-cc-rail-active",
                  )}
                >
                  {savedCount}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto flex flex-col gap-0.5">
        <Link
          href="/about"
          onClick={onDismiss}
          className={cn(LINK, "text-cc-rail-muted hover:text-cc-rail-fg")}
        >
          <BookOpen
            size={16}
            strokeWidth={2}
            className="shrink-0"
            aria-hidden
          />
          About &amp; contact
        </Link>

        {/* Until the session has resolved we know neither state, and telling a
            member they are browsing as a guest for one frame is worse than a
            beat of nothing where the block will be. */}
        {isPending ? null : user ? (
          <div className="mt-2 flex items-center gap-2.5 border-cc-rail-rule border-t p-2.5">
            <UserAvatar
              user={user}
              className="size-[34px]"
              fallbackClassName="bg-cc-rail-active font-bold text-[13px] text-cc-rail-active-fg"
            />
            <span className="min-w-0 flex-1 truncate font-medium text-[13px]">
              {name}
            </span>
            <button
              type="button"
              title="Sign out"
              aria-label="Sign out"
              onClick={() => {
                onDismiss?.();
                void logout();
              }}
              className="flex size-[28px] shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-cc-rail-muted hover:bg-cc-rail-active hover:text-cc-rail-fg"
            >
              <LogOut size={15} strokeWidth={1.9} aria-hidden />
            </button>
          </div>
        ) : (
          <div className="mt-2 border-cc-rail-rule border-t pt-3">
            {/* Reader-facing copy follows the artboard, so "guest" is right here
                even though CONTEXT.md bans it as an identifier. */}
            <p className="m-0 text-[11.5px] text-cc-rail-muted leading-[1.45]">
              Browsing as a guest. Saving courses and posting reviews need an
              account.
            </p>
            <button
              type="button"
              onClick={() => {
                onDismiss?.();
                onRequestAuth("sign-up");
              }}
              className="mt-2.5 flex h-[34px] w-full cursor-pointer items-center justify-center rounded-[4px] bg-cc-rail-btn font-semibold text-[13px] text-cc-rail-btn-fg hover:opacity-90"
            >
              Sign up
            </button>
            <button
              type="button"
              onClick={() => {
                onDismiss?.();
                onRequestAuth("log-in");
              }}
              className="mt-1.5 flex h-[34px] w-full cursor-pointer items-center justify-center rounded-[4px] border border-cc-rail-rule font-medium text-[13px] text-cc-rail-fg"
            >
              Log in
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
