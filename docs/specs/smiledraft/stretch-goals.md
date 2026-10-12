---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
layer: derived
tags: [smiledraft, stretch-goals, roadmap, generative-ai, ar, mobile, clinic-mode]
---
# SmileDraft: Stretch Goals Addendum

Everything here is outside the core build (Phases 0 to 10 in design.md) but has been thought through enough that an agent can pick it up. Each item lists value, approach, effort (S, M, L, XL relative to the core) and the main risk. Items are grouped by horizon, not by priority; the recommended order is at the end.

## Horizon 1: Natural extensions of the core

### S-01 "How it works" explainer (the AI showcase)
- Value: directly serves the second purpose in intent.md. A short, interactive, four-step page: the photo, the 478 face points, the teeth outline (with the tap prompts the app chose automatically shown as dots), and the before and after. Each step one sentence.
- Approach: reuse analysis results already in memory; no new models. Reachable from the help menu and from the detection reveal ("How did it do that?").
- Effort: S. Risk: none beyond copy quality.

### S-02 Colour from a reference photo
- Value: "Make my teeth look like this" using any smile photo the user likes (a friend's, a magazine's) without copying the face.
- Approach: user picks a reference image, the same pipeline finds its teeth, the app transfers the base-layer Lab mean and spread (Reinhard-style statistics transfer in Lab) to the user's teeth. Only statistics are used; nothing from the reference is shown in the export.
- Effort: S. Risk: reference photo lighting differs; label as approximate.

### S-03 Tooth shape styles (non-generative)
- Value: dentists and labs choose tooth moulds by form (square, ovoid, tapering) and edge character (rounded or sharp canines). Patients often care about this more than colour.
- Approach: warp the incisal edge contour per tooth using the division model: round or square the incisal corners with a small radial warp, soften canine cusps, adjust the incisal embrasure depth. Presented as a "Shape" chooser with three to five illustrated options in advanced mode.
- Effort: M. Risk: needs good divisions; falls back to off when division confidence is low.

### S-04 Per-tooth adjustments
- Value: shorten one long canine, lighten one darker tooth.
- Approach: tap a tooth in "Select tooth" mode (division segments become hit regions); per-tooth length, width and colour offsets layered on top of global settings.
- Effort: M. Risk: interface complexity; keep in advanced mode.

### S-05 Gum line and "gummy smile"
- Value: full-arch prostheses include pink gingival portions whose height the lab can design; showing less or more gum is a real choice.
- Approach: move the gum curve with a dial (warp teeth up into the gum area or down, fill with gum tone sampled from the photo), plus the existing gum tint.
- Effort: M. Risk: realism of synthesised gum texture; consider the learned inpainting of S-12.

### S-06 Clinician overlays
- Value: makes the dentist card speak the clinic's language.
- Approach: overlay facial midline, dental midline, incisal plane versus interpupillary line, smile arc versus lower lip curvature, buccal corridor, and the central incisor width to length ratio (commonly targeted near 75 to 80 percent). Computed from landmarks and divisions; toggle on stage and optional on the dentist card.
- Effort: S to M. Risk: must be labelled as approximate measurements from a photo.

### S-07 Project file
- Value: move a session between devices or hand it to the dentist intact.
- Approach: export a `.smiledraft` file (zip: original image, outline alpha, settings, variants, calibration) and import it. QR code on the dentist card can encode the settings only (under 1 KB, no image) so the clinic can reproduce them on a photo they take.
- Effort: S. Risk: version compatibility; reuse the schema migrations.

### S-08 Installable app and share target
- Value: icon on the home screen, open photos directly from the gallery's share menu.
- Approach: web app manifest, share target in the manifest, the existing service worker.
- Effort: S. Risk: iOS share-target support is limited; upload remains.

### S-09 Multiple photos, one look
- Value: check the chosen look on a laughing photo, a slight side angle and a serious smile.
- Approach: apply the active settings to every photo in a small set; each photo keeps its own outline.
- Effort: S. Risk: none significant.

### S-10 Before and after animation
- Value: a shareable short clip for family.
- Approach: render frames interpolating settings from neutral to chosen, encode with WebCodecs (H.264 in MP4 via a small muxer), fallback to animated WebP.
- Effort: S to M. Risk: encoder availability on older Safari.

### S-11 Languages
- Value: the clinic market is multilingual.
- Approach: Paraglide (inlang) for compile-time i18n in SvelteKit; Spanish first.
- Effort: S per language. Risk: dental vocabulary translation needs review.

## Horizon 2: AI-forward features

### S-12 Learned inpainting for revealed areas
- Value: removes the most likely realism weakness of the size and spacing dials.
- Approach: a LaMa-class inpainting model exported to ONNX, run on the mouth ROI only via ONNX Runtime Web; used only for pixels the warp revealed.
- Effort: M. Risk: model size (tens of MB) and speed on phones; keep the procedural fill as fallback.

### S-13 Generative restyle (SPEC-080 to SPEC-084)
- Value: the playful demonstration (vampire fangs, shark teeth, gold or diamond grill, gap tooth, Hollywood veneers) and serious use (try a different tooth form).
- Approach:
  1. Crop mouth ROI with margin; build the mouth-opening mask.
  2. Send crop, mask and a templated prompt to an image-edit provider through the edge Worker. Prompt template keeps lighting, perspective and lips: "Replace only the teeth inside the masked region with {style}. Keep lips, skin, lighting, camera angle and image grain unchanged."
  3. Composite: result pixels used only inside the mouth opening, with the same soft edge and light wrap; outside the opening the original is copied (SPEC-082 guaranteed by construction, not by trust in the model).
  4. Re-run steps 4 to 8 of the imaging pipeline on the composite so the dials work on the new teeth (SPEC-083).
  5. Presets carry curated prompts; free text is allowed with length and safety limits.
- Provider: one default, chosen in a small evaluation (ten consented photos, five styles, three candidate edit models, rated on identity preservation, edge realism and style fidelity). Current per-image edit prices are roughly 3 to 7.5 US cents depending on model; the Worker enforces a daily budget.
- Effort: M. Risk: cost, provider refusals, uncanny results; mitigated by strict compositing and consent.

### S-14 Natural-language and voice control (SPEC-085)
- Value: the patient says "a little whiter, close the gaps, not too big" and the dials move.
- Approach: Web Speech API (where available) or typed text; the edge Worker calls a small, fast LLM with a JSON schema for `Partial<AdjustmentSettings>` plus the current settings, returning settings and a one-line explanation shown to the user. Ten scripted intents as an acceptance test.
- Effort: S. Risk: speech recognition availability varies; text always works.

### S-15 Live mirror mode
- Value: the biggest "wow" for a non-technical audience: see the new teeth on your face in the camera, live.
- Approach: Face Landmarker in VIDEO mode at 30 fps on a 640 px stream; colour seed per frame inside the mouth opening with temporal smoothing (exponential moving average on the alpha, landmark-stabilised); whiteness only at first (size and spacing need stable divisions); freeze-frame button hands off to the full pipeline.
- Effort: M. Risk: flicker on lower-end phones; offer as "preview quality" and keep whiteness only until stable. Later: SAM2-family video tracking models in the browser for temporally consistent masks.

### S-16 Fine-tuned teeth segmentation
- Value: higher out-of-the-box accuracy, fewer fixes.
- Approach: fine-tune the SAM 2.1 tiny mask decoder (or a small dedicated model) on consented labelled smile photos plus the eval-set labelling tool's output; export to ONNX; ship as an optional upgrade.
- Effort: L. Risk: needs a few hundred labelled photos and consent; keep optional.

### S-17 Agent-operable SmileDraft
- Value: lets AI agents (and the helper's own agent stack) drive the tool: "load this photo, set whiteness to A1 target, export a dentist card".
- Approach: expose the app's operations as tools through the browser's emerging agent tool interfaces (WebMCP-style page-declared tools) and, separately, a headless Node or Bun package with the same pipeline wrapped as an MCP server for batch use in a clinic.
- Effort: M. Risk: browser agent tool standards are still settling; keep the tool layer thin.

## Horizon 3: Product and platform

### S-18 Native mobile apps
- Value: App Store presence for clinics; better camera control.
- Approach: Capacitor wrapping the same build; native camera plugin with manual exposure and white-balance lock (better colour for calibration tiers), native share. React Native was considered and rejected because the renderer, workers and models would need rewriting.
- Effort: M. Risk: store review of health-adjacent apps; WebGPU availability inside web views.

### S-19 Clinic mode
- Value: the commercial path.
- Approach: practice name and logo on the card, colour chart calibration, clinic libraries (T3), multi-patient local workspace with per-patient deletion, consent capture screen, print layout for the operatory, kiosk mode for a waiting-room tablet.
- Effort: L. Risk: regulatory and privacy obligations increase with patient data; keep local-first.

### S-20 Dentist reply loop
- Value: the dentist marks the card ("this shade is not available in zirconia; nearest is A1") and sends it back.
- Approach: annotate the card in the app (arrows, text, shade pick), export a new card; transport via the user's own messaging (share sheet), no server.
- Effort: S to M. Risk: none significant.

### S-21 Smile animation
- Value: a short talking or laughing animation of the patient with the new teeth, similar to features in clinician platforms.
- Approach: image-to-video generation with the chosen smile as the first frame, through the edge Worker with consent; whole-face upload is required, so this stays strictly opt-in and clearly labelled.
- Effort: M. Risk: identity drift, cost, privacy; lowest priority.

### S-22 Head-turn preview
- Value: see the teeth from a slight angle.
- Approach: monocular 3D face reconstruction plus teeth as a textured proxy surface, or generative novel-view synthesis; research-grade.
- Effort: XL. Risk: realism; park until the rest ships.

## Ideas considered and rejected

- Celebrity smile templates: likeness and trademark issues, and they push unrealistic expectations. Reference-photo colour transfer (S-02) covers the legitimate need.
- Skin and lip retouching: violates the identity principle and blurs the clinical message.
- Cloud accounts: no need for the primary use, and a privacy liability.

## Recommended order after the core

1. S-01 explainer (small, high delight, serves intent O5)
2. S-06 clinician overlays and S-07 project file (dentist value)
3. S-13 generative restyle with S-14 natural-language control (the AI showcase, gated by budget)
4. S-15 live mirror mode (whiteness only first)
5. S-03 tooth shape styles and S-12 learned inpainting (realism and choice)
6. S-19 clinic mode and S-18 native apps, only if the clinic opportunity is validated with at least three dentists
