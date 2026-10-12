---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5 (system-derived)
model: claude-opus-5-5
layer: derived
tags: [smiledraft, context, architecture, derived, strata, decisions]
---

# SmileDraft Context v2.0 (derived)

## 1. Derivation summary

Derived from intent.md and spec.md. The ledger held no outcomes from built software when this was derived, so every decision below is intuition-based and says so. The earlier technical design (design.md, imaging-pipeline.md) was written before the STRATA migration; this file is the decision index over it, and each decision points to the section that carries the detail. When intent changes, re-derive this file and the detail files; do not patch them.

## 2. Architecture overview

A static single-page application runs entirely on the device. A face landmark detector and a promptable segmentation model run in workers; a WebGL2 renderer draws the preview and the export; browser storage holds versioned session records. One optional edge function, used only after explicit consent, brokers the restyle request. Diagram and data flow: design.md section 1.

## 3. Decisions

### CTX-001 Single-page static application
- Decision: Ship one single-page application as static files with a stage state machine instead of multiple routes. GPU contexts and worker state survive stage changes and every stage has a visible next action.
- Derived from: intent section 3, 4
- Serves: SPEC-203, SPEC-210, SPEC-092
- Memory: no empirical memory, intuition-based
- Detail: design.md sections 1 and 4.1

### CTX-002 Primary stack
- Decision: SvelteKit 2 with Svelte 5, strict TypeScript, Bun for scripts, Tailwind v4 tokens, shadcn-svelte for ordinary primitives. Chosen from the owner's standing framework preferences; the dial is a bespoke component because no library dial meets the accessibility contract.
- Derived from: intent section 3, 4
- Serves: SPEC-230, SPEC-231, SPEC-240, SPEC-241, SPEC-242, SPEC-243
- Memory: no empirical memory, intuition-based
- Detail: design.md section 2

### CTX-003 Photo ingest
- Decision: Decode with the platform image decoder, convert HEIC and HEIF in a worker only where the browser cannot decode them, honour orientation metadata, keep the original file as provided, analyse and preview on a reduced-resolution working copy, and never mirror pixels (mirroring only flips left and right labels).
- Derived from: intent section 8
- Serves: SPEC-001, SPEC-002, SPEC-007, SPEC-104
- Memory: no empirical memory, intuition-based
- Detail: design.md section 4.2, imaging-pipeline.md section 1

### CTX-004 Camera capture
- Decision: Capture view reuses the face analysis component in video mode for quality gates, gives one instruction at a time, offers a three-second automatic countdown plus an always-on shutter, stores the still unmirrored, and falls back to upload with an explanation when the camera is denied.
- Derived from: intent section 8
- Serves: SPEC-003, SPEC-004, SPEC-005, SPEC-006, SPEC-008
- Memory: no empirical memory, intuition-based
- Detail: design.md section 4.9, imaging-pipeline.md section 7

### CTX-005 Face analysis
- Decision: A small on-device face landmark detector finds the face, mouth opening, head pose and jaw opening, and drives the unusable-photo gates and confidence values.
- Derived from: intent section 8, 4
- Serves: SPEC-010, SPEC-015, SPEC-014
- Memory: no empirical memory, intuition-based
- Detail: design.md sections 2 and 4.3, imaging-pipeline.md sections 2 to 4

### CTX-006 Layered teeth outline
- Decision: Mouth opening from landmarks constrains a colour-based tooth seed in a perceptual colour space; a promptable segmentation model refines it from automatic prompts; a guided filter produces soft edges; arches and tooth divisions are derived from midline symmetry and proportion priors. Manual marking starts from one tap and uses the same refinement.
- Derived from: intent section 8, 5
- Serves: SPEC-011, SPEC-012, SPEC-013, SPEC-014, SPEC-017
- Memory: no empirical memory, intuition-based
- Detail: design.md section 2.1, imaging-pipeline.md sections 3 to 6 and 8

### CTX-007 Inference runtime and fallbacks
- Decision: Run segmentation on the GPU path when available with a WASM path that gives the same results; pin model revisions; fetch the large encoder only when needed and ask first on metered or data-saving connections; budget the core download against the 60 MB ceiling.
- Derived from: intent section 4, 6
- Serves: SPEC-201, SPEC-204, SPEC-211, SPEC-095
- Memory: no empirical memory, intuition-based
- Detail: design.md sections 2.1 and 7.1, imaging-pipeline.md section 5

### CTX-008 Detection reveal
- Decision: A single orchestrated overlay of face points then teeth outline, at most two seconds, skippable, replaced by a static frame under reduced motion, plus a persistent toggle.
- Derived from: intent section 8
- Serves: SPEC-016, SPEC-243
- Memory: no empirical memory, intuition-based
- Detail: design.md section 6.1

### CTX-009 Outline editing
- Decision: Tap add and remove call the cached encoder with a fast decoder step; brushes edit a soft alpha layer with zoom to 400 percent; every edit is a command in a history stack; divisions are draggable control points.
- Derived from: intent section 8
- Serves: SPEC-020, SPEC-021, SPEC-022, SPEC-023
- Memory: no empirical memory, intuition-based
- Detail: design.md section 4.6, imaging-pipeline.md section 8

### CTX-010 Renderer
- Decision: WebGL2 fragment shaders render the preview and the export from the same code. A neutral short-circuit and a per-pixel short-circuit outside the mouth guarantee bit-exact neutral output. Frame budget is protected by working at preview resolution.
- Derived from: intent section 4, 6
- Serves: SPEC-030, SPEC-034, SPEC-202, SPEC-211
- Memory: no empirical memory, intuition-based
- Detail: design.md section 4.5, imaging-pipeline.md sections 9 to 11

### CTX-011 Whiteness
- Decision: Operate in a lightness and chroma decomposition with separate base and detail layers so shading, texture and highlights are preserved; clamp highlight growth; confine to the outline plus its soft edge.
- Derived from: intent section 8, 6
- Serves: SPEC-031, SPEC-037
- Memory: no empirical memory, intuition-based
- Detail: imaging-pipeline.md section 9

### CTX-012 Size
- Decision: Inverse warp anchored at the gum line and facial midline, lips occlude through the mouth opening mask, uncovered areas are filled from sampled mouth-interior tone and grain, and a one-time explanation covers growth hidden by a low lip line.
- Derived from: intent section 8, 6
- Serves: SPEC-032, SPEC-103
- Memory: no empirical memory, intuition-based
- Detail: imaging-pipeline.md section 10

### CTX-013 Spacing
- Decision: Per-tooth horizontal remap symmetric about the midline, never allowing overlap; below a documented division-confidence threshold the control is disabled with a reason and a mark-tooth-edges path.
- Derived from: intent section 8, 6
- Serves: SPEC-033, SPEC-039
- Memory: no empirical memory, intuition-based
- Detail: imaging-pipeline.md sections 10 and 13

### CTX-014 Dial component and controls
- Decision: A bespoke dial exposes the slider role with name and value, accepts drag, touch, wheel and keyboard (arrows, Page Up and Down, Home), shows a numeric value with a plain-language label at documented thresholds, and meets minimum target sizes.
- Derived from: intent section 8, 4
- Serves: SPEC-035, SPEC-036, SPEC-241, SPEC-242
- Memory: no empirical memory, intuition-based
- Detail: design.md section 4.11, experience.md section 3

### CTX-015 History and presets
- Decision: One command history covers dials, presets and outline edits; a continuous gesture commits one entry on release; a preset is one command.
- Derived from: intent section 8
- Serves: SPEC-038, SPEC-062, SPEC-022
- Memory: no empirical memory, intuition-based
- Detail: design.md sections 3 and 4.1

### CTX-016 Compare, variants and zoom
- Decision: Original compare by hold, toggle and split view; up to six named variants stored as settings plus thumbnail; mouth zoom toggles a framed crop transform.
- Derived from: intent section 8
- Serves: SPEC-040, SPEC-041, SPEC-042
- Memory: no empirical memory, intuition-based
- Detail: design.md section 6.1

### CTX-017 Export
- Decision: Tile-based full-resolution render in a worker with the same shaders, colour-space preservation, and metadata stripped at export only, so the stored original stays untouched.
- Derived from: intent section 8
- Serves: SPEC-050, SPEC-205
- Memory: no empirical memory, intuition-based
- Detail: design.md section 4.8, imaging-pipeline.md section 11

### CTX-018 Dentist card
- Decision: Compose the card from before, after and close-up renders plus plain-language settings, shade name with accuracy level, date and the visual-aid statement; offer a mouth-only layout; produce an image and a one-page document; use the system share function where present.
- Derived from: intent section 8, 6
- Serves: SPEC-051, SPEC-052, SPEC-053, SPEC-054, SPEC-101
- Memory: no empirical memory, intuition-based
- Detail: design.md sections 4.8 and 4.11

### CTX-019 Advanced controls
- Decision: Nine extra controls modify the same render parameters as the primary dials; primary dial values are derived from rendered state so they never disagree.
- Derived from: intent section 8
- Serves: SPEC-060, SPEC-061
- Memory: no empirical memory, intuition-based
- Detail: design.md section 4.5

### CTX-020 Shade libraries and calibration
- Decision: Libraries are JSON with a cited source for every value; the target tab drives the whiteness endpoint; calibration tiers are none, grey card and in-frame tab; clinic libraries import through a validated schema with specific error messages.
- Derived from: intent section 8, 6
- Serves: SPEC-070, SPEC-071, SPEC-072, SPEC-073, SPEC-074, SPEC-075
- Memory: no empirical memory, intuition-based
- Detail: design.md section 5.3, shade-calibration.md

### CTX-021 Optional restyle
- Decision: A small edge function calls an external image editing service only after per-enablement consent showing the exact crop; the result is composited strictly inside the mouth opening mask; failures leave state unchanged; natural-language dial control maps text to dial settings.
- Derived from: intent section 8, 6
- Serves: SPEC-080, SPEC-081, SPEC-082, SPEC-083, SPEC-084, SPEC-085
- Memory: no empirical memory, intuition-based
- Detail: design.md sections 4.10 and 5.2, stretch-goals.md

### CTX-022 Persistence
- Decision: Photo, outline and settings persist in browser storage as versioned records; a session-only mode keeps everything in memory; theme and text size are small preferences; one action deletes all data.
- Derived from: intent section 8, 6
- Serves: SPEC-090, SPEC-091, SPEC-093, SPEC-094, SPEC-212
- Memory: no empirical memory, intuition-based
- Detail: design.md sections 3 and 3.3

### CTX-023 Offline and caching
- Decision: A service worker precaches the shell and caches model files after first use; detection components load in the background with visible progress.
- Derived from: intent section 3, 4
- Serves: SPEC-092, SPEC-203, SPEC-204
- Memory: no empirical memory, intuition-based
- Detail: design.md section 7.1

### CTX-024 Copy and guidance
- Decision: All messages come from one string catalogue checked by a banned-term test; every photo error shows a good-photo example and two recovery actions.
- Derived from: intent section 3, 6
- Serves: SPEC-100, SPEC-102
- Memory: no empirical memory, intuition-based
- Detail: experience.md section 3

### CTX-025 Privacy and security
- Decision: No analytics; a network test routes all traffic and fails on any request carrying image-derived bytes; restyle sends only a consented crop over an encrypted connection; strict transport, content security policy, cross-origin isolation and related headers are served with every asset.
- Derived from: intent section 3, 6
- Serves: SPEC-220, SPEC-221, SPEC-222, SPEC-223
- Memory: no empirical memory, intuition-based
- Detail: design.md section 8

### CTX-026 Accessibility
- Decision: Meet WCAG 2.2 AA through semantic controls, a visible focus ring, text scaling and an automated audit on every screen in both themes plus a manual pass.
- Derived from: intent section 4, 6
- Serves: SPEC-240
- Memory: no empirical memory, intuition-based
- Detail: experience.md section 6

### CTX-027 Quality evaluation harness
- Decision: An evaluation script scores outlines against labels, measures lip-line edge metrics and produces a blind review sheet; thresholds are enforced in CI on the tuning set, and the held-out set is run only by the evaluator.
- Derived from: intent section 4, 5
- Serves: SPEC-250, SPEC-251
- Memory: no empirical memory, intuition-based
- Detail: design.md sections 10.3 and 10.4

### CTX-028 Reliability behaviour
- Decision: Every state exposes at least one enabled next action; capability detection selects the slower path automatically and logs which path ran.
- Derived from: intent section 6
- Serves: SPEC-210, SPEC-211
- Memory: no empirical memory, intuition-based
- Detail: design.md section 4.1

## 4. Data model

Entities: Photo, Face Analysis, Teeth Outline, Adjustment Settings, Variant, Shade Library, Shade Tab, Calibration Reference, Export, Restyle Job. Schemas, relationships and the migration strategy: design.md section 3 (serves SPEC-091, SPEC-212).

| Entity | Description | Key Attributes | Relationships |
|--------|-------------|----------------|---------------|
| Photo | The original image the user provided | pixel dimensions, orientation, capture source, colour profile | Has one Face Analysis; has many Variants |
| Face Analysis | What was found in the photo | face points, head angle, mouth opening outline, facial midline, quality findings | Belongs to Photo; produces Teeth Outline |
| Teeth Outline | Which pixels are teeth, how softly, and how sure | soft outline, confidence, upper and lower arch regions, gum line, bite line, tooth divisions, edit history | Belongs to Photo; used by every Variant |
| Adjustment Settings | The values of all controls | whiteness, size, spacing, advanced values, target shade, preset | Belongs to a Variant |
| Variant | A saved look the user wants to compare | name, settings, thumbnail, created order | Belongs to Photo |
| Shade Library | A shade guide in digital form | name, manufacturer, tabs, source citations, lightness order | Has many Shade Tabs |
| Shade Tab | One reference colour | name, reference colour, measurement conditions | Belongs to Shade Library |
| Calibration Reference | A known object in the photo | type (grey card or shade tab), location in photo, known colour, derived correction | Belongs to Photo |
| Export | A saved output | type (picture, dentist card, page), dimensions, settings snapshot | Derived from Variant |
| Restyle Job | An optional AI redraw | prompt, consent record, region sent, status, result | Belongs to Photo; produces a new base for Variants |

## 5. Component specifications

Each component has a section in design.md (4.1 to 4.11) and a work package in tasks.md. The component list is the contract for parallel work: stage controller, ingest, vision worker, segment worker, renderer, outline editor, shade engine, exporter, capture, restyle, interface components.

## 6. Hosting and deployment

Derived from the deployment constraint in intent section 3: static assets and one optional function on Cloudflare Workers (the owner's standing preference for static, global, cost-sensitive work), HTTPS in every environment including local network testing so camera access works. Large model files are served from a content network with pinned revisions because individual static files on the host are size-limited. Details: design.md section 7.

## 7. Security

Threat model, headers, supply chain controls and data protection: design.md section 8. Serves SPEC-220, SPEC-221, SPEC-222, SPEC-223.

## 8. Build phases

Phase and step notation only; no dates. Phase 0: feasibility spike and gate. Phase 1: shell, tokens, dial, colour math. Phase 2: ingest, vision worker, segment worker. Phase 3: renderer and primary dials. Phase 4: correction tools, compare and variants. Phase 5: export and dentist card. Phase 6: capture. Phase 7: advanced controls and presets. Phase 8: shade libraries and calibration. Phase 9: persistence and offline. Phase 10: hardening. Phase 11: restyle (stretch). Work packages WP-00 to WP-16 and their lanes: tasks.md; the `build` play drives them.

## 9. Risks and mitigations

| # | Risk | Severity | Mitigation | Related Req |
|---|------|----------|-----------|-------------|
| 1 | Teeth outline bleeds into lips or gums, making edits look fake | High | Mouth-opening constraint, colour-based gum and lip rejection, promptable refinement, soft edge matting, tap and brush correction | SPEC-011, SPEC-020, SPEC-251 |
| 2 | Size and spacing changes reveal areas that look smeared | High | Synthesised mouth interior using sampled tones and grain; limits on default range | SPEC-032, SPEC-033 |
| 3 | Tooth divisions mis-detected on prostheses with uniform colour | Medium | Symmetry and proportion priors about the facial midline; draggable divisions | SPEC-013, SPEC-023 |
| 4 | Users treat shade previews as clinical truth | High | Accuracy label always shown; disclaimer on card; calibration modes | SPEC-072, SPEC-101 |
| 5 | Older or low-end phones too slow | Medium | Reduced preview resolution, fallbacks, optional refinement only when needed | SPEC-202, SPEC-211 |
| 6 | Camera access requires a secure connection and fails during local testing on phones | Medium | Serve over HTTPS in all environments, including local network testing | SPEC-003, SPEC-223 |
| 7 | Generative restyle changes identity or exposes the photo | High | Region-only request, strict compositing, consent per enablement | SPEC-081, SPEC-082 |
| 8 | Intellectual property in teeth-editing methods | Medium | Avoid patented generative whitening approaches in the core; freedom-to-operate review before commercial release | Business |
| 9 | Shade colour values unavailable or inconsistent across sources | Medium | Cite every value; allow clinic-measured libraries; label accuracy | SPEC-070, SPEC-075 |
| 10 | Photo format from iPhones not supported in some browsers | Medium | Built-in conversion for that format | SPEC-001 |

## 10. Project structure

design.md section 11.
