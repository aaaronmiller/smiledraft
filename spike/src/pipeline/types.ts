// Shared types for the WP-00 spike pipeline.
// Serves SPEC-011 (outline), SPEC-032 (size), SPEC-033 (spacing).

export type Severity = 'block' | 'warn' | 'ok';

export interface QualityGate {
  code: string;
  severity: Severity;
  detail: string;
}

export interface Timings {
  [stage: string]: number;
}

export interface Lab {
  l: number;
  a: number;
  b: number;
}

/** A polygon in image pixel coordinates. */
export type Polygon = Array<[number, number]>;

export interface ArchInfo {
  /** 'upper' | 'lower' | 'both' */
  arches: 'upper' | 'lower' | 'both';
  /** Bite curve y = a*x^2 + b*x + c in ROI coords (upper arch incisal edge). */
  bite: { a: number; b: number; c: number } | null;
  /** Upper gum line curve in ROI coords. */
  gumUpper: { a: number; b: number; c: number } | null;
  /** Lower gum line curve in ROI coords (if lower arch visible). */
  gumLower: { a: number; b: number; c: number } | null;
  /** Mouth centre x in ROI coords (facial midline). */
  midX: number;
  /** Mouth width W in ROI px (should be ~512). */
  mouthW: number;
}

export interface DivisionSet {
  /** Division x positions in ROI coords, ordered left to right, per arch. */
  upper: number[];
  lower: number[];
  /** Mean confidence of divisions. */
  confidence: number;
}

export interface PipelineResult {
  ok: boolean;
  gates: QualityGate[];
  timings: Timings;
  /** Soft alpha matte at analysis-image resolution, 0..1 Float32Array. */
  alpha: Float32Array;
  analysisW: number;
  analysisH: number;
  /** Seed-only confidence (spec section 5.5). */
  confidence: number;
  /** Source tag: 'auto+seed-only' for the spike. */
  source: string;
  arch: ArchInfo;
  divisions: DivisionSet;
  seedStats: {
    meanLab: Lab;
    gumLab: Lab;
    cavityLab: Lab;
    seedFraction: number;
  };
  /** Quality-gate / debug info. */
  debug: Record<string, number | string | boolean>;
}

export interface LabelFile {
  image: string;
  width: number;
  height: number;
  synthetic: true;
  labelledBy: string;
  teeth: Array<{ arch: 'upper' | 'lower'; points: Polygon }>;
  divisions?: { upper: number[]; lower: number[] };
  notes?: string;
}

export interface EvalPerPhoto {
  image: string;
  ok: boolean;
  iou: number | null;
  confidence: number;
  gates: QualityGate[];
  timings: Timings;
  error?: string;
}

export interface EvalReport {
  generatedAt: string;
  spike: 'wp-00';
  note: string;
  nPhotos: number;
  meanIou: number | null;
  perPhoto: EvalPerPhoto[];
  pairs: Array<{ image: string; variant: string; file: string }>;
}
