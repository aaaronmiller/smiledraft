# PNG Archive — Excised Test Images

## Why these aren't in git

On 2026-10-16 the 136 image/data files over 100KB were excised from this
repository's history (`git filter-repo --strip-blobs-bigger-than 100K`).
They totaled ~280MB and blocked pushing to GitHub from the sandboxed
environment. The code, labels, reports, and all other history are intact;
only the large binary blobs were removed.

The full files are preserved in Google Drive (see Download below) and in the
original local git bundle.

## What's in the archive

| Directory | Files | Size | Contents |
|---|---|---|---|
| `eval/pairs/` | 106 | ~259MB | Synthetic smile photos + whiteness/size/spacing warp variants (`synthetic-NN_{original,size-*,spacing-*,whiten-*}.png`). The WP-00/WP-06 eval image set. |
| `eval/inter-annotator-wp00m/` | 16 | ~17.5MB | Inter-annotator agreement study images (`*_agree.png`, `*_agree_zoom.png`). |
| `mockup/screens/` | 7 | ~2.2MB | UI mockup screenshots (dark/light, desktop/phone). |
| `tests/e2e/visual.spec.ts-snapshots/` | 8 | ~0.8MB | Playwright visual-regression snapshots (Chromium/Firefox). |
| `spike/finetune/ranked_train.csv` | 1 | 0.6MB | Ranked training manifest for the EasyPortrait finetune. |

## Download

Google Drive folder (136 files, original filenames, organized by directory):

https://drive.google.com/drive/folders/1TnGRscEGzPt2WfWZGW8W30FXu0j20h1C

Download the whole folder or individual files. Filenames match the repo
paths above (e.g. Drive `eval_pairs/synthetic-01_original.png` is
`eval/pairs/synthetic-01_original.png` in the original history).

## Use

### Pair with the labels (in this repo)

Segmentation labels live in git alongside the code — they were NOT excised:

- `eval/labels/synthetic-NN.json` (on `spike/wp-00*` branches): tooth
  polygons per image, `{"image": "synthetic-01.jpg", "teeth": [...]}`.
- `eval/labels-annotator2/` (on `spike/wp-00m`): second annotator's labels
  for the inter-annotator study.
- `eval/report.json`, `eval/report-segment.json`: eval results referencing
  these images by name.

To run the eval harness against the images: download the PNGs into
`eval/pairs/` (matching the label filenames, extension aside) and run the
eval scripts on the relevant spike branch.

### For agents: prompted samples

The `synthetic-NN` images are AI-generated faces produced from text prompts
during the WP-00 spike (Oct 2026) as a held-out-style eval set — 16 base
faces × warp variants. They are **prompted samples**: synthetic, not real
people, safe to use for model testing without privacy concerns.

Agent guidance:
- Use `synthetic-NN_original.png` as the input and `*_whiten-*`,
  `*_size-*`, `*_spacing-*` as the expected warp outputs for pair-rating.
- The `*_agree.png` / `*_agree_zoom.png` files are the inter-annotator
  visual diffs (annotator 1 vs annotator 2 polygons overlaid).
- Label JSONs give per-tooth polygons (`upper`/`lower` arches) traced by
  agent annotators; inter-annotator IoU was 0.462 overall (0.596 clean
  faces), which is why the 0.88 absolute IoU gate was retired — see
  `docs/specs/smiledraft/spike-report.md`.
- If you need the exact bytes that were in git, each file's original blob
  SHA is listed in the manifest below; verify with `sha1sum` after
  download (git blob SHA = `sha1("blob <size>\\0" + content)`).

## Manifest (path | bytes | original git blob SHA)

```
mockup/screens/adjust-desktop-dark.png|382760|a39f002a6a009ac04c972c8e1f2123231a2750da
mockup/screens/adjust-desktop-light.png|385897|4dc59940a0a8bbf6df10f1ea8b0996831019fd0a
mockup/screens/adjust-phone-dark.png|325405|af516b45df5786ca57d967838b8cd5138a2f353d
mockup/screens/adjust-phone-light.png|321959|a8458a9f6f79b17574acfbeddd1dc4f0784c6a52
mockup/screens/advanced-detection-desktop-dark.png|446694|58895b8a105597199b9b2b3ad367d0388c79f214
mockup/screens/dentist-card-desktop-dark.png|205842|e1278352e9b4d97bddf719368c47156dde291293
mockup/screens/start-desktop-dark.png|199445|9b4e57416ac99a758bc3604a9ff4d320caab6792
```

Full manifest of all 136 files: see `eval/PNG_ARCHIVE_MANIFEST.txt` in this
directory (path | bytes | SHA, one per line).
