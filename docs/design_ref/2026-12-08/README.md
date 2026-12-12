# 2026-12-08 — the KTH AI Society rebrand

This export restyles Course Community in the KTH AI Society identity. It changes how
the app looks and nothing about how it is laid out or what it says.

## Two layers

| Layer | Files | Governs |
| --- | --- | --- |
| Rebrand | `cc-theme.css`, `rebrand/c.css`, `rebrand/C-*.dc.html` | Colour, type, corner radius, shadow, the logo |
| Carried over | `Course Community - *.dc.html` | Layout, spacing, copy, states, responsive behaviour |

The carried-over artboards are the 2026-09-06 export, unrevised. They link
`cc-theme.css`, so they pick up the new palette, but their inline type, radii and
the few inline hexes are still the old look. Where the two layers disagree on how
something looks, the rebrand layer wins.

`rebrand/C-App.dc.html` is one prototype holding every screen in both themes; the
other `rebrand/C-*.dc.html` files are that prototype opened at one screen and theme.

## The rules

**Colour.** White, black, the society greys (`#e5e6eb`, `#c4c6cd`, `#5e5e5e`) and
Brand Blue `#1751a6` as the single accent. `cc-theme.css` is the only definition;
`apps/web/app/globals.css` mirrors it and a test holds the two together.

**Light.** White page, white rail. Brand Blue is links, the active nav item, filled
buttons and meters.

**Dark.** A deep blue page `#0a1220` with surfaces `#111c30`: Brand Blue's own hue
(216°) taken very dark, not a neutral black, so the Brand Blue rail sits on a ground
of its own family instead of cutting against it. The greys that sit on it are cooled
to match. The rail and the landing's
three-column band become fields of Brand Blue, and filled buttons stay Brand Blue
under white. Brand Blue is 2.5:1 on this ground, so it is never text or a thin
mark in dark: brand text and meter fills are the tint `#8bb3ef`.

**Type.** Three faces, each with one job.

| Face | Token | Used for |
| --- | --- | --- |
| Arial | `font-sans` | The interface: body, labels, buttons, navigation |
| Times New Roman | `font-serif` | Page titles, course titles, section headings, large numerals. Weight 400, letter-spacing `-0.02em` |
| Martian Mono | `font-mono` | Course codes, counts and figures, uppercase kickers |

A two-word page title sets its second word in `--brand`.

**Shape.** 4px corners on cards, panels, buttons, fields and menus. Pills (chips,
count badges, avatars) stay fully round. Hairline borders separate surfaces; a card
has no shadow. A floating layer — dialog, popover, menu, toast — keeps its shadow,
because it sits above the page rather than on it.

**Logo.** The society symbol, a hairline, then "Course" in Times New Roman over
"Community" in Arial Bold. "KTH AI Society" is never typed out as a wordmark; it is
always the society's artwork.
