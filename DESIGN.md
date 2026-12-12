# Design

Course Community wears the KTH AI Society identity. This file is the short version
for someone about to write UI. The authority is the newest dated folder in
`docs/design_ref/` — today `docs/design_ref/2026-12-08/`, whose `README.md` has the
rules in full and whose `cc-theme.css` is the only definition of the palette.

## Principles

- **One accent.** White, black, the society greys and Brand Blue `#1751a6`. Status
  colours (success, danger, the amber of a review draft) mean a state, never decoration.
- **Flat and square.** Hairline borders separate surfaces. Corners are 4px. Only a
  layer that floats above the page (dialog, popover, menu, toast) has a shadow.
- **Three typefaces, one job each.** A title looks like a title because of its face,
  not its weight.
- **Both themes are the brand.** Dark is not light inverted: it carries Brand Blue
  as fields rather than as text, on a ground that is Brand Blue's own hue taken
  very dark rather than a neutral black.

## Colour

Style against the `--cc-*` tokens (`bg-cc-surface`, `text-cc-muted`, …). They are
declared in `apps/web/app/globals.css`, mirror `cc-theme.css` value for value, and a
test (`features/shell/components/theme-tokens.spec.tsx`) fails if the two drift. A
colour change starts in `cc-theme.css`. Do not write a hex in a component.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `pg` | `#ffffff` | `#0a1220` | Page |
| `surface` | `#ffffff` | `#111c30` | Cards, fields, menus |
| `pill` | `#eceef1` | `#1e2c47` | Chips, tracks, hover fills |
| `ink` / `muted` | `#000000` / `#5e5e5e` | `#fafafa` / `#a7b0c0` | Text |
| `rule` / `rule2` / `rule3` | `#e5e6eb` / `#c4c6cd` / `#c4c6cd` | `#1e2c47` / `#2a3b5c` / `#3d5078` | Row hairline, card border, control border |
| `brand` | `#1751a6` | `#8bb3ef` | Links and brand-coloured text |
| `btn` / `btn-fg` | `#1751a6` / `#ffffff` | `#1751a6` / `#ffffff` | A filled button and its label |
| `bar` | `#1751a6` | `#8bb3ef` | The filled part of a meter, slider or progress track |
| `rail` | `#ffffff` | `#1751a6` | The sidebar; draw on it with `rail-fg`, `rail-muted`, `rail-active` |
| `band` | `#ffffff` | `#1751a6` | The landing's three-column band |

The rule that is easy to get wrong: **in dark, Brand Blue is 2.5:1 on the page, so it
is a fill and never text or a thin mark.** `btn` is a button's background and
nothing else. Brand-coloured text is `brand`; a meter's fill is `bar`. In light all
three are the same blue, so a mistake only shows in dark — check both.

## Type

| Face | Utility | Use |
| --- | --- | --- |
| Arial | `font-sans` | The interface: body, labels, buttons, navigation |
| Times New Roman | `font-serif` | Page titles, course titles, section headings, large numerals. Weight 400, tracking `-0.02em` |
| Martian Mono | `font-mono` | Course codes, counts and figures, uppercase kickers |

Arial and Times are system fonts; only Martian Mono is downloaded. A two-word page
title sets its second word in `brand` — `PageHeader` does this for a string title,
and `AccentTitle` from `@/features/shell` does it anywhere else. Martian Mono is wide:
a fixed-width column that holds a course code has to fit eight characters.

## Shape

- 4px corners (`rounded-[4px]`) on cards, panels, buttons, fields, dialogs and menus.
- Chips, count badges, avatars and tracks stay fully round.
- A card is a 1px `rule2` border on `surface`. No shadow.

## Logo

The society symbol, a hairline, then "Course" in Times New Roman over "Community"
in Arial Bold. Use `BrandLogo` from `@/features/shell`; do not rebuild it. "KTH AI
Society" is always the society's artwork and is never typed out as a wordmark.

## Focus

One treatment for the whole app, in `globals.css`: a 2px ring on keyboard focus
only. Do not add a local focus style; the two exceptions are documented there.
