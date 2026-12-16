import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GraphWindow } from "../api/queries";
import { HOVER_DWELL, SHADE_FLOOR } from "../lib/hero-emphasis";
import { NODE_RADIUS } from "../lib/neighbourhood-view";
import {
  HeroNetwork,
  SEAM_TAPER,
  STAGE_INSETS,
  seamTaperDepth,
} from "./hero-network";

/**
 * What the hero canvas repaints for, and what it refuses to run a loop for.
 *
 * This file used to argue that "a graph of stored world positions does not
 * move — so this canvas is painted on demand rather than 60 times a second".
 * **ADR 0006 reverses that.** Nodes drift, signals travel, and the loop is
 * real; what bounds it is now four gates rather than an empty scene, and those
 * gates are what these tests hold. `hero-signals.spec.ts` holds the model the
 * loop drives; this file holds the canvas around it.
 *
 * The repaint checklist below survives the reversal and still earns its keep,
 * because every gate closing lands the canvas back in exactly the old
 * situation: a paused hero, a hidden tab, a hero scrolled off screen and — for
 * as long as somebody's machine asks for it — reduced motion, where no frame is
 * ever run at all. An input without an explicit repaint leaves stale pixels
 * there indefinitely rather than for 16ms, which is what the reported theme bug
 * was. Each test names an input and asserts that changing it repaints.
 */

/**
 * A 2d context that records what was asked of it. jsdom supplies none.
 *
 * `paths` keeps the traced geometry as well as the counts, because a node's
 * *shape* is now an assertion: a diamond is four `lineTo`s and a ring is an
 * `arc` that was stroked rather than filled, and neither is visible from a call
 * count alone. Each entry is one `beginPath()` and everything traced onto it.
 */
type TracedPath = {
  arcs: { x: number; y: number; r: number }[];
  moves: { x: number; y: number }[];
  lines: { x: number; y: number }[];
  closed: boolean;
  filled: boolean;
  stroked: boolean;
  dash: number[];
  /**
   * The cap and width in force when the path was opened.
   *
   * A signal's wake is one stroked line, and so is a **backbone edge** — the
   * only thing that tells them apart from the outside is that the wake is drawn
   * round-capped and wider. Since the head's halo came off, that is also the
   * only mark a plain signal leaves at all.
   */
  cap: string;
  width: number;
  /** `globalAlpha` when the path was last filled or stroked. */
  alpha: number;
};

/**
 * One `fillRect`, and where in the frame it fell.
 *
 * The seam taper is the only thing on this canvas that fills a rectangle, and
 * what it promises is an *ordering*: lines before it, nodes after. `pathsBefore`
 * is how many paths had been opened when it ran, which is what lets a test say
 * which side of it any path landed on.
 */
type Erase = {
  x: number;
  y: number;
  w: number;
  h: number;
  operation: string;
  alpha: number;
  /** The gradient's axis and stops, or `null` if a flat colour was used. */
  gradient: {
    from: { x: number; y: number };
    to: { x: number; y: number };
    stops: { at: number; colour: string }[];
  } | null;
  pathsBefore: number;
};

function recordingContext() {
  const calls = { arc: 0, clearRect: 0 };
  const paths: TracedPath[] = [];
  /**
   * The gaps erased around nodes, kept apart from `paths`.
   *
   * Each is a filled arc under `destination-out`: it removes the ends of the
   * edges that meet a node and draws nothing. Leaving them in `paths` would
   * make every "how many things were drawn" assertion count a hole as a mark.
   */
  const gaps: (TracedPath & { pathsBefore: number })[] = [];
  const erases: Erase[] = [];
  const gradients = new WeakMap<object, NonNullable<Erase["gradient"]>>();
  let dash: number[] = [];
  const open = () => paths[paths.length - 1];
  const state = { cap: "butt", width: 1 };
  const ctx = {
    calls,
    paths,
    gaps,
    erases,
    ctx: {
      createLinearGradient: vi.fn(
        (x0: number, y0: number, x1: number, y1: number) => {
          const record: NonNullable<Erase["gradient"]> = {
            from: { x: x0, y: y0 },
            to: { x: x1, y: y1 },
            stops: [],
          };
          const gradient = {
            addColorStop: (at: number, colour: string) => {
              record.stops.push({ at, colour });
            },
          };
          gradients.set(gradient, record);
          return gradient;
        },
      ),
      fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
        const live = ctx.ctx as unknown as {
          fillStyle: unknown;
          globalAlpha: number;
          globalCompositeOperation: string;
        };
        erases.push({
          x,
          y,
          w,
          h,
          operation: live.globalCompositeOperation,
          alpha: live.globalAlpha,
          gradient:
            typeof live.fillStyle === "object" && live.fillStyle !== null
              ? (gradients.get(live.fillStyle) ?? null)
              : null,
          pathsBefore: paths.length,
        });
      }),
      globalCompositeOperation: "source-over",
      setTransform: vi.fn(),
      clearRect: vi.fn(() => {
        calls.clearRect++;
      }),
      beginPath: vi.fn(() => {
        paths.push({
          arcs: [],
          moves: [],
          lines: [],
          closed: false,
          filled: false,
          stroked: false,
          dash,
          cap: state.cap,
          width: state.width,
          alpha: 1,
        });
      }),
      moveTo: vi.fn((x: number, y: number) => open()?.moves.push({ x, y })),
      lineTo: vi.fn((x: number, y: number) => open()?.lines.push({ x, y })),
      closePath: vi.fn(() => {
        const path = open();
        if (path) path.closed = true;
      }),
      setLineDash: vi.fn((pattern: number[]) => {
        dash = pattern;
      }),
      stroke: vi.fn(() => {
        const path = open();
        if (!path) return;
        path.stroked = true;
        path.alpha = (
          ctx.ctx as unknown as { globalAlpha: number }
        ).globalAlpha;
      }),
      fill: vi.fn(() => {
        const path = open();
        if (!path) return;
        path.filled = true;
        path.alpha = (
          ctx.ctx as unknown as { globalAlpha: number }
        ).globalAlpha;
        const live = ctx.ctx as unknown as { globalCompositeOperation: string };
        if (live.globalCompositeOperation === "destination-out") {
          paths.pop();
          gaps.push({ ...path, pathsBefore: paths.length });
        }
      }),
      arc: vi.fn((x: number, y: number, r: number) => {
        calls.arc++;
        open()?.arcs.push({ x, y, r });
      }),
      measureText: vi.fn(() => ({ width: 20 })),
      fillText: vi.fn(),
      roundRect: vi.fn(),
      rect: vi.fn(),
      globalAlpha: 1,
      fillStyle: "",
      strokeStyle: "",
      set lineWidth(value: number) {
        state.width = value;
      },
      get lineWidth() {
        return state.width;
      },
      set lineCap(value: string) {
        state.cap = value;
      },
      get lineCap() {
        return state.cap;
      },
      font: "",
      textBaseline: "alphabetic",
    } as unknown as CanvasRenderingContext2D,
  };
  return ctx;
}

/** A node as the server hands it over, unconfigured on every axis by default. */
function node(over: Partial<GraphWindow["nodes"][number]> = {}) {
  return {
    id: "n",
    x: 0,
    y: 0,
    color: "default",
    style: "default",
    signalStyle: "default",
    isViewer: false,
    ...over,
  };
}

/**
 * World coordinates that land well clear of the hero copy.
 *
 * A node under the copy is faded out and skipped entirely below a clearance of
 * 0.02, so a fixture at the origin draws nothing at all: the projection puts it
 * at the middle of the frame, which is exactly where the headline is. These are
 * far enough out that the keep-out has no say, and the assertions below are
 * therefore about the shape rather than about the fade.
 */
const CLEAR_LEFT = { x: -260, y: 0 };
const CLEAR_RIGHT = { x: 260, y: 0 };

/** A one-node window, so a shape or a signal assertion is about that node. */
function windowOf(over: Partial<GraphWindow["nodes"][number]>): GraphWindow {
  return {
    centre: { x: 0, y: 0 },
    nodes: [node({ ...CLEAR_LEFT, ...over })],
    edges: [],
  };
}

const WINDOW: GraphWindow = {
  centre: { x: 0, y: 0 },
  nodes: [
    node({ id: "a", isViewer: true }),
    node({ id: "b", x: 120, y: 40 }),
    node({ id: "c", x: -90, y: 150 }),
  ],
  edges: [
    { fromId: "b", toId: "a" },
    { fromId: "c", toId: "a" },
  ],
};

let recorder: ReturnType<typeof recordingContext>;
/** The callback the scene hands to its ResizeObserver, so a test can fire it. */
let onResize: (() => void) | null;
/** The callback the scene hands to its IntersectionObserver, likewise. */
let onIntersect: ((entries: { isIntersecting: boolean }[]) => void) | null;
/** Resolves the stand-in `document.fonts.ready`, on the test's cue. */
let loadFonts: () => void;
let realGetContext: HTMLCanvasElement["getContext"];
let realMatchMedia: typeof window.matchMedia;

beforeEach(() => {
  recorder = recordingContext();
  onResize = null;
  onIntersect = null;
  realGetContext = HTMLCanvasElement.prototype.getContext;
  realMatchMedia = window.matchMedia;
  // jsdom has no ResizeObserver, and the scene prefers one over the window
  // event. Standing one up is what lets the resize path be driven honestly.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        onResize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  // The hero stops its loop when it scrolls out of view, and jsdom has no
  // IntersectionObserver — so standing one up is what lets that gate be driven
  // rather than assumed. Absent one, `onScreen` stays true; that is the
  // fallback, and it is what every other test here runs under.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        onIntersect = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  HTMLCanvasElement.prototype.getContext = vi.fn(
    () => recorder.ctx,
  ) as unknown as HTMLCanvasElement["getContext"];
  // The scene asks for `prefers-reduced-motion` before it builds itself, and
  // jsdom's own `matchMedia` is only stood up by `vitest.setup.ts` when absent.
  // Answering "no preference" keeps the pulse in scope for these tests.
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
  // jsdom implements no FontFaceSet, so the scene's `document.fonts?.` simply
  // short-circuits there. A promise the test resolves by hand is what lets the
  // font-swap path be driven rather than assumed.
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: {
      ready: new Promise<void>((resolve) => {
        loadFonts = resolve;
      }),
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(HTMLCanvasElement.prototype, "getBoundingClientRect");
  document.documentElement.className = "";
  document.documentElement.removeAttribute("data-cc-theme");
  document.documentElement.removeAttribute("style");
  HTMLCanvasElement.prototype.getContext = realGetContext;
  window.matchMedia = realMatchMedia;
  Reflect.deleteProperty(document, "fonts");
});

/** Let a MutationObserver callback, which runs as a microtask, land. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Ask for stillness — **before** the scene is built.
 *
 * `prefersReducedMotion()` is read once at mount and then only re-read when the
 * media query fires a change, so a test that flips this after rendering is
 * testing the change listener rather than the preference.
 */
function preferReducedMotion() {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
}

/**
 * A hand-cranked `requestAnimationFrame`, so a test can run frames one at a
 * time and know exactly how much time passed in each.
 *
 * The loop re-requests itself every frame, so `step` always drives the most
 * recent callback. The clock is the test's, not the machine's: the scene clamps
 * a frame to 50ms, so 20ms a step is an ordinary frame rather than a catch-up.
 */
function frameClock() {
  const pending: FrameRequestCallback[] = [];
  let now = 1000;
  const request = vi
    .spyOn(window, "requestAnimationFrame")
    .mockImplementation((callback) => {
      pending.push(callback);
      return pending.length;
    });
  const cancel = vi
    .spyOn(window, "cancelAnimationFrame")
    .mockImplementation(() => {});
  vi.spyOn(performance, "now").mockImplementation(() => now);
  return {
    request,
    cancel,
    get frames() {
      return pending.length;
    },
    step(ms = 20) {
      now += ms;
      pending[pending.length - 1]?.(now);
    },
    restore() {
      request.mockRestore();
      cancel.mockRestore();
      vi.mocked(performance.now).mockRestore();
    },
  };
}

/** The canvas has a real box, so a pointer event has somewhere to land. */
function giveCanvasABox(width = 320, height = 220) {
  HTMLCanvasElement.prototype.getBoundingClientRect = vi.fn(
    () =>
      ({
        left: 0,
        top: 0,
        right: width,
        bottom: height,
        width,
        height,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect,
  );
}

function box(x: number, y: number, width: number, height: number): DOMRect {
  return {
    left: x,
    top: y,
    right: x + width,
    bottom: y + height,
    width,
    height,
    x,
    y,
    toJSON: () => ({}),
  } as DOMRect;
}

describe("HeroNetwork repaints when", () => {
  // The reported bug. Every colour is a `--cc-*` token resolved at draw time,
  // so already-rasterised pixels keep the old palette until something redraws.
  // This is how the theme actually flips today: `next-themes` is configured
  // with `attribute="class"` and writes `.dark` onto the root element.
  it("the theme class lands on the root element", async () => {
    render(<HeroNetwork window={WINDOW} labelled={false} />);
    const painted = recorder.calls.arc;
    expect(painted).toBeGreaterThan(0);

    document.documentElement.classList.add("dark");
    await settle();

    expect(recorder.calls.arc).toBeGreaterThan(painted);
  });

  // …and this is every other way the root could carry a palette: the
  // `data-cc-theme` attribute the design uses, `next-themes`' own `data-theme`
  // default, the `style.colorScheme` it writes alongside the class, or a token
  // overridden inline. The watcher is deliberately unfiltered so that swapping
  // the mechanism in `app/layout.tsx` cannot silently strand this canvas.
  it("the root carries its theme some other way", async () => {
    render(<HeroNetwork window={WINDOW} labelled={false} />);
    const painted = recorder.calls.arc;

    document.documentElement.setAttribute("data-cc-theme", "dark");
    await settle();
    expect(recorder.calls.arc).toBeGreaterThan(painted);

    const afterAttribute = recorder.calls.arc;
    document.documentElement.style.setProperty("--cc-brand", "#d7e3f7");
    await settle();
    expect(recorder.calls.arc).toBeGreaterThan(afterAttribute);
  });

  it("the graph it was given changes", () => {
    const { rerender } = render(
      <HeroNetwork window={WINDOW} labelled={false} />,
    );
    const painted = recorder.calls.arc;

    rerender(
      <HeroNetwork
        window={{ ...WINDOW, centre: { x: 500, y: 500 } }}
        labelled={false}
      />,
    );

    expect(recorder.calls.arc).toBeGreaterThan(painted);
  });

  it("the viewer's node gains its label", () => {
    const { rerender } = render(
      <HeroNetwork window={WINDOW} labelled={false} />,
    );
    const painted = recorder.calls.arc;

    rerender(<HeroNetwork window={WINDOW} labelled={true} />);

    expect(recorder.calls.arc).toBeGreaterThan(painted);
  });

  // The keep-out is measured off `getClientRects()` of the real lines, so it is
  // only true for the face that was rendering when it was measured. A fallback
  // swapping to Martian Mono reflows the copy without necessarily resizing the
  // section.
  it("the web font finishes loading", async () => {
    render(<HeroNetwork window={WINDOW} labelled={false} />);
    const cleared = recorder.calls.clearRect;

    loadFonts();
    await settle();

    expect(recorder.calls.clearRect).toBeGreaterThan(cleared);
  });

  it("the frame is resized", () => {
    render(<HeroNetwork window={WINDOW} labelled={false} />);
    const cleared = recorder.calls.clearRect;

    expect(onResize).toBeTypeOf("function");
    onResize?.();

    expect(recorder.calls.clearRect).toBeGreaterThan(cleared);
  });
});

describe("HeroNetwork", () => {
  // The graph is on screen before anybody asks for it. What Find your dot adds
  // is the label, and until it succeeds there is no label to draw.
  it("draws the community without labelling anybody", () => {
    render(<HeroNetwork window={WINDOW} labelled={false} />);

    expect(recorder.calls.arc).toBeGreaterThan(0);
    expect(recorder.ctx.fillText).not.toHaveBeenCalled();
  });

  /** A header treatment must not hide app-user nodes from the community. */
  it.each([
    {
      frame: "signed-out desktop",
      width: 1920,
      height: 600,
      copy: box(500, 100, 920, 480),
      showsViewer: false,
    },
    {
      frame: "signed-in desktop",
      width: 1920,
      height: 600,
      copy: box(500, 100, 920, 480),
      showsViewer: true,
    },
    {
      frame: "signed-out narrow",
      width: 320,
      height: 480,
      copy: box(20, 160, 280, 280),
      showsViewer: false,
    },
    {
      frame: "signed-in narrow",
      width: 320,
      height: 480,
      copy: box(20, 160, 280, 280),
      showsViewer: true,
    },
  ])(
    "keeps every graph node visible at the header-adjacent edge on a $frame frame",
    ({ width, height, copy: copyBox, showsViewer }) => {
      const graph: GraphWindow = {
        centre: { x: 0, y: 0 },
        nodes: [
          node({ id: "top", x: 0, y: -70 }),
          node({ id: "bottom", x: 0, y: 70 }),
          ...(showsViewer
            ? [node({ id: "viewer", x: 0, y: 0, isViewer: true })]
            : []),
        ],
        edges: [{ fromId: "top", toId: "bottom" }],
      };
      const { container } = render(
        <div data-hero>
          <div data-hero-clear>
            <span>Find the Course You Will Be Happy You Took</span>
          </div>
          <HeroNetwork window={graph} labelled={showsViewer} />
        </div>,
      );
      const canvas = container.querySelector("canvas");
      const hero = container.querySelector<HTMLElement>("[data-hero]");
      const copy = container.querySelector<HTMLElement>("[data-hero-clear]");
      if (!canvas || !hero || !copy) throw new Error("the hero did not render");

      canvas.getBoundingClientRect = () => box(0, 0, width, height);
      hero.getBoundingClientRect = () => box(0, 0, width, height);
      copy.getBoundingClientRect = () => copyBox;
      recorder.paths.length = 0;
      onResize?.();

      const visibleNodes = recorder.paths.filter(
        (path) =>
          path.filled &&
          path.arcs.some(
            ({ y, r }) => r === NODE_RADIUS && y + r > 0 && y - r < height,
          ),
      );
      expect(visibleNodes).toHaveLength(graph.nodes.length);
      if (showsViewer) expect(recorder.ctx.fillText).toHaveBeenCalled();
    },
  );

  describe("where the canvas meets the header", () => {
    /** A backbone edge: one plain 1px line, as opposed to a signal's wake. */
    const isEdge = (path: TracedPath) =>
      path.stroked &&
      path.arcs.length === 0 &&
      path.moves.length === 1 &&
      path.lines.length === 1 &&
      path.cap === "butt" &&
      path.width === 1;
    const isNode = (path: TracedPath) =>
      path.arcs.some(({ r }) => r === NODE_RADIUS);

    it("dissolves the lines towards the top edge and nothing else", () => {
      render(<HeroNetwork window={WINDOW} labelled={false} />);

      // One taper a frame: the last one is the frame on screen.
      const erase = recorder.erases.at(-1);
      if (!erase) throw new Error("the seam was never tapered");
      // It erases rather than paints, so the page shows through in any theme,
      // and at full strength whatever alpha the last edge left behind.
      expect(erase.operation).toBe("destination-out");
      expect(erase.alpha).toBe(1);
      // A band across the whole top of the canvas, and only the top.
      expect(erase).toMatchObject({ x: 0, y: 0 });
      expect(erase.h).toBe(seamTaperDepth(220));
      expect(erase.h).toBeLessThan(220 / 2);
      // Gone at the header, untouched at the bottom of the band.
      expect(erase.gradient).toEqual({
        from: { x: 0, y: 0 },
        to: { x: 0, y: erase.h },
        stops: [
          { at: 0, colour: "rgba(0, 0, 0, 1)" },
          { at: 1, colour: "rgba(0, 0, 0, 0)" },
        ],
      });
      // And the next thing drawn is drawn normally again.
      expect(recorder.ctx.globalCompositeOperation).toBe("source-over");
    });

    it("tapers the edges but never a node, its mark or the reveal", () => {
      preferReducedMotion();
      const graph: GraphWindow = {
        centre: { x: 0, y: 0 },
        nodes: [
          node({ id: "a", ...CLEAR_LEFT, signalStyle: "fade", isViewer: true }),
          node({ id: "b", ...CLEAR_RIGHT }),
        ],
        edges: [{ fromId: "a", toId: "b" }],
      };
      render(<HeroNetwork window={graph} labelled={true} />);
      // Exactly one frame, so "before" and "after" are about that frame alone.
      recorder.paths.length = 0;
      recorder.erases.length = 0;
      onResize?.();

      expect(recorder.erases).toHaveLength(1);
      const [erase] = recorder.erases;

      const before = recorder.paths.slice(0, erase.pathsBefore);
      const after = recorder.paths.slice(erase.pathsBefore);
      // The line is under the taper...
      expect(before.some(isEdge)).toBe(true);
      expect(after.some(isEdge)).toBe(false);
      // ...and everything that is somebody is over it: both nodes, the standing
      // `fade` rings around one of them, and the label on the viewer.
      expect(before.some((path) => path.arcs.length > 0)).toBe(false);
      expect(after.filter(isNode).length).toBeGreaterThanOrEqual(2);
      expect(
        after.some((path) => path.arcs.some(({ r }) => r > NODE_RADIUS)),
      ).toBe(true);
      expect(recorder.ctx.fillText).toHaveBeenCalled();
    });

    it("erases a gap round every node, after the lines and before any node", () => {
      render(<HeroNetwork window={WINDOW} labelled={false} />);

      // One gap per node a frame: the last of them are the frame on screen.
      const frame = recorder.gaps.slice(-WINDOW.nodes.length);
      const opened = frame[0]?.pathsBefore ?? -1;
      const firstNode = recorder.paths.findIndex(
        (path, at) => at >= opened && isNode(path),
      );
      expect(frame.length).toBe(WINDOW.nodes.length);
      for (const gap of frame) {
        expect(gap.arcs).toHaveLength(1);
        // Wider than the node it surrounds, and drawn before any node is.
        expect(gap.arcs[0].r).toBeGreaterThan(NODE_RADIUS);
        expect(gap.pathsBefore).toBeLessThanOrEqual(firstNode);
      }
    });

    it("lets a travelling signal dissolve with the edge it rides", () => {
      const clock = frameClock();
      try {
        const graph: GraphWindow = {
          centre: { x: 0, y: 0 },
          nodes: [
            node({ id: "a", ...CLEAR_LEFT, signalStyle: "comet" }),
            node({ id: "b", ...CLEAR_RIGHT }),
          ],
          edges: [{ fromId: "a", toId: "b" }],
        };
        render(<HeroNetwork window={graph} labelled={false} />);
        // Long enough for ambient traffic to have set out along the edge.
        for (let i = 0; i < 400; i++) clock.step();

        recorder.paths.length = 0;
        recorder.erases.length = 0;
        clock.step();

        const erase = recorder.erases.at(-1);
        if (!erase) throw new Error("the seam was never tapered");
        const isWake = (path: TracedPath) =>
          path.stroked && path.cap === "round";
        expect(recorder.paths.some(isWake)).toBe(true);
        expect(recorder.paths.slice(erase.pathsBefore).some(isWake)).toBe(
          false,
        );
      } finally {
        clock.restore();
      }
    });

    it("uses the full depth on every frame the page lays out", () => {
      // The hero is never shorter than 400px, and the scene itself floors a
      // canvas at 220.
      expect(seamTaperDepth(400)).toBe(SEAM_TAPER);
      expect(seamTaperDepth(1086)).toBe(SEAM_TAPER);
      expect(seamTaperDepth(220)).toBe(55);
    });

    it("keeps the hard crop in a browser with no gradients", () => {
      Reflect.deleteProperty(recorder.ctx, "createLinearGradient");

      render(<HeroNetwork window={WINDOW} labelled={false} />);

      expect(recorder.erases).toHaveLength(0);
      expect(recorder.calls.arc).toBeGreaterThan(0);
      expect(recorder.ctx.globalCompositeOperation).toBe("source-over");
    });
  });

  /**
   * The community view: the copy has stepped aside, so the community is drawn
   * centred and whole. The projection is `neighbourhood-view.spec.ts`'s to
   * hold; what is held here is that the canvas actually goes there, and how.
   */
  describe("in the community view", () => {
    // The scene floors a canvas at 320 by 220, which is what jsdom gets.
    const CENTRE = {
      x: 320 / 2,
      y: (STAGE_INSETS.top + 220 - STAGE_INSETS.bottom) / 2,
    };
    /** One member, at the origin: wherever the camera puts the middle. */
    const ALONE: GraphWindow = {
      centre: { x: 0, y: 0 },
      nodes: [node({ id: "first" })],
      edges: [],
    };
    const lastNode = () =>
      recorder.paths
        .filter((path) => path.arcs.some(({ r }) => r === NODE_RADIUS))
        .at(-1)?.arcs[0];

    it("cuts straight to it for a machine that has asked for stillness", () => {
      preferReducedMotion();
      const { rerender } = render(
        <HeroNetwork window={ALONE} labelled={false} />,
      );
      const before = lastNode();
      rerender(<HeroNetwork window={ALONE} labelled={false} stage />);

      expect(lastNode()).toMatchObject(CENTRE);
      expect(before).not.toMatchObject(CENTRE);

      // And straight back.
      rerender(<HeroNetwork window={ALONE} labelled={false} />);
      expect(lastNode()).toMatchObject(before ?? {});
    });

    it("travels there over several frames when motion is welcome", () => {
      const clock = frameClock();
      try {
        const { rerender } = render(
          <HeroNetwork window={ALONE} labelled={false} />,
        );
        clock.step();
        const start = lastNode();
        if (!start) throw new Error("the node was never drawn");
        rerender(<HeroNetwork window={ALONE} labelled={false} stage />);

        // Drift wanders a node up to 5px from its home, so positions are
        // compared with that much slack.
        const off = (at: { x: number; y: number } | undefined) =>
          at ? Math.hypot(at.x - CENTRE.x, at.y - CENTRE.y) : Number.NaN;
        const whole = Math.hypot(start.x - CENTRE.x, start.y - CENTRE.y);
        expect(whole).toBeGreaterThan(30);

        for (let i = 0; i < 20; i++) clock.step();
        // Part of the way: it has left, and it has not arrived.
        expect(off(lastNode())).toBeLessThan(whole - 8);
        expect(off(lastNode())).toBeGreaterThan(8);

        for (let i = 0; i < 60; i++) clock.step();
        expect(off(lastNode())).toBeLessThan(8);
      } finally {
        clock.restore();
      }
    });

    /**
     * Stillness asked for in the middle of the move. The loop carrying the
     * camera stops for good, so the move has to finish there and then — left
     * part of the way back, the keep-out would still be off with the copy
     * already returned.
     */
    it("finishes the move at once if stillness is asked for part-way", () => {
      const clock = frameClock();
      try {
        const { rerender } = render(
          <HeroNetwork window={ALONE} labelled={false} />,
        );
        clock.step();
        rerender(<HeroNetwork window={ALONE} labelled={false} stage />);
        for (let i = 0; i < 10; i++) clock.step();
        const partWay = lastNode();
        if (!partWay) throw new Error("the node was never drawn");
        expect(
          Math.hypot(partWay.x - CENTRE.x, partWay.y - CENTRE.y),
        ).toBeGreaterThan(30);

        // The media query the scene subscribed to at mount, now answering yes.
        // The *last* subscription: a scene torn down and rebuilt leaves an
        // earlier listener behind in the mock, belonging to nobody.
        const query = vi.mocked(window.matchMedia).mock.results.at(-1)?.value;
        const onChange = vi
          .mocked(query.addEventListener)
          .mock.calls.findLast(([type]: [string]) => type === "change")?.[1];
        preferReducedMotion();
        act(() => onChange());

        // There, give or take the few pixels it had already drifted from home:
        // stillness stops the drift where it is and does not undo it.
        const settled = lastNode();
        if (!settled) throw new Error("the node was never drawn");
        expect(
          Math.hypot(settled.x - CENTRE.x, settled.y - CENTRE.y),
        ).toBeLessThan(8);
      } finally {
        clock.restore();
      }
    });

    it("turns back from wherever it had got to", () => {
      const clock = frameClock();
      try {
        const { rerender } = render(
          <HeroNetwork window={ALONE} labelled={false} />,
        );
        clock.step();
        const start = lastNode();
        if (!start) throw new Error("the node was never drawn");
        rerender(<HeroNetwork window={ALONE} labelled={false} stage />);
        for (let i = 0; i < 20; i++) clock.step();
        rerender(<HeroNetwork window={ALONE} labelled={false} />);
        for (let i = 0; i < 80; i++) clock.step();

        const end = lastNode();
        if (!end) throw new Error("the node was never drawn");
        expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeLessThan(11);
      } finally {
        clock.restore();
      }
    });
  });

  it("labels the viewer's own node once the flow has found it", () => {
    render(<HeroNetwork window={WINDOW} labelled={true} />);

    expect(recorder.ctx.fillText).toHaveBeenCalledWith(
      "You",
      expect.any(Number),
      expect.any(Number),
    );
  });

  /**
   * The keep-out applies to the reveal too.
   *
   * `pushClear` places the viewer's node clear of the copy on any ordinary
   * frame, so this never fires there. It fires when the copy reaches past every
   * edge and there is nowhere inside the push budget to put anybody: the
   * projection hands back `clearance: 0`, the dot is skipped — and the reveal
   * has to go with it. The reveal is a *larger* mark than the node it replaces,
   * so exempting it would put more ink over the headline than skipping the dot
   * just took away.
   */
  it("hides the reveal when the copy leaves the viewer nowhere to stand", () => {
    const { container } = render(
      // The real hero's shape: the canvas inside `[data-hero]`, with a measured
      // content block beside it. The block wraps its text in a child so the
      // per-line measuring path is skipped and the box below is what is read.
      <div data-hero>
        <div data-hero-clear>
          <span>Find the Course You Will Be Happy You Took</span>
        </div>
        <HeroNetwork
          window={windowOf({ isViewer: true, x: 0, y: 0 })}
          labelled={true}
        />
      </div>,
    );
    const canvas = container.querySelector("canvas");
    const hero = container.querySelector<HTMLElement>("[data-hero]");
    const copy = container.querySelector<HTMLElement>("[data-hero-clear]");
    if (!canvas || !hero || !copy) throw new Error("the hero did not render");

    const rect = (x: number, y: number, w: number, h: number) =>
      ({
        x,
        y,
        width: w,
        height: h,
        left: x,
        top: y,
        right: x + w,
        bottom: y + h,
        toJSON: () => ({}),
      }) as DOMRect;
    canvas.getBoundingClientRect = () => rect(0, 0, 320, 220);
    hero.getBoundingClientRect = () => rect(0, 0, 320, 220);

    // Copy reaching further past every edge than `MAX_PUSH` can carry a node.
    copy.getBoundingClientRect = () => rect(-400, -400, 1120, 1020);
    recorder.calls.arc = 0;
    vi.mocked(recorder.ctx.fillText).mockClear();
    onResize?.();

    expect(recorder.calls.arc).toBe(0);
    expect(recorder.ctx.fillText).not.toHaveBeenCalled();

    // …and the converse, so the assertion above is about the keep-out rather
    // than about the scene having quietly failed to build.
    copy.getBoundingClientRect = () => rect(0, 0, 0, 0);
    onResize?.();

    expect(recorder.ctx.fillText).toHaveBeenCalledWith(
      "You",
      expect.any(Number),
      expect.any(Number),
    );
  });

  /**
   * Competing motion is the biggest tell in a shared-element transition, so for
   * the length of the landing → Explore handoff the only thing that moves is the
   * layout. The pulse is the only animation this canvas ever runs.
   */
  it("stops the pulse while the page is handing itself over to Explore", () => {
    const frame = vi
      .spyOn(window, "requestAnimationFrame")
      .mockReturnValue(1 as unknown as number);
    const cancel = vi
      .spyOn(window, "cancelAnimationFrame")
      .mockImplementation(() => {});
    try {
      const { rerender } = render(
        <HeroNetwork window={WINDOW} labelled={true} />,
      );
      expect(frame).toHaveBeenCalled();

      rerender(<HeroNetwork window={WINDOW} labelled={true} paused={true} />);

      expect(cancel).toHaveBeenCalledWith(1);
    } finally {
      frame.mockRestore();
      cancel.mockRestore();
    }
  });

  it("never starts a pulse for a label that arrives while it is paused", () => {
    const frame = vi
      .spyOn(window, "requestAnimationFrame")
      .mockReturnValue(1 as unknown as number);
    try {
      render(<HeroNetwork window={WINDOW} labelled={true} paused={true} />);

      expect(frame).not.toHaveBeenCalled();
    } finally {
      frame.mockRestore();
    }
  });

  // An empty community is an empty hero. Nothing here may invent a node.
  it("draws nothing at all for an empty community", () => {
    render(
      <HeroNetwork
        window={{ centre: { x: 0, y: 0 }, nodes: [], edges: [] }}
        labelled={false}
      />,
    );
    expect(recorder.calls.arc).toBe(0);
  });

  it("survives a browser with no 2d context, because the hero is decoration", () => {
    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => null,
    ) as unknown as HTMLCanvasElement["getContext"];
    expect(() =>
      render(<HeroNetwork window={WINDOW} labelled={false} />),
    ).not.toThrow();
  });

  // `fonts.ready` cannot be cancelled, so the only thing standing between a slow
  // font and a torn-down scene is the effect's own flag.
  it("stops relayouting for a font that lands after it is gone", async () => {
    const { unmount } = render(
      <HeroNetwork window={WINDOW} labelled={false} />,
    );
    unmount();
    const cleared = recorder.calls.clearRect;

    loadFonts();
    await settle();

    expect(recorder.calls.clearRect).toBe(cleared);
  });

  it("stops watching the root once it is gone", async () => {
    const { unmount } = render(
      <HeroNetwork window={WINDOW} labelled={false} />,
    );
    unmount();
    const painted = recorder.calls.arc;

    document.documentElement.classList.add("dark");
    await settle();

    expect(recorder.calls.arc).toBe(painted);
  });
});

/**
 * What a node's own appearance draws as.
 *
 * The Landing artboard has no geometry for any of this — its canvas is the older
 * synthetic field where every node is a dot — so these assertions are the
 * specification, not a transcription of one. They are written against the shape
 * rather than the pixel: a diamond is a closed four-sided path, a ring is a
 * stroked circle nothing filled, and a signal is a mark that exists at all.
 */
describe("HeroNetwork draws a node's appearance", () => {
  /**
   * The paths of exactly **one** paint.
   *
   * Mounting paints more than once — the empty scene, then again for the window
   * and the label props — so counting paths across a whole render would count
   * every shape twice and say nothing about what one frame contains. Clearing
   * after mount and driving a single repaint is what makes "one node draws one
   * diamond" a statement that can be false.
   */
  function paintOnce(graphWindow: GraphWindow, labelled = false) {
    render(<HeroNetwork window={graphWindow} labelled={labelled} />);
    recorder.paths.length = 0;
    recorder.ctx.setLineDash = vi.fn(recorder.ctx.setLineDash);
    expect(onResize).toBeTypeOf("function");
    onResize?.();
    return recorder.paths;
  }

  it("fills a dot for the unconfigured style, as it always has", () => {
    const paths = paintOnce(windowOf({ style: "default" }));

    expect(
      paths.filter(
        (path) =>
          path.filled && path.arcs.length === 1 && path.lines.length === 0,
      ),
    ).toHaveLength(1);
  });

  // A ring has to be hollow or it is a dot with extra steps. Nothing may fill it.
  it("strokes a hollow circle for the ring style", () => {
    const circles = paintOnce(windowOf({ style: "ring" })).filter(
      (path) => path.arcs.length === 1,
    );

    expect(circles).toHaveLength(1);
    expect(circles[0].stroked).toBe(true);
    expect(circles[0].filled).toBe(false);
  });

  it("traces four sides and closes them for the diamond style", () => {
    const diamonds = paintOnce(windowOf({ style: "diamond" })).filter(
      (path) => path.lines.length === 3,
    );

    expect(diamonds).toHaveLength(1);
    expect(diamonds[0].moves).toHaveLength(1);
    expect(diamonds[0].closed).toBe(true);
    expect(diamonds[0].filled).toBe(true);
    // No arc at all: a diamond is not a circle with corners drawn over it.
    expect(diamonds[0].arcs).toHaveLength(0);
  });

  it("draws nothing extra when a node carries no signal", () => {
    const paths = paintOnce(windowOf({ signalStyle: "default" }));

    // One path: the node itself. A signal would add at least one more.
    expect(paths).toHaveLength(1);
  });

  /**
   * The three still marks, which are now the **reduced-motion** form.
   *
   * A machine that has asked for stillness gets no drift, no travelling signal
   * and no frame loop — but a member who spent a whole transcript on tier 3
   * still has to be shown what they picked, so the style is drawn as a mark
   * around the node. Everything under here therefore asks for reduced motion
   * first; on an ordinary machine these same three styles are wakes behind a
   * moving head instead, which is `hero-signals.spec.ts`'s subject.
   */
  // A standing mark is part of how its node looks, so it is shaded like the
  // node: a mark at the community's rim is as much fainter as the dot is.
  it("shades a standing mark like the node it belongs to", () => {
    preferReducedMotion();
    const rings = (alone: boolean) =>
      paintOnce({
        centre: { x: 0, y: 0 },
        nodes: [
          node({ id: "middle", x: -260, y: 0, signalStyle: "fade" }),
          node({ id: "rim", x: -260, y: 90, signalStyle: "fade" }),
        ],
        edges: alone ? [] : [{ fromId: "middle", toId: "rim" }],
      }).filter(
        (path) =>
          path.stroked &&
          path.arcs.length === 1 &&
          path.arcs[0].r > NODE_RADIUS,
      );
    // With no edge, `rim` is unreached: drawn as the rim is, at the floor.
    const marks = rings(true);
    expect(marks.length).toBeGreaterThan(1);
    const half = marks.length / 2;
    const [middle, rim] = [marks.slice(0, half), marks.slice(half)];
    rim.forEach((ring, at) => {
      expect(ring.alpha).toBeCloseTo(middle[at].alpha * SHADE_FLOOR);
    });
  });

  it("draws concentric rings, all wider than the node, for the fade signal", () => {
    preferReducedMotion();
    const rings = paintOnce(windowOf({ signalStyle: "fade" })).filter(
      (path) => path.stroked && path.arcs.length === 1,
    );

    expect(rings.length).toBeGreaterThan(1);
    const radii = rings.map((ring) => ring.arcs[0].r);
    // Strictly widening, and every one of them clear of the dot's own radius.
    expect(radii).toEqual([...radii].sort((a, b) => a - b));
    expect(Math.min(...radii)).toBeGreaterThan(NODE_RADIUS);
  });

  it("draws a broken ring for the dashed signal, and leaves no pattern behind", () => {
    preferReducedMotion();
    const dashed = paintOnce(windowOf({ signalStyle: "dashed" })).filter(
      (path) => path.dash.length > 0,
    );

    expect(dashed).toHaveLength(1);
    expect(dashed[0].stroked).toBe(true);
    // The pattern is cleared afterwards, or the next node's outline is dashed too.
    expect(recorder.ctx.setLineDash).toHaveBeenLastCalledWith([]);
  });

  /**
   * A comet needs a direction and the only stable one is geometric: away from
   * the middle of the frame, which leans it clear of the hero copy rather than
   * across it. A node to the right of centre must trail off to the right.
   */
  it("trails a comet outward, away from the centre of the frame", () => {
    preferReducedMotion();
    const segments = paintOnce({
      centre: { x: 0, y: 0 },
      nodes: [node({ id: "n", ...CLEAR_RIGHT, signalStyle: "comet" })],
      edges: [],
    }).filter((path) => path.moves.length === 1 && path.lines.length === 1);

    expect(segments.length).toBeGreaterThan(1);
    for (const segment of segments) {
      // Every segment ends further out than it started.
      expect(segment.lines[0].x).toBeGreaterThan(segment.moves[0].x);
    }
  });

  // The reveal enlarges the node the member has; it does not swap it for a dot.
  it("keeps the viewer's own shape when Find your dot labels it", () => {
    const diamonds = paintOnce(
      windowOf({ isViewer: true, style: "diamond" }),
      true,
    ).filter((path) => path.lines.length === 3 && path.closed);

    // The node itself, and the enlarged one the reveal draws over it.
    expect(diamonds).toHaveLength(2);
  });

  /**
   * The reversal, asserted.
   *
   * This test used to be "never starts a frame loop for a signal, however many
   * are on screen", and it was the load-bearing statement of the old design.
   * ADR 0006 reverses it: the field drifts and signals travel, so the loop runs
   * with no label, no click and nobody having asked for anything. What replaces
   * the old guarantee is the four gates below.
   */
  it("runs a frame loop for the drifting graph window, label or no label", () => {
    const clock = frameClock();
    try {
      render(
        <HeroNetwork
          window={{
            centre: { x: 0, y: 0 },
            nodes: [
              node({ id: "f", ...CLEAR_LEFT, signalStyle: "fade" }),
              node({ id: "c", ...CLEAR_RIGHT, signalStyle: "comet" }),
              node({ id: "d", x: -300, y: 60, signalStyle: "dashed" }),
            ],
            edges: [],
          }}
          labelled={false}
        />,
      );

      expect(clock.request).toHaveBeenCalled();
    } finally {
      clock.restore();
    }
  });

  /**
   * The gate that has to hold hardest, because it is the one somebody asked
   * for. Reduced motion is not a dimmer switch here: no drift, no travelling
   * signal, no frame at all — the three still marks and nothing else.
   */
  it("runs no frame at all when the machine has asked for stillness", () => {
    preferReducedMotion();
    const clock = frameClock();
    try {
      render(<HeroNetwork window={WINDOW} labelled={true} />);

      expect(clock.request).not.toHaveBeenCalled();
    } finally {
      clock.restore();
    }
  });

  /**
   * The gate the old paint-on-demand canvas never needed.
   *
   * The landing page is taller than its hero, so a reader down among the
   * sections would otherwise pay sixty frames a second for a graph window
   * nobody can see.
   */
  it("stops the loop once the hero has scrolled out of view, and resumes", () => {
    const clock = frameClock();
    try {
      render(<HeroNetwork window={WINDOW} labelled={false} />);
      expect(onIntersect).toBeTypeOf("function");

      onIntersect?.([{ isIntersecting: false }]);
      expect(clock.cancel).toHaveBeenCalled();

      clock.request.mockClear();
      onIntersect?.([{ isIntersecting: true }]);
      expect(clock.request).toHaveBeenCalled();
    } finally {
      clock.restore();
    }
  });

  // The column is free text and the enums may grow. A name this build has never
  // heard of draws as an ordinary node rather than dropping somebody out of the
  // graph window or throwing on their behalf.
  it("draws an unknown style or signal as a plain unconfigured node", () => {
    preferReducedMotion();
    const paths = paintOnce(
      windowOf({ style: "hexagon", signalStyle: "fireworks" }),
    );

    expect(
      paths.filter((path) => path.filled && path.arcs.length === 1),
    ).toHaveLength(1);
    expect(paths.filter((path) => path.stroked)).toHaveLength(0);
  });
});

/**
 * The canvas takes the pointer now.
 *
 * `landing.tsx` makes the copy layer transparent to the pointer everywhere the
 * keep-out does not reserve, so a click in the gaps between the copy blocks
 * reaches a node. Nothing here writes a row, changes any state or navigates —
 * a **burst** is decoration a visitor asked for — which is also why the canvas
 * stays `aria-hidden`.
 */
describe("HeroNetwork under the pointer", () => {
  /**
   * Where a node actually landed, read back off the recorder.
   *
   * The projection's anchor is a function of the frame and the measured copy,
   * so hard-coding a screen position here would be asserting the anchor search
   * rather than the hit test. An ordinary node is the one path with a single
   * arc at a node's radius, which is a thing the recorder already knows.
   */
  function drawnNodes() {
    return recorder.paths
      .filter(
        (path) => path.arcs.length === 1 && path.arcs[0].r === NODE_RADIUS,
      )
      .map((path) => path.arcs[0]);
  }

  /** Two nodes clear of the copy, and the backbone edge between them. */
  const WITH_EDGE: GraphWindow = {
    centre: { x: 0, y: 0 },
    nodes: [
      node({ id: "a", ...CLEAR_LEFT }),
      node({ id: "b", x: -260, y: 120 }),
    ],
    edges: [{ fromId: "a", toId: "b" }],
  };

  it("offers a pointer cursor over a node and takes it back off open space", () => {
    giveCanvasABox();
    const { getByTestId } = render(
      <HeroNetwork window={WITH_EDGE} labelled={false} />,
    );
    const canvas = getByTestId("hero-network");
    const dots = drawnNodes();
    expect(dots.length).toBeGreaterThan(0);

    fireEvent.pointerMove(canvas, { clientX: dots[0].x, clientY: dots[0].y });
    expect(canvas.style.cursor).toBe("pointer");

    // Well outside the hit radius of anything, and back to the default cursor.
    fireEvent.pointerMove(canvas, {
      clientX: dots[0].x + 120,
      clientY: dots[0].y + 90,
    });
    expect(canvas.style.cursor).toBe("");
  });

  /**
   * Nothing about the dots is advertised as clickable on a machine that asked
   * for stillness, because on that machine they are not: the click path is off
   * with the rest of the motion.
   */
  it("advertises nothing when the machine has asked for stillness", () => {
    preferReducedMotion();
    giveCanvasABox();
    const { getByTestId } = render(
      <HeroNetwork window={WITH_EDGE} labelled={false} />,
    );
    const canvas = getByTestId("hero-network");
    const dots = drawnNodes();
    expect(dots.length).toBeGreaterThan(0);

    fireEvent.pointerMove(canvas, { clientX: dots[0].x, clientY: dots[0].y });

    expect(canvas.style.cursor).toBe("");
  });

  /**
   * Obsidian's hover: rest the pointer on a node and its own edges and
   * adjacent nodes stay lit while everybody else steps back. Under reduced motion,
   * where these run, the highlight cuts in rather than fading — lighting a
   * node's adjacent nodes is not motion.
   */
  describe("the hover", () => {
    /** `a`–`b` share an edge; `c` shares none and should step back. */
    const TRIO: GraphWindow = {
      centre: { x: 0, y: 0 },
      nodes: [
        node({ id: "a", ...CLEAR_LEFT }),
        node({ id: "b", x: -260, y: 70 }),
        node({ id: "c", x: -260, y: -70 }),
      ],
      edges: [{ fromId: "a", toId: "b" }],
    };
    // Butt-capped: a travelling signal's wake is the round-capped line.
    const edges = () =>
      recorder.paths.filter(
        (path) =>
          path.stroked &&
          path.cap === "butt" &&
          path.arcs.length === 0 &&
          path.lines.length === 1,
      );
    // Every node here is unconfigured, so a filled single arc is a node — the
    // hovered one included, which is drawn bigger while it is lit.
    const nodes = () =>
      recorder.paths.filter((path) => path.filled && path.arcs.length === 1);
    /** The three nodes of the last frame painted. */
    const frame = () => nodes().slice(-3);

    afterEach(() => {
      vi.useRealTimers();
    });

    /**
     * Wait out the dwell. Under reduced motion no frame loop counts it, so a
     * timer does; these tests own the clock.
     */
    const rest = () => {
      act(() => {
        vi.advanceTimersByTime(HOVER_DWELL * 1000);
      });
    };

    function setUp({ moving = false } = {}) {
      if (!moving) {
        preferReducedMotion();
        vi.useFakeTimers();
      }
      giveCanvasABox();
      const view = render(<HeroNetwork window={TRIO} labelled={false} />);
      const { getByTestId } = view;
      const canvas = getByTestId("hero-network");
      // Mounting paints more than one frame; the last is what is on screen.
      const before = { edges: edges().slice(-1), nodes: nodes().slice(-3) };
      expect(before.nodes).toHaveLength(3);
      expect(before.edges).toHaveLength(1);
      expect(new Set(before.nodes.map((path) => path.arcs[0].y)).size).toBe(3);
      recorder.paths.length = 0;
      // Tell the three apart by the one edge: `a` and `b` are its ends, `c` is
      // the node it does not touch. Draw order is not window order.
      const [edge] = before.edges;
      const ends = [edge.moves[0], edge.lines[0]];
      const touches = (path: TracedPath) =>
        ends.some(
          ({ x, y }) =>
            Math.hypot(x - path.arcs[0].x, y - path.arcs[0].y) < 0.5,
        );
      const [aAt, bAt] = before.nodes
        .map((path, at) => (touches(path) ? at : -1))
        .filter((at) => at >= 0);
      const cAt = [0, 1, 2].find((at) => at !== aAt && at !== bAt) ?? -1;
      expect(cAt).toBeGreaterThanOrEqual(0);
      return { canvas, before, aAt, bAt, cAt, view };
    }

    it("lights a node's own edge and dims a node it shares none with", () => {
      const { canvas, before, aAt, bAt, cAt } = setUp();
      const a = before.nodes[aAt].arcs[0];

      fireEvent.pointerMove(canvas, { clientX: a.x, clientY: a.y });
      rest();

      const [edge] = edges();
      const after = nodes();
      expect(edge.alpha).toBeGreaterThan(before.edges[0].alpha);
      expect(edge.width).toBeGreaterThan(1);
      expect(after[bAt].alpha).toBe(before.nodes[bAt].alpha);
      expect(after[cAt].alpha).toBeLessThan(before.nodes[cAt].alpha / 2);
      // The hovered node itself grows a little.
      expect(after[aAt].arcs[0].r).toBeGreaterThan(a.r);
    });

    it("lets go when the pointer leaves the canvas", () => {
      const { canvas, before, aAt } = setUp();
      const a = before.nodes[aAt].arcs[0];
      fireEvent.pointerMove(canvas, { clientX: a.x, clientY: a.y });
      rest();
      recorder.paths.length = 0;

      fireEvent.pointerLeave(canvas);

      expect(nodes().map((path) => path.alpha)).toEqual(
        before.nodes.map((path) => path.alpha),
      );
    });

    // Shade is depth from the community's middle: `a` is nearest the origin,
    // `b` one hop out, and `c` shares no edge, so it is drawn as the rim is.
    it("draws a node fainter the further it is from the community's middle", () => {
      const { before, aAt, bAt, cAt } = setUp();
      const [a, b, c] = [aAt, bAt, cAt].map((at) => before.nodes[at].alpha);
      expect(b).toBeLessThan(a);
      expect(c).toBeLessThan(b);
      expect(c / a).toBeCloseTo(SHADE_FLOOR);
    });

    // Without a frame loop the dwell is a timer and the change a cut — but it
    // still waits, so a pointer crossing the hero flashes nothing.
    it("waits for the pointer to rest under reduced motion too", () => {
      const { canvas, before, aAt } = setUp();
      const a = before.nodes[aAt].arcs[0];

      fireEvent.pointerMove(canvas, { clientX: a.x, clientY: a.y });
      expect(recorder.paths).toHaveLength(0);
      // Gone before the dwell is up: nothing was ever lit.
      fireEvent.pointerMove(canvas, { clientX: a.x + 150, clientY: a.y });
      rest();

      expect(recorder.paths).toHaveLength(0);
    });

    // A move that changes nothing drawn repaints nothing: a mouse over the
    // hero costs no frames on a machine that runs none.
    it("repaints nothing for a move that changes nothing", () => {
      const { canvas, before, aAt } = setUp();
      const a = before.nodes[aAt].arcs[0];

      fireEvent.pointerMove(canvas, { clientX: a.x + 150, clientY: a.y });
      fireEvent.pointerMove(canvas, { clientX: a.x + 160, clientY: a.y });
      expect(recorder.paths).toHaveLength(0);

      fireEvent.pointerMove(canvas, { clientX: a.x, clientY: a.y });
      rest();
      recorder.paths.length = 0;
      fireEvent.pointerMove(canvas, { clientX: a.x + 1, clientY: a.y });
      rest();
      expect(recorder.paths).toHaveLength(0);
    });

    // The ids are minted per read, so a highlight from the last one points at
    // nobody now.
    it("lets go when a new read of the window arrives", () => {
      const { canvas, before, aAt, cAt, view } = setUp();
      const a = before.nodes[aAt].arcs[0];
      fireEvent.pointerMove(canvas, { clientX: a.x, clientY: a.y });
      rest();
      expect(frame()[cAt].alpha).toBeLessThan(before.nodes[cAt].alpha / 2);

      view.rerender(
        <HeroNetwork window={structuredClone(TRIO)} labelled={false} />,
      );

      expect(frame()[cAt].alpha).toBe(before.nodes[cAt].alpha);
    });

    // A finger has no hover, so the tap is how a phone gets the highlight.
    it("lights a tapped node when the finger lifts, and lets go on a tap elsewhere", () => {
      const { canvas, before, aAt, cAt } = setUp();
      const a = before.nodes[aAt].arcs[0];
      const tap = (clientX: number, clientY: number) => {
        const touch = { clientX, clientY, pointerType: "touch", pointerId: 7 };
        fireEvent.pointerDown(canvas, { ...touch, button: 0 });
        fireEvent.pointerUp(canvas, touch);
        // A lifted finger "leaves" the canvas the moment it comes up; the
        // highlight has to outlast that.
        fireEvent.pointerLeave(canvas, touch);
      };

      tap(a.x, a.y);
      expect(frame()[cAt].alpha).toBeLessThan(before.nodes[cAt].alpha / 2);

      tap(a.x + 150, a.y);
      expect(frame()[cAt].alpha).toBe(before.nodes[cAt].alpha);
    });

    // A press that turns into a swipe is a scroll. Lighting the graph on the
    // way down would flash it under every one that started on a node.
    it("lights nothing for a swipe that starts on a node", () => {
      const { canvas, before, aAt } = setUp();
      const a = before.nodes[aAt].arcs[0];
      const touch = { pointerType: "touch", pointerId: 7 };

      fireEvent.pointerDown(canvas, {
        ...touch,
        clientX: a.x,
        clientY: a.y,
        button: 0,
      });
      expect(recorder.paths).toHaveLength(0);
      fireEvent.pointerMove(canvas, {
        ...touch,
        clientX: a.x,
        clientY: a.y + 40,
      });
      fireEvent.pointerUp(canvas, {
        ...touch,
        clientX: a.x,
        clientY: a.y + 40,
      });

      expect(recorder.paths).toHaveLength(0);
    });

    // The browser took the touch for a scroll before it moved past the slop.
    it("lights nothing for a touch the browser cancels", () => {
      const { canvas, before, aAt } = setUp();
      const a = before.nodes[aAt].arcs[0];
      const touch = {
        clientX: a.x,
        clientY: a.y,
        pointerType: "touch",
        pointerId: 7,
      };

      fireEvent.pointerDown(canvas, { ...touch, button: 0 });
      fireEvent.pointerCancel(canvas, touch);
      fireEvent.pointerUp(canvas, touch);

      expect(recorder.paths).toHaveLength(0);
    });

    // A moving finger is a scroll. Lighting whatever it slid across would
    // flash the graph under every swipe.
    it("lights nothing under a finger", () => {
      const { canvas, before, aAt } = setUp();
      const a = before.nodes[aAt].arcs[0];

      fireEvent.pointerMove(canvas, {
        clientX: a.x,
        clientY: a.y,
        pointerType: "touch",
      });

      expect(recorder.paths).toHaveLength(0);
    });

    /**
     * With motion allowed the highlight is a fade, and three things about it
     * are only visible across frames: it waits for the pointer to rest, it
     * fades out before it moves to another node, and it never survives the
     * camera leaving or the page pausing.
     */
    describe("with motion", () => {
      let clock: ReturnType<typeof frameClock>;
      beforeEach(() => {
        clock = frameClock();
      });
      afterEach(() => clock.restore());

      const run = (frames: number) => {
        for (let i = 0; i < frames; i++) clock.step(20);
      };

      it("waits for the pointer to rest before it lights anything", () => {
        const { canvas, before, aAt, cAt } = setUp({ moving: true });
        const a = before.nodes[aAt].arcs[0];

        fireEvent.pointerMove(canvas, { clientX: a.x, clientY: a.y });
        run(3);
        expect(frame()[cAt].alpha).toBeCloseTo(before.nodes[cAt].alpha);

        run(20);
        expect(frame()[cAt].alpha).toBeLessThan(before.nodes[cAt].alpha / 2);
      });

      // Inside the click's 20px, outside the hover's 10: a pointer passing by
      // on its way somewhere else.
      it("lights nothing for a pointer only passing near a node", () => {
        const { canvas, before, aAt, cAt } = setUp({ moving: true });
        const a = before.nodes[aAt].arcs[0];

        fireEvent.pointerMove(canvas, { clientX: a.x + 15, clientY: a.y });
        run(20);

        expect(canvas.style.cursor).toBe("pointer");
        expect(frame()[cAt].alpha).toBeCloseTo(before.nodes[cAt].alpha);
      });

      it("fades out from one node before it lights the next", () => {
        const { canvas, before, aAt, cAt } = setUp({ moving: true });
        const a = before.nodes[aAt].arcs[0];
        const c = before.nodes[cAt].arcs[0];
        fireEvent.pointerMove(canvas, { clientX: a.x, clientY: a.y });
        run(20);
        const lit = frame()[cAt].alpha;

        fireEvent.pointerMove(canvas, { clientX: c.x, clientY: c.y });
        // Past the dwell and part of the way out: `c` is coming back up from
        // dimmed, and is not yet the lit one.
        run(8);
        const fading = frame()[cAt].alpha;
        expect(fading).toBeGreaterThan(lit);
        expect(fading).toBeLessThan(before.nodes[cAt].alpha);

        run(30);
        expect(frame()[cAt].alpha).toBeGreaterThan(before.nodes[cAt].alpha);
        expect(frame()[aAt].alpha).toBeLessThan(before.nodes[aAt].alpha / 2);
      });

      it("lets go when the community view opens under a still pointer", () => {
        const { canvas, before, aAt, view } = setUp({ moving: true });
        const a = before.nodes[aAt].arcs[0];
        fireEvent.pointerMove(canvas, { clientX: a.x, clientY: a.y });
        run(20);

        view.rerender(<HeroNetwork window={TRIO} labelled={false} stage />);
        run(2);

        const alphas = frame().map((path) => path.alpha);
        expect(Math.min(...alphas)).toBeGreaterThan(
          Math.min(...before.nodes.map((path) => path.alpha)) * 0.9,
        );
      });

      it("lets go when the page pauses, rather than freezing half-dimmed", () => {
        const { canvas, before, aAt, view } = setUp({ moving: true });
        const a = before.nodes[aAt].arcs[0];
        fireEvent.pointerMove(canvas, { clientX: a.x, clientY: a.y });
        run(8);

        view.rerender(<HeroNetwork window={TRIO} labelled={false} paused />);

        expect(frame().map((path) => path.alpha)).toEqual(
          before.nodes.map((path) => path.alpha),
        );
      });
    });
  });

  /**
   * The whole feature, end to end: a click on a dot puts light on the wire.
   *
   * A burst arm leaves at `p = 0` and the envelope is zero there, so this pumps
   * frames rather than asserting on the click itself — a signal that appeared
   * fully formed at its sender's own centre would be the bug this catches.
   * `hero-signals.spec.ts` holds what the arms are; this holds that the click
   * reaches them at all.
   */
  it("bursts light along the graph window's edges when a node is clicked", () => {
    giveCanvasABox();
    const clock = frameClock();
    try {
      const { getByTestId } = render(
        <HeroNetwork window={WITH_EDGE} labelled={false} />,
      );
      const canvas = getByTestId("hero-network");
      const dots = drawnNodes();
      expect(dots.length).toBeGreaterThan(0);

      fireEvent.pointerDown(canvas, { clientX: dots[0].x, clientY: dots[0].y });

      recorder.paths.length = 0;
      for (let i = 0; i < 40; i++) clock.step();

      /*
        A signal's wake: one stroked line, round-capped and wider than the hairline
        a backbone edge is drawn with.

        This used to look for a halo disc — filled, one arc, wider than a node.
        That halo is gone: it read as a circular glow around every signal and is
        not in the design, so the wake is now the whole of what a plain signal
        draws.
      */
      const wakes = recorder.paths.filter(
        (path) =>
          path.stroked &&
          path.cap === "round" &&
          path.arcs.length === 0 &&
          path.lines.length === 1 &&
          path.width > 1,
      );
      expect(wakes.length).toBeGreaterThan(0);
    } finally {
      clock.restore();
    }
  });
});
