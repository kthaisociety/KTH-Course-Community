"use client";

import { useEffect, useRef } from "react";
import type { GraphWindow } from "../api/queries";
import {
  computeEmphasis,
  type Emphasis,
  edgeShade,
  HOVER_DWELL,
  HOVER_SECONDS,
  hoverDim,
  shadeOf,
} from "../lib/hero-emphasis";
import { fallbackRects, type Rect, SAFETY } from "../lib/hero-keepout";
import {
  advanceField,
  burstAt,
  createField,
  type FieldNode,
  hitTest,
  type Signal,
  type SignalPaint,
  signalPaint,
  syncField,
} from "../lib/hero-signals";
import {
  blendViews,
  FALLBACK_NODE_COLOR_VAR,
  type GraphWindowView,
  NO_SIGNAL,
  NODE_COLOR_VARS,
  NODE_RADIUS,
  projectCommunityStage,
  projectGraphWindow,
  type ScreenNode,
  type StageInsets,
  VISIBLE,
} from "../lib/neighbourhood-view";

/**
 * The network behind the hero copy: the **real community graph**, always.
 *
 * It used to draw a synthetic Halton field of invented dots and cross-fade to
 * the real graph only if a member asked for it. Both halves of that were wrong.
 * An illustration of a community is not the community, and the community is not
 * something a person should have to ask to see, so there is one thing on this
 * canvas now — a bounded window on the stored graph:
 *
 * - a visitor's **graph window** is centred on the community origin;
 * - a member's is the same window with one node flagged as theirs, so the
 *   picture is the same and only "You" is added (`CONTEXT.md`).
 *
 * **Find your dot** swaps nothing and rearranges nothing. The graph is already
 * on screen; the flow labels the viewer's own node, and the reveal is the pulse
 * and the label appearing, on the one node that stops drifting while the label
 * is up.
 *
 * What does move is the **camera**. Behind the copy the graph only has the
 * canvas the headline leaves over, so the **community view** — `stage` — has
 * the copy step aside and draws the same window centred and scaled to fit. The
 * artboard has no such view: its words at :814 are *"the graph never moves: the
 * dot grows and pulses in place"*, written for a synthetic field that fills the
 * frame by construction. A real community does not, and a member whose dot was
 * above the canvas could be told it was theirs without being shown it. Every
 * node keeps its place relative to every other; only where the whole picture
 * sits, and how big, changes.
 *
 * **The graph is alive, and that is a decision rather than a default.** Nodes
 * drift inside a ±5px box around where the projection put them, signals travel
 * along backbone edges, and a click fans one out along every backbone edge that
 * node has inside the drawn graph window.
 * The previous version of this file argued the opposite at length — that a
 * signal along a **backbone edge** would give it "a social meaning the data
 * does not have", and that a travelling signal would mean a frame loop that
 * never stops — and **ADR 0006 reverses both**. The edge is still not a
 * friendship, in the data or in `CONTEXT.md`; what the canvas asserts is only
 * that this is a community and things move through it, which is true, and the
 * still version of this hero made its most expensive feature indistinguishable
 * from a background image. The frame loop is real, and it is bounded by gates
 * rather than by having nothing to draw: it runs only while the hero is on
 * screen, un-paused, un-hidden, and motion is allowed. That is a weaker
 * guarantee than "painted once" and it is the price the ADR names.
 *
 * **Node appearance is drawn, and the third axis is the thing that moves.** A
 * node draws its `style` as a shape and its `signalStyle` as the wake its
 * signals leave — the third and last **personalization tier**, and the only
 * axis a member reaches by reviewing their entire transcript. Every node
 * signals; the tier picks the style and never whether it goes. The standing
 * still marks below (`FADE_RINGS`, `COMET_SEGMENTS`, `DASHED_RING`) are kept as
 * the **reduced-motion** form of the same three styles, so a member who chose
 * one still sees what they chose on a machine that has asked for stillness.
 *
 * **Depth and the highlight are ADR 0013.** Nodes and edges are shaded by
 * hops from the community's middle — the same for every reader, never from the
 * reader's own node — and every node stays one size, because size by degree
 * would rank people by when they joined. Resting a pointer on a node (or
 * tapping it) highlights it and the nodes it shares a backbone edge with, and
 * steps the rest back. `hero-emphasis.ts` derives both from the window alone;
 * this file eases and paints them.
 *
 * The model — drift, spawn, relay, burst, trail geometry — lives in
 * `hero-signals.ts` as a pure function of the view and the elapsed time, seeded
 * from node and edge identity with no `Math.random()` anywhere. This file
 * measures, projects, paints, and owns the gates.
 *
 * Everything the projection derives — the scale, the anchor, the screen
 * coordinates, the keep-out push — is thrown away on the next resize. None of
 * it is ever sent back, and neither is a pixel of the drift. The measuring
 * below is what the derivation is a function of: one padded rect per rendered
 * content block, per line for a text block, so a resize or a font swap
 * re-derives rather than drifts.
 */

/** `PAL.dotA` and `PAL.lineA` from the Landing artboard's palette. */
const NODE_ALPHA = 0.82;
const EDGE_ALPHA = 0.26;

/**
 * A hovered node's own edges, at full highlight: behind the hero copy, and in
 * the **community view**.
 *
 * Quieter behind the copy, because there a lit edge is drawn in the same tint
 * as the headline's accent words (`--cc-brand`, in both themes) and must not
 * compete with them; with the copy stepped aside, the graph is the subject.
 */
const HIGHLIGHT_EDGE_ALPHA_HERO = 0.5;
const HIGHLIGHT_EDGE_ALPHA_STAGE = 0.72;

/** How much bigger the hovered node is drawn, at full highlight. */
const HIGHLIGHT_GROW = 0.25;

/**
 * How near a hovering pointer has to be to a node, in px.
 *
 * Tighter than the click's 20px. A click is somebody aiming; a hover is a
 * pointer that may only be passing on its way to the search bar, and at 20px
 * the hit discs of a full hero cover about a fifth of it.
 */
const HOVER_RADIUS = NODE_RADIUS + 6;

/** The gap erased between a node and the edges that meet it, in px. */
const NODE_GAP = 2;

/**
 * How far, in CSS pixels, a finger may wander between down and up and still
 * count as a tap. Past it the touch is a swipe, and a swipe lights nothing.
 */
const TAP_SLOP = 10;

/**
 * A diamond's half-diagonal, as a multiple of `NODE_RADIUS`.
 *
 * Chosen so the square covers the same area as the circle it replaces: a square
 * of diagonal `d` has area `d^2 / 2`, so matching `pi * r^2` gives
 * `d = r * sqrt(2 * pi)` and a half-diagonal of `r * sqrt(pi / 2)`, about 1.25.
 * Without it a diamond inscribed in the same radius reads as a markedly smaller
 * node, and a member who picked a shape would appear to have shrunk.
 */
const DIAMOND_REACH = Math.sqrt(Math.PI / 2);

/**
 * How far down from the header the seam taper reaches, in px.
 *
 * About the header's own 66px, so the lines fade over the same distance as the
 * bar they would otherwise appear to run behind.
 */
export const SEAM_TAPER = 64;

/**
 * The taper's depth on a canvas `height` px tall.
 *
 * Capped at a quarter of the canvas so a very short hero keeps most of its
 * lines; every frame the landing page actually lays out is tall enough for the
 * full `SEAM_TAPER`.
 */
export function seamTaperDepth(height: number) {
  return Math.min(SEAM_TAPER, height / 4);
}

/**
 * Canvas the **community view** keeps free of the fitted community, in px.
 *
 * The top is the seam taper's depth, so a community that fits is drawn below
 * the band where lines dissolve and loses none of them. The bottom is the
 * caption and the way back, which `landing.tsx` lays over the canvas there.
 */
export const STAGE_INSETS: StageInsets = { top: SEAM_TAPER, bottom: 112 };

/**
 * How long the camera takes between the hero and the community view, in
 * seconds. Long enough to read as one move — the community pulling back into
 * view — and short enough that nobody waits for it.
 */
const STAGE_SECONDS = 0.9;

/**
 * How far into the move the community lights up, as a fraction.
 *
 * A burst from the reader's own node — or the community's first, for a visitor
 * — sent while the camera is still settling, so the lines are seen to carry
 * something the moment they are all on screen.
 */
const STAGE_ARRIVAL = 0.55;

/** Slow out of the hero, slow into the community view. */
function easeInOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** How much fainter than its node a standing-still signal mark is drawn. */
const SIGNAL_ALPHA = 0.5;

/**
 * `fade`: concentric rings, each fainter and wider than the last — a trail that
 * has spread out and gone soft rather than one caught mid-flight.
 *
 * Radii are multiples of `NODE_RADIUS`, so the whole mark scales with the dot.
 */
const FADE_RINGS = [
  { reach: 1.9, alpha: 0.34 },
  { reach: 2.9, alpha: 0.19 },
  { reach: 3.9, alpha: 0.1 },
];

/**
 * `comet`: a tapering trail behind the node, as segments of falling width and
 * alpha. `from`/`to` are distances from the node centre in multiples of
 * `NODE_RADIUS`; the head is nearest the node and the tail thins away from it.
 */
const COMET_SEGMENTS = [
  { from: 1.1, to: 2.5, width: 1.7, alpha: 0.62 },
  { from: 2.5, to: 3.9, width: 1.2, alpha: 0.36 },
  { from: 3.9, to: 5.4, width: 0.8, alpha: 0.16 },
];

/** `dashed`: one broken ring, as a radius multiple and a dash pattern in px. */
const DASHED_RING = { reach: 2.4, dash: [2.2, 2.6], alpha: 0.55, width: 1.1 };

type Scene = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  root: HTMLElement;
  w: number;
  h: number;
  dpr: number;
  raf: number;
  reduced: boolean;
  /** Seconds the pulse has been running, and only ever while it is running. */
  pulse: number;
  last: number;
  /** Find your dot has succeeded: the viewer's own node gets a label. */
  labelled: boolean;
  /** The page is handing itself over to Explore; nothing on this canvas moves. */
  paused: boolean;
  /** The hero is on screen. Assumed true where there is no IntersectionObserver. */
  onScreen: boolean;
  window: GraphWindow | null;
  /** The window behind the hero copy, and for the community view. */
  rest: GraphWindowView | null;
  staged: GraphWindowView | null;
  /** The measured copy, which only the hero's own projection keeps clear of. */
  keepOut: Rect[];
  /** Whether the community view is what is being shown, or headed for. */
  stage: boolean;
  /** 0 behind the copy, 1 in the community view, and the camera's progress between. */
  blend: number;
  /** What is on the canvas now: `rest`, `staged`, or part of the way between. */
  view: GraphWindowView | null;
  /** Drift and signals: the only mutable state on this canvas. */
  field: ReturnType<typeof createField>;
  /** The viewer's node id, so the loop can hold it still while it is labelled. */
  viewerId: string | null;
  /** The cursor last written to the canvas, so it is written only on a change. */
  cursor: string;
  /** Shade and adjacency per node, derived from the window alone. */
  emphasis: Emphasis;
  /** The node the highlight is headed for, or `null` for none. */
  hoverId: string | null;
  /** A node the pointer has come to rest on, before `HOVER_DWELL` has passed. */
  pendingId: string | null;
  /** Seconds the pointer has rested on `pendingId`. */
  pendingFor: number;
  /**
   * The dwell, where no frame loop is counting it — above all under reduced
   * motion. `null` when none is armed.
   */
  dwellTimer: ReturnType<typeof setTimeout> | null;
  /**
   * The node the highlight is about now. It lags `hoverId`: it keeps the old
   * node while the highlight fades out, so the adjacent nodes dim rather than snap,
   * and only then takes the new one.
   */
  highlightId: string | null;
  /** The highlight's strength, 0..1. */
  highlight: number;
  /**
   * Start and stop the frame loop. They close over the frame callback, so the
   * effect that builds it hands them back here for the props effects to use.
   */
  startLoop?: () => void;
  stopLoop?: () => void;
};

/**
 * The keep-out: one padded rect per content block rather than one box around
 * them all, measured off the real rendered elements so a centred headline in a
 * wide column does not claim the empty sides.
 */
function measureRects(root: HTMLElement, canvas: HTMLCanvasElement): Rect[] {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return [];
  const out: Rect[] = [];
  const push = (r: DOMRect) => {
    if (!r.width || !r.height) return;
    out.push({
      x: r.left - box.left - SAFETY,
      y: r.top - box.top - SAFETY,
      w: r.width + SAFETY * 2,
      h: r.height + SAFETY * 2,
    });
  };

  for (const el of root.querySelectorAll<HTMLElement>("[data-hero-clear]")) {
    // A text block reserves its actual lines, not the width of its box.
    if (!el.children.length && el.textContent?.trim()) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = range.getClientRects();
      if (lines.length) {
        for (const line of lines) push(line);
        continue;
      }
    }
    push(el.getBoundingClientRect());
  }
  return out;
}

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Every colour the frame needs, read from the `--cc-*` tokens in one pass.
 *
 * `getComputedStyle` is the expensive half, so it is called once a frame rather
 * than once a node — a 150-node window would otherwise force 150 style
 * recalculations every 16ms.
 */
type Palette = {
  line: string;
  ink: string;
  surface: string;
  node: Record<string, string>;
};

function readPalette(canvas: HTMLCanvasElement): Palette {
  const style = getComputedStyle(canvas);
  const read = (name: string) =>
    style.getPropertyValue(name).trim() || "currentColor";
  const node: Record<string, string> = {};
  // The six palette tokens plus the one every unconfigured node draws in, which
  // today is all of them.
  for (const variable of [
    ...Object.values(NODE_COLOR_VARS),
    FALLBACK_NODE_COLOR_VAR,
  ]) {
    node[variable] = read(variable);
  }
  return {
    // A grey rather than a brand tint, so the nodes are the only blue on the
    // canvas and the edges read as quiet structure on white and on deep blue
    // alike (`docs/design_ref/2026-12-08/README.md`: Brand Blue is the single
    // accent).
    line: read("--cc-muted"),
    ink: read("--cc-ink"),
    surface: read("--cc-surface"),
    node,
  };
}

function nodeColour(palette: Palette, colorVar: string) {
  return palette.node[colorVar] ?? palette.node[FALLBACK_NODE_COLOR_VAR];
}

/**
 * Re-derive where the window lands, for the frame as it is now.
 *
 * Called on every relayout and whenever a read answers, so the projection is
 * always a function of the current frame — which is why it can be thrown away
 * and why none of it is ever persisted.
 *
 * The field is pointed at the result rather than rebuilt from it: **reproject,
 * do not reset**. A resize keeps every node's wander and every signal's
 * progress, because the people did not change; a refetch mints new ids and so
 * clears, because different ids are different people-slots. `syncField` is
 * where both of those fall out of one rule.
 */
function refreshView(scene: Scene) {
  const measured = measureRects(scene.root, scene.canvas);
  scene.keepOut = measured.length ? measured : fallbackRects(scene.w, scene.h);
  scene.rest = scene.window
    ? projectGraphWindow({
        window: scene.window,
        width: scene.w,
        height: scene.h,
        keepOut: scene.keepOut,
      })
    : null;
  scene.staged = scene.window
    ? projectCommunityStage({
        window: scene.window,
        width: scene.w,
        height: scene.h,
        insets: STAGE_INSETS,
      })
    : null;
  showBlend(scene);
  scene.viewerId =
    scene.field.nodes.find((node) => node.node.isViewer)?.node.id ?? null;
}

/**
 * Point the field at wherever the camera is between the hero and the community
 * view.
 *
 * The keep-out goes with it. In the community view the copy has stepped aside
 * and there is nothing to keep clear of; it is dropped as soon as the camera
 * leaves the hero and restored only once it is all the way back, because
 * `landing.tsx` fades the copy out first and in last.
 */
function showBlend(scene: Scene) {
  scene.view =
    scene.rest && scene.staged
      ? blendViews(scene.rest, scene.staged, easeInOut(scene.blend))
      : null;
  syncField(
    scene.field,
    scene.view,
    scene.blend > 0 ? [] : scene.keepOut,
    scene.w,
  );
}

/**
 * Put the camera where it is headed, at once, and paint it.
 *
 * For whenever no frame loop is going to carry it there: reduced motion, a
 * hidden tab, a hero scrolled away. A move nobody is watching, or has asked not
 * to watch, is not worth leaving the canvas on the wrong picture — and a camera
 * stranded part of the way back would leave the keep-out off with the copy
 * already returned, drawing lines across the headline.
 */
function settleBlend(scene: Scene) {
  scene.blend = scene.stage ? 1 : 0;
  showBlend(scene);
  draw(scene);
}

/**
 * Move the camera one frame towards wherever it is headed. True if it moved.
 */
function stepBlend(scene: Scene, dt: number): boolean {
  const target = scene.stage ? 1 : 0;
  if (scene.blend === target) return false;
  const before = scene.blend;
  const step = dt / STAGE_SECONDS;
  scene.blend = scene.stage
    ? Math.min(1, before + step)
    : Math.max(0, before - step);
  if (scene.stage && before < STAGE_ARRIVAL && scene.blend >= STAGE_ARRIVAL) {
    const from =
      scene.field.nodes.find((node) => node.node.isViewer) ??
      scene.field.nodes[0];
    if (from) burstAt(scene.field, from);
  }
  return true;
}

/**
 * Move the hover highlight one frame on.
 *
 * Three rules, in order. A pointer resting on a node is only *pending* until
 * `HOVER_DWELL` has passed, so one crossing the hero lights nothing. A
 * highlight moving from one node to another fades all the way out before it
 * comes back in on the new one, rather than swapping the whole lit set in one
 * frame. And it eases in and out over `HOVER_SECONDS`, settling exactly on 0
 * or 1.
 */
function stepHighlight(scene: Scene, dt: number) {
  if (scene.pendingId !== null) {
    scene.pendingFor += dt;
    if (scene.pendingFor >= HOVER_DWELL) {
      scene.hoverId = scene.pendingId;
      scene.pendingId = null;
    }
  }
  const step = dt / HOVER_SECONDS;
  if (scene.highlightId !== scene.hoverId && scene.highlight > 0) {
    scene.highlight = Math.max(0, scene.highlight - step);
    if (scene.highlight > 0) return;
  }
  scene.highlightId = scene.hoverId;
  scene.highlight =
    scene.hoverId === null ? 0 : Math.min(1, scene.highlight + step);
}

/**
 * Put the highlight where it is headed, at once.
 *
 * For wherever no frame loop is going to carry it there — the same reason
 * `settleBlend` exists. A loop stopped part of the way through a fade would
 * otherwise leave the graph frozen half-dimmed.
 */
function settleHighlight(scene: Scene) {
  if (scene.pendingId !== null) scene.hoverId = scene.pendingId;
  scene.pendingId = null;
  scene.highlightId = scene.hoverId;
  scene.highlight = scene.hoverId === null ? 0 : 1;
}

/** Drop the highlight outright. The caller repaints. */
function clearHover(scene: Scene) {
  cancelDwell(scene);
  scene.hoverId = null;
  scene.pendingId = null;
  scene.highlightId = null;
  scene.highlight = 0;
}

function cancelDwell(scene: Scene) {
  if (scene.dwellTimer === null) return;
  clearTimeout(scene.dwellTimer);
  scene.dwellTimer = null;
}

/** Settle the highlight and repaint, but only if what is drawn changed. */
function landHighlight(scene: Scene) {
  const id = scene.highlightId;
  const strength = scene.highlight;
  settleHighlight(scene);
  if (scene.highlightId !== id || scene.highlight !== strength) draw(scene);
}

/**
 * Ask for the highlight to be on `id`, or on nothing.
 *
 * Letting go starts at once; lighting waits for `HOVER_DWELL`, unless `now` —
 * a tap, which is somebody choosing a node rather than passing it.
 *
 * With a frame loop running, `stepHighlight` counts the dwell and eases the
 * rest. Without one, which above all means reduced motion, a timer counts the
 * dwell and the change is a cut — but the dwell is kept, because a pointer
 * crossing the hero would otherwise snap the whole graph dim and back once
 * for every node it passed, which is exactly the flashing a reader who asked
 * for stillness should be spared. Nothing is repainted unless what is drawn
 * changes, so a mouse moving over the canvas costs nothing.
 *
 * Reduced motion keeps the highlight and loses only the fade. Like everything
 * else on this canvas it is decoration — the lines already show which nodes
 * share one, this only makes it easier to see — but it is not motion, so a
 * machine that asked for stillness has no reason to be refused it.
 */
function requestHover(scene: Scene, id: string | null, now = false) {
  if (id === null || id === scene.hoverId || now) {
    scene.pendingId = null;
    scene.hoverId = id;
  } else if (id !== scene.pendingId) {
    scene.pendingId = id;
    scene.pendingFor = 0;
    cancelDwell(scene);
  }
  if (scene.raf) {
    cancelDwell(scene);
    return;
  }
  if (scene.pendingId === null) {
    cancelDwell(scene);
    landHighlight(scene);
    return;
  }
  if (scene.dwellTimer !== null) return;
  scene.dwellTimer = setTimeout(() => {
    scene.dwellTimer = null;
    // A loop that started in the meantime has taken the dwell over.
    if (!scene.raf) landHighlight(scene);
  }, HOVER_DWELL * 1000);
}

function resize(scene: Scene) {
  const box = scene.canvas.parentElement?.getBoundingClientRect();
  if (!box) return;
  const w = Math.max(320, Math.round(box.width));
  const h = Math.max(220, Math.round(box.height));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (w === scene.w && h === scene.h && dpr === scene.dpr) return;
  scene.w = w;
  scene.h = h;
  scene.dpr = dpr;
  scene.canvas.width = Math.round(w * dpr);
  scene.canvas.height = Math.round(h * dpr);
}

/**
 * One frame.
 *
 * Everything is drawn from the **field** rather than from the view, including
 * under reduced motion — there the field is simply never advanced, so every
 * node sits exactly on the home the projection gave it and every edge keeps the
 * clearance the projection sampled. One set of loops, one set of coordinates,
 * and no second code path that only runs on somebody else's machine.
 */
function draw(scene: Scene) {
  const { ctx, view, field } = scene;
  ctx.setTransform(scene.dpr, 0, 0, scene.dpr, 0, 0);
  ctx.clearRect(0, 0, scene.w, scene.h);
  // Nobody has joined yet, or the read has not answered. An empty community
  // draws as an empty hero: the copy reads perfectly well on `--cc-pg` alone,
  // and there is nothing here that may invent a node to fill the frame.
  if (!view) return;

  const palette = readPalette(scene.canvas);

  const { emphasis, highlightId, highlight } = scene;
  const dim = (id: string) => hoverDim(emphasis, highlightId, highlight, id);
  const highlighted =
    highlightId === null ? null : field.nodeById.get(highlightId);
  const highlightColour = highlighted
    ? nodeColour(palette, highlighted.node.colorVar)
    : palette.line;
  const highlightEdgeAlpha =
    HIGHLIGHT_EDGE_ALPHA_HERO +
    (HIGHLIGHT_EDGE_ALPHA_STAGE - HIGHLIGHT_EDGE_ALPHA_HERO) *
      easeInOut(scene.blend);

  // The artboard's own weights: `PAL.lineA` for a backbone edge, `PAL.dotA` for
  // a node, each multiplied by how clear of the copy it landed — and by its
  // shade (`hero-emphasis.ts`), so the rim of the community recedes.
  //
  // The hovered node's own edges are drawn in its colour instead of the grey,
  // stronger as the highlight comes in. Every other edge dims with the fainter
  // of its two ends, so an edge between two lit adjacent nodes stays lit too.
  for (const edge of field.edges) {
    if (edge.clearance <= VISIBLE) continue;
    const fromId = edge.from.node.id;
    const toId = edge.to.node.id;
    const own =
      highlighted != null && (fromId === highlightId || toId === highlightId);
    const quiet =
      EDGE_ALPHA *
      edgeShade(emphasis, fromId, toId) *
      Math.min(dim(fromId), dim(toId));
    if (own) {
      ctx.strokeStyle = highlightColour;
      ctx.lineWidth = 1 + 0.25 * highlight;
      ctx.globalAlpha =
        edge.clearance * (quiet + (highlightEdgeAlpha - quiet) * highlight);
    } else {
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 1;
      ctx.globalAlpha = edge.clearance * quiet;
    }
    ctx.beginPath();
    ctx.moveTo(edge.from.x, edge.from.y);
    ctx.lineTo(edge.to.x, edge.to.y);
    ctx.stroke();
  }
  ctx.lineWidth = 1;

  clearAroundNodes(scene);

  // Signals go under the nodes, so a trail never sits on top of the dot it
  // belongs to. Two passes rather than one interleaved loop, because a node
  // drawn after its own signal would still be drawn before the *next* node's.
  //
  // A travelling signal rides an edge, so it is drawn before the seam taper and
  // dissolves with the line it is on. A standing mark is part of how one node
  // looks, so it is drawn after and keeps its full strength, like the node.
  if (!scene.reduced) {
    for (const signal of field.signals) {
      // A signal rides an edge, so it is shaded with the edge, and steps back
      // with it under a hover rather than running bright along a line that
      // has dimmed to nothing.
      drawSignal(
        scene,
        palette,
        signal,
        edgeShade(emphasis, signal.fromId, signal.toId) *
          Math.min(dim(signal.fromId), dim(signal.toId)),
      );
    }
  }

  taperHeaderSeam(scene);

  if (scene.reduced) {
    for (const node of field.nodes) {
      if (node.clearance <= VISIBLE || node.node.signalStyle === NO_SIGNAL)
        continue;
      drawSignalMark(scene, palette, node);
    }
  }

  for (const node of field.nodes) {
    if (node.clearance <= VISIBLE) continue;
    const id = node.node.id;
    // The hovered node comes up to full strength and grows a little, so it
    // reads as the one the highlight is about. No ring: that is the reveal's
    // mark, and a second ring meaning something else would blur it.
    const lift = id === highlightId ? highlight : 0;
    const rest = NODE_ALPHA * shadeOf(emphasis, id) * dim(id);
    ctx.globalAlpha = node.clearance * (rest + (1 - rest) * lift);
    ctx.fillStyle = nodeColour(palette, node.node.colorVar);
    ctx.strokeStyle = ctx.fillStyle;
    drawNodeShape(
      ctx,
      node.x,
      node.y,
      NODE_RADIUS * (1 + HIGHLIGHT_GROW * lift),
      node.node.style,
    );
  }

  if (scene.labelled) {
    const you = field.nodes.find((node) => node.node.isViewer);
    // The same gate as every other mark. Their node is normally pushed clear
    // and this passes; when the copy left the push nowhere to go it does not,
    // and the reveal goes with the dot rather than being drawn over the
    // headline on its own.
    if (you && you.clearance > VISIBLE) drawYou(scene, palette, you);
  }
  ctx.globalAlpha = 1;
}

/**
 * Erase a thin gap around every node, so its edges stop just short of it.
 *
 * Without it every edge ran into the middle of its dots, and at a 4px radius
 * the line was visibly under the fill at the alpha the node is drawn with —
 * the knotted look of a generic plexus background. A gap of `NODE_GAP` makes
 * each node a crisp mark sitting *on* the network rather than threaded by it.
 *
 * Erased with `destination-out` for the reason the seam taper is: the canvas is
 * transparent on `--cc-pg`, so the page shows through in both themes without
 * a colour having to be re-read. It runs after the edges and before anything
 * else, so it removes only line: never a node, a standing mark, the reveal, or
 * a signal, which rides on top of it into the node it is arriving at.
 */
function clearAroundNodes(scene: Scene) {
  const { ctx, field } = scene;
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = "#000";
  for (const node of field.nodes) {
    if (node.clearance <= VISIBLE) continue;
    // As strong as the node is visible: a node fading out at the copy's edge
    // takes its gap with it rather than leaving a hole in other lines.
    ctx.globalAlpha = node.clearance;
    ctx.beginPath();
    ctx.arc(node.x, node.y, NODE_RADIUS + NODE_GAP, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

/**
 * Dissolve the lines that run off the top of the canvas, where it meets the
 * header.
 *
 * The hero is a crop of a bigger network on every side — the artboard says so
 * itself, `docs/design_ref/2026-12-08/Course Community - Landing.dc.html`
 * `layoutViz`: "edges and signals cross the edges". On three sides that reads
 * as continuation. On the fourth the canvas ends at the header's bottom rule,
 * and a line cut there reads as passing *behind* the navigation bar instead.
 *
 * So everything drawn so far — backbone edges and travelling signals — is
 * erased along a gradient: gone at the top edge, untouched from `SEAM_TAPER`
 * down. It is called before the nodes are drawn, and that ordering is the whole
 * of the guarantee: **no node, standing signal mark or reveal is ever dimmed by
 * it.** A node is somebody, and a header treatment may not decide how visible
 * they are.
 *
 * This is deliberately presentation and not layout. The first attempt at the
 * seam put a full-width strip into the per-node keep-out, which pushed upper
 * nodes off the canvas and hid real members. Nothing here reads or moves a
 * position: the projection, the keep-out, the camera and the hit test are all
 * exactly what they were.
 *
 * Erasing rather than drawing over is what keeps it theme-proof. The canvas is
 * transparent on `--cc-pg`, so `destination-out` leaves the page showing
 * through; a gradient painted in the page colour would have to be re-resolved
 * on every theme change and would still be wrong over anything else.
 *
 * A browser with no gradients keeps the hard crop, which is what it had.
 */
function taperHeaderSeam(scene: Scene) {
  const { ctx } = scene;
  const depth = seamTaperDepth(scene.h);
  const gradient = ctx.createLinearGradient?.(0, 0, 0, depth);
  if (!gradient || typeof ctx.fillRect !== "function") return;
  // Only the alpha matters to `destination-out`; the colour is never seen.
  gradient.addColorStop(0, "rgba(0, 0, 0, 1)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, scene.w, depth);
  ctx.globalCompositeOperation = "source-over";
}

/**
 * One node's shape, at `radius`, in whatever style it carries.
 *
 * The Landing artboard has no geometry for these — its own canvas is the older
 * synthetic field, where every node is `ctx.arc(...)` and the only shapes are
 * dots. `cc-store.js` names the three styles and stops there. So the shapes are
 * defined here, and they are defined by what makes them tell apart at a
 * four-pixel radius:
 *
 * - `solid` is the filled dot, which is also what an unconfigured node draws.
 * - `ring` is the same circle stroked and left hollow, so it reads as lighter
 *   without reading as further away.
 * - `diamond` is a square on its point, sized by `DIAMOND_REACH` to hold the
 *   same visual weight as the circle.
 *
 * `ctx.fillStyle` and `ctx.strokeStyle` are the caller's: this traces and paints
 * a shape, it does not decide a colour.
 */
function drawNodeShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  style: ScreenNode["style"],
) {
  if (style === "ring") {
    ctx.lineWidth = Math.max(1, radius * 0.36);
    ctx.beginPath();
    // Inset by half the stroke so the ring occupies the same footprint as the
    // filled dot rather than spilling `lineWidth / 2` beyond it.
    ctx.arc(x, y, Math.max(0.5, radius - ctx.lineWidth / 2), 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  if (style === "diamond") {
    const reach = radius * DIAMOND_REACH;
    ctx.beginPath();
    ctx.moveTo(x, y - reach);
    ctx.lineTo(x + reach, y);
    ctx.lineTo(x, y + reach);
    ctx.lineTo(x - reach, y);
    ctx.closePath();
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * A signal in flight, in the wake its sender's `signalStyle` chose.
 *
 * `hero-signals.ts` has already decided everything: where the head is, how
 * bright it is, how far the wake runs, and what shape it is. This traces the
 * result. The one decision left here is the colour, and it is the **sending
 * node's** — the signal is theirs, so it draws in the colour their dot draws
 * in and no other.
 *
 * `signalPaint` folds the edge's clearance into every alpha it returns, so this
 * needs no clearance check of its own: a signal running under the copy arrives
 * already faded to nothing, and one under a copy the push could not clear
 * arrives at zero and is not returned at all.
 */
function drawSignal(
  scene: Scene,
  palette: Palette,
  signal: Signal,
  /** The shade and hover dim of the edge this signal rides, multiplied. */
  weight = 1,
) {
  const { ctx } = scene;
  const paint = signalPaint(scene.field, signal, { dim: scene.labelled });
  if (!paint) return;
  const colour = nodeColour(palette, paint.colorVar);

  ctx.fillStyle = colour;
  ctx.strokeStyle = colour;

  // The head has no halo. It used to carry three filled discs of falling alpha
  // out to a 14px radius, which read as a circular glow around every signal and
  // is not in the design. The head is the bright end of the trail and nothing
  // else.
  if (paint.trail) {
    drawTrail(ctx, colour, paint.trail, paint.dash, weight);
    ctx.strokeStyle = colour;
  }

  if (paint.dash) ctx.setLineDash?.(paint.dash);
  ctx.lineCap = "round";
  for (const stroke of paint.strokes) {
    ctx.globalAlpha = stroke.alpha * weight;
    ctx.lineWidth = stroke.width;
    ctx.beginPath();
    ctx.moveTo(stroke.fromX, stroke.fromY);
    ctx.lineTo(stroke.toX, stroke.toY);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
  // Every later stroke on this frame — the next signal's, an edge, the pulse
  // ring — is solid, so the pattern is cleared here rather than trusted to be
  // reset by whoever comes next.
  if (paint.dash) ctx.setLineDash?.([]);

  ctx.lineWidth = 1;
  for (const ring of paint.rings) {
    ctx.globalAlpha = ring.alpha * weight;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * `#rrggbb` as `"r, g, b"`, or `null` for anything this cannot read.
 *
 * Every colour a node draws in is a `--cc-node-*` or `--cc-brand`, and all
 * seven are plain six-digit hex in `globals.css`. Three-digit hex is accepted
 * because it is the one other form a hand-edited token plausibly takes. A
 * palette read that found nothing returns `"currentColor"`, which is why this
 * has to be allowed to fail rather than assume.
 */
function rgbChannels(colour: string): string | null {
  const hex = colour.trim();
  if (!hex.startsWith("#")) return null;
  const digits = hex.slice(1);
  const full =
    digits.length === 3
      ? digits
          .split("")
          .map((d) => d + d)
          .join("")
      : digits;
  if (full.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const channel = (at: number) => Number.parseInt(full.slice(at, at + 2), 16);
  return `${channel(0)}, ${channel(2)}, ${channel(4)}`;
}

/**
 * The wake, as one stroke through one gradient.
 *
 * This replaces eight equal sub-strokes each drawn under its own
 * `globalAlpha`, which is what used to make a signal read as a row of crumbs:
 * round caps on segments that abut end to end overlap by half a line width at
 * every joint, and two different alphas overlapping composite to a darker bead
 * — eight beads, with eight flat brightness steps between them. One stroke has
 * no joints, so it has neither.
 *
 * `createLinearGradient` needs a colour whose alpha it can vary, and
 * `hero-signals.ts` long carried a note saying that was unaffordable because
 * every colour here is an opaque token. It is not: the tokens are hex, so the
 * channels come off them directly. A colour that will not parse — a palette
 * read that failed, and so returned `currentColor` — falls back to the flat
 * stroke it would have had anyway, at the head's own alpha.
 */
function drawTrail(
  ctx: CanvasRenderingContext2D,
  colour: string,
  trail: NonNullable<SignalPaint["trail"]>,
  dash: number[] | null,
  /** The signal's weight: every alpha on the wake is multiplied by it. */
  weight = 1,
) {
  const channels = rgbChannels(colour);
  const head = (trail.stops.at(-1)?.alpha ?? 1) * weight;

  if (channels === null) {
    ctx.globalAlpha = head;
    ctx.strokeStyle = colour;
  } else {
    ctx.globalAlpha = 1;
    const gradient = ctx.createLinearGradient?.(
      trail.fromX,
      trail.fromY,
      trail.toX,
      trail.toY,
    );
    if (!gradient) {
      ctx.globalAlpha = head;
    } else {
      for (const stop of trail.stops) {
        gradient.addColorStop(
          stop.at,
          `rgba(${channels}, ${stop.alpha * weight})`,
        );
      }
      ctx.strokeStyle = gradient;
    }
  }

  ctx.lineWidth = trail.width;
  // Round, and only here: one stroke's caps are its two ends, so there are no
  // interior joints for them to bead at. It is what rounds the head's tip.
  ctx.lineCap = "round";
  if (dash) ctx.setLineDash?.(dash);
  ctx.beginPath();
  ctx.moveTo(trail.fromX, trail.fromY);
  ctx.lineTo(trail.toX, trail.toY);
  ctx.stroke();
  if (dash) ctx.setLineDash?.([]);
  ctx.lineCap = "butt";
  ctx.globalAlpha = 1;
}

/**
 * The **reduced-motion** form of a node's signal style: the same wake, standing
 * still.
 *
 * A machine that has asked for stillness gets no drift, no travelling signals
 * and no frame loop — but a member who spent their whole transcript on tier 3
 * still has to be able to see what they picked, so the style is drawn as a mark
 * around the node instead. It is the better answer than the export's, which
 * drops to two anonymous glows on two arbitrary nodes (:892-898) and shows
 * nobody their own choice.
 *
 * `comet` needs a direction, and the only one available standing still is
 * geometric: the trail points away from the middle of the frame. That is stable
 * across repaints, it costs no per-node state, and it leans every trail
 * outward — away from the hero copy, which sits in the middle — rather than
 * across it. A node exactly on the centre has no outward direction and falls
 * back to a fixed diagonal.
 *
 * The middle of the **frame**, deliberately, and not `view.centre`. Those were
 * the same point while the projection was centred on the viewport; now that
 * `pickViewportCentre` anchors the graph clear of the copy they are not, and it
 * is the frame the copy sits in the middle of. Aiming at the anchor instead
 * would point the trail of every node below it straight back through the
 * headline.
 *
 * The margins hold: the longest mark here is `comet`, at `5.4 * NODE_RADIUS` =
 * 21.6px, so it reaches at most 7.6px into a padded rect and stops about 17px
 * short of the text `SAFETY` is padding.
 */
function drawSignalMark(scene: Scene, palette: Palette, node: FieldNode) {
  const { ctx } = scene;
  const colour = nodeColour(palette, node.node.colorVar);
  const id = node.node.id;
  // Shaded and dimmed like the dot it belongs to, so a mark is never brighter
  // than its own node.
  const base =
    NODE_ALPHA *
    node.clearance *
    SIGNAL_ALPHA *
    shadeOf(scene.emphasis, id) *
    hoverDim(scene.emphasis, scene.highlightId, scene.highlight, id);
  ctx.strokeStyle = colour;

  if (node.node.signalStyle === "fade") {
    for (const ring of FADE_RINGS) {
      ctx.globalAlpha = base * ring.alpha;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(node.x, node.y, NODE_RADIUS * ring.reach, 0, Math.PI * 2);
      ctx.stroke();
    }
    return;
  }

  if (node.node.signalStyle === "dashed") {
    ctx.globalAlpha = base * DASHED_RING.alpha;
    ctx.lineWidth = DASHED_RING.width;
    ctx.setLineDash?.(DASHED_RING.dash);
    ctx.beginPath();
    ctx.arc(node.x, node.y, NODE_RADIUS * DASHED_RING.reach, 0, Math.PI * 2);
    ctx.stroke();
    // Every later stroke on this frame — the next node's, the pulse ring — is
    // solid, so the pattern is cleared here rather than trusted to be reset.
    ctx.setLineDash?.([]);
    return;
  }

  const dx = node.x - scene.w / 2;
  const dy = node.y - scene.h / 2;
  const length = Math.hypot(dx, dy);
  const ux = length > 0.5 ? dx / length : Math.SQRT1_2;
  const uy = length > 0.5 ? dy / length : -Math.SQRT1_2;
  ctx.lineCap = "round";
  for (const segment of COMET_SEGMENTS) {
    ctx.globalAlpha = base * segment.alpha;
    ctx.lineWidth = segment.width;
    ctx.beginPath();
    ctx.moveTo(
      node.x + ux * NODE_RADIUS * segment.from,
      node.y + uy * NODE_RADIUS * segment.from,
    );
    ctx.lineTo(
      node.x + ux * NODE_RADIUS * segment.to,
      node.y + uy * NODE_RADIUS * segment.to,
    );
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

/**
 * The viewer's own node, once **Find your dot** has found it: a restrained
 * pulse and a small label, no fanfare — and drawn exactly where the node
 * already was. The reveal adds a label to the graph; it does not rearrange it,
 * and the loop holds this one node still for as long as the label is up so that
 * the label is not attached to something that is wandering out from under it.
 */
function drawYou(scene: Scene, palette: Palette, you: FieldNode) {
  const { ctx } = scene;
  const x = you.x;
  const y = you.y;
  const colour = nodeColour(palette, you.node.colorVar);

  if (!scene.reduced) {
    const phase = (scene.pulse % 1.9) / 1.9;
    const ease = Math.max(0, phase * (2 - phase));
    ctx.globalAlpha = 0.34 * (1 - ease);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(x, y, 7.5 + ease * 17, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  ctx.fillStyle = colour;
  ctx.strokeStyle = colour;
  // The reveal enlarges the node the member already has; it does not swap it
  // for a generic dot. Somebody who chose a diamond is looking for a diamond.
  drawNodeShape(ctx, x, y, 7.5, you.node.style);
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, 12.5, 0, Math.PI * 2);
  ctx.stroke();

  const label = "You";
  ctx.font = "700 11px Arial, Helvetica, sans-serif";
  const width = ctx.measureText(label).width;
  const lx = Math.min(Math.max(x - width / 2 - 7, 6), scene.w - width - 20);
  const ly = y + 17;
  ctx.globalAlpha = 1;
  ctx.fillStyle = palette.ink;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(lx, ly, width + 14, 19, 9.5);
  else ctx.rect(lx, ly, width + 14, 19);
  ctx.fill();
  ctx.fillStyle = palette.surface;
  ctx.textBaseline = "middle";
  ctx.fillText(label, lx + 7, ly + 10);
}

/**
 * Where a pointer event landed, in canvas pixels, or `null` if the canvas has
 * no box to measure against.
 *
 * The canvas is laid out at CSS size and backed at `dpr`, so the ratio is
 * between the rendered box and `scene.w`/`scene.h` — the same conversion the
 * export does at :1428 — and not the device pixel ratio, which the transform
 * has already accounted for.
 */
function pointerPoint(
  scene: Scene,
  event: { clientX: number; clientY: number },
) {
  const box = scene.canvas.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  return {
    x: ((event.clientX - box.left) * scene.w) / box.width,
    y: ((event.clientY - box.top) * scene.h) / box.height,
  };
}

type Props = {
  /**
   * The **graph window** to draw: the community's, with the member's own node
   * flagged if there is one. `null` only while the first read is still in
   * flight.
   */
  window: GraphWindow | null;
  /**
   * **Find your dot** has located the viewer's node. The graph is unaffected —
   * this adds the pulse and the label, holds that one node still, and fades the
   * rest of the traffic back so the label is what the eye goes to.
   */
  labelled: boolean;
  /**
   * Show the **community view**: the copy has stepped aside, so the whole
   * community is drawn centred and zoomed to fit rather than behind a headline.
   * The camera travels between the two; where no frame loop runs — reduced
   * motion above all — it cuts.
   */
  stage?: boolean;
  /**
   * The landing is leaving for Explore.
   *
   * Competing motion is the biggest tell in a shared-element transition, so for
   * the length of it the only thing moving is the layout. The whole loop stops
   * here — drift, signals and pulse alike — and the scene keeps its last
   * painted frame and fades out with the rest of the hero. Clicks stop landing
   * too: a burst fired into a page that is leaving is motion nobody asked for.
   */
  paused?: boolean;
};

export function HeroNetwork({
  window: graphWindow,
  labelled,
  stage = false,
  paused = false,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<Scene | null>(null);
  /**
   * A finger that came down and has not yet lifted, moved or been taken for a
   * scroll: where it landed and what it landed on. Only its lifting, still
   * near where it began, makes it a tap.
   */
  const tapRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    nodeId: string | null;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    // jsdom and any browser without a 2d context: the hero is decoration, so
    // its absence is a missing flourish rather than a broken page.
    if (!canvas || !ctx) return;
    const root = canvas.closest<HTMLElement>("[data-hero]") ?? canvas;

    const scene: Scene = {
      canvas,
      ctx,
      root,
      w: 0,
      h: 0,
      dpr: 1,
      raf: 0,
      reduced: prefersReducedMotion(),
      pulse: 0,
      last: 0,
      labelled: false,
      paused: false,
      onScreen: true,
      window: null,
      rest: null,
      staged: null,
      keepOut: [],
      stage: false,
      blend: 0,
      view: null,
      field: createField(),
      viewerId: null,
      cursor: "",
      emphasis: computeEmphasis(null),
      hoverId: null,
      pendingId: null,
      pendingFor: 0,
      dwellTimer: null,
      highlightId: null,
      highlight: 0,
    };
    sceneRef.current = scene;
    resize(scene);
    refreshView(scene);
    draw(scene);

    /**
     * The frame loop, and its four gates.
     *
     * The scene is no longer painted on demand: nodes drift and signals travel,
     * so this runs continuously — but only while **all** of the hero being on
     * screen, the page not handing itself to Explore, the tab not hidden, and
     * motion being allowed. ADR 0006 names that trade explicitly: a loop
     * bounded by gates rather than by having nothing to draw is a weaker
     * guarantee than "painted once", and it is the price of a hero that is not
     * a background image.
     *
     * The pulse folds in rather than keeping its own bookkeeping. It advances
     * only while a label is up, so its phase is still measured from the moment
     * the label appeared and not from mount.
     */
    const tick = (ts: number) => {
      const dt = Math.max(0, Math.min(0.05, (ts - scene.last) / 1000));
      scene.last = ts;
      if (scene.labelled) scene.pulse += dt;
      if (stepBlend(scene, dt)) showBlend(scene);
      stepHighlight(scene, dt);
      advanceField(scene.field, dt, {
        holdId: scene.labelled ? scene.viewerId : null,
      });
      draw(scene);
      scene.raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      if (!scene.raf) return;
      cancelAnimationFrame(scene.raf);
      scene.raf = 0;
    };
    const start = () => {
      if (scene.raf || scene.reduced || scene.paused || !scene.onScreen) return;
      // A hidden tab has nothing to animate for, and a gate opening while one
      // is hidden must not arm a loop nothing will see.
      if (document.hidden) return;
      scene.last = performance.now();
      scene.raf = requestAnimationFrame(tick);
    };
    scene.startLoop = start;
    scene.stopLoop = stop;
    // Deliberately not started here. The `paused` and `labelled` effects below
    // run immediately after this one on mount and each ends in a `startLoop()`
    // that re-checks every gate, so arming it here as well would start a loop
    // for a hero that mounted already paused and then cancel it a tick later.

    const relayout = () => {
      resize(scene);
      refreshView(scene);
      draw(scene);
    };

    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(relayout)
        : null;
    if (observer && canvas.parentElement)
      observer.observe(canvas.parentElement);
    const onWindowResize = () => relayout();
    if (!observer) window.addEventListener("resize", onWindowResize);

    /**
     * The hero scrolling out of view stops the loop.
     *
     * This is the gate the old paint-on-demand canvas did not need and the new
     * one does: the landing page is taller than the hero, so a reader who has
     * scrolled to the sections below would otherwise be paying 60 frames a
     * second for a graph nobody can see. Where there is no `IntersectionObserver`
     * — jsdom, and browsers old enough that the rest of this page has bigger
     * problems — `onScreen` stays true and the other three gates still hold.
     */
    const watcher =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver((entries) => {
            scene.onScreen = entries.some((entry) => entry.isIntersecting);
            if (scene.onScreen) start();
            else stop();
          })
        : null;
    watcher?.observe(canvas);

    // A hidden tab has nothing to animate for. Browsers throttle rAF there, but
    // stopping outright means no work at all rather than less of it.
    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    /**
     * Repaint when the theme changes.
     *
     * Every colour on this canvas is a `--cc-*` token resolved at draw time, so
     * the palette is an input to the frame exactly like the data and the size
     * are. The loop covers this while it is running, but every one of its four
     * gates is a state in which the scene is still on screen and still has to
     * be right — a paused hero mid-transition, a hero the reader has scrolled
     * back to, and above all a reduced-motion machine, which never runs a frame
     * at all and would otherwise keep its old colours forever.
     *
     * The root element is watched rather than `next-themes`' `resolvedTheme`,
     * and the difference is not a preference. `ThemeProvider` applies the theme
     * from a `useEffect` of its own — `setTheme` only writes state and
     * `localStorage` — and it is an ancestor of this component, so React runs
     * this child's effects first: an effect keyed on `resolvedTheme` here would
     * call `getComputedStyle` before the class it depends on had landed and
     * repaint with the palette it was trying to replace. The DOM is the honest
     * signal because it is the thing the tokens actually hang off, and watching
     * it also covers a theme changed by the OS or in another tab, neither of
     * which re-renders this component.
     *
     * Every attribute is watched rather than `class` alone. Today the theme is
     * a `.dark` class on `<html>` and `next-themes` writes `style.colorScheme`
     * in the same breath, but the design drives it with a `data-cc-theme`
     * attribute and `next-themes` defaults to `data-theme` — so a filter here
     * would be a second place that has to be edited in step with
     * `app/layout.tsx`, and forgetting would leave stale pixels rather than a
     * failing build. Root attributes change rarely enough that redrawing for
     * one is cheaper than getting the filter wrong.
     */
    const themeWatcher = new MutationObserver(() => draw(scene));
    themeWatcher.observe(document.documentElement, { attributes: true });

    /**
     * Repaint once the web font has loaded.
     *
     * The keep-out is measured off the rendered text — `getClientRects()` per
     * line — so it is measured against whatever font was in place at the time.
     * The kicker is set in Martian Mono, the one web font, and its fallback
     * swapping to it reflows those lines without necessarily resizing the
     * section, so the `ResizeObserver` need not fire and the
     * keep-out would go on protecting copy that has moved.
     *
     * `fonts.ready` cannot be cancelled, so the flag is the only teardown there
     * is: a hero unmounted during a slow font load would otherwise re-measure a
     * canvas that has already left the document and paint a scene nobody owns.
     */
    let mounted = true;
    document.fonts?.ready
      .then(() => {
        if (mounted) relayout();
      })
      .catch(() => {});

    const media =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const onMedia = () => {
      scene.reduced = prefersReducedMotion();
      if (scene.reduced) {
        stop();
        // Asked for stillness in the middle of a camera move or a hover fade:
        // the loop that was carrying them has just been stopped for good, so
        // they finish here.
        settleHighlight(scene);
        settleBlend(scene);
      } else {
        start();
        draw(scene);
      }
    };
    media?.addEventListener?.("change", onMedia);

    return () => {
      mounted = false;
      stop();
      themeWatcher.disconnect();
      observer?.disconnect();
      watcher?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onWindowResize);
      media?.removeEventListener?.("change", onMedia);
      cancelDwell(scene);
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.window = graphWindow;
    scene.emphasis = computeEmphasis(graphWindow);
    // The ids are minted per response, so a hover from the last read points at
    // nobody now.
    clearHover(scene);
    refreshView(scene);
    draw(scene);
  }, [graphWindow]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.paused = paused;
    // `start` re-checks every reason not to run, so this is a resume request
    // rather than an assertion that the loop should be on.
    if (paused) {
      scene.stopLoop?.();
      // The loop is not coming back to finish a fade, and nobody is pointing
      // at a page that is leaving.
      clearHover(scene);
      draw(scene);
    } else scene.startLoop?.();
  }, [paused]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.stage = stage;
    // The camera is about to carry the hovered node out from under a pointer
    // that has not moved, so the highlight goes rather than arriving in the
    // community view lit around somebody nobody is pointing at.
    clearHover(scene);
    scene.startLoop?.();
    if (!scene.raf) settleBlend(scene);
  }, [stage]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    scene.labelled = labelled;
    // The phase is measured from the label appearing, not from mount.
    if (labelled) scene.pulse = 0;
    // The reveal is what the eye should go to.
    clearHover(scene);
    scene.startLoop?.();
    draw(scene);
  }, [labelled]);

  /** The cursor is the only thing that advertises the dots as clickable. */
  const setCursor = (scene: Scene, want: string) => {
    if (scene.cursor === want) return;
    scene.cursor = want;
    scene.canvas.style.cursor = want;
  };

  const nodeUnder = (
    scene: Scene,
    event: { clientX: number; clientY: number },
  ) => {
    const at = pointerPoint(scene, event);
    if (!at) return null;
    const hit = hitTest(scene.field, at.x, at.y);
    return hit && { hit, near: Math.hypot(hit.x - at.x, hit.y - at.y) };
  };

  return (
    <canvas
      ref={canvasRef}
      /**
       * **Deliberately hidden from assistive technology, and not an oversight.**
       *
       * A burst conveys no information, changes no state, writes no row and
       * leads nowhere; there is no equivalent to offer because there is nothing
       * to be equivalent to. The highlight is the same: it shows which nodes
       * the lines already join, and nothing a reader needs depends on it.
       * Exposing it would mean up to 150 focusable dots in front of the search
       * bar — the one control on this page that everybody needs — which makes
       * the page materially worse for exactly the people the exposure would be
       * for. The export reaches the same place by default: its `onVizKey`
       * (:1452) is an empty stub. Everything this canvas draws is decoration
       * for a graph whose meaning is elsewhere, so please do not "fix" this.
       */
      aria-hidden
      className="block size-full"
      data-testid="hero-network"
      onPointerMove={(event) => {
        const tap = tapRef.current;
        if (
          tap?.pointerId === event.pointerId &&
          Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > TAP_SLOP
        )
          tapRef.current = null;
        const scene = sceneRef.current;
        if (!scene || scene.paused) return;
        // One hit test serves both: the click's radius for the cursor, and the
        // tighter hover radius checked against the same nearest node.
        const under = nodeUnder(scene, event);
        // A finger has no hover: a touch that moves is a scroll, and lighting
        // whatever it slid across would flash the graph under every swipe.
        if (event.pointerType !== "touch")
          requestHover(
            scene,
            under && under.near <= HOVER_RADIUS ? under.hit.node.id : null,
          );
        // A click bursts, and a burst is motion, so under reduced motion the
        // nodes advertise nothing to click.
        if (!scene.reduced) setCursor(scene, under ? "pointer" : "");
      }}
      onPointerLeave={(event) => {
        const scene = sceneRef.current;
        if (!scene) return;
        setCursor(scene, "");
        // A lifted finger "leaves" the canvas the moment it comes up, so a
        // tap's highlight would last only as long as the press. A tap
        // elsewhere is what lets it go.
        if (event.pointerType !== "touch") requestHover(scene, null);
      }}
      onPointerCancel={() => {
        // The browser took the touch for a scroll: it was never a tap.
        tapRef.current = null;
      }}
      onPointerUp={(event) => {
        const tap = tapRef.current;
        tapRef.current = null;
        const scene = sceneRef.current;
        if (!scene || scene.paused || tap?.pointerId !== event.pointerId)
          return;
        // A finger has no hover, so a tap is how a phone gets the highlight: a
        // tap on a node lights it, a tap anywhere else lets go. It waits for
        // the lift, because a press that turns into a swipe is a scroll, and
        // lighting the graph on the way down would flash it under every one.
        requestHover(scene, tap.nodeId, true);
      }}
      onPointerDown={(event) => {
        const scene = sceneRef.current;
        if (!scene || scene.paused) return;
        // The primary button only. A right-click is on its way to a context
        // menu and a middle-click to a paste; neither is somebody asking the
        // graph for anything. Touch and pen both report 0 here.
        if (event.button !== 0) return;
        const hit = nodeUnder(scene, event)?.hit ?? null;
        tapRef.current =
          event.pointerType === "touch"
            ? {
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                nodeId: hit?.node.id ?? null,
              }
            : null;
        if (scene.reduced) return;
        // Its own node bursts like any other, and that is the best discovery
        // moment this feature has: the page has just pointed at your dot.
        if (hit) burstAt(scene.field, hit);
      }}
    />
  );
}
