/**
 * All user-facing copy lives here (design.md 6.1, experience.md section 4).
 * Rules: plain language, sentence case, name what happened and give the next
 * action (SPEC-100). No banned technical terms, no em dashes.
 *
 * SPEC-102: the start screen shows a short example of a good photo
 * (`goodPhotoTips`), reused with every photo-related error.
 */

export const brand = 'SmileDraft';

export const startScreen = {
	heading: 'See your new smile before it is made',
	purpose:
		'Choose a smiling photo of yourself, then turn three dials to try whiter, larger or more evenly spaced teeth. Save a picture to show your dentist.',
	privacy: 'Your photo stays on this device. Nothing is uploaded.',
	choosePhoto: 'Choose a photo',
	useCamera: 'Use camera',
	goodPhotoTitle: 'What makes a good photo'
} as const;

export const goodPhotoTips = [
	{ title: 'Face the camera', detail: 'Look straight ahead, head level.' },
	{ title: 'Show your teeth', detail: 'A natural, open smile works best.' },
	{ title: 'Use soft daylight', detail: 'Avoid strong shadows and flash.' }
] as const;

export const stepper = {
	photo: 'Photo',
	adjust: 'Adjust',
	save: 'Save'
} as const;

export const settings = {
	toggleThemeDark: 'Use light theme',
	toggleThemeLight: 'Use dark theme',
	textSizeNormal: 'Use larger text',
	textSizeLarge: 'Use normal text'
} as const;

/**
 * The three product dials (SPEC-035, design.md 4.11). Each carries an
 * accessible name, a one-line description and an ascending table of
 * [threshold, plain-language label] steps; the mockup defines the thresholds.
 */
export const dials = {
	whiteness: {
		name: 'Whiteness',
		description: 'Warmer to brighter. Shading and shine stay natural.',
		labels: [
			[-1, 'Darker'],
			[-0.6, 'Warmer'],
			[-0.15, 'Original'],
			[0.15, 'Bright'],
			[0.5, 'Very bright'],
			[0.85, 'Brilliant']
		]
	},
	size: {
		name: 'Size',
		description: 'Grows from the gum line. Your lips stay in front.',
		labels: [
			[-1, 'Smaller'],
			[-0.6, 'Slightly smaller'],
			[-0.15, 'Original'],
			[0.15, 'Slightly larger'],
			[0.6, 'Larger']
		]
	},
	spacing: {
		name: 'Spacing',
		description: 'Close gaps or add small, even ones.',
		labels: [
			[-1, 'Closed'],
			[-0.8, 'Tighter'],
			[-0.15, 'Original'],
			[0.15, 'Small gaps'],
			[0.6, 'Gapped']
		]
	}
} as const;

export const errors = {
	photoUnreadable: {
		message: 'This photo could not be opened. Try a different photo.',
		action: 'Choose another photo'
	}
} as const;

/**
 * WP-04 ingest copy. Every ingest failure code maps to a plain-language
 * message plus the next action (SPEC-100). Sentence case, no banned terms,
 * no em dashes. SPEC-102: the error screen reuses `goodPhotoTips`.
 */
export const ingestErrors = {
	'unsupported-format': {
		message:
			'This file is not a photo format we can open. Please choose a JPEG, PNG, WebP or HEIC photo.',
		action: 'Choose another photo'
	},
	'decode-failed': {
		message: 'This photo could not be opened. It may be damaged. Try a different photo.',
		action: 'Choose another photo'
	},
	'heic-conversion-failed': {
		message:
			'This photo could not be converted. Try saving it as a JPEG first, then choose it again.',
		action: 'Choose another photo'
	},
	'image-too-small': {
		message: 'This photo is too small to work with. Please choose a larger photo.',
		action: 'Choose another photo'
	},
	'image-too-large': {
		message: 'This photo is too large to open on this device. Please choose a smaller copy.',
		action: 'Choose another photo'
	},
	'read-failed': {
		message: 'This file could not be read. Please try again or choose a different photo.',
		action: 'Choose another photo'
	}
} as const;

export const captureScreen = {
	heading: 'Choose your photo',
	hint: 'Pick a smiling photo from your files. It stays on this device.',
	chooseFile: 'Choose a photo',
	dropHint: 'Or drop a photo here',
	back: 'Back to start',
	cameraNotReadyTitle: 'Camera is not ready yet',
	cameraNotReadyDetail:
		'In this early version, please choose a photo from your files instead. Camera capture is coming soon.'
} as const;

export const loadingScreen = {
	heading: 'Opening your photo',
	detail: 'This takes a few seconds for large photos.'
} as const;

export const analysingScreen = {
	heading: 'Looking at your photo',
	detail: 'Finding teeth and checking the photo quality.'
} as const;

/** SPEC-104: asked once when the metadata cannot say if the photo is mirrored. */
export const mirrorQuestion = {
	heading: 'One quick question',
	question: 'Was this photo taken with the front camera?',
	detail:
		'Front-camera photos are flipped left to right. Getting this right keeps left and right labels correct.',
	yes: 'Yes, front camera',
	no: 'No, back camera'
} as const;
