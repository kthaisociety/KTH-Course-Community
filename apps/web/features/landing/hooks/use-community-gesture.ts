import { type RefObject, useEffect, useRef } from "react";

/** How far the wheel has to be pulled up, at the top, to open the view, in px. */
const ENTER_PULL = 120;
/** How far it has to be pushed down to close it again, in px. */
const LEAVE_PUSH = 60;
/** A pause this long between wheel events starts a new gesture, in ms. */
const GESTURE_GAP_MS = 250;

/**
 * Scrolling up at the top of the landing page opens the **community view**, and
 * scrolling down closes it.
 *
 * The page has nothing above its first line, so pulling up there is a gesture
 * that otherwise does nothing — and the community is drawn as running off the
 * top of the hero, so "up" is where a reader would go looking for the rest.
 *
 * **It is an extra, never the way in.** Nothing on the page says a wheel does
 * this, so the view always has a visible control as well. It is also for a
 * mouse or trackpad only: on a touch screen the same gesture is the browser's
 * pull-to-refresh, and that is not ours to take.
 *
 * Two guards keep it from firing by accident:
 *
 * - The gesture has to **start** at the top. A reader flicking back up the page
 *   arrives there with momentum still coming, and that momentum must not be
 *   read as asking for anything.
 * - It has to be a deliberate pull, `ENTER_PULL` within one gesture, rather
 *   than a single notch of a wheel.
 */
export function useCommunityGesture(args: {
  /** The element that scrolls on a wide frame; the window scrolls otherwise. */
  scroller: RefObject<HTMLElement | null>;
  /** The community view is showing. */
  active: boolean;
  /** Something else owns the page: a dialog, a menu, a departure. */
  disabled: boolean;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const { scroller, active, disabled } = args;
  // The latest callbacks, so the listener is not torn down on every render.
  const handlers = useRef(args);
  handlers.current = args;
  /** When the last wheel event arrived, for the scroll lock below. */
  const lastWheelAt = useRef(Number.NEGATIVE_INFINITY);

  /** What the lock below holds, and the inline value it gives back. */
  const locked = useRef<{ el: HTMLElement; was: string } | null>(null);
  const unlock = useRef(() => {
    if (!locked.current) return;
    locked.current.el.style.overflowY = locked.current.was;
    locked.current = null;
  }).current;

  // Leaving the landing with the view still up must not take the lock along.
  // Below `lg` it is on the document, which outlives this page: a reader who
  // followed a header link and came back would find a landing that cannot
  // scroll. The effect below deliberately has no cleanup while the view is
  // up, so the lock survives into the closing gesture; this one is for
  // unmount alone.
  useEffect(() => unlock, [unlock]);

  // The page under the view holds still while it is up, and through the end
  // of the wheel gesture that closes it.
  //
  // Since "Your data" (#279) there is page below the hero at every width.
  // Without this, the push that leaves the view would carry straight on into
  // it: one flick both brought the copy back and scrolled it away. The
  // listener stays passive (a blocking wheel listener on the window would cost
  // every scroll on the page its smoothness), so the lock is on whatever
  // scrolls instead — the landing's own root on a wide frame, the document
  // below `lg` — and it is lifted once the wheel has been quiet for one
  // gesture gap. Leaving by the button or Esc finds the wheel long quiet and
  // unlocks at once.
  useEffect(() => {
    // A wheel is the only way to carry a push past the view, and the wheel
    // gesture is mouse-and-trackpad only (below): a touch reader keeps a page
    // that scrolls.
    if (!finePointer()) return;
    if (active) {
      if (locked.current) return;
      const el = scrollingElement(scroller.current);
      locked.current = { el, was: el.style.overflowY };
      el.style.overflowY = "hidden";
      return;
    }
    if (!locked.current) return;
    let timer = 0;
    const release = () => {
      const quiet = performance.now() - lastWheelAt.current;
      if (quiet >= GESTURE_GAP_MS) {
        unlock();
        return;
      }
      timer = window.setTimeout(release, GESTURE_GAP_MS - quiet);
    };
    release();
    return () => {
      window.clearTimeout(timer);
      unlock();
    };
  }, [scroller, active, unlock]);

  useEffect(() => {
    if (disabled) return;
    if (!finePointer()) return;

    let travelled = 0;
    let lastAt = Number.NEGATIVE_INFINITY;
    let startedAtTop = false;

    const onWheel = (event: WheelEvent) => {
      lastWheelAt.current = performance.now();
      const atTop =
        (scroller.current?.scrollTop ?? 0) <= 0 && window.scrollY <= 0;
      if (event.timeStamp - lastAt > GESTURE_GAP_MS) {
        travelled = 0;
        startedAtTop = atTop;
      }
      lastAt = event.timeStamp;

      if (active) {
        if (event.deltaY <= 0) {
          travelled = 0;
          return;
        }
        travelled += event.deltaY;
        if (travelled >= LEAVE_PUSH) {
          travelled = 0;
          handlers.current.onLeave();
        }
        return;
      }

      if (!startedAtTop || !atTop || event.deltaY >= 0) {
        travelled = 0;
        return;
      }
      travelled -= event.deltaY;
      if (travelled >= ENTER_PULL) {
        travelled = 0;
        handlers.current.onEnter();
      }
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    return () => window.removeEventListener("wheel", onWheel);
  }, [scroller, active, disabled]);
}

/** A mouse or trackpad, which is what the wheel gesture is for. */
function finePointer(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches
  );
}

/**
 * The element that actually scrolls the landing: its own root where that is
 * a scroll container (a wide frame), the document otherwise.
 */
function scrollingElement(root: HTMLElement | null): HTMLElement {
  if (root) {
    const overflow = window.getComputedStyle(root).overflowY;
    if (overflow === "auto" || overflow === "scroll") return root;
  }
  return document.documentElement;
}
