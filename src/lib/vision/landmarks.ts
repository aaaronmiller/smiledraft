/**
 * MediaPipe face-mesh index sets used by the vision worker (WP-05).
 *
 * From imaging-pipeline.md section 2 (MediaPipe 468/478 mesh indices).
 * The Face Landmarker returns 478 points; these are the rings the pipeline
 * reasons about.
 */

/** Inner lip ring = the mouth opening, in order (pipeline section 2). */
export const INNER_LIP = [
	78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95
] as const;

/** Outer lip ring = the lip protection band (pipeline section 2). */
export const OUTER_LIP = [
	61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146
] as const;

/** Mouth corners on the inner ring: right (78) and left (308). */
export const MOUTH_CORNER_RIGHT = 78;
export const MOUTH_CORNER_LEFT = 308;

/**
 * Facial midline points: 168 (between eyes), 1 (nose tip), 152 (chin).
 * A least-squares line through them is the facial midline; points 13 and
 * 14 give the dental midline estimate inside the mouth (pipeline section 2).
 */
export const MIDLINE_IDX = [168, 1, 152] as const;
export const DENTAL_MIDLINE_UPPER = 13;
export const DENTAL_MIDLINE_LOWER = 14;

/** Face outline extremes used for the landmark head-turn fallback. */
export const FACE_EDGE_LEFT = 234;
export const FACE_EDGE_RIGHT = 454;

/** Total points the Face Landmarker reports per face. */
export const LANDMARK_COUNT = 478;
