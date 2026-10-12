---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, spec, contract, strata, evals, clauses, dental]
---

# SmileDraft Specification v2.0

Technology-free contract. Every clause is observable, carries one held-out evaluation tag and traces to an intent section. Clause numbers continue the earlier FR and NFR numbering: FR-n became SPEC-n and NFR-n became SPEC-(200+n); the full table is in traceability.md.

## 1. Contract clauses

### 1.1 Photo intake

**SPEC-001** [EVAL-001] The system SHALL accept still photos in JPEG, PNG, WebP and HEIC/HEIF formats from the device's files or photo library.
- Eval: one sample of each format loads and displays correctly on each supported platform.
- Traces to: intent section 8 (US-01)

**SPEC-002** [EVAL-002] The system SHALL display photos in their intended orientation, honouring orientation metadata.
- Eval: test photos with each of the eight orientation values display upright.
- Traces to: intent section 8 (US-01)

**SPEC-003** [EVAL-003] The system SHALL offer live camera capture on devices with a camera, using the front-facing camera by default, with a visible framing guide.
- Eval: on a phone and a laptop, the user can capture a photo without leaving the app.
- Traces to: intent section 8 (US-02)

**SPEC-004** [EVAL-004] During live capture the system SHOULD evaluate framing, head angle, smile with visible teeth, sharpness and brightness, and give one plain-language instruction at a time.
- Eval: each failing condition, induced deliberately, produces its specific instruction; when all pass, a ready state is shown.
- Traces to: intent section 8 (US-02)

**SPEC-005** [EVAL-005] The system SHOULD offer automatic capture with a three-second countdown when all capture conditions are satisfied, and MUST always offer a manual shutter.
- Eval: countdown starts only when conditions hold and cancels if they stop holding; manual shutter always works.
- Traces to: intent section 8 (US-02)

**SPEC-006** [EVAL-006] The preview shown during live capture MAY be mirrored, but the captured photo SHALL be stored unmirrored.
- Eval: text held up to the camera reads correctly in the captured photo.
- Traces to: intent section 8 (US-02)

**SPEC-007** [EVAL-007] The system SHALL handle photos up to at least 48 megapixels without failing, by working at a reduced resolution for analysis and preview while preserving the original for export.
- Eval: a 48 MP photo loads, adjusts and exports at its original resolution on a desktop browser; on devices that cannot export at full resolution, the user is told the export size before saving.
- Traces to: intent sections 4, 8 (US-01, US-15)

**SPEC-008** [EVAL-008] When the camera is unavailable or permission is denied, the system SHALL explain how to enable it and offer the upload path.
- Eval: denying permission shows the explanation and an "Upload instead" action.
- Traces to: intent sections 6, 8 (US-02)

### 1.2 Teeth detection

**SPEC-010** [EVAL-010] The system SHALL automatically locate the face and the mouth opening in the photo without user input.
- Eval: on the evaluation set (see Success Criteria), the mouth opening is found in at least 98% of frontal photos.
- Traces to: intent sections 4, 8 (US-04)

**SPEC-011** [EVAL-011] The system SHALL automatically produce a teeth outline that separates teeth from lips, gums, tongue and the dark of the mouth, with soft (anti-aliased) edges.
- Eval: mean intersection-over-union of at least 0.90 against hand-labelled outlines on the evaluation set; no visible stair-stepping at 100% zoom.
- Traces to: intent sections 5, 8 (US-04)

**SPEC-012** [EVAL-012] The system SHALL separate the upper and lower arches when both are visible, and SHALL handle photos where only the upper arch is visible.
- Eval: arch labels correct in at least 95% of evaluation photos.
- Traces to: intent section 8 (US-04)

**SPEC-013** [EVAL-013] The system SHALL estimate tooth divisions for each visible arch, ordered outward from the facial midline.
- Eval: at least 85% of visible divisions between the central incisors, lateral incisors and canines found within 3% of mouth width of the labelled position.
- Traces to: intent sections 5, 8 (US-11)

**SPEC-014** [EVAL-014] The system SHALL compute a confidence value for the outline and the divisions, and SHALL prompt the user to review the outline when confidence is low.
- Eval: deliberately degraded inputs (blur, partial occlusion) trigger the review prompt.
- Traces to: intent sections 6, 8 (US-04, US-06)

**SPEC-015** [EVAL-015] The system SHALL detect and explain these unusable conditions: no face, more than one face (with the option to choose one), mouth closed or teeth not visible, head turned beyond the supported angle, image too dark or too blurry, mouth region too small.
- Eval: each condition, induced deliberately, produces its specific message and the two recovery actions of SPEC-017.
- Traces to: intent sections 6, 8 (US-08)

**SPEC-016** [EVAL-016] The system SHALL offer a one-time animated reveal of the detection ("See what the computer sees") and a toggle to show the outline and divisions at any time.
- Eval: reveal lasts no longer than two seconds, can be skipped, and is replaced by a static frame when reduced motion is requested.
- Traces to: intent section 8 (US-05)

**SPEC-017** [EVAL-017] When automatic detection fails or is rejected, the system SHALL let the user mark the teeth manually, starting from a single tap on the teeth.
- Eval: with detection disabled, a user can produce a usable outline with at most five taps on any evaluation photo.
- Traces to: intent sections 6, 8 (US-08, US-06)

### 1.3 Outline correction

**SPEC-020** [EVAL-020] The system SHALL provide tap-to-add and tap-to-remove correction of the teeth outline.
- Eval: each tap updates the outline in under half a second on a mid-range laptop and under one second on a mid-range phone.
- Traces to: intent section 8 (US-06)

**SPEC-021** [EVAL-021] The system SHALL provide an add brush and an erase brush with adjustable size and edge softness, with zoom and pan for precise work.
- Eval: strokes update the outline live; the user can zoom to at least 400%.
- Traces to: intent section 8 (US-07)

**SPEC-022** [EVAL-022] All outline edits SHALL be undoable and redoable, and the user SHALL be able to return to the automatic outline.
- Eval: a sequence of twenty mixed edits can be fully undone and redone.
- Traces to: intent section 8 (US-07, US-13)

**SPEC-023** [EVAL-023] In advanced mode the system SHALL allow the user to drag, add and remove tooth divisions.
- Eval: dragging a division immediately changes the spacing result for the two neighbouring teeth.
- Traces to: intent section 8 (US-20)

### 1.4 Core adjustments

**SPEC-030** [EVAL-030] The system SHALL provide three primary controls, presented as dials: Whiteness, Size and Spacing, each with a neutral position that reproduces the original photo exactly.
- Eval: with all dials neutral, the rendered image is identical to the original (pixel difference zero within the image's own precision).
- Traces to: intent section 8 (US-09, US-10, US-11)

**SPEC-031** [EVAL-031] The Whiteness control SHALL change the colour of the teeth from more natural (warmer, lower lightness) to whiter (higher lightness, less yellow), preserving each tooth's shading, texture, translucency cues and highlights, and SHALL NOT alter pixels outside the teeth outline beyond its soft edge.
- Eval: lips, gums and skin unchanged (pixel difference zero beyond the edge band); at maximum whiteness, highlights do not clip into flat white patches larger than in the original.
- Traces to: intent sections 6, 8 (US-09)

**SPEC-032** [EVAL-032] The Size control SHALL scale the visible teeth relative to the gum line (lengthening toward the bite edge) and the facial midline (widening outward), with the lips always occluding teeth that would extend beyond the mouth opening.
- Eval: at maximum size, no tooth pixel appears outside the mouth opening; at minimum size, uncovered areas are filled with a plausible mouth interior with no visible seams at normal viewing size.
- Traces to: intent sections 6, 8 (US-10)

**SPEC-033** [EVAL-033] The Spacing control SHALL narrow or widen gaps between neighbouring teeth, symmetric about the facial midline, without teeth overlapping when closing.
- Eval: closing to the minimum removes visible gaps detected in the original; opening produces evenly distributed gaps; overlap never occurs.
- Traces to: intent sections 6, 8 (US-11)

**SPEC-034** [EVAL-034] All three controls SHALL update the preview continuously while being moved.
- Eval: see SPEC-202.
- Traces to: intent section 8 (US-09, US-10, US-11)

**SPEC-035** [EVAL-035] Each control SHALL show a plain-language label for its position in addition to a numeric value.
- Eval: labels change at defined thresholds (for example, Whiteness: "Darker", "Natural", "Bright", "Very bright", "Brilliant").
- Traces to: intent section 8 (US-09)

**SPEC-036** [EVAL-036] Controls SHALL be operable by pointer drag, touch, mouse wheel and keyboard (arrow keys for small steps, Page Up and Page Down for large steps, Home for neutral).
- Eval: each input method changes each control.
- Traces to: intent section 8 (US-09)

**SPEC-037** [EVAL-037] The default ranges of the three controls SHALL stay within physically plausible results; settings beyond plausible ranges, if offered, SHALL be visually marked as exaggerated.
- Eval: a reviewer panel rates default-range extremes as plausible in at least 80% of cases.
- Traces to: intent section 8 (US-09, US-10, US-11)

**SPEC-038** [EVAL-038] The system SHALL provide undo, redo and "Reset dials" for all adjustments. One continuous dial gesture SHALL count as one undo step.
- Eval: these actions are always visible during adjustment; a single drag of a dial is undone by a single Undo.
- Traces to: intent section 8 (US-13)

**SPEC-039** [EVAL-039] When tooth divisions are too uncertain to space teeth believably, the Spacing control SHALL be shown as unavailable with the reason and a one-step path to mark tooth edges, rather than producing a distorted result.
- Eval: on a photo with division confidence below the design threshold, the control is unavailable and the explanation and action are shown.
- Traces to: intent sections 6, 8 (US-11)

### 1.5 Comparison and variants

**SPEC-040** [EVAL-040] The system SHALL provide press-and-hold comparison with the original photo, a "Show original" toggle for users who cannot press and hold, and a draggable split view.
- Eval: holding shows the original instantly; releasing restores the edit; the toggle works by keyboard and assistive technology; the split divider can be dragged across the whole image and moved by arrow keys.
- Traces to: intent section 8 (US-12)

**SPEC-041** [EVAL-041] The system SHALL let the user keep up to six named variants and view two to four of them side by side.
- Eval: variants persist for the session and display side by side with labels.
- Traces to: intent section 8 (US-14)

**SPEC-042** [EVAL-042] The system SHALL provide zoom to the mouth region and back to the whole face in one action.
- Eval: the toggle frames the mouth with margin and returns to the full photo.
- Traces to: intent section 8 (US-12)

### 1.6 Export

**SPEC-050** [EVAL-050] The system SHALL save the adjusted photo at the original resolution in a common image format, with location and device metadata removed, preserving the photo's colour space (for example wide-gamut phone photos stay wide-gamut) so unedited areas look identical to the original.
- Eval: exported file has the original pixel dimensions (subject to SPEC-007), opens in standard viewers, contains no location metadata, and areas outside the mouth match the original when compared in a colour-managed viewer.
- Traces to: intent section 8 (US-15)

**SPEC-051** [EVAL-051] The system SHALL produce a dentist card: one image containing the before and after (full face and mouth close-up), the setting values in plain language, the nearest shade name when a shade library is active, the accuracy level of that shade, the date, and a short disclaimer.
- Eval: the card is legible when printed on a letter or A4 page and when viewed on a phone.
- Traces to: intent section 8 (US-16, US-28)

**SPEC-052** [EVAL-052] The system SHOULD also produce the dentist card as a one-page printable document.
- Eval: the page prints on one sheet with no clipped content.
- Traces to: intent section 8 (US-16)

**SPEC-053** [EVAL-053] On devices that support it, the system SHALL offer the device's share function for exports.
- Eval: on a phone, "Share" opens the system share sheet with the image attached.
- Traces to: intent section 8 (US-15)

**SPEC-054** [EVAL-054] The user SHALL be able to choose a mouth-only card that omits the rest of the face, for privacy when sending it.
- Eval: the mouth-only option produces a card with no eyes or full face visible.
- Traces to: intent sections 6, 8 (US-28, US-16)

### 1.7 Advanced controls

**SPEC-060** [EVAL-060] The system SHALL provide an advanced mode, hidden by default, revealing: hue, saturation, brightness, contrast, translucency at the biting edge, warmth near the gum line, gloss, separate length and width, and gum tint.
- Eval: each control works independently and combines with the primary dials; each has a reset.
- Traces to: intent section 8 (US-17, US-21)

**SPEC-061** [EVAL-061] Advanced settings SHALL be reflected on the primary dials where meaningful (for example, brightness changes move the Whiteness dial's displayed value).
- Eval: no state exists where the primary dial shows a value inconsistent with the rendered result.
- Traces to: intent section 8 (US-17)

**SPEC-062** [EVAL-062] The system SHALL provide named presets (for example "Natural", "Bright natural", "Hollywood") that set the controls to defined values.
- Eval: selecting a preset sets all affected controls and can be undone in one step.
- Traces to: intent section 8 (US-17)

### 1.8 Shade guidance

**SPEC-070** [EVAL-070] The system SHALL support selectable shade libraries, each consisting of named tabs with reference colour values, the source of those values, and an ordering from lightest to darkest.
- Eval: at least the VITA Classical library (16 tabs) and a bleach-shade library are available when the feature ships; every value carries a cited source.
- Traces to: intent section 8 (US-18)

**SPEC-071** [EVAL-071] The system SHALL let the user pick a target tab, and SHALL render the teeth toward that tab's colour.
- Eval: selecting tabs in lightness order produces monotonically lighter renders.
- Traces to: intent section 8 (US-18)

**SPEC-072** [EVAL-072] The system SHALL estimate and display the nearest tab name for the current render, together with an accuracy level: "Approximate (no calibration)", "Light-corrected (grey card)" or "Calibrated to tab".
- Eval: the label is always present when a shade library is active, and always shows the accuracy level.
- Traces to: intent sections 6, 8 (US-18, US-16)

**SPEC-073** [EVAL-073] The system SHALL support calibration using a neutral grey reference card in the photo.
- Eval: with a grey card marked, a photo taken under warm light and one under cool light of the same teeth produce nearest-tab estimates no more than one tab apart in lightness order.
- Traces to: intent sections 6, 8 (US-18)

**SPEC-074** [EVAL-074] The system SHALL support calibration using a physical shade tab in the photo, identified by the user.
- Eval: with a known tab in frame, selecting the same tab as the target produces a render whose mean colour difference from the in-photo tab is below the perceptibility threshold used in the design.
- Traces to: intent section 8 (US-19)

**SPEC-075** [EVAL-075] The system SHOULD let a clinic load its own measured shade library.
- Eval: a library file in the documented format loads, validates and appears in the picker; invalid files are rejected with a specific message.
- Traces to: intent section 8 (US-18)

### 1.9 Generative restyle (stretch)

**SPEC-080** [EVAL-080] The system MAY offer AI restyle of the teeth from a preset style or a free-text prompt.
- Eval: available only when enabled in settings.
- Traces to: intent sections 8, 9 (US-22)

**SPEC-081** [EVAL-081] Before any restyle request, the system SHALL show which part of the image will be sent, to which service, and obtain the user's explicit consent; consent SHALL be revocable.
- Eval: no request is made without consent; the consent dialog shows the exact cropped region.
- Traces to: intent sections 6, 8 (US-22, US-03)

**SPEC-082** [EVAL-082] Restyle results SHALL only change pixels inside the mouth opening; all other pixels SHALL equal the original.
- Eval: pixel difference outside the mouth opening is zero.
- Traces to: intent sections 6, 8 (US-22)

**SPEC-083** [EVAL-083] After a restyle, the three dials SHALL operate on the restyled teeth.
- Eval: whiteness, size and spacing all visibly affect the restyled teeth.
- Traces to: intent section 8 (US-22)

**SPEC-084** [EVAL-084] The system SHALL handle restyle failures (service unavailable, refused content, timeout) with a specific message and leave the current image unchanged.
- Eval: each failure, simulated, produces its message and no state change.
- Traces to: intent sections 6, 8 (US-22)

**SPEC-085** [EVAL-085] The system MAY translate a plain-language request ("a bit whiter and close the gaps") into dial settings.
- Eval: ten scripted requests produce settings judged to match intent in at least eight cases.
- Traces to: intent section 8 (US-23)

### 1.10 Settings, theme and persistence

**SPEC-090** [EVAL-090] The system SHALL default to a dark theme, SHALL offer a light theme toggle, and SHALL remember the choice.
- Eval: first visit is dark (unless the user previously chose light); choice survives reload.
- Traces to: intent sections 3, 8 (US-24)

**SPEC-091** [EVAL-091] The system SHALL remember the last photo, outline and settings on the device, offer to restore them on return, and provide a single action to delete all stored data.
- Eval: restore works after browser restart; "Delete my data" leaves no stored photo.
- Traces to: intent sections 6, 8 (US-25)

**SPEC-092** [EVAL-092] The system SHALL continue to work without a network connection after the first complete load, except for features that require a remote service.
- Eval: with the network disabled after first load, the full core flow works.
- Traces to: intent section 8 (US-26)

**SPEC-093** [EVAL-093] The system SHALL let the user choose a larger text size.
- Eval: the larger size scales all text and controls without overlap.
- Traces to: intent sections 4, 8 (US-24)

**SPEC-094** [EVAL-094] The system SHALL offer a "Don't keep my photo on this device" option for shared computers, under which nothing is stored beyond the current tab.
- Eval: with the option on, closing and reopening the app offers no restore and storage inspection shows no photo.
- Traces to: intent sections 6, 8 (US-27)

**SPEC-095** [EVAL-095] Before downloading optional components larger than 10 MB on a connection that signals data saving or a metered network, the system SHALL show the download size and ask.
- Eval: with data saving signalled, the prompt appears with the size; declining keeps the app usable with the smaller path.
- Traces to: intent sections 3, 6 (US-01)

### 1.11 Guidance and messaging

**SPEC-100** [EVAL-100] All user-facing messages SHALL use plain language, name what happened and give the next action. Messages SHALL NOT use technical terms such as "mask", "segmentation", "model" or "inference".
- Eval: copy review against a banned-term list passes.
- Traces to: intent sections 3, 6 (US-08)

**SPEC-101** [EVAL-101] The system SHALL show a one-time, dismissible statement that the preview is a visual aid and not a clinical measurement or promise of results, and SHALL repeat the statement on the dentist card.
- Eval: statement present on first adjustment and on every dentist card.
- Traces to: intent sections 6, 8 (US-16)

**SPEC-102** [EVAL-102] The system SHALL show a short example of a good photo on the start screen and with every photo-related error.
- Eval: example visible in those places.
- Traces to: intent section 8 (US-01, US-08)

**SPEC-103** [EVAL-103] When a size increase is mostly hidden by the lips, the system SHALL explain once that lips cover larger teeth as they would in real life, and suggest the split view or a wider smile photo.
- Eval: on a photo with a low lip line, raising Size past the point where most growth is hidden shows the explanation once per session.
- Traces to: intent section 8 (US-10)

**SPEC-104** [EVAL-104] When the photo appears to be a mirrored selfie, the system SHALL ask once whether it is mirrored, so that left and right are reported correctly anywhere they are named.
- Eval: a photo flagged as front-camera with mirroring metadata, or confirmed by the user, produces correct left and right labels in clinician views.
- Traces to: intent sections 6, 8 (US-16)

### 1.12 Performance

**SPEC-201** [EVAL-201] Automatic detection SHALL complete within 3 seconds at the 75th percentile on a mid-range laptop and within 5 seconds on a mid-range phone, after the first visit's one-time download.
- Eval: At the 75th percentile detection completes within 3 s on the laptop class and 5 s on the phone class.
- Traces to: intent section 4 (US-04)

**SPEC-202** [EVAL-202] Preview updates while moving a primary control SHALL sustain at least 30 frames per second on a mid-range phone and 60 on a mid-range laptop for previews up to 2048 pixels on the long edge.
- Eval: Sustained dial frame rate is at least 30 on the phone class and 60 on the laptop class.
- Traces to: intent section 4 (US-09)

**SPEC-203** [EVAL-203] The first screen SHALL be interactive within 2 seconds on a typical home broadband connection; components needed only for detection SHALL load in the background, with progress shown if the user arrives at detection before they finish.
- Eval: The start screen is interactive within 2 s and detection components load in the background with progress shown when needed.
- Traces to: intent section 4 (US-01)

**SPEC-204** [EVAL-204] Total one-time download for the core flow SHALL NOT exceed 60 MB; optional refinement components SHALL be fetched only when needed.
- Eval: A cold core flow transfers at most 60 MB and fetches optional components only when needed.
- Traces to: intent section 4 (US-26)

**SPEC-205** [EVAL-205] Exporting a 12 MP image SHALL complete within 3 seconds on a mid-range laptop.
- Eval: A 12 MP export completes within 3 s on the laptop class.
- Traces to: intent section 4 (US-15)

### 1.13 Reliability

**SPEC-210** [EVAL-210] No user action SHALL leave the application in a state without a visible next step.
- Eval: After any action, at least one enabled next step is visible.
- Traces to: intent section 6 (US-08)

**SPEC-211** [EVAL-211] If a device lacks the graphics capability required for the fastest path, the system SHALL fall back to a slower path with the same results rather than failing.
- Eval: With fast paths disabled the system still completes the flow and results match within tolerance.
- Traces to: intent section 6 (US-04)

**SPEC-212** [EVAL-212] Stored session data SHALL survive browser restarts and SHALL be versioned so that an application update never corrupts or silently discards it.
- Eval: Stored sessions survive restarts and application updates without corruption or silent loss.
- Traces to: intent section 8 (US-25)

### 1.14 Privacy and security

**SPEC-220** [EVAL-220] In the core flow (intake, detection, correction, adjustment, export) no image data, derived image data or facial measurements SHALL be transmitted off the device.
- Eval: During the core flow no image data, derived image data or facial measurements are sent off the device.
- Traces to: intent sections 3, 6 (US-03)

**SPEC-221** [EVAL-221] The application SHALL NOT use analytics, advertising or tracking that records images, faces or settings. Anonymous error reporting, if any, SHALL be opt-in and contain no image data.
- Eval: No analytics, advertising or tracking records images, faces or settings; error reporting is opt-in.
- Traces to: intent sections 3, 6 (US-03)

**SPEC-222** [EVAL-222] Any optional remote processing SHALL transmit only the minimum region needed, over an encrypted connection, to a service named in the consent dialog, and SHALL NOT store credentials in places readable by other sites.
- Eval: Optional remote processing sends only the minimum region, encrypted, to the named service.
- Traces to: intent sections 3, 6 (US-22)

**SPEC-223** [EVAL-223] The application SHALL be served only over HTTPS, with a content security policy that restricts where scripts and connections may come from.
- Eval: The application is served only over HTTPS with a content security policy restricting script and connection sources.
- Traces to: intent section 3 (US-03)

### 1.15 Compatibility

**SPEC-230** [EVAL-230] The core flow SHALL work on the current and previous major versions of Safari on iOS and iPadOS, Chrome on Android, and Chrome, Edge, Firefox and Safari on desktop.
- Eval: The core flow works on the current and previous major versions of the listed browsers.
- Traces to: intent sections 3, 4 (US-01)

**SPEC-231** [EVAL-231] Layout SHALL work from 320 pixels wide to large desktop displays, in portrait and landscape.
- Eval: Layout works from 320 px wide to large desktop in portrait and landscape.
- Traces to: intent section 4 (US-01)

### 1.16 Accessibility

**SPEC-240** [EVAL-240] The application SHALL meet WCAG 2.2 level AA.
- Eval: The application has no WCAG 2.2 level AA failures.
- Traces to: intent sections 4, 6 (US-09)

**SPEC-241** [EVAL-241] All controls SHALL be operable by keyboard and expose name, role and value to assistive technology; dials SHALL behave as sliders to assistive technology.
- Eval: All controls are keyboard operable and expose name, role and value, with dials as sliders.
- Traces to: intent sections 4, 6 (US-09)

**SPEC-242** [EVAL-242] Touch targets SHALL be at least 44 by 44 CSS pixels; body text SHALL be at least 17 CSS pixels by default.
- Eval: Touch targets are at least 44 by 44 CSS px and body text is at least 17 CSS px.
- Traces to: intent sections 4, 6 (US-09)

**SPEC-243** [EVAL-243] Motion SHALL respect the user's reduced-motion setting.
- Eval: Motion is disabled or reduced when the user requests reduced motion.
- Traces to: intent section 4 (US-05)

### 1.17 Quality of result

**SPEC-250** [EVAL-250] In a blind review, edited photos at moderate settings SHALL be indistinguishable from unedited photos at normal viewing size at least 60% of the time (chance is 50%).
- Eval: In a blind review at normal viewing size, reviewers fail to identify the edited photo in at least 60 percent of judgments at moderate settings.
- Traces to: intent section 5 (US-09)

**SPEC-251** [EVAL-251] Edits SHALL show no visible seam, halo or colour fringe along the lip line at 100% zoom on the evaluation set at default-range settings.
- Eval: No visible seam, halo or colour fringe appears along the lip line at 100 percent zoom at default-range settings.
- Traces to: intent sections 5, 6 (US-10)

## 2. Acceptance scenarios
**Scenario 1: Happy path from upload to dentist card**
- Given: a frontal photo of the user smiling with upper teeth visible
- When: the user uploads it, adjusts all three dials and chooses "Save for my dentist"
- Then: the teeth are found without user input, every dial change is visible immediately, and a single image with before, after and settings is saved

**Scenario 2: Camera capture with guidance**
- Given: a device with a camera and permission granted
- When: the user positions their face and smiles
- Then: on-screen guidance gets them to an acceptable photo and the app captures it (automatically or by button)

**Scenario 3: Detection partly wrong**
- Given: a photo where the automatic outline misses a canine and includes a corner of lip
- When: the user taps the canine in "Add" mode and the lip in "Remove" mode
- Then: the outline corrects within half a second per tap and adjustments apply to the corrected outline

**Scenario 4: Unusable photo**
- Given: a photo with the mouth closed
- When: detection runs
- Then: the user is told the teeth are not visible, shown what a good photo looks like, and offered "Try another photo" or "Mark my teeth myself"

**Scenario 5: Shade tab calibration**
- Given: a photo that includes a physical shade tab next to the teeth
- When: the user marks the tab and names it, then selects a target shade
- Then: the rendered teeth move toward the target relative to the marked tab, and the accuracy label reads "Calibrated to tab"

**Scenario 6: Generative restyle preserves identity**
- Given: the user has opted in to AI restyle
- When: they request "gold grill"
- Then: only pixels inside the mouth opening change, the dials still operate on the restyled teeth, and the original can be restored

## 3. Eval index
| EVAL-ID | Asserts | Bound clause | Stored at |
|---|---|---|---|
| EVAL-001 | Accepts four photo formats | SPEC-001 | held-out store (see EVALS-LOCATION.md) |
| EVAL-002 | Honours all eight orientations | SPEC-002 | held-out store (see EVALS-LOCATION.md) |
| EVAL-003 | Live capture with framing guide | SPEC-003 | held-out store (see EVALS-LOCATION.md) |
| EVAL-004 | One instruction per failing capture condition | SPEC-004 | held-out store (see EVALS-LOCATION.md) |
| EVAL-005 | Countdown only while conditions hold | SPEC-005 | held-out store (see EVALS-LOCATION.md) |
| EVAL-006 | Captured photo stored unmirrored | SPEC-006 | held-out store (see EVALS-LOCATION.md) |
| EVAL-007 | Handles 48 megapixel photos | SPEC-007 | held-out store (see EVALS-LOCATION.md) |
| EVAL-008 | Camera denial recovery | SPEC-008 | held-out store (see EVALS-LOCATION.md) |
| EVAL-010 | Finds face and mouth opening automatically | SPEC-010 | held-out store (see EVALS-LOCATION.md) |
| EVAL-011 | Teeth outline agrees with hand labels | SPEC-011 | held-out store (see EVALS-LOCATION.md) |
| EVAL-012 | Separates upper and lower arches | SPEC-012 | held-out store (see EVALS-LOCATION.md) |
| EVAL-013 | Tooth divisions near labelled positions | SPEC-013 | held-out store (see EVALS-LOCATION.md) |
| EVAL-014 | Low confidence prompts review | SPEC-014 | held-out store (see EVALS-LOCATION.md) |
| EVAL-015 | Names each unusable condition | SPEC-015 | held-out store (see EVALS-LOCATION.md) |
| EVAL-016 | Detection reveal is short and skippable | SPEC-016 | held-out store (see EVALS-LOCATION.md) |
| EVAL-017 | Manual marking from one tap | SPEC-017 | held-out store (see EVALS-LOCATION.md) |
| EVAL-020 | Tap add and remove correction | SPEC-020 | held-out store (see EVALS-LOCATION.md) |
| EVAL-021 | Brush tools with zoom to 400 percent | SPEC-021 | held-out store (see EVALS-LOCATION.md) |
| EVAL-022 | Outline edits undo, redo, restore automatic | SPEC-022 | held-out store (see EVALS-LOCATION.md) |
| EVAL-023 | Division dragging changes spacing result | SPEC-023 | held-out store (see EVALS-LOCATION.md) |
| EVAL-030 | Three dials, neutral reproduces original | SPEC-030 | held-out store (see EVALS-LOCATION.md) |
| EVAL-031 | Whiteness confined to teeth with natural shading | SPEC-031 | held-out store (see EVALS-LOCATION.md) |
| EVAL-032 | Size scaling with lip occlusion | SPEC-032 | held-out store (see EVALS-LOCATION.md) |
| EVAL-033 | Spacing symmetric, no overlap, safe fallback | SPEC-033 | held-out store (see EVALS-LOCATION.md) |
| EVAL-034 | Continuous preview while moving a dial | SPEC-034 | held-out store (see EVALS-LOCATION.md) |
| EVAL-035 | Plain-language position labels | SPEC-035 | held-out store (see EVALS-LOCATION.md) |
| EVAL-036 | Dials operable by drag, touch, wheel, keyboard | SPEC-036 | held-out store (see EVALS-LOCATION.md) |
| EVAL-037 | Default ranges stay plausible | SPEC-037 | held-out store (see EVALS-LOCATION.md) |
| EVAL-038 | Undo, redo, reset; one gesture one step | SPEC-038 | held-out store (see EVALS-LOCATION.md) |
| EVAL-039 | Spacing unavailable when divisions uncertain | SPEC-039 | held-out store (see EVALS-LOCATION.md) |
| EVAL-040 | Hold, toggle and split comparison | SPEC-040 | held-out store (see EVALS-LOCATION.md) |
| EVAL-041 | Up to six variants, side by side | SPEC-041 | held-out store (see EVALS-LOCATION.md) |
| EVAL-042 | Mouth zoom toggle | SPEC-042 | held-out store (see EVALS-LOCATION.md) |
| EVAL-050 | Full-resolution export, privacy-clean, colour-true | SPEC-050 | held-out store (see EVALS-LOCATION.md) |
| EVAL-051 | Dentist card content and mouth-only option | SPEC-051 | held-out store (see EVALS-LOCATION.md) |
| EVAL-052 | One-page printable card | SPEC-052 | held-out store (see EVALS-LOCATION.md) |
| EVAL-053 | Share function where supported | SPEC-053 | held-out store (see EVALS-LOCATION.md) |
| EVAL-054 | Mouth-only card option | SPEC-054 | held-out store (see EVALS-LOCATION.md) |
| EVAL-060 | Advanced controls hidden by default | SPEC-060 | held-out store (see EVALS-LOCATION.md) |
| EVAL-061 | Primary dials reflect advanced settings | SPEC-061 | held-out store (see EVALS-LOCATION.md) |
| EVAL-062 | Named presets in one undoable step | SPEC-062 | held-out store (see EVALS-LOCATION.md) |
| EVAL-070 | Shade libraries with cited sources | SPEC-070 | held-out store (see EVALS-LOCATION.md) |
| EVAL-071 | Target tab renders monotonically | SPEC-071 | held-out store (see EVALS-LOCATION.md) |
| EVAL-072 | Nearest tab and accuracy label always shown | SPEC-072 | held-out store (see EVALS-LOCATION.md) |
| EVAL-073 | Grey card calibration | SPEC-073 | held-out store (see EVALS-LOCATION.md) |
| EVAL-074 | Shade tab calibration | SPEC-074 | held-out store (see EVALS-LOCATION.md) |
| EVAL-075 | Clinic library import with specific errors | SPEC-075 | held-out store (see EVALS-LOCATION.md) |
| EVAL-080 | Restyle off unless enabled | SPEC-080 | held-out store (see EVALS-LOCATION.md) |
| EVAL-081 | Consent before any restyle request | SPEC-081 | held-out store (see EVALS-LOCATION.md) |
| EVAL-082 | Restyle changes only the mouth opening | SPEC-082 | held-out store (see EVALS-LOCATION.md) |
| EVAL-083 | Dials work on restyled teeth | SPEC-083 | held-out store (see EVALS-LOCATION.md) |
| EVAL-084 | Restyle failures leave image unchanged | SPEC-084 | held-out store (see EVALS-LOCATION.md) |
| EVAL-085 | Plain-language request sets dials | SPEC-085 | held-out store (see EVALS-LOCATION.md) |
| EVAL-090 | Dark by default, light toggle remembered | SPEC-090 | held-out store (see EVALS-LOCATION.md) |
| EVAL-091 | Session restore and one-action deletion | SPEC-091 | held-out store (see EVALS-LOCATION.md) |
| EVAL-092 | Offline after first load | SPEC-092 | held-out store (see EVALS-LOCATION.md) |
| EVAL-093 | Larger text size | SPEC-093 | held-out store (see EVALS-LOCATION.md) |
| EVAL-094 | Do not keep my photo option | SPEC-094 | held-out store (see EVALS-LOCATION.md) |
| EVAL-095 | Asks before large optional download on metered links | SPEC-095 | held-out store (see EVALS-LOCATION.md) |
| EVAL-100 | Plain-language messages | SPEC-100 | held-out store (see EVALS-LOCATION.md) |
| EVAL-101 | Visual-aid statement once and on every card | SPEC-101 | held-out store (see EVALS-LOCATION.md) |
| EVAL-102 | Good-photo example on start and every photo error | SPEC-102 | held-out store (see EVALS-LOCATION.md) |
| EVAL-103 | Explains hidden size growth once | SPEC-103 | held-out store (see EVALS-LOCATION.md) |
| EVAL-104 | Mirrored selfie question | SPEC-104 | held-out store (see EVALS-LOCATION.md) |
| EVAL-201 | Detection time budget | SPEC-201 | held-out store (see EVALS-LOCATION.md) |
| EVAL-202 | Dial frame rate | SPEC-202 | held-out store (see EVALS-LOCATION.md) |
| EVAL-203 | First screen interactive in two seconds | SPEC-203 | held-out store (see EVALS-LOCATION.md) |
| EVAL-204 | Download budget | SPEC-204 | held-out store (see EVALS-LOCATION.md) |
| EVAL-205 | Twelve megapixel export time | SPEC-205 | held-out store (see EVALS-LOCATION.md) |
| EVAL-210 | Always a visible next step | SPEC-210 | held-out store (see EVALS-LOCATION.md) |
| EVAL-211 | Slower path with same results | SPEC-211 | held-out store (see EVALS-LOCATION.md) |
| EVAL-212 | Versioned stored sessions | SPEC-212 | held-out store (see EVALS-LOCATION.md) |
| EVAL-220 | No image data leaves device in core flow | SPEC-220 | held-out store (see EVALS-LOCATION.md) |
| EVAL-221 | No tracking of images, faces or settings | SPEC-221 | held-out store (see EVALS-LOCATION.md) |
| EVAL-222 | Minimal region to a named service | SPEC-222 | held-out store (see EVALS-LOCATION.md) |
| EVAL-223 | HTTPS and content security policy | SPEC-223 | held-out store (see EVALS-LOCATION.md) |
| EVAL-230 | Supported browser matrix | SPEC-230 | held-out store (see EVALS-LOCATION.md) |
| EVAL-231 | Layout from 320 px to desktop | SPEC-231 | held-out store (see EVALS-LOCATION.md) |
| EVAL-240 | WCAG 2.2 AA | SPEC-240 | held-out store (see EVALS-LOCATION.md) |
| EVAL-241 | Keyboard and assistive technology | SPEC-241 | held-out store (see EVALS-LOCATION.md) |
| EVAL-242 | Target and text size | SPEC-242 | held-out store (see EVALS-LOCATION.md) |
| EVAL-243 | Reduced motion respected | SPEC-243 | held-out store (see EVALS-LOCATION.md) |
| EVAL-250 | Blind realism review | SPEC-250 | held-out store (see EVALS-LOCATION.md) |
| EVAL-251 | No seam, halo or fringe at lip line | SPEC-251 | held-out store (see EVALS-LOCATION.md) |

## 4. Definitions

| Term | Definition |
|------|-----------|
| **Mouth opening** | The area between the inner edges of the upper and lower lips, where teeth, gums, tongue and the dark of the mouth are visible. |
| **Teeth outline** | The detected region of the photo that contains visible teeth. Also called the teeth mask. |
| **Arch** | The upper or lower row of teeth. |
| **Tooth division** | The estimated boundary between two neighbouring teeth as seen in the photo. |
| **Gum line** | The edge where the teeth meet the gum (or the pink portion of a prosthesis). |
| **Shade guide** | A physical set of reference tabs dentists use to name a tooth colour, for example the VITA Classical guide (A1 to D4) or bleach shades. |
| **Shade library** | The digital equivalent of one shade guide inside the application: tab names with reference colour values and their source. |
| **Calibration reference** | A known object in the photo (a grey card or a physical shade tab) used to correct for lighting and camera colour. |
| **Dentist card** | A single exported image (and optional page) showing before, after and the chosen settings. |
| **Variant** | A saved combination of settings the user wants to compare with others. |
| **Restyle** | An optional AI-generated redraw of the teeth from a text prompt. |
