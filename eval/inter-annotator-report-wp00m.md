# WP-00m: inter-annotator agreement on the WP-00 teeth labels (SPEC-011)

Branch `spike/wp-00m`. Both annotators are agents; all numbers are
self-consistency signal only, NOT real-world accuracy. The question: what is
the human (agent) ceiling on these labels? If two careful independent
annotators cannot agree at 0.88, the 0.88 gate is unachievable-by-construction
against single-annotator labels and must be re-scoped.

## Annotator-2 convention (decided before tracing; written down here)

1. Trace visible enamel only — exclude gums, lips, tongue, mouth-cavity shadow.
2. **Braces brackets: included inside the tooth-band polygon** (band outer
   boundary, not notched around each bracket). Chosen independently; it
   converged with annotator 1's "brackets included in the tooth band".
3. Back molars included only where enamel is distinguishable from shadow.
4. Slivers traced as visible; bite edge = lowest visible enamel pixel.
5. Lower arch traced only where teeth are clearly visible, not behind the lip.
6. Polygon order matches the existing format: upper = left corner -> gum edge
   -> right corner -> bite edge; lower = left corner -> bite edge -> right
   corner -> gum edge.
7. Traced by eye from PIL coordinate-grid mouth crops (40px major / 20px minor
   absolute 1600-space grid; `spike/eval/mk-grid-crops-a2.py`), ~±10px
   precision, 9–16 points/arch. The original `eval/labels/` were NOT viewed
   before tracing. One verification pass rendered my own polygons on the
   images; one genuine placement error corrected (05 lower gum edge had dipped
   into the lip) — convention decisions were not changed.

## Faces picked (stratified)

Easy (clean frontal smiles, faces 01–16):
- 01 — clean full smile, both arches, bright light
- 02 — clean upper band; left corner partly shadowed (corner-inclusion test)
- 06 — bright full smile, both arches visible
- 15 — clean smile; lower teeth only a sliver

Hard:
- 05 — metal braces, both arches (bracket-convention test)
- 07 — wide-open laugh, both arches, tongue + mouth shadow
- 23 — teeth peeking through nearly-closed lips (sliver case)
- 30 — 3/4 view, crooked lower teeth, far-side teeth in shadow

## Results (polygon IoU, same rasterization metric as the eval)

| face | difficulty | inter-annotator IoU | area ratio (A2/orig) | one-line reason |
|------|-----------|---------------------|---------------------|-----------------|
| 01 | easy | 0.7402 | 0.77 | Best case; minor gum-edge/bite-edge ±10–15px boundary noise. |
| 02 | easy | 0.5428 | 0.87 | A2 included the shadowed left-corner molars; orig cut the corner. |
| 06 | easy | 0.5273 | 1.55 | A2 included shadowed corner teeth at both ends; orig tighter; lower-band depth differed. |
| 15 | easy | 0.5717 | 1.53 | Left-corner inclusion again; thin band amplifies edge noise. |
| 05 | hard | 0.4745 | 1.70 | Lower-band depth: A2 drew the full bracketed band; orig a narrower band. Bracket convention converged (both included). |
| 07 | hard | 0.4201 | 1.07 | Wide-open ambiguity: corner molars in deep shadow (A2 included more); lower-arch bottom boundary ±30px. |
| 23 | hard | 0.1573 | 0.67 | Sliver behind lips: orig polygon sits ~30px higher (partly on lip); A2 on the visible white band. Tiny area → any offset is catastrophic. |
| 30 | hard | 0.2618 | 1.35 | **Orig label misplaced ~100px left on the 3/4 view** — misses the bright teeth, covers cheek; not boundary ambiguity. |

- **Mean inter-annotator IoU (8 faces): 0.462**
- **Easy-4 mean: 0.596** | **Hard-4 mean: 0.328**
- Excluding the two orig-misplacement faces (23, 30): mean = 0.546; easy unchanged (0.596), hard (05, 07) = 0.447.

Artefacts: `eval/labels-annotator2/` (8 label JSONs), `spike/eval/mk-grid-crops-a2.py`
(crop helper), `spike/eval/write-labels-a2.py` (label writer),
`spike/eval/inter-annotator-agreement-wp00m.py` (comparison), overlays +
`summary.json` in `eval/inter-annotator-wp00m/`.

## Verdict

**0.88 is not achievable against single-annotator labels with this level of
agreement.** Two careful independent annotators agree at 0.46 mean on this
stratified sample — 0.60 on the four cleanest frontal smiles, 0.33 on the
hard faces. A model scored against one annotator's labels is bounded by
roughly the same ceiling; the current models' 0.55–0.63 on 32 faces is already
at or above the measured easy-face annotator agreement (0.60). The label
protocol is the binding constraint, not the models.

To measure 0.88 honestly, the labels need: per-tooth polygons (not
whole-band), a written placement convention (corners, slivers, shadowed
molars, bracket policy), 2+ annotators + adjudication, and a consensus label.
Without that, the gate should be re-scoped — either a lower IoU bar calibrated
to measured annotator agreement, or a different accept criterion (e.g. the
pair-rating accept rate already used for the warps). Recommended: re-scope the
gate rather than chase model improvements against noisy labels.
