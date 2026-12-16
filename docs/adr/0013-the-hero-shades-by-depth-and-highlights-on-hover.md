# 13. The hero shades the community by depth and highlights a node on hover

Date: 2026-12-17

## Status

Accepted. Extends ADR 0006, whose reservation about the brighter edge it
answers rather than revises.

## Context

With signals moving (ADR 0006) the hero was no longer a still image, but it
still read as generic network wallpaper: every node the same 4px dot at one
alpha, every **backbone edge** the same hairline running into the middle of
its nodes, the same at the community's middle as at its rim. Nothing on the
canvas told a visitor that this was one particular body of people rather than
a stock "plexus" background. The product owner asked for it to be better
without changing what it means.

Three directions were prototyped against a locally seeded community placed by
the real placement code: depth layers with pointer parallax (decorative, the
depth was a hash), node size and shade carrying structure with a hover that
lights the nodes adjacent to one, and the same plus live pulses for real activity
(which needs a public activity signal, and so a privacy decision). The second
was chosen. Two reviews of the first build then found that its size channel
broke the product's own rules, which is why this record exists in the form it
does.

## Decision

**Shade is depth, from the community's middle, the same for every reader.**
A node's alpha falls off gently with hops along backbone edges from the node
nearest the community origin, to a floor of 0.6; an edge, and a signal
travelling on it, takes the mean of its two ends. The first build measured from the reader's own node, and that
contradicts **graph window** and **camera** in `CONTEXT.md`: nobody is drawn
at the middle of their own community, and two members comparing screens must
see the same picture.

**Size is not used.** Every node stays `NODE_RADIUS`, except that the node a
pointer rests on is drawn a quarter larger while it is highlighted. The first build sized
nodes by their degree in the window, and degree on backbone edges is mostly
seniority: the earliest members are the anchors later ones were placed beside.
A larger dot reads as a more important person, which is the ranking
`PRODUCT.md` rules out ("Contribution is recognised, not ranked"), and it
shrank the shapes a member earns through the **personalization tiers** at
exactly the nodes — the newest — least able to spare it.

**Pointing at a node lights it and the nodes it shares a backbone edge with.**
After a 0.1s rest, the node comes up to full strength, its own edges are drawn
in its colour, and everything else dims to about a fifth over 0.18s. Moving to
another node fades out before it comes back in. Under reduced motion it still
waits for the rest, then cuts rather than fades; on a phone, a tap lights a
node and a tap elsewhere lets go. It never survives the camera moving, the page pausing or the reveal.

**Edges stop short of their nodes.** A 2px gap is erased round every node, so a
node sits on the network rather than being threaded by it.

### What the highlight is, and is not

ADR 0006 asked that nobody "later reach for the obvious brighter edge", so that
a future friend feature, whose vocabulary is travel, stays distinct. The hover
brightens edges, so it needs saying why this is not that.

The highlight brightens **every** backbone edge of whichever node is pointed
at, for anyone, while the pointer rests there, and for no other reason. It
selects nothing about a relationship, persists nothing, and is the same for a
visitor as for a member. It says only what the lines already say — which nodes
are joined by a line — and makes it easier to see. A friend feature must still
never draw a friendship as an edge or a brighter edge; this record spends the
*transient, pointer-driven* highlight on placement history, and nothing more.

## Considered and rejected

**Size by degree, narrowed to texture.** A 3.5–5.5px range against a fixed
degree scale would have read less like a hierarchy, but it would still have
been the one visible attribute a member neither chose nor earned, and still
ordered people by when they joined.

**Shade from the reader's own node.** It made a member's surroundings the
bright foreground, which is the personal view of a shared graph the camera is
built to avoid.

**Depth by hash, with parallax.** Pleasant, and meaningless: a decoration the
data does not support, on the one canvas whose point is that it is real.

**Live activity pulses.** The strongest version of "this is real", and the
subject of its own decision: it would publish when members act.
