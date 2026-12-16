import { describe, expect, it } from "vitest";
import {
  computeEmphasis,
  edgeShade,
  HOVER_DIM,
  hopShade,
  hoverDim,
  isLit,
  SHADE_FLOOR,
  shadeOf,
} from "./hero-emphasis";
import type { GraphWindowInput } from "./neighbourhood-view";

function node(
  id: string,
  x: number,
  y: number,
  isViewer = false,
): GraphWindowInput["nodes"][number] {
  return {
    id,
    x,
    y,
    color: "default",
    style: "default",
    signalStyle: "default",
    isViewer,
  };
}

/**
 * `h` sits nearest the origin with four spokes; `far` hangs two hops out off
 * `a`; `lone` shares no edge with anybody in the window.
 */
const WINDOW: GraphWindowInput = {
  centre: { x: 0, y: 0 },
  nodes: [
    node("h", 1, 1),
    node("a", 100, 0),
    node("b", -100, 0),
    node("c", 0, 100),
    node("d", 0, -100),
    node("far", 300, 0),
    node("lone", 900, 900),
  ],
  edges: [
    { fromId: "a", toId: "h" },
    { fromId: "b", toId: "h" },
    { fromId: "c", toId: "h" },
    { fromId: "d", toId: "h" },
    { fromId: "far", toId: "a" },
  ],
};

describe("hopShade", () => {
  it("is full strength at the middle and recedes gently to a floor", () => {
    expect(hopShade(0)).toBe(1);
    expect(hopShade(1)).toBeLessThan(hopShade(0));
    expect(hopShade(3)).toBeLessThan(hopShade(1));
    expect(hopShade(Number.POSITIVE_INFINITY)).toBe(SHADE_FLOOR);
    expect(hopShade(50)).toBe(SHADE_FLOOR);
  });

  // Behind the copy a visitor sees nodes two to five hops out, so the floor
  // is what most of the visible hero is drawn at. It may not fade the hero
  // away to make the middle stand out.
  it("keeps the far rim at more than half strength", () => {
    expect(SHADE_FLOOR).toBeGreaterThan(0.5);
  });
});

describe("computeEmphasis", () => {
  it("shades by hops from the node nearest the community origin", () => {
    const emphasis = computeEmphasis(WINDOW);
    expect(shadeOf(emphasis, "h")).toBe(hopShade(0));
    expect(shadeOf(emphasis, "a")).toBe(hopShade(1));
    expect(shadeOf(emphasis, "far")).toBe(hopShade(2));
    // Unreachable inside the window: drawn as the farthest are, not hidden.
    expect(shadeOf(emphasis, "lone")).toBe(SHADE_FLOOR);
  });

  // `CONTEXT.md`, Graph window: nobody is drawn at the middle of their own
  // community. A member gets the visitor's shading, node for node.
  it("never reads who is looking", () => {
    const visitor = computeEmphasis(WINDOW);
    const member = computeEmphasis({
      ...WINDOW,
      nodes: WINDOW.nodes.map((n) =>
        n.id === "far" ? { ...n, isViewer: true } : n,
      ),
    });
    expect([...member.shade]).toEqual([...visitor.shade]);
    expect(shadeOf(member, "far")).toBe(hopShade(2));
  });

  it("measures from wherever the window says the origin is", () => {
    const emphasis = computeEmphasis({ ...WINDOW, centre: { x: 300, y: 0 } });
    expect(shadeOf(emphasis, "far")).toBe(hopShade(0));
    expect(shadeOf(emphasis, "h")).toBe(hopShade(2));
  });

  it("records who shares a backbone edge with whom, both ways", () => {
    const { adjacent } = computeEmphasis(WINDOW);
    expect([...(adjacent.get("h") ?? [])].sort()).toEqual(["a", "b", "c", "d"]);
    expect(adjacent.get("a")?.has("h")).toBe(true);
    expect(adjacent.get("lone")?.size).toBe(0);
  });

  it("ignores an edge to a node the window does not hold, and a self-edge", () => {
    const emphasis = computeEmphasis({
      centre: { x: 0, y: 0 },
      nodes: [node("a", 0, 0)],
      edges: [
        { fromId: "a", toId: "missing" },
        { fromId: "a", toId: "a" },
      ],
    });
    expect(emphasis.adjacent.get("a")?.size).toBe(0);
    expect(emphasis.adjacent.has("missing")).toBe(false);
  });

  it("has nothing to say before the window arrives", () => {
    const emphasis = computeEmphasis(null);
    expect(emphasis.shade.size).toBe(0);
    expect(shadeOf(emphasis, "anyone")).toBe(1);
  });
});

describe("edgeShade", () => {
  it("is the mean of the two ends, so a line fades along with them", () => {
    const emphasis = computeEmphasis(WINDOW);
    expect(edgeShade(emphasis, "a", "far")).toBeCloseTo(
      (hopShade(1) + hopShade(2)) / 2,
    );
  });
});

describe("the hover", () => {
  const emphasis = computeEmphasis(WINDOW);

  it("lights the hovered node and the nodes adjacent to it, and nobody else", () => {
    expect(isLit(emphasis, "a", "a")).toBe(true);
    expect(isLit(emphasis, "a", "h")).toBe(true);
    expect(isLit(emphasis, "a", "far")).toBe(true);
    expect(isLit(emphasis, "a", "b")).toBe(false);
    expect(isLit(emphasis, null, "b")).toBe(true);
  });

  it("dims the rest in proportion to how far the highlight has come in", () => {
    expect(hoverDim(emphasis, "a", 0, "b")).toBe(1);
    expect(hoverDim(emphasis, "a", 1, "b")).toBeCloseTo(1 - HOVER_DIM);
    expect(hoverDim(emphasis, "a", 0.5, "b")).toBeCloseTo(1 - HOVER_DIM / 2);
    expect(hoverDim(emphasis, "a", 1, "h")).toBe(1);
  });
});
