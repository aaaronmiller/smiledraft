/**
 * Optional live face-detector adapter (WP-11).
 *
 * Reuses WP-05's face-stage gates (face.ts) on sampled video frames so
 * live guidance can evaluate face presence, head angle, mouth state and
 * framing (SPEC-004). The detector engages only when its weights are
 * present as same-origin static assets (SPEC-220); they are git-ignored
 * and absent on this VM, so live runs here evaluate the cheap conditions
 * only. Availability is probed once and cached.
 */

import { detectFaces, extractGeometry, faceStageGates, initFaceLandmarker } from '$lib/vision/face';
import type { QualityGate } from '$lib/vision/types';

const MODEL_URL = '/models/face_landmarker.task';
const WASM_URL = '/vision-wasm/';

let availability: boolean | null = null;
let availabilityCheck: Promise<boolean> | null = null;

/** True when the detector weights are served from this origin. */
export function faceDetectorAvailable(): Promise<boolean> {
	if (availability !== null) return Promise.resolve(availability);
	if (!availabilityCheck) {
		availabilityCheck = (async () => {
			try {
				const head = await fetch(MODEL_URL, { method: 'HEAD' });
				if (!head.ok) return false;
				await initFaceLandmarker({ wasmUrl: WASM_URL, modelUrl: MODEL_URL });
				return true;
			} catch {
				return false;
			}
		})();
		void availabilityCheck.then((ok) => {
			availability = ok;
		});
	}
	return availabilityCheck;
}

/** Test escape hatch: forget the cached availability probe. */
export function resetFaceDetectorAvailability(): void {
	availability = null;
	availabilityCheck = null;
}

/**
 * Run the WP-05 face-stage gates on one sampled frame. Returns the gates
 * (possibly empty), or null when the detector is unavailable so the
 * guidance engine leaves face conditions unevaluated.
 */
export async function detectFrameGates(frame: HTMLCanvasElement): Promise<QualityGate[] | null> {
	const available = await faceDetectorAvailable();
	if (!available) return null;
	const faces = detectFaces(frame);
	const geometry = faces.length > 0 ? extractGeometry(faces[0]!, frame.width, frame.height) : null;
	// MOUTH_TOO_SMALL is measured in original-image px (pipeline section
	// 2); the sampled frame width stands in for the capture width.
	return faceStageGates(faces, geometry, geometry?.mouthW ?? 0);
}
