---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
layer: derived
tags: [smiledraft, traceability, user-stories, spec, work-packages, evals, failure-conditions]
---

# SmileDraft Traceability Matrix

Every user story and failure condition in intent.md maps to clauses in spec.md; every clause maps to a held-out evaluation and to work packages in tasks.md. The work package mapping is derived from the Requirements line of each package in tasks.md. A CI script (`bun run trace`, WP-15) re-derives these tables and fails on any unmapped clause.

## 1. Stories to clauses and work packages

| User story | Clauses | Work packages |
|------------|---------|---------------|
| US-01 Upload a photo | SPEC-001, SPEC-002, SPEC-007, SPEC-095, SPEC-102, SPEC-203, SPEC-230, SPEC-231 | WP-01, WP-04, WP-14, WP-15 |
| US-02 Take a photo with the camera | SPEC-003, SPEC-004, SPEC-005, SPEC-006, SPEC-008 | WP-11 |
| US-03 Know my photo is private | SPEC-081, SPEC-220, SPEC-221, SPEC-223 | WP-15, WP-16 |
| US-04 Automatic detection | SPEC-010, SPEC-011, SPEC-012, SPEC-014, SPEC-201, SPEC-211 | WP-00, WP-05, WP-06, WP-15 |
| US-05 See what the computer sees | SPEC-016, SPEC-243 | WP-01, WP-05 |
| US-06 Fix detection by tapping | SPEC-014, SPEC-017, SPEC-020 | WP-05, WP-06, WP-08 |
| US-07 Paint the last details | SPEC-021, SPEC-022 | WP-08 |
| US-08 Recover from a bad photo | SPEC-015, SPEC-017, SPEC-100, SPEC-102, SPEC-210 | WP-01, WP-05, WP-08, WP-15 |
| US-09 Whiteness dial | SPEC-030, SPEC-031, SPEC-034, SPEC-035, SPEC-036, SPEC-037, SPEC-202, SPEC-240, SPEC-241, SPEC-242, SPEC-250 | WP-01, WP-02, WP-03, WP-07, WP-15 |
| US-10 Size dial | SPEC-030, SPEC-032, SPEC-034, SPEC-037, SPEC-103, SPEC-251 | WP-00, WP-07 |
| US-11 Spacing dial | SPEC-013, SPEC-030, SPEC-033, SPEC-034, SPEC-037, SPEC-039 | WP-00, WP-05, WP-07, WP-08 |
| US-12 Before and after | SPEC-040, SPEC-042 | WP-07, WP-09 |
| US-13 Undo and reset | SPEC-022, SPEC-038 | WP-08, WP-09 |
| US-14 Keep a few favourites | SPEC-041 | WP-09 |
| US-15 Save a picture | SPEC-007, SPEC-050, SPEC-053, SPEC-205 | WP-04, WP-10, WP-15 |
| US-16 Dentist card | SPEC-051, SPEC-052, SPEC-054, SPEC-072, SPEC-101, SPEC-104 | WP-04, WP-10, WP-13 |
| US-17 Advanced colour | SPEC-060, SPEC-061, SPEC-062 | WP-12 |
| US-18 Shade guide picker | SPEC-070, SPEC-071, SPEC-072, SPEC-073, SPEC-075 | WP-03, WP-13 |
| US-19 Calibrate with a shade tab | SPEC-074 | WP-13 |
| US-20 Fine shape controls | SPEC-023 | WP-08 |
| US-21 Gum tint | SPEC-060 | WP-12 |
| US-22 Restyle with a prompt | SPEC-080, SPEC-081, SPEC-082, SPEC-083, SPEC-084, SPEC-222 | WP-15, WP-16 |
| US-23 Describe it in words | SPEC-085 | WP-16 |
| US-24 Light and dark | SPEC-090, SPEC-093 | WP-01 |
| US-25 Pick up where I left off | SPEC-091, SPEC-212 | WP-14 |
| US-26 Works offline once loaded | SPEC-092, SPEC-204 | WP-14, WP-15 |
| US-27 Use a shared computer safely | SPEC-094 | WP-14 |
| US-28 Send only my mouth | SPEC-051, SPEC-054 | WP-10 |

## 2. Failure conditions to clauses

| ID | Failure | Guarded by |
|----|---------|-----------|
| F1 | The photo, or anything derived from it, leaves the device without his explicit consent | SPEC-220, SPEC-221, SPEC-222, SPEC-081, SPEC-223 |
| F2 | The preview looks fake: halos at the lips, smeared reveals, plastic teeth, changed identity | SPEC-011, SPEC-031, SPEC-032, SPEC-033, SPEC-037, SPEC-250, SPEC-251 |
| F3 | A shade is shown as clinical truth when it is only an approximation | SPEC-072, SPEC-073, SPEC-074, SPEC-101, SPEC-051 |
| F4 | He reaches a dead end and cannot recover alone | SPEC-008, SPEC-014, SPEC-015, SPEC-017, SPEC-033, SPEC-039, SPEC-095, SPEC-210 |
| F5 | Anything outside the mouth opening changes in the core flow, or the restyle alters the face | SPEC-030, SPEC-031, SPEC-050, SPEC-082 |
| F6 | He cannot use it: tiny controls, jargon, low contrast, confusing path | SPEC-035, SPEC-036, SPEC-093, SPEC-100, SPEC-240, SPEC-241, SPEC-242 |
| F7 | His photo stays behind on a shared computer against his wishes | SPEC-091, SPEC-094 |
| F8 | It is too slow or breaks on his own phone or browser | SPEC-007, SPEC-095, SPEC-201, SPEC-202, SPEC-211, SPEC-230 |
| F9 | The dentist cannot tell what he asked for | SPEC-051, SPEC-052, SPEC-053, SPEC-054, SPEC-072, SPEC-104 |

## 3. Clauses to evaluations and work packages

| Clause | Evaluation | Asserts | Work packages |
|--------|-----------|---------|---------------|
| SPEC-001 | EVAL-001 | Accepts four photo formats | WP-04 |
| SPEC-002 | EVAL-002 | Honours all eight orientations | WP-04 |
| SPEC-003 | EVAL-003 | Live capture with framing guide | WP-11 |
| SPEC-004 | EVAL-004 | One instruction per failing capture condition | WP-11 |
| SPEC-005 | EVAL-005 | Countdown only while conditions hold | WP-11 |
| SPEC-006 | EVAL-006 | Captured photo stored unmirrored | WP-11 |
| SPEC-007 | EVAL-007 | Handles 48 megapixel photos | WP-04 |
| SPEC-008 | EVAL-008 | Camera denial recovery | WP-11 |
| SPEC-010 | EVAL-010 | Finds face and mouth opening automatically | WP-05 |
| SPEC-011 | EVAL-011 | Teeth outline agrees with hand labels | WP-00, WP-06 |
| SPEC-012 | EVAL-012 | Separates upper and lower arches | WP-05 |
| SPEC-013 | EVAL-013 | Tooth divisions near labelled positions | WP-05 |
| SPEC-014 | EVAL-014 | Low confidence prompts review | WP-05, WP-06 |
| SPEC-015 | EVAL-015 | Names each unusable condition | WP-05 |
| SPEC-016 | EVAL-016 | Detection reveal is short and skippable | WP-05 |
| SPEC-017 | EVAL-017 | Manual marking from one tap | WP-08 |
| SPEC-020 | EVAL-020 | Tap add and remove correction | WP-08 |
| SPEC-021 | EVAL-021 | Brush tools with zoom to 400 percent | WP-08 |
| SPEC-022 | EVAL-022 | Outline edits undo, redo, restore automatic | WP-08 |
| SPEC-023 | EVAL-023 | Division dragging changes spacing result | WP-08 |
| SPEC-030 | EVAL-030 | Three dials, neutral reproduces original | WP-07 |
| SPEC-031 | EVAL-031 | Whiteness confined to teeth with natural shading | WP-03, WP-07 |
| SPEC-032 | EVAL-032 | Size scaling with lip occlusion | WP-00, WP-07 |
| SPEC-033 | EVAL-033 | Spacing symmetric, no overlap, safe fallback | WP-00, WP-07 |
| SPEC-034 | EVAL-034 | Continuous preview while moving a dial | WP-07 |
| SPEC-035 | EVAL-035 | Plain-language position labels | WP-02 |
| SPEC-036 | EVAL-036 | Dials operable by drag, touch, wheel, keyboard | WP-02 |
| SPEC-037 | EVAL-037 | Default ranges stay plausible | WP-07 |
| SPEC-038 | EVAL-038 | Undo, redo, reset; one gesture one step | WP-09 |
| SPEC-039 | EVAL-039 | Spacing unavailable when divisions uncertain | WP-07, WP-08 |
| SPEC-040 | EVAL-040 | Hold, toggle and split comparison | WP-07, WP-09 |
| SPEC-041 | EVAL-041 | Up to six variants, side by side | WP-09 |
| SPEC-042 | EVAL-042 | Mouth zoom toggle | WP-09 |
| SPEC-050 | EVAL-050 | Full-resolution export, privacy-clean, colour-true | WP-10 |
| SPEC-051 | EVAL-051 | Dentist card content and mouth-only option | WP-10 |
| SPEC-052 | EVAL-052 | One-page printable card | WP-10 |
| SPEC-053 | EVAL-053 | Share function where supported | WP-10 |
| SPEC-054 | EVAL-054 | Mouth-only card option | WP-10 |
| SPEC-060 | EVAL-060 | Advanced controls hidden by default | WP-12 |
| SPEC-061 | EVAL-061 | Primary dials reflect advanced settings | WP-12 |
| SPEC-062 | EVAL-062 | Named presets in one undoable step | WP-12 |
| SPEC-070 | EVAL-070 | Shade libraries with cited sources | WP-03, WP-13 |
| SPEC-071 | EVAL-071 | Target tab renders monotonically | WP-13 |
| SPEC-072 | EVAL-072 | Nearest tab and accuracy label always shown | WP-13 |
| SPEC-073 | EVAL-073 | Grey card calibration | WP-13 |
| SPEC-074 | EVAL-074 | Shade tab calibration | WP-13 |
| SPEC-075 | EVAL-075 | Clinic library import with specific errors | WP-13 |
| SPEC-080 | EVAL-080 | Restyle off unless enabled | WP-16 |
| SPEC-081 | EVAL-081 | Consent before any restyle request | WP-16 |
| SPEC-082 | EVAL-082 | Restyle changes only the mouth opening | WP-16 |
| SPEC-083 | EVAL-083 | Dials work on restyled teeth | WP-16 |
| SPEC-084 | EVAL-084 | Restyle failures leave image unchanged | WP-16 |
| SPEC-085 | EVAL-085 | Plain-language request sets dials | WP-16 |
| SPEC-090 | EVAL-090 | Dark by default, light toggle remembered | WP-01 |
| SPEC-091 | EVAL-091 | Session restore and one-action deletion | WP-14 |
| SPEC-092 | EVAL-092 | Offline after first load | WP-14 |
| SPEC-093 | EVAL-093 | Larger text size | WP-01 |
| SPEC-094 | EVAL-094 | Do not keep my photo option | WP-14 |
| SPEC-095 | EVAL-095 | Asks before large optional download on metered links | WP-14 |
| SPEC-100 | EVAL-100 | Plain-language messages | WP-01 |
| SPEC-101 | EVAL-101 | Visual-aid statement once and on every card | WP-10 |
| SPEC-102 | EVAL-102 | Good-photo example on start and every photo error | WP-01 |
| SPEC-103 | EVAL-103 | Explains hidden size growth once | WP-07 |
| SPEC-104 | EVAL-104 | Mirrored selfie question | WP-04 |
| SPEC-201 | EVAL-201 | Detection time budget | WP-15 |
| SPEC-202 | EVAL-202 | Dial frame rate | WP-07, WP-15 |
| SPEC-203 | EVAL-203 | First screen interactive in two seconds | WP-15 |
| SPEC-204 | EVAL-204 | Download budget | WP-15 |
| SPEC-205 | EVAL-205 | Twelve megapixel export time | WP-15 |
| SPEC-210 | EVAL-210 | Always a visible next step | WP-15 |
| SPEC-211 | EVAL-211 | Slower path with same results | WP-15 |
| SPEC-212 | EVAL-212 | Versioned stored sessions | WP-14 |
| SPEC-220 | EVAL-220 | No image data leaves device in core flow | WP-15 |
| SPEC-221 | EVAL-221 | No tracking of images, faces or settings | WP-15 |
| SPEC-222 | EVAL-222 | Minimal region to a named service | WP-15 |
| SPEC-223 | EVAL-223 | HTTPS and content security policy | WP-15 |
| SPEC-230 | EVAL-230 | Supported browser matrix | WP-15 |
| SPEC-231 | EVAL-231 | Layout from 320 px to desktop | WP-01 |
| SPEC-240 | EVAL-240 | WCAG 2.2 AA | WP-01 |
| SPEC-241 | EVAL-241 | Keyboard and assistive technology | WP-02 |
| SPEC-242 | EVAL-242 | Target and text size | WP-01 |
| SPEC-243 | EVAL-243 | Reduced motion respected | WP-01 |
| SPEC-250 | EVAL-250 | Blind realism review | WP-07 |
| SPEC-251 | EVAL-251 | No seam, halo or fringe at lip line | WP-07 |

## 4. Identifier migration

Before version 2.0.0 requirements used FR and NFR identifiers. FR-n became SPEC-n; NFR-n became SPEC-(200+n). The right-hand column is the current identifier.

| Old identifier | Current identifier |
|----------------|--------------------|
| FR-001 | SPEC-001 |
| FR-002 | SPEC-002 |
| FR-003 | SPEC-003 |
| FR-004 | SPEC-004 |
| FR-005 | SPEC-005 |
| FR-006 | SPEC-006 |
| FR-007 | SPEC-007 |
| FR-008 | SPEC-008 |
| FR-010 | SPEC-010 |
| FR-011 | SPEC-011 |
| FR-012 | SPEC-012 |
| FR-013 | SPEC-013 |
| FR-014 | SPEC-014 |
| FR-015 | SPEC-015 |
| FR-016 | SPEC-016 |
| FR-017 | SPEC-017 |
| FR-020 | SPEC-020 |
| FR-021 | SPEC-021 |
| FR-022 | SPEC-022 |
| FR-023 | SPEC-023 |
| FR-030 | SPEC-030 |
| FR-031 | SPEC-031 |
| FR-032 | SPEC-032 |
| FR-033 | SPEC-033 |
| FR-034 | SPEC-034 |
| FR-035 | SPEC-035 |
| FR-036 | SPEC-036 |
| FR-037 | SPEC-037 |
| FR-038 | SPEC-038 |
| FR-039 | SPEC-039 |
| FR-040 | SPEC-040 |
| FR-041 | SPEC-041 |
| FR-042 | SPEC-042 |
| FR-050 | SPEC-050 |
| FR-051 | SPEC-051 |
| FR-052 | SPEC-052 |
| FR-053 | SPEC-053 |
| FR-054 | SPEC-054 |
| FR-060 | SPEC-060 |
| FR-061 | SPEC-061 |
| FR-062 | SPEC-062 |
| FR-070 | SPEC-070 |
| FR-071 | SPEC-071 |
| FR-072 | SPEC-072 |
| FR-073 | SPEC-073 |
| FR-074 | SPEC-074 |
| FR-075 | SPEC-075 |
| FR-080 | SPEC-080 |
| FR-081 | SPEC-081 |
| FR-082 | SPEC-082 |
| FR-083 | SPEC-083 |
| FR-084 | SPEC-084 |
| FR-085 | SPEC-085 |
| FR-090 | SPEC-090 |
| FR-091 | SPEC-091 |
| FR-092 | SPEC-092 |
| FR-093 | SPEC-093 |
| FR-094 | SPEC-094 |
| FR-095 | SPEC-095 |
| FR-100 | SPEC-100 |
| FR-101 | SPEC-101 |
| FR-102 | SPEC-102 |
| FR-103 | SPEC-103 |
| FR-104 | SPEC-104 |
| NFR-001 | SPEC-201 |
| NFR-002 | SPEC-202 |
| NFR-003 | SPEC-203 |
| NFR-004 | SPEC-204 |
| NFR-005 | SPEC-205 |
| NFR-010 | SPEC-210 |
| NFR-011 | SPEC-211 |
| NFR-012 | SPEC-212 |
| NFR-020 | SPEC-220 |
| NFR-021 | SPEC-221 |
| NFR-022 | SPEC-222 |
| NFR-023 | SPEC-223 |
| NFR-030 | SPEC-230 |
| NFR-031 | SPEC-231 |
| NFR-040 | SPEC-240 |
| NFR-041 | SPEC-241 |
| NFR-042 | SPEC-242 |
| NFR-043 | SPEC-243 |
| NFR-050 | SPEC-250 |
| NFR-051 | SPEC-251 |
