/**
 * Vision worker types (WP-05).
 *
 * Covers imaging-pipeline.md sections 2 (face analysis + quality gates),
 * 3 (mouth ROI), 4 (colour seed), 7 (arch split) and 8 (tooth divisions).
 * SPEC-010, SPEC-012, SPEC-013, SPEC-014, SPEC-015, SPEC-016.
 *
 * Coordinate conventions follow the pipeline document: (x, y) in image
 * pixels, origin top left. The ROI is the levelled mouth crop with its own
 * pixel grid; `toRoi` / `toImage` map between the two.
 */

/** Every unusable or degraded condition SPEC-015 names. */
export type QualityCode =
	| 'NO_FACE'
	| 'MULTIPLE_FACES'
	| 'MOUTH_CLOSED'
	| 'TEETH_NOT_VISIBLE'
	| 'HEAD_TURNED'
	| 'TOO_DARK'
	| 'TOO_BRIGHT'
	| 'TOO_BLURRY'
	| 'MOUTH_TOO_SMALL';

export const QUALITY_CODES: readonly QualityCode[] = [
	'NO_FACE',
	'MULTIPLE_FACES',
	'MOUTH_CLOSED',
	'TEETH_NOT_VISIBLE',
	'HEAD_TURNED',
	'TOO_DARK',
	'TOO_BRIGHT',
	'TOO_BLURRY',
	'MOUTH_TOO_SMALL'
] as const;

/** block = cannot proceed automatically; warn = proceed with a notice. */
export type GateSeverity = 'block' | 'warn';

export interface QualityGate {
	code: QualityCode;
	severity: GateSeverity;
}

export interface Point {
	x: number;
	y: number;
}

/** Quadratic curve y = a*x^2 + b*x + c in ROI coordinates. */
export interface Curve {
	a: number;
	b: number;
	c: number;
}

/** Which arches are visible (SPEC-012). */
export type ArchLabel = 'upper' | 'lower' | 'both';

export interface ArchInfo {
	arches: ArchLabel;
	/** Bite (occlusal) curve in ROI coords; null for a single arch. */
	bite: Curve | null;
	/** Upper gum line in ROI coords. */
	gumUpper: Curve | null;
	/** Lower gum line in ROI coords; null unless both arches. */
	gumLower: Curve | null;
	/** Facial midline x in ROI coords. */
	midX: number;
	/** Mouth width W in ROI px (should be ~512). */
	mouthW: number;
}

/** Tooth divisions per arch, x positions in ROI coords ordered left to right. */
export interface DivisionSet {
	upper: number[];
	lower: number[];
	/** Mean division confidence (SPEC-013/014). */
	confidence: number;
}

/** One frame of the "see what the computer sees" reveal (SPEC-016). */
export interface RevealStage {
	id: 'face' | 'mouth' | 'roi' | 'seed' | 'arches';
	/** Plain-language caption shown under the frame. */
	caption: string;
	/** Small snapshot (data URL) of what the detector saw at this stage. */
	image: string;
}

/** Detection-reveal payload consumed by the S-01 explainer (SPEC-016). */
export interface DetectionReveal {
	stages: RevealStage[];
}

/** Per-stage timings in milliseconds. */
export type VisionTimings = Record<string, number>;

export interface VisionStats {
	meanLab: { l: number; a: number; b: number };
	gumLab: { l: number; a: number; b: number };
	cavityLab: { l: number; a: number; b: number };
	/** Fraction of the mouth opening covered by the seed. */
	seedFraction: number;
}

/**
 * Structured result of the vision worker (SPEC-010/012/013/014/015/016).
 * Masks live at ROI resolution; `roiTransform` carries the parameters to
 * rebuild the ROI->analysis-image mapping (`makeToImage` in roi.ts) for
 * rendering by later work packages.
 */
export interface VisionResult {
	/** All gates that fired, blocks and warnings. Empty means clean. */
	gates: QualityGate[];
	/** Binary seed outline (0/1) at ROI resolution. */
	seed: Uint8Array;
	/** Binary mouth-opening region (0/1) at ROI resolution. */
	mOpen: Uint8Array;
	roiW: number;
	roiH: number;
	/** Serializable ROI->analysis-image transform parameters. */
	roiTransform: {
		cx: number;
		cy: number;
		roll: number;
		scale: number;
		size: number;
	};
	analysisW: number;
	analysisH: number;
	arches: ArchInfo;
	divisions: DivisionSet;
	/** Seed-only outline confidence, pipeline section 5.5 (SPEC-014). */
	outlineConfidence: number;
	/** True when the outline or divisions need a human review (SPEC-014). */
	needsReview: boolean;
	/** Plain-language reason shown with the review prompt. */
	reviewReason: string | null;
	/**
	 * WP-08 (SPEC-017): true when this result was fabricated from a manual
	 * marking instead of the vision worker. Optional and additive; the
	 * vision worker never sets it.
	 */
	manual?: boolean;
	/** Frames for the one-time detection reveal (SPEC-016). */
	reveal: DetectionReveal;
	timings: VisionTimings;
	stats: VisionStats;
}

/** Progress update emitted while the pipeline runs. */
export interface VisionProgress {
	/** Plain-language stage name for the analysing screen. */
	stage: string;
	/** 0..1 fraction through the pipeline. */
	fraction: number;
}

/** Thrown when a blocking quality gate stops the pipeline (SPEC-015). */
export class VisionBlockedError extends Error {
	readonly gates: QualityGate[];
	constructor(gates: QualityGate[]) {
		const codes = gates
			.filter((g) => g.severity === 'block')
			.map((g) => g.code)
			.join(',');
		super(`vision blocked: ${codes}`);
		this.name = 'VisionBlockedError';
		this.gates = gates;
	}
}
