---
date: 2026-10-12 13:41:11 PDT
ver: 2.0.0
author: Aaron Miller (Ice-ninja) with Claude Opus 5.5
model: claude-opus-5-5
layer: derived
tags: [smiledraft, design, architecture, sveltekit, webgl2, mediapipe, sam2, cloudflare]
---
# SmileDraft: Technical Design

Companion documents: intent.md (why and who), spec.md (what) and context.md (decision index), imaging-pipeline.md (the detection, warp and colour algorithms in detail), shade-calibration.md (shade libraries and calibration), tasks.md (build plan), stretch-goals.md (addendum).

## 1. Architecture Overview

SmileDraft is a static, client-side web application. Every step of the core flow (decode, face analysis, teeth segmentation, correction, rendering, export) runs in the user's browser. Heavy work runs in Web Workers so the interface stays responsive. Rendering is a GPU fragment-shader pipeline so the three dials update at display frame rate. A tiny edge function exists only for the optional AI restyle and natural-language features, and it never sees an image unless the user consents.

```
 Browser (main thread)                                   Browser (workers)
 +-----------------------------------------------+       +-----------------------------------+
 |  SvelteKit SPA (Svelte 5 runes)               |       | vision.worker                     |
 |                                               | RPC   |  - MediaPipe Face Landmarker      |
 |  App state machine  <------------------------------->  |  - colour classifier (teeth seed) |
 |   start > capture > analyse > adjust > export |       |  - arch model + tooth divisions   |
 |                                               |       +-----------------------------------+
 |  Stage (canvas)                               |       | segment.worker                    |
 |   WebGL2 renderer                             | RPC   |  - SAM 2.1 tiny via Transformers.js|
 |    pass 1: warp (size, spacing)               | <---> |    (WebGPU, WASM fallback)        |
 |    pass 2: colour (whiteness, advanced)       |       |  - encoder cache per photo        |
 |    pass 3: composite + grain + edge matte     |       |  - point/box decode for taps      |
 |                                               |       +-----------------------------------+
 |  Dials / panels / compare / variants          |       | export.worker                     |
 |  Mask editor (tap, brush, history)            | RPC   |  - full-res render (OffscreenCanvas|
 |  Shade engine (Lab, dE2000, calibration)      | <---> |    WebGL2), tiling, encode, card  |
 |  Persistence (IndexedDB) / Service worker     |       +-----------------------------------+
 +-----------------------|-----------------------+
                         | only with explicit consent (stretch features)
                         v
         +-------------------------------------------+        +------------------------+
         | Cloudflare Worker (Hono)                  | -----> | Image edit provider    |
         |  POST /api/restyle   POST /api/intent     |        | LLM provider (intent)  |
         |  Turnstile check, rate limit, budget cap  |        +------------------------+
         +-------------------------------------------+
 Static assets: Cloudflare Workers static assets (app), Hugging Face Hub CDN (pinned model revisions)
```

### 1.1 What This System Does NOT Do

- No server-side image processing in the core flow; there is no upload endpoint for photos.
- No user accounts, authentication or cloud storage.
- No 3D reconstruction, STL export or lab prescription generation.
- No edits outside the mouth opening (lips, skin, face shape stay untouched).
- No clinical claims; shade output is always labelled with its accuracy tier.
- No analytics or third-party trackers.

## 2. Technology Stack

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Language | TypeScript (strict) | Shared types between UI, workers and edge function |
| Framework | SvelteKit 2 with Svelte 5 runes, `@sveltejs/adapter-static` (SPA fallback) | User's primary stack; tiny runtime; runes give fine-grained reactivity for dial-driven re-renders |
| Runtime and tooling | Bun (install, scripts, test runner for pure modules); Vite (bundling via SvelteKit) | User's primary stack; fast installs |
| UI primitives | shadcn-svelte (Bits UI) for dialog, sheet, popover, toggle, tooltip; custom Dial component | Accessible primitives; dials are bespoke because no library dial meets the design |
| Styling | Tailwind CSS v4 with CSS custom-property tokens | Token-driven dark and light themes |
| Rendering | WebGL2 fragment shaders (hand-written GLSL ES 3.00), `OffscreenCanvas` for export | Universal support including iOS Safari; real-time at 2 MP previews; same shaders for preview and export |
| Face analysis | `@mediapipe/tasks-vision` Face Landmarker (478 landmarks, blendshapes, transformation matrix), IMAGE mode for photos, VIDEO mode for capture | Small (about 3.7 MB float16 model), fast, robust mouth contour, gives head pose and jaw-open for quality gates |
| Promptable segmentation | Transformers.js v4 with `onnx-community/sam2.1-hiera-tiny-ONNX` (q4f16 encoder about 29 MB, decoder about 5 MB) on WebGPU; WASM fallback | Encoder once per photo, decoder per tap in milliseconds; refines colour-based outline; powers tap-to-fix |
| Worker RPC | Comlink | Typed, promise-based worker calls with transferables |
| Image decode | `createImageBitmap` (orientation from metadata), `heic-to` (libheif WASM) for HEIC where the browser cannot decode | Covers iPhone photos on Chrome, Firefox and Android |
| Storage | IndexedDB via `idb`; Cache Storage for model files | Large blobs (photo, mask) and versioned session records |
| Offline | SvelteKit native service worker (`src/service-worker.ts`) | Precache shell; runtime-cache model files after first use |
| PDF | `pdf-lib` | One-page dentist card; small, client-only |
| Edge API (stretch) | Hono on Cloudflare Workers | User's primary deployment; free tier; secrets stay server-side |
| Testing | Vitest (unit, numeric), Playwright (end-to-end, visual snapshots, network assertions), axe-core (accessibility) | Matches user stack; Playwright verifies SPEC-220 by intercepting requests |
| Deployment | Cloudflare Workers with static assets; local dev over HTTPS | Free, global, HTTPS for camera access |

### 2.1 Technology Decision Records

**Decision: WebGL2 rather than WebGPU for rendering**
- Context: dials must render at 30 to 60 fps on phones, including older iPhones.
- Options considered: WebGPU compute, WebGL2 fragment shaders, Canvas 2D with CPU loops.
- Chosen because: WebGL2 is available on every target browser and the workload (per-pixel lookups and colour math over a few megapixels) maps directly to fragment shaders.
- Trade-offs accepted: no compute shaders; reductions (means, histograms) run in workers on the CPU at analysis time, which is acceptable because they run once per photo or per outline edit, not per dial movement.

**Decision: landmarks plus colour classification first, promptable segmentation second**
- Context: the outline must be good with zero clicks, and fixable with one.
- Options considered: (a) face-parsing semantic model (19-class SegFormer; its "mouth" class is the whole area between the lips, not teeth, and the quantized model is about 89 MB); (b) a teeth-specific detector trained by us; (c) landmarks for the mouth opening plus colour statistics for a seed, refined by SAM 2.1 with automatic prompts.
- Chosen because: (c) needs no training data, is small, and the 2025 study fine-tuning SAM2 on intraoral teeth (Dice 0.987 for the largest variant) shows the SAM family fits teeth boundaries well; the colour seed supplies prompts so the user does not have to.
- Trade-offs accepted: zero-shot SAM is less accurate than the fine-tuned research models; mitigated by the mouth-opening constraint, the colour classifier vote, soft matting and the fix tools. A fine-tuned head is listed as a stretch item.

**Decision: model files served from the Hugging Face Hub CDN with pinned revisions**
- Context: Cloudflare Workers static assets limit individual files to 25 MiB; the SAM encoder exceeds this.
- Options considered: Hub CDN, Cloudflare R2 bucket, splitting files.
- Chosen because: Transformers.js loads from the Hub natively with browser caching; pinning a commit hash makes it reproducible.
- Trade-offs accepted: third-party CDN dependency. Mitigation: a build-time setting `MODEL_BASE_URL` can point to an R2 mirror; the service worker caches files after first use so the app keeps working offline.

**Decision: single-page state machine instead of multiple routes**
- Context: the user moves between start, capture, analysis, adjust and export with one photo in memory.
- Chosen because: keeping one route avoids re-creating GPU contexts and worker state on navigation; URL hash reflects stage for back-button support.

**Decision: Capacitor for a future mobile app (stretch)**
- Context: user asked about React Native or similar.
- Chosen because: Capacitor wraps the same SvelteKit build in a native shell with native camera and share plugins; React Native would require rewriting the renderer and workers.
- Trade-offs accepted: web-view performance instead of fully native; acceptable because the renderer is already GPU-bound.

## 3. Data Model

All persistent data is local to the browser.

### 3.1 Schema Design

```typescript
// Version every persisted record; migrations run on open.
export const SCHEMA_VERSION = 1;

export interface PhotoRecord {
  id: string;                 // ULID
  schema: number;
  createdAt: number;          // epoch ms
  source: 'upload' | 'camera';
  width: number;              // after orientation applied
  height: number;
  original: Blob;             // the file exactly as provided (never re-encoded; orientation applied at decode)
  mirrored: boolean | null;   // SPEC-104, null when unknown
  colorSpace: 'srgb' | 'display-p3';
  workingScale: number;       // analysis image long edge / original long edge
}

export interface FaceAnalysis {
  photoId: string;
  landmarks: Float32Array;    // 478 * 3, normalised to original image
  headPose: { yawDeg: number; pitchDeg: number; rollDeg: number };
  jawOpen: number;            // blendshape 0..1
  mouthOpening: Float32Array; // inner-lip polygon in original pixel coords, closed ring
  midline: { p0: [number, number]; p1: [number, number] }; // facial midline segment
  quality: QualityFinding[];
}

export type QualityCode =
  | 'NO_FACE' | 'MULTIPLE_FACES' | 'MOUTH_CLOSED' | 'TEETH_NOT_VISIBLE'
  | 'HEAD_TURNED' | 'TOO_DARK' | 'TOO_BRIGHT' | 'TOO_BLURRY' | 'MOUTH_TOO_SMALL';

export interface QualityFinding { code: QualityCode; severity: 'block' | 'warn'; value: number; }

export interface TeethOutline {
  photoId: string;
  roi: { x: number; y: number; w: number; h: number }; // mouth ROI in original px
  alpha: Uint8Array;          // soft mask, ROI-sized, 0..255
  source: 'auto' | 'auto+refined' | 'manual';
  confidence: number;         // 0..1
  arches: ArchModel[];        // 1 or 2 (upper first)
  edits: OutlineEdit[];       // replayable history
}

export interface ArchModel {
  which: 'upper' | 'lower';
  gumCurve: number[];         // quadratic coefficients in ROI coords (y = a x^2 + b x + c)
  biteCurve: number[];        // quadratic coefficients
  divisions: Division[];      // ordered from midline outward, negative u = patient's right
  alpha: Uint8Array;          // per-arch soft mask (ROI-sized)
}

export interface Division { u: number; confidence: number; userMoved: boolean; gapWidth: number; }

export type OutlineEdit =
  | { kind: 'tap'; mode: 'add' | 'remove'; x: number; y: number }
  | { kind: 'stroke'; mode: 'add' | 'erase'; size: number; softness: number; points: Float32Array }
  | { kind: 'division'; arch: 'upper' | 'lower'; index: number; u: number };

export interface AdjustmentSettings {
  whiteness: number;          // -1..1, 0 = original
  size: number;               // -1..1, 0 = original
  spacing: number;            // -1..1, 0 = original; -1 = closed
  advanced: {
    hueDeg: number;           // -20..20
    saturation: number;       // -1..1
    brightness: number;       // -1..1
    contrast: number;         // -1..1
    translucency: number;     // 0..1
    warmth: number;           // -1..1 (cervical third)
    gloss: number;            // 0..1
    length: number | null;    // overrides size on the vertical axis when set
    width: number | null;     // overrides size on the horizontal axis when set
    gumTint: { hueDeg: number; saturation: number; lightness: number };
  };
  shadeTarget: { libraryId: string; tab: string } | null;
  presetId: string | null;
}

export interface VariantRecord {
  id: string; photoId: string; name: string; order: number;
  settings: AdjustmentSettings; restyleId: string | null; thumbnail: Blob;
}

export interface ShadeLibrary {
  id: string;                 // e.g. 'vita-classical'
  name: string;
  manufacturer: string;
  material?: string;          // e.g. 'zirconia', 'feldspathic', 'PMMA'
  illuminant: 'D65';
  observer: '2deg' | '10deg';
  tabs: ShadeTab[];
  sources: { citation: string; url?: string; device?: string }[];
}

export interface ShadeTab { name: string; lab: [number, number, number]; valueRank: number; }

export interface CalibrationRecord {
  photoId: string;
  kind: 'grey-card' | 'shade-tab';
  region: Uint8Array;         // ROI mask of the reference object
  knownLab: [number, number, number];
  measuredLinearRgb: [number, number, number];
  correction: number[];       // 3x3 matrix (diagonal for grey card) in linear RGB
  tier: 'approximate' | 'light-corrected' | 'calibrated-to-tab';
}

export interface RestyleRecord {
  id: string; photoId: string; prompt: string; provider: string; model: string;
  consentAt: number; cropRect: { x: number; y: number; w: number; h: number };
  result: Blob | null; status: 'pending' | 'done' | 'failed'; error?: string;
}

export interface SessionRecord {
  schema: number; activePhotoId: string | null; activeVariantId: string | null;
  settings: AdjustmentSettings; theme: 'dark' | 'light'; textScale: 1 | 1.2 | 1.4;
  advancedOpen: boolean; seenReveal: boolean; seenDisclaimer: boolean;
  keepOnDevice: boolean;      // SPEC-094; false = session-only (memory), nothing written to IndexedDB
}
```

### 3.2 Relationships and Access Patterns

| Query Pattern | Frequency | Implementation |
|---------------|-----------|---------------|
| Load last session on open | Once per visit | IndexedDB `session` store, single key `current`; lazy-load photo blob after first paint |
| Read settings on every dial movement | 60 per second | In-memory runes state only; persisted with 500 ms debounce |
| Save variant | Rare | `variants` store indexed by `photoId` |
| Read shade libraries | On picker open | Bundled JSON (static import) plus clinic libraries in `shadeLibraries` store |
| Replay outline edits | On restore | Edits stored with outline; alpha also stored so replay is only needed after schema migration |

### 3.3 Migration Strategy

`idb` `openDB(name, version, { upgrade })` with one migration function per version step. Every record carries `schema`. On an unknown future version (downgrade), the app offers "Start fresh" rather than reading data it does not understand (SPEC-212).

## 4. Component Specifications

### 4.1 Stage Controller (`src/lib/app/machine.svelte.ts`)
- Responsibility: finite-state machine for `start | capture | loading | analysing | review | adjust | export | error`; owns the active photo, analysis, outline and settings.
- Interface: `send(event: AppEvent)`, reactive `state`, `context`.
- Error handling: every state has an exit to `start` and, where meaningful, to `manualMark`.

### 4.2 Ingest (`src/lib/ingest/`)
- Responsibility: decode files and camera frames into an upright `ImageBitmap`; detect HEIC by signature and decode via `heic-to` when `createImageBitmap` fails; produce analysis image (long edge 1536) and preview image (long edge min(2048, screen long edge x devicePixelRatio)).
- Interface: `ingest(file: Blob | VideoFrame): Promise<IngestResult>`.
- Error handling: unsupported or corrupt files raise `IngestError` with codes `UNSUPPORTED_TYPE`, `DECODE_FAILED`, `TOO_LARGE_FOR_DEVICE`.

### 4.3 Vision Worker (`src/lib/vision/vision.worker.ts`)
- Responsibility: face landmarks, quality gates, mouth ROI, colour-based teeth seed, arch model and divisions (imaging-pipeline.md sections 2 to 6, 8).
- Interface:
```typescript
interface VisionApi {
  init(opts: { modelUrl: string; wasmBase: string; delegate: 'GPU' | 'CPU' }): Promise<void>;
  analyse(img: ImageBitmap): Promise<{ face: FaceAnalysis; seed: SeedResult }>;
  buildArches(alpha: Uint8Array, roi: Rect, face: FaceAnalysis): Promise<ArchModel[]>;
}
```
- Dependencies: `@mediapipe/tasks-vision` (falls back to main thread if worker GPU delegate is unavailable on the platform).
- Error handling: returns quality findings rather than throwing for content problems; throws only for load failures.

### 4.4 Segment Worker (`src/lib/vision/segment.worker.ts`)
- Responsibility: SAM 2.1 tiny encoder (once per photo, cached embeddings), decoder for automatic prompts and user taps; fusion with the seed (imaging-pipeline.md section 5).
- Interface:
```typescript
interface SegmentApi {
  init(opts: { device: 'webgpu' | 'wasm'; revision: string }): Promise<{ device: string }>;
  encode(roiBitmap: ImageBitmap): Promise<void>;
  decode(prompt: { points: [number, number][]; labels: (0 | 1)[]; box?: [number, number, number, number]; maskInput?: Float32Array }):
    Promise<{ masks: Float32Array[]; iou: number[] }>;
}
```
- Error handling: if WebGPU initialisation fails, re-init on WASM; if both fail, the app continues with the colour seed only and labels the outline source accordingly.

### 4.5 Renderer (`src/lib/render/`)
- Responsibility: GPU pipeline (imaging-pipeline.md sections 9 to 11): textures for original, alpha, arch maps, per-arch division tables; uniforms for settings; three passes; returns to a visible canvas.
- Interface: `createRenderer(canvas): Renderer` with `setPhoto`, `setOutline`, `setSettings`, `render()`, `readPixels()`; identical code path used by export worker via `OffscreenCanvas`.
- Error handling: on context loss, rebuild from retained inputs; on missing float texture support, use RGBA8 encoded paths.

### 4.6 Mask Editor (`src/lib/edit/`)
- Responsibility: tap add and remove (SAM decode with accumulated points and previous mask as `maskInput`), brush strokes rasterised into the alpha buffer, history stack, return to auto.
- Interface: `tap(x, y, mode)`, `stroke(points, mode, size, softness)`, `undo()`, `redo()`, `resetToAuto()`.
- Error handling: when the segment worker is unavailable, tap falls back to colour flood fill within the mouth opening.

### 4.7 Shade Engine (`src/lib/shade/`)
- Responsibility: sRGB to linear to XYZ (D65) to CIELAB conversions, CIEDE2000, library loading and validation, nearest-tab estimation, calibration matrices (shade-calibration.md).
- Interface: `nearestTab(meanLab, library) -> { tab, dE00 }`, `calibrate(kind, region, knownLab) -> CalibrationRecord`, `targetDelta(currentLab, targetLab, calibration) -> LabDelta`.

### 4.8 Exporter (`src/lib/export/export.worker.ts`)
- Responsibility: full-resolution render (tiled when larger than `MAX_TEXTURE_SIZE`), encode JPEG (quality 0.92) or PNG, compose dentist card, optional PDF.
- Error handling: if full resolution exceeds device memory, retry at the largest size that fits and report the size to the user before saving (SPEC-007).

### 4.9 Capture (`src/lib/capture/`)
- Responsibility: `getUserMedia` with front camera at highest available resolution up to 4K; live landmarks in VIDEO mode at reduced resolution; guidance rules; countdown; still capture via `ImageCapture.takePhoto()` where supported, otherwise the video frame.
- Error handling: permission errors map to guidance screens with an upload path.

### 4.10 Restyle and Intent (stretch) (`src/lib/restyle/`, `worker/`)
- Responsibility: consent dialog, crop of mouth ROI with margin, request to edge API, receive result, composite inside the mouth opening only, re-run segmentation on the composite.

### 4.11 UI Components (`src/lib/ui/`)
`Dial`, `Stage`, `HoldToCompare`, `SplitCompare`, `VariantTray`, `AdvancedPanel`, `ShadePicker`, `CaptureView`, `GuidanceLine`, `DetectionReveal`, `FixToolbar`, `ThemeToggle`, `TextSizeToggle`, `DentistCardPreview`, `ConsentDialog`.

`Dial` contract:
- Rotary control drawn in SVG, 270 degrees of travel, detents at neutral, ticks every 10% of range.
- ARIA: `role="slider"`, `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, `aria-valuetext` set to the plain-language label plus number.
- Input: pointer drag maps angular movement around the centre (not vertical distance) with a fine mode while holding Shift or after a 600 ms long press on touch; wheel; keys Arrow (1%), PageUp and PageDown (10%), Home (neutral), End (max).
- Feedback: value bubble while dragging; haptic tick via `navigator.vibrate(5)` on neutral detent where supported.
- History: one gesture commits one undo entry, on pointer release, after 350 ms of wheel inactivity, or on key release (SPEC-038).

## 5. API and Interface Contracts

### 5.1 Worker messages
Defined by the Comlink interfaces above. Large buffers move as transferables (`ImageBitmap`, `ArrayBuffer`).

### 5.2 Edge API (stretch only)

```
POST /api/restyle
  Headers: CF-Turnstile-Response: <token>
  Request:  multipart/form-data { image: image/png (mouth ROI crop, max 1024 px long edge),
                                  mask: image/png (mouth-opening mask, same size),
                                  prompt: string (max 300 chars), presetId?: string }
  Response: 200 image/png (same size as request image)
  Errors:   400 INVALID_INPUT, 403 TURNSTILE_FAILED, 422 CONTENT_REFUSED,
            429 RATE_LIMITED, 502 PROVIDER_ERROR, 503 BUDGET_EXHAUSTED, 504 PROVIDER_TIMEOUT

POST /api/intent
  Request:  { text: string (max 500 chars), current: AdjustmentSettings }
  Response: { settings: Partial<AdjustmentSettings>, explanation: string }
  Errors:   400, 403, 429, 502
```

The Worker holds provider keys as secrets, enforces a per-IP rate limit (Workers rate limiting binding) and a daily spend cap, and never logs request bodies.

### 5.3 Shade library file format (clinic import)

```json
{
  "format": "smiledraft-shade-library",
  "version": 1,
  "id": "clinic-easyshade-2026",
  "name": "Our clinic, measured",
  "manufacturer": "VITA",
  "illuminant": "D65",
  "observer": "2deg",
  "tabs": [{ "name": "A1", "lab": [0, 0, 0], "valueRank": 2 }],
  "sources": [{ "citation": "Measured in-clinic", "device": "VITA Easyshade V" }]
}
```
Validated with a schema (Valibot); `lab` values are placeholders in this example and must be real measurements in a real file.

## 6. UX Architecture

### 6.1 Interaction Model

One screen, five stages, a persistent top bar (name, theme toggle, text size, privacy note link, help).

```
Desktop (>= 1024 px)
+----------------------------------------------------------------------------+
| SmileDraft          [Photo] [Adjust] [Save]           Aa  (moon)  ?       |
+----------------------------------------------------+-----------------------+
|                                                    |  ( WHITENESS dial )   |
|                 PHOTO STAGE                        |  ( SIZE dial )        |
|          (zoomable, hold-to-compare)               |  ( SPACING dial )     |
|                                                    |  More controls  v     |
|                                                    |  Presets: Natural ... |
+----------------------------------------------------+-----------------------+
| [Undo] [Redo] [Reset]   [Hold to compare] [Split]   [Keep version] [Save] |
+----------------------------------------------------------------------------+

Phone (portrait)
+------------------------------+
| SmileDraft        Aa (moon)  |
+------------------------------+
|                              |
|        PHOTO STAGE           |
|   (double-tap zooms mouth)   |
+------------------------------+
| (W)      (S)      (Sp)       |  three dials in one row, 96 px
| Natural  Original  Original  |
+------------------------------+
| Undo  Compare  More  Save    |  bottom bar, thumb reach
+------------------------------+
```

- Stepper (Photo, Adjust, Save) is a real sequence, so numbered steps are justified.
- Loading, error and empty states each have one sentence and one primary action; every state in the machine has an exit, which a unit test enumerates (SPEC-210).
- Copy lives in `src/lib/copy/` and is checked in CI against the banned-term list and an em-dash rule (SPEC-100).
- Reduced motion: the detection reveal becomes a static frame and panel transitions become instant (SPEC-243).
- State held in runes; persistence debounced.
- Fix tools appear as a floating toolbar over the stage: Add, Remove, Brush, Erase, size, Done.

### 6.2 Design System Alignment

Design direction (developed with the frontend-design and frontend-design-masterclass skills; the mockup in `mockup/index.html` is the reference):

- Concept: "Operatory at night". The photo is lit like a subject on a dental light; controls feel like the solid rotary knobs of clinical equipment. The memorable element is the three large dials; everything else stays quiet.
- Typeface: Atkinson Hyperlegible Next (one family, variable weight), chosen because it was designed for low-vision readability, which suits the primary user. Tabular numerals for dial values. No monospace. Self-hosted through Fontsource (no runtime request to a font CDN, which would leak the visitor's address and break offline use); the mockup loads it from Google Fonts only for convenience.
- Tokens are defined in `mockup/index.html` `:root` and must be copied exactly into `src/app.css`:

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
- The whiteness dial arc shows a gradient from warm ivory to cool white; the size dial arc shows scale ticks; the spacing dial arc shows gap glyphs. Each dial's arc is information, not decoration.
- Radii: dials circular; panels 14 px; buttons 10 px; photo stage 18 px. Shadows: none in dark (use surface steps and a faint inner rim), one hard 1 px border in light.
- Motion: one orchestrated detection reveal; dial value changes are instant (the photo is the feedback); panel open and close 180 ms ease-out; all motion disabled under reduced motion.
- Copy: sentence case, plain verbs, the same verb across a flow ("Save picture" produces "Picture saved").

### 6.3 Adoption and Onboarding
- First run: purpose sentence, privacy sentence, example of a good photo, two buttons.
- Detection reveal once per session, then a single line: "Found your teeth. Turn a dial."
- Advanced controls hidden until "More controls".
- Help popover with four short items: taking a good photo, fixing the outline, reading shade labels, what the dentist card contains.

## 7. Hosting and Deployment

### 7.1 Infrastructure

| Component | Service | Tier | Rationale |
|-----------|---------|------|-----------|
| App (static SPA) | Cloudflare Workers static assets | Free | HTTPS, global, no server code needed for core |
| Model files | Hugging Face Hub CDN, pinned revision (optional R2 mirror via `MODEL_BASE_URL`) | Free | Files over 25 MiB; native Transformers.js loading |
| MediaPipe model and WASM | Bundled in `static/` (model about 3.7 MB) | Free | Under asset limits; no third-party fetch for core detection |
| Edge API (stretch) | Cloudflare Worker (Hono) in the same project | Free | Secrets, Turnstile, rate limiting |

Download budget (SPEC-204, 60 MB ceiling): application code and fonts about 1 MB; MediaPipe vision WASM about 10 MB (verify per release); Face Landmarker model about 3.7 MB; SAM 2.1 tiny q4f16 encoder about 29 MB plus decoder about 5 MB, fetched only when refinement or tap-to-fix is first needed (SPEC-095 prompt on metered connections); HEIC decoder about 1.5 MB, fetched only for HEIC files. Core without refinement is about 15 MB; everything about 50 MB. If Phase 0 shows q4f16 quality is insufficient, the int8 encoder (about 53 MB) pushes the total near the ceiling and requires a budget review.

### 7.2 CI/CD Pipeline
GitHub Actions: `bun install --frozen-lockfile`, `bun run check` (svelte-check, eslint), `bun run test` (Vitest), `bunx playwright test` (Chromium, WebKit, Firefox; WebKit covers Safari behaviour), then `wrangler deploy` on main. Preview deployments per pull request.

### 7.3 Environment Strategy
- Local: `bun run dev -- --host` served over HTTPS (Vite basic SSL or mkcert) so phones on the same network can use the camera.
- Preview: per-PR Worker version with restyle disabled.
- Production: restyle enabled only if secrets and budget cap are configured; otherwise the UI hides the feature.

## 8. Security Considerations

### 8.1 Threat Model
- Image exfiltration: mitigated by no upload endpoints in core, strict CSP `connect-src` allowlist (self, model CDN hosts, edge API), automated network assertion test.
- Malicious files: decode only via browser decoders and the WASM HEIC decoder inside a worker; size and dimension caps.
- Abuse of paid restyle API: Turnstile, rate limit, spend cap, prompt length cap, provider safety filters.
- Supply chain: lockfile, `bun audit` (or `npm audit` against the lockfile) in CI, Renovate with grouped updates, pinned model revisions with integrity checks of file hashes recorded at build.

### 8.1.1 Headers (served by the Worker for every asset)

```
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:;
  connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co; img-src 'self' blob: data:;
  style-src 'self' 'unsafe-inline'; font-src 'self'; media-src 'self' blob: mediastream:; frame-ancestors 'none'
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
Permissions-Policy: camera=(self), microphone=(), geolocation=()
Referrer-Policy: no-referrer
```

Cross-origin isolation (COOP plus COEP) enables `SharedArrayBuffer`, which ONNX Runtime Web needs for multi-threaded WASM; without it the WASM fallback for segmentation runs single-threaded and several times slower on phones. `credentialless` keeps model downloads from the Hub CDN working without CORP headers. Verify `crossOriginIsolated === true` in an end-to-end test. Exact Hub download hostnames change over time; confirm them at build and keep the allowlist minimal.

### 8.2 Authentication and Authorization
None for core. Edge API uses Turnstile tokens; no user identity.

### 8.3 Data Protection
- Images stored only in IndexedDB on the device; "Delete my data" clears IndexedDB, Cache Storage entries for user data and session state.
- Exports re-encoded from canvas, so no source metadata is carried.
- Restyle sends a cropped mouth region only, never the full face, after per-enablement consent.

### 8.4 Supply Chain Security
Lockfile enforced; dependency audit in CI; SBOM generated at release; model files verified against recorded SHA-256.

## 9. Implementation Phases

Ordered by risk: the riskiest technical bets are proven first on real photos.

### Phase 0: Feasibility spike
- Evaluation set assembled (see intent.md section 4 and the held-out set described in the evaluation manifest) with labelled outlines; labelling helper page.
- Prototype pipeline in a scratch page: landmarks, colour seed, SAM refinement, soft matte; measure IoU and timing.
- Prototype warp for size and spacing on ten photos; blind review.
- Validates: SPEC-010, SPEC-011, SPEC-032, SPEC-033 feasibility; exit gate: mean IoU at least 0.88 and reviewers accept size and spacing realism on at least seven of ten.

### Phase 1: Foundation
- SvelteKit project, tokens, themes, layout shell, state machine, stepper, Dial component with full accessibility.
- Validates: SPEC-090, SPEC-093, SPEC-231, SPEC-240 to SPEC-242.

### Phase 2: Intake and detection
- Ingest (all formats, orientation, HEIC), vision worker, segment worker, quality gates, detection reveal, error screens.
- Validates: SPEC-001, SPEC-002, SPEC-007, SPEC-010 to SPEC-017, SPEC-102.

### Phase 3: Renderer and primary dials
- WebGL2 pipeline, whiteness, size, spacing, mouth-interior fill, compare and split, undo, reset.
- Validates: SPEC-030 to SPEC-038, SPEC-040, SPEC-042, SPEC-202, SPEC-250, SPEC-251.

### Phase 4: Correction tools
- Tap add and remove, brushes, zoom and pan, division dragging, manual mark path.
- Validates: SPEC-017, SPEC-020 to SPEC-023.

### Phase 5: Export
- Full-resolution export, dentist card image and PDF, share sheet, variants tray.
- Validates: SPEC-041, SPEC-050 to SPEC-053, SPEC-101.

### Phase 6: Camera capture
- Capture view, live guidance, countdown, mirrored preview with unmirrored still.
- Validates: SPEC-003 to SPEC-006, SPEC-008.

### Phase 7: Advanced controls and presets
- Validates: SPEC-060 to SPEC-062.

### Phase 8: Shade libraries and calibration
- Libraries with cited values, nearest tab, accuracy labels, grey card and shade-tab calibration, clinic import.
- Validates: SPEC-070 to SPEC-075.

### Phase 9: Persistence and offline
- IndexedDB sessions, restore, delete-my-data, service worker caching.
- Validates: SPEC-091, SPEC-092, SPEC-212.

### Phase 10: Hardening
- Performance passes on low-end devices, accessibility audit, cross-browser matrix, copy review, privacy network test.
- Validates: SPEC-201 to SPEC-205, SPEC-220 to SPEC-223, SPEC-230, SC-001 to SC-007.

### Phase 11 (stretch): AI restyle and natural-language control
- Validates: SPEC-080 to SPEC-085.

## 10. Testing Strategy

### 10.1 Unit Tests
| Module | Key Test Cases |
|--------|---------------|
| shade/color | sRGB to Lab round trips; CIEDE2000 against the Sharma, Wu and Dalal reference data set (34 pairs) |
| vision/quality | each QualityCode triggered by synthetic landmark inputs |
| vision/arch | quadratic fit, division detection on synthetic profiles, midline symmetry enforcement |
| edit/history | undo and redo of mixed edits; replay determinism |
| render/math | inverse warp mapping monotonic and continuous; no overlap when closing gaps |
| export/card | layout fits text at all text scales |

### 10.2 Integration and End-to-End Tests
| Scenario | Validates |
|----------|----------|
| Upload each format and orientation, detection completes | SPEC-001, SPEC-002, SPEC-010 |
| Neutral dials produce byte-identical render (readPixels vs original) | SPEC-030 |
| Dial extremes: no change outside mouth opening (pixel diff mask) | SPEC-031, SPEC-032, SPEC-082 |
| Network assertion: Playwright routes every request, fails the test on any request to a host outside the allowlist and on any request with a body during the core flow | SPEC-220, SC-005 |
| `crossOriginIsolated` is true in production build | Segmentation WASM performance (SPEC-201) |
| Offline after first load: full flow passes with network blocked | SPEC-092 |
| Keyboard-only run through the whole flow | SPEC-241 |
| axe-core on every stage, both themes, all text scales | SPEC-240 |
| Visual snapshots of stage in both themes on three viewports | SPEC-231 |

### 10.3 Quality Evaluation
- Segmentation: IoU and boundary F-score per photo on the evaluation set, tracked per commit in CI (a `bun run eval` script writes a JSON report).
- Realism: blind A/B review sheet generated from the evaluation set at moderate settings.

### 10.4 Performance Benchmarks
| Benchmark | Target | Method |
|-----------|--------|--------|
| Detection end to end | SPEC-201 | `performance.mark` around stages; Playwright with CPU throttling 4x as phone proxy plus a real-device pass |
| Dial frame time | SPEC-202 | requestAnimationFrame timing while scripting dial input |
| Export 12 MP | SPEC-205 | timed in export worker |
| First interactive | SPEC-203 | Lighthouse in CI |

## 11. Project Structure

```
smiledraft/
├── AGENTS.md
├── docs/specs/smiledraft/        # this spec pack
├── src/
│   ├── app.html
│   ├── app.css                   # tokens, themes, Tailwind v4 layers
│   ├── service-worker.ts
│   ├── routes/+page.svelte       # single stage-driven page
│   └── lib/
│       ├── app/                  # state machine, settings store
│       ├── ingest/
│       ├── capture/
│       ├── vision/               # vision.worker, segment.worker, quality, arch
│       ├── render/               # renderer, shaders/*.glsl
│       ├── edit/
│       ├── shade/                # color math, libraries/*.json, calibration
│       ├── export/
│       ├── store/                # idb schema and migrations
│       ├── restyle/              # stretch
│       └── ui/                   # Dial, Stage, panels
├── worker/                       # Hono edge API (stretch)
├── static/models/                # face_landmarker.task, mediapipe wasm
├── eval/                         # evaluation scripts, labels (images git-ignored)
├── tests/                        # playwright e2e, fixtures (consented or synthetic only)
└── wrangler.jsonc
```

Feature-based layout under `lib/` so each work package (tasks.md) maps to one folder and can be built in parallel.

## 12. References

1. MediaPipe Face Landmarker guide (478 landmarks, blendshapes, running modes): https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker
2. MediaPipe Face Landmarker for Web: https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker/web_js
3. SAM 2.1 tiny ONNX for Transformers.js: https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX
4. SAM3 tracker ONNX (heavier alternative): https://huggingface.co/onnx-community/sam3-tracker-ONNX
5. Browser SAM demonstration (encoder cached per image, per-click decode): https://xevion.dev/projects/websam
6. Transformers.js v4 release notes (WebGPU backend rewrite): https://releases.sh/hugging-face/transformers-js/highlights
7. Face parsing SegFormer (evaluated, not adopted): https://huggingface.co/jonathandinu/face-parsing
8. SAM2 for teeth and shade guide segmentation (2025): https://www.mdpi.com/2306-5354/12/9/959
9. shadcn-svelte changelog: https://shadcn-svelte.com/docs/changelog
10. Chrome DevTools for agents case study (agent UI verification pattern): https://developer.chrome.com/blog/p2er-ui-verification-with-devtools-for-agents
