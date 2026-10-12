---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
tags: [smiledraft, intent, strata, user-stories, personas, failure-conditions, dental]
---

# SmileDraft Intent v2.0

Human layer. This file states what the product must achieve and for whom. It contains no technology choices; those live in the derived layer (context, design, experience, plays).

## 1. Goal

A person about to receive new teeth can take one smiling photo, turn three dials until the smile looks like the one they want, and hand their dentist a picture that says "this one" more clearly than any description could.

### Why this exists

The first user is a man who has recently had full-arch dental implants and is about to receive his final upper and lower prostheses. The final teeth are made once, at real cost, and the patient's main lever over how they look is the conversation he has with his dentist and lab beforehand. Patients usually struggle to describe what they want: "a bit whiter, but not fake", "bigger front teeth", "no gaps". A picture of his own face, adjusted to his taste, removes the guesswork.

There is a second purpose: to show a curious, non-technical person what present-day AI can do on an ordinary phone or laptop. The application should make the machine's work visible at the right moment (for example, showing the detected mouth outline before the dials appear) without ever making the experience feel technical.

There is a third, later purpose: if the tool is good, it may be worth offering to dental practices, which raises the bar on shade accuracy, privacy and professionalism. The first two purposes must never be compromised to serve the third.

## 2. Intent level

- **Consumer intent:** the patient (P1) and the helper (P2) use SmileDraft directly, on their own phone or computer, with no account.
- **Engineering intent:** the dentist (P3) and the lab technician (P4) consume the exported card. A later offering to dental practices is an engineering and business intent that must not compromise the consumer intent.
- **Demonstration intent:** show a curious, non-technical person what present-day AI can do on an ordinary device.

## 3. Constraints

### Hard constraints
1. The photo never leaves the device in the core flow; the single exception is the opt-in restyle, which asks consent every time it is enabled (SPEC-220, SPEC-221, SPEC-222, SPEC-081).
2. No accounts, no cloud storage of faces, no tracking (SPEC-221).
3. The core flow works offline after first load and on a family computer without leaving the photo behind (SPEC-092, SPEC-094).
4. Deployment: a free or very low cost, globally distributed host serving static files over HTTPS, plus at most one small server-side function for the opt-in restyle. HTTPS is mandatory because camera access requires it (SPEC-223).
5. Dark appearance is the default; a light appearance is available by a visible toggle (SPEC-090).
6. The output is a visual request to a clinician, not a treatment plan or a clinical shade measurement (SPEC-101, SPEC-072).
7. Editing is confined to the mouth opening in the core flow (SPEC-031, SPEC-082).

### Principles that constrain every decision

1. **Faithful before fantastical.** Default ranges produce plausible teeth. Playful styles exist, but behind a clearly separate door.
2. **The photo never leaves the device unless the user says so.** Core features run entirely in the browser. The one feature that needs a remote service (generative restyle) asks first, every time it is enabled.
3. **Three dials by default.** Whiteness, size, spacing. Everything else sits behind "More controls".
4. **No dead ends.** Automatic detection is the default; a guided tap-to-fix path is always one press away; a brush is always available for the last pixel.
5. **Communicate, do not prescribe.** The output is a visual request to a clinician, not a treatment plan or a clinical shade measurement. The interface says so plainly, once, without nagging.
6. **Show the machine at the right moment.** One deliberate reveal of what the AI detected, then get out of the way.

## 4. Scale and quality expectations

- **Users:** a handful of people, mostly one or two sessions each, often with a family member nearby. One photo in memory at a time.
- **Speed:** teeth found within 3 seconds on a mid-range laptop and 5 seconds on a mid-range phone; dials respond at 30 frames per second on a mid-range phone and 60 on a mid-range laptop; first screen usable within 2 seconds on home broadband; export of a 12 megapixel photo within 3 seconds (SPEC-201, SPEC-202, SPEC-203, SPEC-205).
- **Weight:** the one-time download for the core flow stays at or under 60 MB (SPEC-204).
- **Photos:** frontal or near-frontal smiling photos up to 48 megapixels from iPhone, Android and webcam (SPEC-007).
- **Devices:** current and previous major versions of Safari on iPhone and iPad, Chrome on Android, and Chrome, Edge, Firefox and Safari on desktop; layouts from 320 pixels wide to large desktops (SPEC-230, SPEC-231).
- **Accessibility:** WCAG 2.2 level AA, touch targets of at least 44 by 44 CSS pixels, body text of at least 17 CSS pixels, reduced motion respected (SPEC-240, SPEC-241, SPEC-242, SPEC-243).
- **Result quality:** edited photos at moderate settings pass as unedited at normal viewing size, with no seam, halo or colour fringe at the lip line (SPEC-250, SPEC-251).
- **Evaluation set:** at least 60 consented or appropriately licensed frontal smile photos with hand-labelled teeth outlines, covering age range, skin tones, lighting conditions, facial hair, natural teeth, dentures and implant prostheses (provisional and final), open and closed bites, and phone and webcam sources.

## 5. Success conditions

### Outcomes

| ID | Outcome | Evidence of success |
|----|---------|---------------------|
| O1 | The patient produces a preview image he is happy to show his dentist | He saves at least one image and brings it to the appointment |
| O2 | The preview looks like a photo of him, not a filter | Independent viewers cannot reliably pick the edited image from an unedited one at normal viewing size, for moderate settings |
| O3 | Nothing goes wrong that he cannot recover from alone | Every failure path offers a next step on screen; no dead ends |
| O4 | The dentist can act on what he receives | The export carries the before image, the after image and the settings in plain language, including an approximate shade label when available |
| O5 | The tool demonstrates modern AI in a way that delights | "See what the computer sees" view is used and remarked upon |

### Success criteria

- SC-001: The primary user completes upload, all three adjustments and a dentist card save, unaided, in under five minutes on first use.
- SC-002: Automatic detection needs no user correction on at least 85% of the evaluation set.
- SC-003: Manual fallback produces a usable outline on 100% of evaluation photos where teeth are visible.
- SC-004: Blind realism review meets SPEC-250.
- SC-005: Zero image bytes leave the device during the core flow, verified by network inspection in an automated test.
- SC-006: The dentist who receives the card can state the patient's preference (shade direction, size, spacing) without asking the patient, in a structured review with at least one clinician.
- SC-007: Accessibility audit finds no WCAG 2.2 AA failures.

The evaluation set is a collection of at least 60 consented or appropriately licensed frontal smile photos with hand-labelled teeth outlines, covering age range, skin tones, lighting conditions, facial hair, natural teeth, dentures and implant prostheses (provisional and final), open and closed bites, and both phone and webcam sources.

### The first thirty seconds

1. The start screen shows one sentence of purpose, one sentence of privacy, two large buttons ("Choose a photo", "Use camera") and a small example of a good photo.
2. He chooses a photo. It appears immediately, large.
3. A brief trace animation outlines his lips, then his teeth. A short line reads "Found your teeth."
4. Three large dials light up beside (or below) the photo. The whiteness dial is pre-focused.
5. He turns it. His teeth whiten on his own face, live.

### Definition of done for the first user

The patient, without help, takes or chooses a photo, adjusts all three dials, compares with the original, saves a dentist card, and says the preview looks like him. The helper verifies that no image data left the device during that session.

## 6. Failure conditions

The product has failed if any of these happen. Each lists the clauses that guard against it.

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

## 7. Personas

### P1: The Patient (primary)
A man in his later years, comfortable with a smartphone and a laptop but not with photo-editing software. Reading glasses may be in play. He wants to feel in control of a decision that is otherwise made for him. He is patient with a good tool and impatient with a confusing one. He will use the application a handful of times, mostly in one or two sessions, often with a family member nearby.

Needs: large readable controls, a short obvious path, reassurance that his photo stays private, a way to undo anything, results that look like him.

Frustrations: tiny sliders, jargon ("hue", "mask", "segmentation"), apps that demand an account, results that look cartoonish.

### P2: The Helper (secondary)
The family member who set the tool up. Technically fluent, wants the advanced controls, wants to sanity-check the detection and fix it if needed, and wants to try playful styles (the generative restyles) to show what AI can do.

Needs: advanced mode, manual mask correction, variants side by side, a way to run locally or from a free host.

### P3: The Dentist or Prosthodontist (recipient, future customer)
Receives the exported image from the patient. Later, may use the tool chairside. Thinks in shade-guide terms (VITA Classical A1 to D4, bleach shades, material-specific guides), tooth proportions (width to length ratio, smile arc, midline) and what the chosen material can achieve.

Needs: before and after in one view, the settings in clinical vocabulary, a clear statement of how approximate the colour is, and (later) calibration with a physical shade tab.

### P4: The Dental Lab Technician (future)
Fabricates the prosthesis. Would benefit from a reference image and target shade but works from the dentist's prescription, not the patient's app.

## 8. User stories

Each story lists the clauses in spec.md that verify it.

Stories are grouped into epics. Each has acceptance criteria in Given/When/Then form. Story IDs are referenced from requirements.md (FR traceability) and tasks.md.

### Epic A: Getting a photo in

**US-01 Upload a photo.**
As the patient, I want to choose a smiling photo from my phone or computer so that I can start without taking a new one.
- Given I am on the start screen, when I choose a photo (JPEG, PNG, WebP or iPhone HEIC), then it appears upright within two seconds and detection starts automatically.
- Given the photo is sideways in its metadata, when it loads, then it is displayed the right way up.

- Verified by: SPEC-001, SPEC-002, SPEC-007, SPEC-095, SPEC-102, SPEC-203, SPEC-230, SPEC-231

**US-02 Take a photo with the camera.**
As the patient, I want the app to help me take a good smiling photo with my phone or laptop camera so that I do not have to know what makes a good photo.
- Given I choose "Use camera" and grant permission, when my face is inside the guide and I smile showing my teeth, then the guide turns ready and a three-second countdown starts (or I press the shutter myself).
- Given my face is too far, too turned or too dark, when the camera is live, then a single plain sentence tells me what to change ("Move a little closer").
- Given I deny camera permission, then I see how to allow it and an "Upload instead" option.

- Verified by: SPEC-003, SPEC-004, SPEC-005, SPEC-006, SPEC-008

**US-03 Know my photo is private.**
As the patient, I want to be told once, clearly, that my photo stays on my device so that I feel safe using my face.
- Given I open the app for the first time, then a one-line privacy statement is visible near the photo controls, and no network request carries image data during the core flow (verifiable in browser tools).

- Verified by: SPEC-081, SPEC-220, SPEC-221, SPEC-223

### Epic B: Finding the teeth

**US-04 Automatic detection.**
As the patient, I want the app to find my teeth by itself so that I can go straight to the dials.
- Given a frontal smiling photo with teeth visible, when detection finishes, then the teeth are outlined and the dials become active, within five seconds on a mid-range phone.
- Given detection is confident, then I am not asked to confirm anything.

- Verified by: SPEC-010, SPEC-011, SPEC-012, SPEC-014, SPEC-201, SPEC-211

**US-05 See what the computer sees.**
As the patient, I want to watch the app trace my mouth and teeth so that I understand that the computer is actually looking at my photo.
- Given detection runs for the first time in a session, then a short animated overlay shows the face points and then the teeth outline, lasting no more than two seconds, skippable, and replaced by a static view when reduced motion is requested.
- Given I toggle "Show detection" later, then the outline and tooth divisions are shown over the photo.

- Verified by: SPEC-016, SPEC-243

**US-06 Fix detection by tapping.**
As the helper, I want to tap a tooth the app missed (or a spot it wrongly included) so that I can fix the outline without drawing.
- Given the outline misses a tooth, when I choose "Fix outline" and tap the tooth, then the outline grows to include it within half a second.
- Given the outline includes part of the lip or gum, when I switch to "Remove" and tap it, then that region is excluded.

- Verified by: SPEC-014, SPEC-017, SPEC-020

**US-07 Paint the last details.**
As the helper, I want an add and erase brush with adjustable size so that I can perfect the edge where tapping is not enough.
- Given the brush is active, when I paint, then the outline updates live and every stroke can be undone.

- Verified by: SPEC-021, SPEC-022

**US-08 Recover from a bad photo.**
As the patient, I want to be told when a photo will not work and why so that I can take a better one.
- Given my mouth is closed, or no face is found, or the face is strongly turned, then I see a plain reason, an example of a good photo and the two choices "Try another photo" and "Mark my teeth myself".

- Verified by: SPEC-015, SPEC-017, SPEC-100, SPEC-102, SPEC-210

### Epic C: Adjusting

**US-09 Whiteness dial.**
As the patient, I want to turn a dial to make my teeth whiter or more natural so that I can find the shade I like.
- Given teeth are detected, when I turn the whiteness dial, then the teeth change colour smoothly and in real time, keep their natural shading and shine, and the lips, gums and skin do not change.
- The dial shows a plain-language position label (for example "Natural", "Bright", "Very bright") and a numeric value.

- Verified by: SPEC-030, SPEC-031, SPEC-034, SPEC-035, SPEC-036, SPEC-037, SPEC-202, SPEC-240, SPEC-241, SPEC-242, SPEC-250

**US-10 Size dial.**
As the patient, I want to make my teeth look a bit bigger or smaller so that I can see what proportions suit my face.
- Given teeth are detected, when I turn the size dial up, then the teeth grow from the gum line toward the bite and outward from the centre, are hidden behind the lips where they meet them, and nothing outside the mouth opening changes.
- When I turn it down, the space revealed looks like the natural dark of the mouth, not a hole or a smear.

- Verified by: SPEC-030, SPEC-032, SPEC-034, SPEC-037, SPEC-103, SPEC-251

**US-11 Spacing dial.**
As the patient, I want to close or open the gaps between teeth so that I can choose between a tight or a more natural look.
- Given tooth divisions were found, when I turn the spacing dial toward "Closed", then visible gaps between teeth narrow without teeth overlapping, and when I turn it toward "Open", then small natural gaps appear between teeth, symmetric about the centre of the face.

- Verified by: SPEC-013, SPEC-030, SPEC-033, SPEC-034, SPEC-037, SPEC-039

**US-12 Before and after.**
As the patient, I want to press and hold to see my original smile so that I can judge the change.
- Given any adjustment, when I press and hold "Hold to compare" (or the space bar), then the original shows until I let go. A split slider view is also available.

- Verified by: SPEC-040, SPEC-042

**US-13 Undo and reset.**
As the patient, I want to undo a change or start over so that I am never afraid to experiment.
- Given I have made changes, then Undo, Redo and "Reset dials" are always visible, and keyboard shortcuts work on computers.

- Verified by: SPEC-022, SPEC-038

**US-14 Keep a few favourites.**
As the patient, I want to save two to four versions and look at them side by side so that I can choose with my family.
- Given I press "Keep this version", then a thumbnail with its settings is stored; selecting thumbnails shows them in a side-by-side grid.

- Verified by: SPEC-041

### Epic D: Taking it to the dentist

**US-15 Save a picture.**
As the patient, I want to save the adjusted photo at full quality so that I can show it on my phone or print it.
- Given I press "Save picture", then a full-resolution image downloads (or the phone's share sheet opens) within three seconds, with location metadata removed.

- Verified by: SPEC-007, SPEC-050, SPEC-053, SPEC-205

**US-16 Dentist card.**
As the patient, I want a single picture that shows before and after with my choices written underneath so that my dentist understands what I asked for.
- Given I choose "Save for my dentist", then I get one image (and optionally a one-page PDF) with before, after, the dial values in plain language, the nearest shade-guide name when available, the date, and a short note that this is a visual preference, not a clinical measurement.

- Verified by: SPEC-051, SPEC-052, SPEC-054, SPEC-072, SPEC-101, SPEC-104

### Epic E: More control

**US-17 Advanced colour.**
As the helper, I want hue, saturation, brightness, translucency and warmth controls so that I can match a specific look.
- Given I open "More controls", then these controls appear, each with a reset, and they combine with the main dials without fighting them.

- Verified by: SPEC-060, SPEC-061, SPEC-062

**US-18 Shade guide picker.**
As the patient or dentist, I want to pick a named shade (for example A1 or BL2) and see my teeth rendered close to it so that we speak the same language.
- Given a shade library is selected, when I pick a tab, then the teeth move toward that shade and the whiteness dial shows the shade name; the app states how approximate this is, based on whether calibration was done.

- Verified by: SPEC-070, SPEC-071, SPEC-072, SPEC-073, SPEC-075

**US-19 Calibrate with a shade tab.**
As the dentist, I want the patient's photo to include a physical shade tab so that the rendered shade is relative to a known reference under the same light.
- Given the photo contains a shade tab and I mark it with one tap and name it, then subsequent shade previews are computed relative to that tab and the accuracy label upgrades to "Calibrated to tab".

- Verified by: SPEC-074

**US-20 Fine shape controls.**
As the helper, I want separate length and width controls and the ability to drag tooth divisions so that I can correct the app's tooth split and shape proportions.

- Verified by: SPEC-023

**US-21 Gum tint.**
As the helper, I want to adjust the colour of the visible gum so that the preview reflects the pink portion of a full-arch prosthesis.

- Verified by: SPEC-060

### Epic F: Playful AI (stretch)

**US-22 Restyle with a prompt.**
As the helper, I want to type or pick a style (for example "Hollywood veneers", "vampire fangs", "gold grill") and have AI redraw only the teeth so that I can show what generative AI can do.
- Given I enable AI restyle and accept the notice that the mouth region will be sent to an outside service, when I choose a style, then within about twenty seconds the teeth are redrawn, the rest of the face is pixel-identical to the original, and the three dials still work on the new teeth.

- Verified by: SPEC-080, SPEC-081, SPEC-082, SPEC-083, SPEC-084, SPEC-222

**US-23 Describe it in words.**
As the patient, I want to say "a little whiter and close the gaps" and have the dials move for me so that I do not need to understand the controls.

- Verified by: SPEC-085

### Epic G: Setup and comfort

**US-24 Light and dark.**
As any user, I want dark mode by default with a light mode switch so that the photo looks right in my environment.
- Dark mode is the default unless I choose light; my choice persists.

- Verified by: SPEC-090, SPEC-093

**US-25 Pick up where I left off.**
As the patient, I want my last photo and settings to be there when I reopen the app on the same device so that I can show it to someone later.
- Given I return on the same device and browser, then my last session is offered for restore; I can delete it with one action.

- Verified by: SPEC-091, SPEC-212

**US-26 Works offline once loaded.**
As the patient, I want the app to keep working at the dentist's office without wifi so that I can adjust in the chair.

- Verified by: SPEC-092, SPEC-204

**US-27 Use a shared computer safely.**
As the patient using a family or library computer, I want to tell the app not to keep my photo so that the next person cannot see it.
- Given I turn on "Don't keep my photo on this device", when I close the tab, then nothing about my photo remains.

- Verified by: SPEC-094

**US-28 Send only my mouth.**
As the patient, I want the dentist card to show only my mouth if I prefer so that I am comfortable sending it by text or email.
- Verified by: SPEC-051, SPEC-054

## 9. Scope boundaries

### In Scope
- Photo upload and guided camera capture
- Automatic teeth detection with tap and brush correction
- Whiteness, size and spacing dials with live preview
- Compare, variants, undo, presets
- Full-resolution export and dentist card
- Dark and light themes, larger text, offline use, local session restore
- Advanced colour and shape controls
- Shade libraries with accuracy labelling and calibration (grey card, shade tab)

### Out of Scope
- Clinical diagnosis or treatment claims (regulatory and liability boundary)
- 3D tooth models or lab file export (requires intraoral scans; different product)
- User accounts and cloud sync (no need for the primary use)
- Editing outside the mouth opening (identity preservation)

### Future Considerations
- AI restyle from prompts and natural-language dial control
- Live mirror mode (real-time preview on camera video)
- Installable mobile application
- Clinician mode with proportion overlays and multi-patient handling
- See stretch-goals.md for the full addendum

### Non-goals

- Clinical diagnosis, treatment planning or any claim of shade accuracy beyond what calibration supports.
- Designing the physical prosthesis (no 3D models, STL files or lab prescriptions).
- Accounts, cloud storage or social sharing of faces.
- Editing anything outside the mouth opening (no skin smoothing, no lip reshaping) in the core flow.
- Video editing in the core flow (a live mirror preview is a stretch goal).

## 10. Prior art

### 10.1 Existing Solutions

| Solution | Strengths | Weaknesses | Gap This Project Fills |
|----------|-----------|------------|----------------------|
| SmileFy (AI smile simulation and design for clinicians) | One-photo AI simulation, smile-analysis overlays, path to 3D printable designs, video animation | Clinician-facing commercial platform; images processed by the vendor; not a patient self-service tool | Free, private, patient-side preview with simple controls |
| Aligner and whitening brand "smile simulators" | Fast, consumer friendly | Marketing tools tied to one product; generative, not controllable; images uploaded | Controllable, product-neutral, local |
| Consumer face-editing apps with teeth whitening | Easy whitening | Whitening only; no size or spacing; often heavy-handed; accounts and uploads | Size and spacing, plausibility limits, dentist handoff |
| Manual photo editing software | Unlimited control | Requires expertise; patient cannot do it | Automatic detection plus three dials |
| Research: SAM2 fine-tuned for teeth and shade-guide segmentation (2025) | Very high segmentation accuracy on intraoral photos; colour difference within mask measured in clinical units | Intraoral clinical photos, single-centre data, not a product | Confirms promptable segmentation is a strong refinement strategy; informs evaluation metrics |
| Browser demonstrations of promptable segmentation | Click-to-segment fully in the browser, encoder cached per image | Generic; no domain knowledge | Domain-aware automatic prompting plus fallback |

### 10.2 Patterns Adopted

- Encode an image once and answer each user click with a fast, small step (from browser segmentation demonstrations); this keeps tap-to-fix under half a second.
- Face-point detection to find the mouth opening reliably and cheaply before any heavier step.
- Material-specific shade guides (manufacturers make tabs from the same material as the final restoration); the shade library concept mirrors this.
- Grey reference card and in-frame reference tabs, from dental photography practice, for colour correction.
- Before and after side by side, plus a clinical summary, from clinician smile-design tools.

### 10.3 Patterns Avoided

- Fully generative "smile makeover" as the core: impressive but uncontrollable, can change identity, needs uploads. Kept as an opt-in stretch with strict compositing.
- Accounts and cloud storage: unnecessary friction and privacy exposure for a handful of uses.
- Claiming shade accuracy from uncalibrated phone photos: camera white balance and processing make absolute colour unreliable; the product always labels accuracy.

## 11. Assumptions and dependencies

### Assumptions
- The primary user has a smartphone or laptop with a reasonably current browser and a camera.
- The primary user's current provisional teeth are visible in his photos; the preview is applied to them.
- Frontal or near-frontal smiling photos are the main input; profile views are out of scope.
- One face per photo is the norm; multiple faces are handled by choosing one.

### Dependencies
- A face-point detection component that runs on the device.
- A promptable image segmentation component that runs on the device.
- Device graphics acceleration for real-time preview, with a slower fallback.
- Published or measured colour values for each shade library offered.
- For the optional restyle: an external image-editing service and a key held by the operator.

## 12. Open intent questions

1. [NEEDS CLARIFICATION: Which material and manufacturer the primary user's final prostheses will use, to prioritise the first manufacturer-specific shade library. This decides which shade library is offered first.]
2. [NEEDS CLARIFICATION: Whether the public deployment includes AI restyle with an operator-paid key, or only a bring-your-own-key local mode.]
3. Is "SmileDraft" acceptable as the working name? A trademark search is required before any commercial use.
