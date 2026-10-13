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

export const errors = {
	photoUnreadable: {
		message: 'This photo could not be opened. Try a different photo.',
		action: 'Choose another photo'
	}
} as const;
