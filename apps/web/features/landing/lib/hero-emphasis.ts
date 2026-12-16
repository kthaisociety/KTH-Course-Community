import type { GraphWindowInput } from "./neighbourhood-view";

/**
 * How strongly each node in a **graph window** is drawn, and who shares a
 * backbone edge with whom — read off the window's own structure and nothing
 * else (ADR 0013).
 *
 * **Shade is depth, measured from the community's own middle.** Alpha falls
 * off gently with hops along backbone edges from the node nearest the
 * community origin, so the canvas reads as a body with a middle and a rim
 * rather than as an even scatter. The start is the origin for everybody, never
 * the reader's own node: a **graph window** is nobody's neighbourhood
 * (`CONTEXT.md`), and if every reader were the bright centre two members
 * comparing screens would both be it. A member and a visitor get the same
 * shading, exactly as they get the same camera.
 *
 * **Size is not used, on purpose.** Degree on backbone edges is mostly
 * seniority — the earliest members are the anchors later ones were placed
 * beside — so a larger dot would read as a more important person. That is the
 * ranking `PRODUCT.md` rules out ("Contribution is recognised, not ranked"),
 * and it would shrink the one thing a member does earn, the shape their node
 * draws in. Every node is `NODE_RADIUS`; the one exception is transient, the
 * highlighted node drawn a quarter larger while a pointer rests on it.
 *
 * Both parts are a pure function of the window: no screen coordinates, so a
 * resize or a camera move never changes how dark anybody is, and nothing here
 * is ever persisted or sent back.
 */
export type Emphasis = {
  /** Alpha multiplier per node id, 0..1. */
  shade: Map<string, number>;
  /** Node ids sharing a backbone edge with each node id, for the hover. */
  adjacent: Map<string, Set<string>>;
};

/**
 * Alpha at the community's middle, lost per hop, and the floor.
 *
 * Gentle on purpose. Behind the hero copy the middle of the window is under
 * the headline, so what a visitor sees is two to five hops out; a steep
 * fall-off would only make the visible hero fainter. At 0.08 a hop with a 0.6
 * floor, the far rim keeps well over half the artboard's weight.
 */
const SHADE_CENTRE = 1;
const SHADE_PER_HOP = 0.08;
export const SHADE_FLOOR = 0.6;

/** A node no path reaches inside the window is drawn as the farthest are. */
const UNREACHED = Number.POSITIVE_INFINITY;

export function hopShade(hops: number): number {
  return Math.max(SHADE_FLOOR, SHADE_CENTRE - SHADE_PER_HOP * hops);
}

/** The node nearest the community origin: the same one for every reader. */
function middleNodeId(input: GraphWindowInput): string | null {
  let best: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const node of input.nodes) {
    const distance =
      (node.x - input.centre.x) ** 2 + (node.y - input.centre.y) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = node.id;
    }
  }
  return best;
}

export function computeEmphasis(input: GraphWindowInput | null): Emphasis {
  const shade = new Map<string, number>();
  const adjacent = new Map<string, Set<string>>();
  if (!input) return { shade, adjacent };

  for (const node of input.nodes) adjacent.set(node.id, new Set());
  for (const edge of input.edges) {
    const from = adjacent.get(edge.fromId);
    const to = adjacent.get(edge.toId);
    // An edge to a node outside the window has nothing to draw to.
    if (!from || !to || edge.fromId === edge.toId) continue;
    from.add(edge.toId);
    to.add(edge.fromId);
  }

  const hops = new Map<string, number>();
  const start = middleNodeId(input);
  if (start !== null) {
    hops.set(start, 0);
    const queue = [start];
    for (let head = 0; head < queue.length; head++) {
      const id = queue[head];
      const next = (hops.get(id) ?? 0) + 1;
      for (const other of adjacent.get(id) ?? []) {
        if (hops.has(other)) continue;
        hops.set(other, next);
        queue.push(other);
      }
    }
  }

  for (const id of adjacent.keys()) {
    shade.set(id, hopShade(hops.get(id) ?? UNREACHED));
  }
  return { shade, adjacent };
}

/** A node's shade, or full strength for one the emphasis does not know. */
export function shadeOf(emphasis: Emphasis, id: string): number {
  return emphasis.shade.get(id) ?? 1;
}

/** An edge's shade: the mean of its two ends, so a line fades along with them. */
export function edgeShade(emphasis: Emphasis, fromId: string, toId: string) {
  return (shadeOf(emphasis, fromId) + shadeOf(emphasis, toId)) / 2;
}

/**
 * How much the hover dims everything it does not light, at full highlight.
 *
 * Point at a node and it and the nodes it shares a backbone edge with stay
 * lit while the rest of the graph steps back. 0.78 leaves the rest at about a
 * fifth of its strength — still there, so the picture does not change shape
 * under the pointer, but clearly behind.
 */
export const HOVER_DIM = 0.78;

/** Seconds for the hover highlight to come in or go out. */
export const HOVER_SECONDS = 0.18;

/**
 * Seconds a mouse has to rest on a node before the highlight starts.
 *
 * Long enough that a pointer crossing the hero on its way to the search bar
 * lights nothing, short enough that a reader who stops on a dot is answered
 * before they notice waiting.
 */
export const HOVER_DWELL = 0.1;

/**
 * Whether `id` is lit while `highlightId` is hovered: the node itself and every
 * node sharing a backbone edge with it.
 */
export function isLit(
  emphasis: Emphasis,
  highlightId: string | null,
  id: string,
): boolean {
  if (highlightId === null || id === highlightId) return true;
  return emphasis.adjacent.get(highlightId)?.has(id) ?? false;
}

/** The alpha multiplier for `id` at hover strength `highlight` (0..1). */
export function hoverDim(
  emphasis: Emphasis,
  highlightId: string | null,
  highlight: number,
  id: string,
): number {
  return isLit(emphasis, highlightId, id) ? 1 : 1 - HOVER_DIM * highlight;
}
