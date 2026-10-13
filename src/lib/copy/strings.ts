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
