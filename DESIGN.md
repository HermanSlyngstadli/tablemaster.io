---
name: TableMaster
description: A platform of tools for preparing and running tabletop RPG sessions, where everything you make gets a key that links across tools.
colors:
  plum: "#1C0413"
  plum-raised: "#2d1725"
  plum-line: "#43283a"
  on-plum: "#f6eff3"
  on-plum-muted: "#cbb9c4"
  stone: "#edeff1"
  stone-deep: "#e2e6e9"
  surface: "#ffffff"
  hairline: "#d3d8dc"
  hairline-strong: "#9aa2a8"
  ink: "#211a1f"
  ink-muted: "#5a5860"
  key-blue: "#1b5a96"
  key-blue-wash: "#e4eef8"
  key-blue-line: "#b9d0e8"
  selected-wash: "#eef4fb"
  warning-ink: "#7a4f00"
  warning-wash: "#fbefd3"
  night: "#140f15"
  night-surface: "#1f1922"
  night-raised: "#2a2330"
  night-line: "#3a3240"
  night-ink: "#f3eef2"
  night-muted: "#b6abb3"
  night-key: "#9cc7f2"
  night-key-wash: "#1d2b3b"
  playing: "#8fd3a4"
typography:
  display:
    fontFamily: "Alegreya Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  run-display:
    fontFamily: "Alegreya Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "46px"
    fontWeight: 700
    lineHeight: 1.08
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Alegreya Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: "Alegreya Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Alegreya Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
  ui:
    fontFamily: "Alegreya Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.4
  label:
    fontFamily: "Alegreya Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.07em"
  key:
    fontFamily: "Alegreya Sans, Segoe UI, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: "0.02em"
    fontFeature: "lnum, tnum"
rounded:
  key: "4px"
  control: "6px"
  panel: "8px"
  sheet: "16px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.plum}"
    textColor: "{colors.surface}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.plum-raised}"
  button-ghost:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "40px"
  button-ghost-hover:
    backgroundColor: "{colors.stone-deep}"
  button-run:
    backgroundColor: "{colors.on-plum}"
    textColor: "{colors.plum}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "0 14px 0 12px"
    height: "38px"
  key-link:
    backgroundColor: "{colors.key-blue-wash}"
    textColor: "{colors.ink}"
    typography: "{typography.key}"
    rounded: "{rounded.key}"
    padding: "1px 8px 2px 6px"
  key-link-night:
    backgroundColor: "{colors.night-key-wash}"
    textColor: "{colors.night-ink}"
    typography: "{typography.key}"
    rounded: "{rounded.key}"
    padding: "1px 8px 2px 6px"
  key-badge:
    backgroundColor: "{colors.key-blue-wash}"
    textColor: "{colors.key-blue}"
    rounded: "{rounded.key}"
    size: "26px"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
    padding: "20px 24px"
  rail-item-active:
    backgroundColor: "{colors.plum-line}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
  warning-notice:
    backgroundColor: "{colors.warning-wash}"
    textColor: "{colors.warning-ink}"
    rounded: "{rounded.control}"
    padding: "10px 14px"
---

# Design System: TableMaster

## Overview

**Creative North Star: "The Annotated Module"**

TableMaster is built like a classic adventure module, kept modern. In those books every room and every NPC has a key, and the text refers to them by it. Here, everything a game master saves gets a key in its own category (N for NPCs, L for locations, M for maps, S for shops, A for ambience). Wherever it appears, in any tool, it shows as a keyed link like **N12 Mirandir**. The keys are what tie separate tools into one platform: the Name generator, Map generator, Soundscape and Shops each work on their own, and anything they make can be used in the others.

The look keeps the product's two anchors, a deep plum and Alegreya Sans, and otherwise stays out of the way. The frame (header and tool rail) is plum; work happens on a cool stone ground in white bordered panels. The one strong accent is the blue taken from old dungeon maps, and it belongs to keys and links only. There are two moods: **prep**, at a desk, follows the system's light or dark setting; **run**, at an evening table in low light, opens dark by default, with larger type and fewer things on screen.

This direction rejects both ruts of the category: parchment, blackletter and fantasy ornament on one side, and colourless SaaS grey on the other. Layout and controls are standard and familiar; character comes only from type, palette, density and the keyed links.

**Key Characteristics:**
- Plum frame, stone ground, white panels with hairline borders.
- Keyed links (letter + number + name) are the signature element and the way tools connect.
- One family, Alegreya Sans, in real 400, 500 and 700 weights, with lining figures in keys and data.
- Flat surfaces; only floating things cast shadows.
- A dark run mode built for low light and quick glances.

## Colors

A restrained palette: plum carries the frame, neutrals carry the work, and blue is reserved for keys.

### Primary
- **Module Plum** (#1C0413): header, tool rail, primary buttons and selected filter chips. It is the brand; never use it for body text blocks or large work areas.
- **Raised Plum** (#2d1725): primary button hover and the search field inside the plum header.
- **Plum Line** (#43283a): dividers on plum and the active rail item.
- **On Plum** (#f6eff3) and **On Plum Muted** (#cbb9c4): text and icons on plum; the Run button uses On Plum as its fill.

### Secondary
- **Dungeon Map Blue** (#1b5a96) with **Key Wash** (#e4eef8) and **Key Line** (#b9d0e8): keyed links, key badges and text links. Selected rows use **Selected Wash** (#eef4fb) with a 2px Dungeon Map Blue inset.

### Neutral
- **Stone** (#edeff1): the app background behind panels. **Deep Stone** (#e2e6e9): hover on ghost buttons and icon tiles.
- **Surface** (#ffffff): panels, tables, side panels.
- **Hairline** (#d3d8dc) and **Strong Hairline** (#9aa2a8): borders and dividers; the strong one for inputs and dashed "add" targets.
- **Ink** (#211a1f) and **Muted Ink** (#5a5860): text. Muted Ink passes 6:1 on Stone and 7:1 on Surface.

### Run mode (night)
- **Night** (#140f15), **Night Surface** (#1f1922), **Night Raised** (#2a2330), **Night Line** (#3a3240): grounds and borders.
- **Night Ink** (#f3eef2) and **Night Muted** (#b6abb3): text.
- **Night Key** (#9cc7f2) on **Night Key Wash** (#1d2b3b): keyed links in the dark.
- **Playing** (#8fd3a4): the "sound is playing" dot and label only.

### State
- **Warning Ink** (#7a4f00) on **Warning Wash** (#fbefd3): gaps in prep, such as a scene with no ambience.

### Named Rules
**The Blue Means Key Rule.** Dungeon Map Blue appears only on keys and links. If something blue can't be clicked to reach a library entry or another page, it is the wrong colour.

**The Earned Colour Rule.** Amber, red and green appear only where they carry meaning (a gap, an error, something playing), never as decoration.

## Typography

**Font:** Alegreya Sans, with Segoe UI and the system sans as fallbacks. It has a literary, hand-made warmth that fits the TTRPG world while staying a clear working face. Load the real Regular, Italic, Medium and Bold files; Designsystemet's semibold (600) resolves to Bold.

### Hierarchy
- **Display** (700, 34px, 1.15, -0.01em): page titles such as the campaign name or a session title.
- **Run Display** (700, 46px, 1.08, -0.015em): the scene title in run mode; 32px on phones.
- **Headline** (700, 26px, 1.2): the next-session title on the campaign home.
- **Title** (700, 21px, 1.25): panel and section headings; scene titles in prep at 22px.
- **Body** (400, 17px, 1.55): scene notes and descriptions; keep to about 68 characters per line. Run mode body is 22px.
- **UI** (500, 16px): buttons, tabs, field values, rail labels at 13px.
- **Label** (500, 13px, 0.07em, uppercase): small section labels such as NEXT SESSION or NPCS.
- **Key** (700 letter-and-number + 500 name, 16px; 15px in dense lists): keyed links.

### Named Rules
**The Upright Numbers Rule.** Alegreya Sans draws numbers in a lowercase style by default. Keys, counts, dates and times always use lining, tabular figures (`font-variant-numeric: lining-nums tabular-nums`), or N12 reads as N₁₂.

**The One Family Rule.** No second display face. Hierarchy comes from size and weight within Alegreya Sans.

## Layout

- **Desktop (1280px and up):** plum header (56px) with campaign switcher, search and the Run button; plum tool rail (76px) on the left; work area on Stone with 32px side padding and a 1240px max content width; the campaign library docked on the right (320px), collapsible.
- **Tablet (768–1279px):** compact rail (64px), no search field in the header; the library becomes a slide-over panel over a dimmed work area; list-and-detail instead of wide tables.
- **Phone (under 768px):** plum header with switcher, search icon and Run; a plum bottom tab bar (Campaign, Sessions, Library, Tools); one column with 16px side padding; tools opened from other tools arrive as a bottom sheet.
- **Spacing rhythm:** 4, 8, 12, 16, 24, 32px. Groups sit 8–12px apart; sections 24px; more space above a heading than below it.
- **Touch:** every control on tablet and phone is at least 44px tall.

## Elevation & Depth

Flat by default: panels are separated from the Stone ground by a 1px Hairline border and their white fill, never by shadow. Only elements that float above the page cast a shadow.

**Shadow Vocabulary:**
- **Popover** (`0 12px 32px rgba(28, 4, 19, 0.16), 0 2px 6px rgba(28, 4, 19, 0.08)`): key previews and menus.
- **Slide-over** (`-12px 0 32px rgba(28, 4, 19, 0.14)`): the tablet library panel, over a `rgba(20, 15, 21, 0.28)` scrim.
- **Sheet** (`0 -10px 30px rgba(28, 4, 19, 0.18)`): phone bottom sheets.

**The Only Floaters Cast Shadows Rule.** If it doesn't sit above other content, it doesn't get a shadow.

## Shapes

Gently squared corners that read as precise rather than playful: 4px on keys and badges, 6px on buttons and inputs, 8px on panels, 16px on the top corners of phone sheets. Phone filter chips are fully rounded (20px). Borders are 1px; dashed Strong Hairline marks an empty slot you can fill ("Add ambience", "Add cue").

## Components

**Keyed link** (signature). A compact chip: Key Wash fill, Key Line border, 4px radius, padding 1px 8px 2px 6px. The key (for example N12) is Bold in Dungeon Map Blue with lining tabular figures; the name follows in Medium Ink and truncates with an ellipsis. Hover deepens the wash (#d4e4f4) and border (#8fb3d9); focus shows a 2px Dungeon Map Blue outline offset 2px. Its accessible name reads in full ("NPC 12, Mirandir"). Hovering on desktop opens a popover preview with tags, a one-line description, where it is used and an "Open in library" button. In run mode it uses Night Key on Night Key Wash.

**Buttons.** Primary: Module Plum, white Medium text, 6px radius, 40px tall (44px on touch). Ghost: Surface with a Hairline border, Deep Stone on hover. Run: On Plum fill with Plum text and a play icon, in the header. Icon-only buttons are square at the same height and carry an accessible label.

**Tool rail.** Icon above a 13px label; the current tool gets a Plum Line fill and white text. Tools sit below a divider under Campaign, Sessions and Library.

**Panels.** White, 1px Hairline border, 8px radius, 20–24px padding. Never nested inside another panel.

**Tool-in-tool panel.** When one tool is used inside another (the Name generator inside the Map generator), it opens as a side panel on desktop and tablet and as a bottom sheet on phone, never as a modal dialog. Its footer always says what will be saved ("Saves as L10 Sunnivik").

**Lists and tables.** Rows divided by Hairlines; hover is #f6f7f8; the selected row uses Selected Wash with a 2px blue inset. On tablet and phone, tables become two-line rows (key on top, description under it).

**Notices.** Warning Wash with Warning Ink, an icon, and a short action link.

**Run mode.** Night ground, one scene at a time with previous and next, sound controls at 56px, effects at 48px with their keyboard shortcut shown.

## Do's and Don'ts

### Do:
- **Do** give every saved thing a key in its category (N, L, M, S, A) and show it as a keyed link wherever it appears.
- **Do** keep Module Plum (#1C0413) for the frame and primary actions, and Stone (#edeff1) as the working ground.
- **Do** use lining, tabular figures for keys, counts and times.
- **Do** open run mode dark by default and keep its targets at 48px or more.
- **Do** open tools from other tools in a side panel or bottom sheet, and say what will be saved.
- **Do** label demo content as an example.

### Don't:
- **Don't** use parchment textures, blackletter, dragons or other fantasy ornament.
- **Don't** use Dungeon Map Blue for anything that isn't a key or a link.
- **Don't** put shadows on panels or cards; only floating elements get them.
- **Don't** add a second typeface or fake bold; load the real weight.
- **Don't** use a modal dialog to embed one tool in another.
- **Don't** nest panels inside panels.
