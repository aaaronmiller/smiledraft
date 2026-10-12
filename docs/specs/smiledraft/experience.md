---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5 (system-derived)
model: claude-opus-5-5
layer: derived
tags: [smiledraft, experience, ux, tokens, accessibility, mockup, derived]
---

# SmileDraft Experience v2.0 (derived)

## 1. Interaction model

One screen, five stages (start, capture, analyse, adjust, save), a persistent top bar with name, theme toggle, text size, privacy note and help. Stepper of three real steps: Photo, Adjust, Save. Layout drawings for desktop and phone: design.md section 6.1.

| Element | Serves |
|---------|--------|
| Start screen: one purpose sentence, one privacy sentence, two large buttons, small good-photo example | P1, US-01, US-02, US-03, SPEC-102 |
| Detection reveal, then one line "Found your teeth. Turn a dial." | US-04, US-05, SPEC-016, SPEC-243 |
| Three large dials, whiteness pre-focused, position label plus number | US-09, US-10, US-11, SPEC-035, SPEC-036 |
| Hold to compare, Show original toggle, split view | US-12, SPEC-040 |
| Undo, Redo, Reset dials always visible | US-13, SPEC-038 |
| Fix tools as a floating toolbar over the photo: Add, Remove, Brush, Erase, size, Done | P2, US-06, US-07, SPEC-020, SPEC-021 |
| More controls panel, closed by default | P2, US-17, SPEC-060 |
| Save picture and Save for my dentist, mouth-only choice | US-15, US-16, US-28, SPEC-050, SPEC-051, SPEC-054 |
| Every error: one sentence, one primary action, good-photo example | F4, US-08, SPEC-015, SPEC-100, SPEC-102 |

Loading and empty states: one sentence and one primary action each. Every state has an exit (SPEC-210).

## 2. Design tokens

The mockup (`mockup/index.html`) is the source of truth; this table mirrors it exactly.

| Token | Dark (default) | Light | Role |
|-------|----------------|-------|------|
| `--bg` | `#0F1E26` | `#EEF2F0` | Page |
| `--bg-glow` | `#163240` | `#FFFFFF` | Top-left radial lift of the page |
| `--surface` | `#162A34` | `#FFFFFF` | Panels |
| `--raised` | `#1F3844` | `#E3E9E6` | Buttons, chips |
| `--line` | `#2C4755` | `#C3CEC9` | Borders and dividers |
| `--text` | `#EDE7DA` | `#14242C` | Primary text (porcelain in dark) |
| `--text-2` | `#B8B2A5` | `#45565D` | Secondary text |
| `--accent` | `#E58C9B` | `#B03F58` | Gingiva accent: focus ring, dial value arc, primary action |
| `--ok` | `#8FD3C1` | `#1F7A66` | Detection overlay, success |
| `--knob-hi` and `--knob-lo` | `#FBF7EE` to `#CBC2AE` | same | Porcelain dial face |
| `--stage-bg` | `#0B171D` | `#DCE3E0` | Behind the photo |

Dark is the default; light is a visible toggle that persists (US-24, SPEC-090). Radii: dials circular, panels 14 px, buttons 10 px, photo stage 18 px. Motion: one detection reveal; dial changes are instant; panel transitions 180 ms; all motion off under reduced motion (SPEC-243). Typeface: Atkinson Hyperlegible Next, self-hosted, tabular numerals for dial values.

## 3. Components with behaviour contracts

**Dial** (US-09, US-10, US-11): role slider with accessible name and current value text that includes the plain-language label; drag by angle, touch, wheel, arrow keys for small steps, Page Up and Page Down for large steps, Home for neutral; focus ring in the accent colour; target diameter at least 96 px on phones (SPEC-035, SPEC-036, SPEC-241, SPEC-242). A continuous gesture is one undo step (SPEC-038).

**Split view and compare** (US-12): the divider is a slider role movable by arrow keys; hold to compare also answers the space bar (SPEC-040).

**Fix toolbar** (US-06, US-07): modes announce their state; each tap or stroke updates within the latency budget (SPEC-020, SPEC-021).

## 4. Copy rules

Plain language, sentence case, the same verb across a flow ("Save picture" then "Picture saved"). Name what happened, give the next action. Banned in user-facing text: mask, segmentation, model, inference, landmark, pixel, tensor. No em dashes in interface text. One-time statement that the preview is a visual aid and not a clinical measurement (SPEC-101). Mirrored selfie question asked once (SPEC-104). Size explanation when lips hide growth, once per session (SPEC-103). Checked by a copy test against the banned list (SPEC-100).

## 5. Mockup

Interactive: `mockup/index.html` (working dials, both themes, detection reveal, advanced panel, dentist card). Screenshots in `mockup/screens/`: start, adjust (desktop and phone, dark and light), advanced with detection overlay, dentist card. Rendered and checked in a browser during the original pack build; re-render and attach new screenshots with every interface change.

## 6. Accessibility

Target: WCAG 2.2 level AA (SPEC-240). Keyboard and assistive technology: every control reachable, dials as sliders (SPEC-241). Touch targets 44 by 44 CSS pixels at least, body text 17 CSS pixels at least, larger text option scales everything without overlap (SPEC-242, SPEC-093). Reduced motion respected (SPEC-243). Layout from 320 pixels wide (SPEC-231). Reading-glasses persona P1 drives the contrast, size and plain-language choices.
