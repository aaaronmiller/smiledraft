---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
layer: derived
tags: [smiledraft, shade-guide, vita, calibration, color-science, feasibility, dental-market]
---
# SmileDraft: Shade Guides and Calibration Feasibility

## 1. Verdict

Using dentists' shade codes is feasible and worth doing, with one condition: the application must be honest about accuracy. From an ordinary phone photo it can show what a shade would look like on the patient's face and name the closest tab as an approximation. With a reference object in the same photo (a grey card, or better, a physical shade tab from the dentist's own guide), it can render shades relative to that reference with useful accuracy. It cannot replace a dental spectrophotometer, and it must never claim to.

This is also the most credible path to a dentist-facing product, because the "tab in frame" method turns a known weakness (phone colour is unreliable) into a workflow dentists already use (holding a tab next to a tooth and photographing it).

## 2. How Dentists Name Tooth Colour

### 2.1 Shade guides in common use
- **VITA Classical (A1 to D4)**: 16 tabs in four hue groups. A is reddish-brown, B reddish-yellow, C greyish, D reddish-grey; the number is chroma within the group. For lightness, clinicians use a value-ordered sequence, lightest to darkest: B1, A1, B2, D2, A2, C1, C2, D4, A3, D3, B3, A3.5, B4, C3, A4, C4. This ordering ships with the application as `valueRank`.
- **VITA 3D-Master**: 29 tabs organised by lightness group first (0 to 5), then chroma and hue (L, M, R). Bleach shades 0M1, 0M2, 0M3 sit above group 1.
- **Bleach shades**: lighter than B1. Names vary by manufacturer (for example BL1 to BL4, or OM1 to OM3).
- **Proprietary guides**: for example Ivoclar Chromascop (20 tabs). A 2012 study measured its tabs at roughly L* 65.6 to 79.7, a* minus 0.7 to 3.9, b* 14.6 to 27.7, with coverage of natural tooth colours similar to VITA Classical.

### 2.2 Material-specific guides matter for implant prostheses
Full-arch implant prostheses are typically either monolithic zirconia (often milled in one piece with stained pink gingiva, attached to implants through titanium bases) or acrylic or PMMA "hybrids" (denture teeth set in pink acrylic on a titanium bar). Manufacturers publish shade guides made of the same material as the final restoration because translucency and surface change perceived colour. Two examples found in research:
- Glidewell's BruxZir zirconia shade guide has eight tabs made of the zirconia itself: seven VITA Classical shades (A1, A2, A3, A3.5, B1, C1, D2) plus a bleach shade.
- Zirkonzahn's Prettau Line guide reproduces 16 dentine shades A1 to D4 plus three bleach shades in the zirconia itself, in several tooth forms.

Implication for SmileDraft: offer the full VITA Classical and bleach libraries generally, and add manufacturer libraries that mirror the subset of tabs a given material actually offers, so the patient does not fall in love with a shade the lab cannot make. The first manufacturer library should match the primary user's prosthesis (open question in intent.md).

## 3. Why a Phone Photo Cannot Measure Shade Directly

- Cameras apply automatic white balance, exposure, tone curves and local contrast. The same tooth photographed under warm and cool light can land several shade tabs apart.
- Even dental spectrophotometers disagree: a study comparing two clinical devices on VITA Classical and 3D-Master tabs found most L*a*b* values differed significantly between devices, with mean inter-device colour differences (CIEDE2000) of 2.2 and 2.5, above the commonly used acceptability threshold of 1.8.
- Therefore any published Lab table is device-specific, and the app's estimates inherit that uncertainty. The perceptibility threshold commonly cited in dental colour research is about 0.8 CIEDE2000 units and acceptability about 1.8; the app should present differences in these terms only in clinician mode.

## 4. Accuracy Tiers

| Tier | What the user does | What the app does | Label shown | Expected use |
|------|--------------------|-------------------|-------------|--------------|
| T0 Approximate | Nothing extra | Uses the photo as-is; estimates current teeth Lab from the base layer mean; renders target tab by moving toward its library Lab, scaled into the photo's apparent exposure (see 4.1) | "Approximate (no calibration)" | Patient exploring at home |
| T1 Light-corrected | Includes a neutral grey card (18% grey or a white-balance card) in the photo and taps it | Computes a diagonal von Kries correction in linear RGB that makes the card neutral and scales exposure to the card's known L*; teeth Lab estimated after correction | "Light-corrected (grey card)" | Patient with a 10-dollar card, or dentist |
| T2 Calibrated to tab | Holds a physical shade tab (from the dentist's guide, same material as the planned prosthesis) next to the teeth and taps it, picking its name | Treats the tab as a known colour under the same light and camera; renders any target as an offset from the in-photo tab: `target_in_photo = tab_in_photo + (Lab_target - Lab_tab)` from the library | "Calibrated to tab" | Dentist chairside or a patient with a borrowed tab |
| T3 Clinic-measured | Clinic loads its own library measured with its spectrophotometer, and uses T2 with tabs from that guide | Same as T2, with the clinic's numbers instead of published ones | "Calibrated to tab (clinic library)" | Marketable clinic mode |

### 4.1 T0 details
Without a reference, the app cannot know true Lab. It uses a perceptual approach: estimate the photo's exposure scale from skin and sclera (white of the eyes) when visible, map library L* differences into the photo's L* range using that scale, and apply library a* and b* differences directly. The nearest-tab readout uses CIEDE2000 against library values after this mapping. This is labelled approximate for good reason.

### 4.2 T2 details (the important one)
Holding a tab next to the teeth is standard clinical practice, and photographing tab and teeth together is common in dental photography. Because tab and teeth share light and camera, their difference in the photo is meaningful even when absolute values are not. The app:
1. Segments the tab with one tap (the same promptable segmentation used for teeth), takes the robust mean of its central 60% (avoids the edges and the incisal translucent part).
2. Reads the tab's library Lab.
3. For a target tab, computes the required shift in the photo as the library difference between target and reference tab, applied relative to the in-photo reference tab colour.
4. Reports the current teeth as "between X and Y" using the same relative method, and the render's distance from the target in plain words in patient mode, CIEDE2000 in clinician mode.

### 4.3 Optional T1.5: colour chart
If a 24-patch colour chart is in frame, fit a 3x3 colour correction matrix by least squares on the patches in linear RGB. Better than a grey card for hue accuracy. Offered in clinician mode only.

## 5. Shade Library Data

- Every Lab value in a bundled library must cite its source (publication, table, measuring device, illuminant). The coding agent must not invent values. If a published, citable table cannot be found for a library, ship that library with `valueRank` ordering only and mark it "Ordering only" in the picker, which still supports T2 relative rendering for the reference tab but not T0 nearest-tab estimates.
- Recommended sources to consult during Phase 8: peer-reviewed measurements of VITA Classical and 3D-Master tabs with stated device and illuminant (several exist; one 2023 study measured worn VITA Classical guides used in practice; one compared SpectroShade Micro and Easyshade), the Chromascop study above, and manufacturer technical documentation.
- Clinic libraries (T3) use the import format in design.md section 5.3.

## 6. Market Feasibility Notes (not legal advice)

- **Competition**: clinician smile-design platforms already offer one-photo AI simulation, smile analysis and 3D design (for example SmileFy). SmileDraft would not beat them on clinical depth. Its credible niche is a free or low-cost, patient-side, private, browser-only preview that produces a clean dentist card and supports the clinic's own shade guide via T2 and T3. A practice could put a link and a QR code in the waiting room.
- **Regulatory**: positioning as a cosmetic visualisation and communication aid with no diagnostic claims keeps it away from medical-device territory in most jurisdictions; any claim of shade measurement accuracy would change that analysis. Get a regulatory opinion before marketing to clinics.
- **Intellectual property**: patents exist on automated teeth whitening in images, including one assigned to Adobe (US10878566, teeth region detection plus per-tooth generative whitening with a GAN, active to 2039 per Google Patents). SmileDraft's core uses parametric colour adjustment, not a generative per-tooth whitening model, but a freedom-to-operate review is required before commercial release.
- **Privacy**: local-only processing is a selling point for clinics (no patient images on a third-party server for the core features).
- **Trademarks**: "VITA", "BruxZir", "Prettau" and "Chromascop" are trademarks of their owners; use names descriptively for compatibility, never as branding.

## 7. Requirements Traceability

SPEC-070 to SPEC-075, SPEC-072 accuracy labels, SPEC-101 disclaimer, risks 4 and 9 in context.md section 9.
