---
name: Budget
description: A phone-first recording surface for a personal finance workbook, dressed as Rupiah banknote paper.
colors:
  note: "#7b2d3b"
  note-dark: "#5e2232"
  on-note: "#f6f1e4"
  note-mark: "#c45a6c"
  note-mark-dark: "#c96a7b"
  press: "#7b2d3b"
  press-dark: "#9a3d4e"
  press-hover: "#682532"
  press-hover-dark: "#a94a5b"
  on-press: "#fbf6ea"
  link: "#7b2d3b"
  link-dark: "#e29aa6"
  paper: "#f3efe4"
  paper-dark: "#15181a"
  ink: "#1d2321"
  ink-dark: "#ece6d6"
  muted: "#5f5a4b"
  muted-dark: "#a8a28f"
  rule: "#d6cdb6"
  rule-dark: "#30363a"
  bar: "#1d2321"
  bar-dark: "#1d2321"
  on-bar: "#f3efe4"
  on-bar-muted: "#a9a492"
  bar-rule-dark: "#2c3236"
  neg: "#a8261f"
  neg-dark: "#f08a80"
  pos: "#2c6a45"
  pos-dark: "#84c99d"
typography:
  display:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "-0.015em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 800
    fontFeature: "tnum"
  body:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  row:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    fontFeature: "tnum"
  label:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 800
    letterSpacing: "0.1em"
    fontFeature: "tnum"
  tab-label:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    letterSpacing: "0.01em"
rounded:
  none: "0"
  sm: "0.25rem"
  full: "50%"
spacing:
  field-gap: "0.375rem"
  sm: "0.75rem"
  page: "1.25rem"
  section: "2rem"
  measure: "36rem"
  bar: "4rem"
components:
  band:
    backgroundColor: "{colors.note}"
    textColor: "{colors.on-note}"
    typography: "{typography.display}"
    padding: "1.25rem 1.25rem 1rem"
    height: "9rem"
  button-primary:
    backgroundColor: "{colors.press}"
    textColor: "{colors.on-press}"
    rounded: "{rounded.sm}"
    height: "3.25rem"
  button-primary-hover:
    backgroundColor: "{colors.press-hover}"
  button-text:
    textColor: "{colors.ink}"
    height: "2.75rem"
  fab:
    backgroundColor: "{colors.press}"
    textColor: "{colors.on-press}"
    rounded: "{rounded.full}"
    size: "3.75rem"
  input-ruled:
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    height: "3.25rem"
    padding: "0 0.125rem"
  row:
    textColor: "{colors.ink}"
    typography: "{typography.row}"
    height: "3.5rem"
  tab-bar:
    backgroundColor: "{colors.bar}"
    textColor: "{colors.on-bar-muted}"
    typography: "{typography.tab-label}"
    height: "{spacing.bar}"
  tab-active:
    textColor: "{colors.on-bar}"
  segmented:
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "3rem"
  segmented-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
---

# Design System: Budget

## Overview

**Creative North Star: "Uang Kertas"**

The app reads like the money it records. Every screen opens on a banknote band: a deep Rp100.000 maroon field printed with fine guilloché line rosettes and interfering wave lines, computed in SVG. The screen's title sits on the band; the figure that matters to that screen sits at the band's bottom right, set like a note's printed value. Below the band is note paper, warm in light and night ink in dark, carrying hairline-ruled content. An ink-black tab bar closes the bottom of the screen, with a maroon round + floating above its right end.

The system is flat, printed and ruled. Depth comes from the band's ground and the bar's ink, not from shadows or stacked surfaces. Lists are rules on paper, forms are ruled writing lines, and everything sits in a single 36rem column, phone-first. One typeface, Libre Franklin, does all the work: heavy weights for figures and titles, tabular numerals everywhere, small tracked caps for field labels.

The confirmed rejection is the fintech default: white cards, rounded tiles and a gradient balance hero.

**Key Characteristics:**
- Every screen opens on the maroon guilloché band, edge to edge.
- Ruled rows on paper; no cards, no tiles, no panels.
- One family (Libre Franklin), tabular numerals on every figure.
- Maroon is the only brand saturation; red and green mean P/L and nothing else.
- Light and dark are both first-class; System, Light and Dark are user-selectable.

## Colors

A printed-note palette: one saturated maroon, warm paper, near-black ink, and two signal colours reserved for gains and losses. Every colour is a `light-dark()` pair in `app/src/styles.css`; the `-dark` keys in the frontmatter are the dark half of the same token.

### Primary
- **Rp100.000 Maroon** (`note`, `note-dark`): the band ground and the status-bar colour in each scheme. Dark uses a deeper, quieter maroon so the band does not glow against night ink.
- **Press Maroon** (`press`, `press-hover`): the colour of things you press: the primary button and the + button. In dark it lifts (`press-dark`) to stay legible as a control on night ink, separate from the deeper band.
- **Note Mark** (`note-mark`): a lighter maroon used only as the 3px active-tab mark on the ink bar.
- **Link Maroon** (`link`): links, focus rings, the focused input rule. In dark it becomes a pale rose (`link-dark`) for contrast.

### Neutral
- **Note Paper** (`paper` / `paper-dark`): the page ground. Warm cream in light, night ink in dark.
- **Ink** (`ink` / `ink-dark`): body text, strong rules, the selected segment fill.
- **Faded Ink** (`muted`): secondary text, hints, row chevrons at rest.
- **Hairline** (`rule`): row separators.
- **Bar Ink** (`bar`): the tab bar ground, the same ink in both schemes and also the manifest `theme_color`, so the Android navigation strip below the bar matches it; with `on-bar` and `on-bar-muted` for active and resting tabs. In dark only, the bar takes a top hairline (`bar-rule-dark`) so it separates from the dark paper.
- **On Note** (`on-note`, `on-press`): the paper-white text set on maroon.

### Signal
- **Loss Red** (`neg`) and **Gain Green** (`pos`): negative and positive amounts, P/L, errors (`neg`) and success confirmations (`pos`), as the workbook colours them.

### Named Rules
**The One Saturation Rule.** Maroon is the only saturated brand colour. The only other saturated colours allowed are `neg`, `pos`, and wallet colours.

**The Sheet's Colours Rule.** Wallet colours come from the workbook's master tab, never from this palette, and a wallet carries the same colour on every screen. Gains and losses use `neg` and `pos` only; never tint them with maroon, and never use red or green to decorate.

## Typography

**Display Font:** Libre Franklin (self-hosted variable woff2, weights 100–900, latin and latin-ext subsets; fallback `system-ui, sans-serif`)
**Body Font:** Libre Franklin
**Label Font:** Libre Franklin

**Character:** A single grotesque used at two extremes: heavy 800 for titles, labels and figures, regular 400 for prose. Its weight gives figures the struck, printed confidence of a note's denomination.

### Hierarchy
- **Display** (800, 2rem, 1.1, -0.015em, balanced wrap): the band title only: screen name or month.
- **Headline** (800, 1.125rem): section headings on paper and fieldset legends.
- **Body** (400, 1rem, 1.5): prose; ledes cap at 60ch.
- **Row** (600, 1rem): ruled-row text.
- **Label** (800, 0.8125rem, 0.1em, uppercase): field labels only.
- **Tab label** (600, 0.6875rem, 0.01em; 800 when active): tab bar captions under icons.

### Named Rules
**The Tabular Rule.** `font-variant-numeric: tabular-nums` is set on the body and inherited everywhere. Figures always align in columns.

**The Note Value Rule.** The band's value slot (bottom right) takes the screen's one key figure, set at note-value scale: Libre Franklin 800–900, tabular numerals, sized above the band title. Shell screens leave the slot empty and it collapses; Milestone 3 screens (Home, Transactions) fill it first. Its exact size is set by the first screen that uses it.

**The Rupiah Rule.** Money is always written `Rp 1.234.567`: "Rp", a space, dot thousands separators, no decimals. This applies in inputs, rows, sums and the band value. The figure is the sheet's own; never round it differently or recompute it.

## Layout

A single column with a 36rem maximum width (`measure`), centred, with 1.25rem page padding. The band and the tab bar run full-bleed edge to edge, but their contents align to the same 36rem column. The band is at least 9rem tall, contents bottom-aligned, and respects the top safe-area inset. The tab bar is fixed, 4rem tall, five equal columns, padded for the bottom safe area. The + button is fixed 1rem above the bar and 1rem in from the column's right edge. Main content is padded at the bottom to clear both.

The vertical rhythm is 0.375rem between a label and its field, 1.25rem between form fields, 0.75rem between legend and control, and 2rem after a ruled list. Touch targets are at least 2.75rem (text buttons) and usually 3–3.5rem (inputs, buttons, segments, rows).

## Elevation & Depth

Flat. Depth is printed, not lifted: the band's maroon ground and the bar's ink frame the paper between them, and hairlines do the separating. The band has a frame: one fine paper-coloured line 6px inside its lower edge, drawn as inset shadows, like the border of a printed note.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 6px 18px rgb(0 0 0 / 0.28)`): the + button only, the one object that floats over the content.
- **Note frame** (`box-shadow: inset 0 -5px 0 var(--note), inset 0 -6px 0 rgb(246 241 228 / 0.4)`): the band's bottom line.

### Named Rules
**The Only Float Rule.** The + button is the only element with a drop shadow. Nothing else lifts off the paper.

## Shapes

Square and ruled. Inputs, rows and the band have no radius. A slight 0.25rem corner softens pressable rectangles: the primary button and the segmented control's outer frame. The + button is the one full circle. Icons are drawn on a 24px grid with a 1.75 stroke, round caps and joins, no fill. Each is a single path in one stroke family.

## Components

### Band (signature)
The banknote header every screen opens on. A maroon ground (`note`) with an SVG guilloché print: a field of nine interfering wave lines and a double rosette (12 and 9 lobes) anchored right. Strokes are 0.6 wide in paper-white at 20–24% opacity in light and 30–36% in dark, where the ground is deeper. The print is computed once, `aria-hidden`, and sliced to cover. The title is the screen's `h1`. Projected content goes to the value slot at the bottom right.

### Buttons
- **Primary:** press maroon with paper text, 800 weight, 3.25rem tall, 0.25rem corners. Hover darkens to `press-hover` over 150ms ease-out. While busy it is disabled, shown at 0.7 opacity with a progress cursor.
- **Text:** no ground, 600 weight, underlined, at least 2.75rem tall. `danger` turns it `neg` (for example, disconnecting).
- **+ (fab):** a 3.75rem press-maroon circle with a 1.75rem plus icon. It is the one way to record, on every tabbed screen except Add. It presses to scale 0.94.

### Inputs / Fields
- **Style:** a ruled writing line. No box, no fill, no radius: a 1px `rule-strong` bottom rule, 3.25rem tall.
- **Focus:** the rule turns `link` and thickens to 2px (a 1px box-shadow under the border). No outline ring.
- **Label:** small tracked caps above (Label role). Hints and messages sit below in 0.8125rem muted text; errors in `neg`, confirmations in `pos`.

### Ruled Rows
Lists are rows on paper. A 2px ink rule opens the list, a 1px hairline closes each row, and each row is at least 3.5rem tall with text left and a muted chevron right (ink on hover). A money list closes on its sum.

### Segmented Control
Native radios drawn as one ruled strip: a 1px ink frame with 0.25rem corners, segments divided by ink rules, 3rem tall. The selected segment inverts to an ink fill with paper text at 800. Focus shows an inset 2px link ring. Used for the System / Light / Dark appearance choice.

### Navigation
The ink tab bar: five tabs, each a drawn icon over a small caption. Resting tabs use `on-bar-muted`. The active tab turns paper-white at 800 and carries a 2rem × 3px `note-mark` bar along the top edge. The active tab sets `aria-current="page"`.

## Do's and Don'ts

### Do:
- **Do** open every screen with the band, titled with the screen name or the month.
- **Do** put the screen's key figure in the band's value slot at note-value scale (800–900, tabular).
- **Do** write rupiah as `Rp 1.234.567` everywhere, exactly as the sheet computes it.
- **Do** build lists as ruled rows (2px ink top rule, 1px hairlines, rows of at least 3.5rem) and close money lists on their sum.
- **Do** colour wallets with their colour from the sheet, the same on every screen.
- **Do** use `neg` and `pos` for losses and gains only.
- **Do** draw new icons as a single path on the 24px grid with a 1.75 round stroke.
- **Do** define every new colour as a `light-dark()` pair, and check it in both schemes.

### Don't:
- **Don't** use cards, tiles, panels or rounded boxes for content. The only rounded elements are the + button (circle), the primary button and the segmented frame (0.25rem).
- **Don't** build a gradient balance hero or a white-card dashboard.
- **Don't** add a second typeface, or show numerals without tabular figures.
- **Don't** add drop shadows beyond the + button.
- **Don't** give inputs a box or fill; they are ruled lines.
- **Don't** introduce a saturated colour besides maroon, wallet colours, `neg` and `pos`.
- **Don't** use icon fonts or glyph characters as icons.
