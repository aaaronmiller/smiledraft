---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
layer: derived
tags: [smiledraft, research, prior-art, sources, segmentation, shade-guides]
---
# SmileDraft: Research Notes and Sources

Research performed for this spec pack. Findings are summarised in the other documents; this file keeps the trail.

## 1. Masking: how others approach it

| Approach | Who uses it | Finding | Use in SmileDraft |
|----------|-------------|---------|-------------------|
| Face landmarks for the mouth opening | Face filters, AR effects, many hobby whitening scripts | MediaPipe Face Landmarker gives 478 3D landmarks, 52 blendshapes and a transformation matrix; IMAGE, VIDEO and LIVE_STREAM modes; float16 bundle; docs updated April 2026 | Mouth opening, midline, head pose, jaw-open gate |
| Colour thresholding in Lab inside the mouth | Classic whitening patents and scripts | Fast, no model, but fails on shadows and pink prostheses without priors | Zero-click seed and prompt generator |
| Face parsing (CelebAMask-HQ SegFormer) | Face editing apps | 19 classes; "mouth" is the whole area between lips, not teeth; quantized ONNX about 89 MB | Rejected (too large for the information it adds) |
| Promptable segmentation (SAM, SAM 2.1, SAM 3 tracker) | Browser segmentation demos, research | Encoder once per image, decoder per click; SAM 2.1 tiny ONNX q4f16 about 29 MB encoder plus about 5 MB decoder; SAM 3 tracker encoder about 296 MB even at q4f16 | SAM 2.1 tiny for refinement and tap-to-fix; SAM 3 too heavy for phones |
| Fine-tuned SAM2 on teeth | 2025 research (intraoral photos) | Dice up to 0.987; colour difference within mask tiny; single-centre data, "technical feasibility" only | Validates approach; fine-tuning listed as stretch S-16 |
| Teeth instance segmentation plus per-tooth GAN whitening | Adobe patent US10878566 | Patent active to about 2039 | Avoided in core; freedom-to-operate note |
| Community datasets | Roboflow Universe teeth segmentation sets | Mixed licences and quality; mostly intraoral | Possible fine-tuning data after licence review |

## 2. Shade systems

- VITA Classical: 16 tabs, A to D hue groups, value order B1, A1, B2, D2, A2, C1, C2, D4, A3, D3, B3, A3.5, B4, C3, A4, C4 (dentalcare.com course).
- Two dental spectrophotometers (SpectroShade Micro and Easyshade) disagree on tab Lab values; mean inter-device CIEDE2000 2.2 (Classical) and 2.5 (3D-Master), above the 1.8 acceptability threshold (Int J Prosthodont preprint).
- Chromascop (Ivoclar) 20 tabs: L* about 65.6 to 79.7, a* about minus 0.7 to 3.9, b* about 14.6 to 27.7; coverage error 3.38 (Dentistry Journal, 2012).
- BruxZir zirconia shade guide: eight zirconia tabs, seven VITA Classical shades plus a bleach shade (Dentaltown).
- Zirkonzahn Prettau Line guide: 16 shades A1 to D4 plus three bleach shades, made of the restoration zirconia; literature recommends the material's own guide (Dentistry.co.uk).
- Full-arch options: monolithic zirconia (one piece with stained gingiva) versus acrylic hybrids (denture teeth in acrylic on titanium) (Glidewell).

## 3. Competitors

- SmileFy: one-click AI smile simulation from a frontal photo, smile analysis, AVA video animation, conversion to 3D printable designs; clinician platform (announced December 2025).
- Consumer apps with AI smile previews exist on app stores; generally generative and upload-based.

## 4. Generative editing (stretch)

- Leading edit models in 2026 include GPT Image 2, Nano Banana 2, FLUX.2 (pro, flex, max, klein), Seedream 5, Qwen Image Edit. Published per-image edit prices range roughly from 1.4 to 7.5 US cents for about 1 MP; FLUX.2 pro edits at about 4.5 cents per MP; Qwen edit tiers 3 to 7.5 cents.
- Comparison articles do not document mask support consistently; SmileDraft's compositing makes mask support optional.

## 5. Platform

- Transformers.js v4 (March 2026) rewrote the WebGPU backend with the ONNX Runtime team; latest noted 4.3.1.
- SvelteKit 2.59 and Svelte 5.55 were current as of mid-2026 (verify at build time).
- shadcn-svelte added styles Luma, Sera and Rhea through May 2026.
- Agent verification pattern: Chrome DevTools for agents with an AGENTS.md rule requiring empirical verification, worktree isolation per agent (Chrome for Developers, June 2026).

## 6. Sources

1. https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker
2. https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker/web_js
3. https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX
4. https://huggingface.co/onnx-community/sam3-tracker-ONNX
5. https://xevion.dev/projects/websam
6. https://releases.sh/hugging-face/transformers-js/highlights
7. https://huggingface.co/jonathandinu/face-parsing
8. https://www.mdpi.com/2306-5354/12/9/959
9. https://patents.google.com/patent/US10878566
10. https://www.dentalcare.com/en-us/ce-courses/ce690/shade-selection-using-the-vita-classical-shade-guide
11. https://www.quintessence-publishing.com/deu/de/article/1213601/the-international-journal-of-prosthodontics/preprint/cielab-values-in-vita-classical-and-vita-3d-master-by-two-dental-spectrophotometers
12. https://doaj.org/article/086b9ebb075d49cc8d83e3a54e774fb1
13. https://www.dentaltown.com/magazine/article/8425/product-profile-bruxzir-zirconia-shade-guide
14. https://dentistry.co.uk/2021/04/22/zirkonzahn-shade-guide-prettau-line-monolithic-prettau-zirconia-shade-guides-identical-to-the-final-restoration/
15. https://glidewelldental.com/education/integrate-magazine/volume-1-issue-1/the-bruxzir-implant-prosthesis-vs-acrylic-hybrids
16. https://orthodonticproductsonline.com/practice-products/software/imaging-software/smilefy-introduces-ai-tool-for-immediate-smile-simulations-and-3d-designs/
17. https://invideo.io/blog/ai-image-model-pricing/
18. https://www.atlascloud.ai/blog/best-ai-image-editing-models-2026
19. https://shadcn-svelte.com/docs/changelog
20. https://developer.chrome.com/blog/p2er-ui-verification-with-devtools-for-agents
21. https://tech-insider.org/fi/sveltekit-opas-tutorial-svelte-5-runes-2026/
22. https://universe.roboflow.com/teeth-2sslv/teeth_segmentation-rrdy2
