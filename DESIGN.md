---
name: Budget
description: A calm, phone-first recording surface for a personal finance workbook, opening on a Rupiah banknote band.
colors:
  note: "#7a2b3a"
  note-dark: "#57232e"
  on-note: "#f7f1e6"
  note-print: "#f3e9dc"
  press: "#7a2b3a"
  press-dark: "#94414f"
  press-hover: "#5c1f2b"
  press-hover-dark: "#a24c5a"
  on-press: "#ffffff"
  link: "#7a2b3a"
  link-dark: "#e0a1ab"
  selected-soft: "#f7eef0"
  selected-soft-dark: "#3a2329"
  paper: "#f5f3ee"
  paper-dark: "#161819"
  surface: "#ffffff"
  surface-dark: "#1f2224"
  segment-track: "#eceae4"
  segment-track-dark: "#2a2e30"
  border: "#e8ebf0"
  border-dark: "#2a2e30"
  control-border: "#e1e4ea"
  control-border-dark: "#3c4245"
  divider: "#eef0f3"
  divider-dark: "#262a2c"
  ink: "#14181f"
  ink-dark: "#e6e1d4"
  secondary: "#5b6575"
  secondary-dark: "#a29d8c"
  meta: "#6b7482"
  meta-dark: "#8f8a7c"
  pos: "#1e6b52"
  pos-dark: "#8cc6a2"
  neg: "#a33a0e"
  neg-dark: "#e8958d"
  waiting: "#8a5a1f"
  waiting-dark: "#e2b878"
  waiting-soft: "#fbf6ec"
  waiting-soft-dark: "#2e2719"
typography:
  band-figure:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 600
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  title:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 600
  section:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
  row:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    fontFeature: "tnum"
  meta:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "0.71875rem"
    fontWeight: 400
  label:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
  amount-input:
    fontFamily: "Libre Franklin, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 600
    fontFeature: "tnum"
rounded:
  chip: "999px"
  control: "0.75rem"
  tile: "0.875rem"
  card: "1rem"
  sheet: "1.25rem"
spacing:
  page: "1.25rem"
  section: "1.25rem"
  row-y: "0.75rem"
  row-x: "0.875rem"
  measure: "36rem"
  bar: "5rem"
components:
  band:
    backgroundColor: "{colors.note}"
    textColor: "{colors.on-note}"
    height: "14.75rem"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
  button-primary:
    backgroundColor: "{colors.press}"
    textColor: "{colors.on-press}"
    rounded: "{rounded.control}"
    height: "3.25rem"
  chip:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.chip}"
    height: "2.5rem"
  chip-selected:
    backgroundColor: "{colors.press}"
    textColor: "{colors.on-press}"
  tile:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.tile}"
    height: "6.5rem"
  tile-selected:
    backgroundColor: "{colors.selected-soft}"
  tab-bar:
    backgroundColor: "{colors.surface}"
    height: "{spacing.bar}"
---

# Design System: Budget

## Overview

**North Star: "A calm note."** The app still opens on the Rupiah banknote band (maroon ground, guilloché waves and a rosette), but everything under it is quiet: warm off-white paper, white cards with hairline borders, small regular-weight text, and colour only where it means something. The reference is the "Release 1 — calm" page of the [design canvas](https://claude.ai/artifact/McSzCvEZqBW5AYMcZxJArS). Where this file and the canvas disagree on looks, the canvas wins; on data, `docs/PLAN.md` wins.

This replaces the earlier "Uang Kertas" system (ruled rows, no cards, heavy 800 weights, ink tab bar). The owner found that version too loud; the band is the part kept.

**Key characteristics**
- Home opens on the banknote band; other screens open on a plain 17px title row on paper.
- Content sits in white cards (radius 16, 1px border) on warm paper. Lists are rows inside one card, split by a light divider.
- Text is small and regular: list titles 14px, detail lines 11.5px, weights 400 and 500, 600 only for titles and key figures.
- One saturation, maroon. Green means money in, rust means over budget, errors and delete, amber means waiting to sync. Nothing else is coloured, apart from wallet icons and item emoji.
- Light and dark are both supported; dark values are the `-dark` keys and must be checked on a phone.

## Colours

- **Maroon** (`note`, `press`, `link`): the band, primary buttons, selected chips and tiles, links, the centre + button.
- **Paper** (`paper`) under **cards** (`surface` with `border`). Dividers inside cards use `divider`.
- **Text:** `ink` for titles and amounts, `secondary` for labels, `meta` for detail lines under titles.
- **Signals:** `pos` money in, `neg` over budget, errors, delete; `waiting` on `waiting-soft` for "Not synced" tags and the sync card. Signals always come with words, never colour alone.
- **Wallets:** their icon in a round `paper` badge. A wallet without an icon shows its first letter in maroon. Wallet colours from [MASTER] are kept for charts in later releases.

## Typography

Libre Franklin, self-hosted, does everything; tabular numerals on every figure. The canvas is drawn in Inter as a stand-in; use Libre Franklin at the canvas's sizes and weights.

| Role | Size | Weight | Used for |
| --- | --- | --- | --- |
| Band figure | 34px | 600 | End balance on the band |
| Title | 17px | 600 | Screen titles, sheet titles |
| Section | 15px | 600 | Section headings on paper |
| Row | 14px | 400 | List titles and amounts, inputs |
| Label | 13px | 400 | Field labels, filter chips, day headings |
| Meta | 11.5px | 400 | Detail lines under titles, tile money lines |
| Amount input | 26px | 600 | The amount field in Add |

Rupiah is always `Rp 1.234.567`, exactly as the sheet computes it.

## Layout

One 36rem column, 20px page padding, 20px between sections. The band and tab bar run edge to edge. The tab bar is white, 80px, with Home, Activity, a centre 52px maroon + (radius 16), Budget and More. Add is a full screen with a fixed bottom panel (wallet, date, description, amount and save). Touch targets are at least 44px; chips are 36 to 40px.

## Components

- **Band (Home):** maroon ground with the guilloché print in `note-print` at 10 to 18% opacity. Month picker top left, hide-amounts and settings top right, end balance with "Started at" and "saved" bottom left.
- **Card list:** one white card per list, rows 12px top and bottom, a 34px round `paper` badge on the left (wallet icon or item emoji), title and meta in the middle, amount on the right.
- **Day group:** a small heading row above each card with the day and its in and out.
- **Item tile (Add):** 3 per row, 104px tall, emoji top left, name (two lines at most), money line and a 3px bar. Selected: 2px maroon border on `selected-soft`.
- **Chips and filter buttons:** pill shaped, 1px `control-border`; selected chips fill maroon; an active filter button keeps white with a maroon border.
- **Segmented control:** `segment-track` with a white selected segment, 36px.
- **Bottom sheets:** white, radius 20 on top, a 36×4 grab handle, backdrop at 35% ink.
- **Toast:** ink ground, white text, a coloured icon (green tick, amber clock), 12px radius, above the tab bar.
- **Sync card:** a tinted card above Wallets on Home: amber for waiting and syncing, grey for offline, rust for failed, each with one action at most.

## Do and don't

- **Do** keep text small and quiet; let the band and the amounts carry weight.
- **Do** put every list inside one card, never one card per row.
- **Do** say sync state in words and show it on the entries it affects.
- **Don't** use heavy 700 to 800 weights, uppercase tracked labels or ruled-line inputs; those belong to the old system.
- **Don't** add shadows except on bottom sheets and toasts.
- **Don't** use red and green for anything but money direction and errors.
