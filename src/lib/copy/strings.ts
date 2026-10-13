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
	},
	/** SPEC-017: the second recovery action on the error screen. */
	markMyTeeth: 'Mark my teeth myself'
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
	back: 'Back to start'
} as const;

/** WP-11: live camera capture copy (SPEC-003/004/005/006/008). */
export const cameraView = {
	promptTitle: 'Allow camera access',
	promptDetail:
		'SmileDraft uses your camera to take your photo. The preview stays on this device and is never uploaded.',
	enableCamera: 'Enable camera',
	deniedTitle: 'Camera access is off',
	deniedDetail:
		'Your browser is blocking the camera for this site. Open your browser settings, allow the camera for this site, then try again.',
	noCameraTitle: 'No camera found',
	noCameraDetail:
		'This device does not have a camera we can use. You can choose a photo from your files instead.',
	failedTitle: 'The camera could not start',
	failedDetail:
		'Something stopped the camera from starting. Try again, or choose a photo from your files instead.',
	tryAgain: 'Try again',
	uploadInstead: 'Upload instead',
	back: 'Back to start',
	shutter: 'Take photo',
	autoCapture: 'Auto capture',
	autoCaptureHint: 'Takes the photo by itself when the guidance turns green.',
	cancelCountdown: 'Cancel',
	framingGuideLabel: 'Face guide. Center your face inside the oval.',
	starting: 'Starting the camera.',
	videoLabel: 'Camera preview'
} as const;

/**
 * WP-11: live guidance instructions (SPEC-004). One plain-language
 * instruction per failing capture condition, plus the ready state shown
 * when all evaluated conditions pass. Sentence case, no banned terms,
 * no em dashes.
 */
export const captureGuidance = {
	noFace: 'Move your face into the frame.',
	headTurned: 'Face the camera straight on.',
	mouthClosed: 'Smile so your teeth show.',
	mouthTooSmall: 'Move a little closer.',
	multipleFaces: 'Make sure only your face is in the frame.',
	tooDark: 'Find brighter light.',
	tooBright: 'Move out of harsh light.',
	tooBlurry: 'Hold still.',
	centerFace: 'Center your face in the guide.',
	ready: 'Looking good. Hold still for the photo.'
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

export interface GateCopy {
	title: string;
	message: string;
	action: string;
}

/**
 * WP-05 quality-gate copy (SPEC-015). Every QualityCode maps to a
 * plain-language title, what happened plus the next step, and the action
 * label. Sentence case, no banned terms, no em dashes. Codes that can
 * fire at both severities carry both variants.
 */
export const qualityGates: Record<string, { block: GateCopy; warn?: GateCopy }> = {
	NO_FACE: {
		block: {
			title: 'No face found',
			message: 'We could not find a face in this photo.',
			action: 'Choose another photo'
		}
	},
	MULTIPLE_FACES: {
		block: {
			title: 'More than one face',
			message: 'This photo shows more than one face. We will use the largest face.',
			action: 'Continue'
		},
		warn: {
			title: 'More than one face',
			message: 'This photo shows more than one face. We will use the largest face.',
			action: 'Continue'
		}
	},
	MOUTH_CLOSED: {
		block: {
			title: 'Mouth looks closed',
			message: 'We could not see teeth in this photo. Choose a photo with an open smile.',
			action: 'Choose another photo'
		}
	},
	TEETH_NOT_VISIBLE: {
		block: {
			title: 'Teeth not clear',
			message:
				'We could not see your teeth clearly enough. Try a brighter photo with an open smile.',
			action: 'Choose another photo'
		}
	},
	HEAD_TURNED: {
		block: {
			title: 'Head turned too far',
			message: 'Please face the camera straight on so both sides of your smile show.',
			action: 'Choose another photo'
		},
		warn: {
			title: 'Head slightly turned',
			message: 'Your head is turned a little. Facing the camera straight on gives a better result.',
			action: 'Continue'
		}
	},
	TOO_DARK: {
		block: {
			title: 'Photo is dark',
			message: 'This photo is too dark to work with. Try a brighter photo.',
			action: 'Choose another photo'
		},
		warn: {
			title: 'Photo is dark',
			message: 'This photo is quite dark, so the result may be less accurate.',
			action: 'Continue'
		}
	},
	TOO_BRIGHT: {
		block: {
			title: 'Photo is very bright',
			message: 'Bright spots hide detail in this photo. Try a photo without harsh light.',
			action: 'Choose another photo'
		},
		warn: {
			title: 'Photo is very bright',
			message: 'Bright spots may hide detail. A photo without harsh light works best.',
			action: 'Continue'
		}
	},
	TOO_BLURRY: {
		block: {
			title: 'Photo is blurry',
			message: 'This photo is too blurry to work with. Try a sharper photo.',
			action: 'Choose another photo'
		},
		warn: {
			title: 'Photo is blurry',
			message: 'A sharper photo gives a better result.',
			action: 'Continue'
		}
	},
	MOUTH_TOO_SMALL: {
		block: {
			title: 'Smile is too small',
			message: 'Your smile is too small in this photo to work with. Choose a closer photo.',
			action: 'Choose another photo'
		},
		warn: {
			title: 'Smile is small',
			message: 'Your smile is small in this photo, so the result may be rough.',
			action: 'Continue'
		}
	}
} as const;

/** SPEC-014: shown when the outline or division confidence is low. */
export const reviewPrompt = {
	heading: 'Please check the outline',
	outlineDetail: 'We are not sure we found your teeth correctly. Take a look before continuing.',
	divisionsDetail: 'We are not sure where each tooth ends. Take a look before continuing.',
	action: 'Review outline'
} as const;

/** SPEC-016: captions for the one-time detection reveal frames. */
export const revealCaptions = {
	face: 'Your face, with the mouth area marked.',
	roi: 'The mouth area, straightened for measuring.',
	seed: 'The teeth we found.',
	arches: 'Upper and lower teeth, with each tooth marked.'
} as const;

/** WP-05: plain-language stage names for the analysing screen progress. */
export const visionProgressStages = {
	findingFace: 'Finding your face',
	levellingMouth: 'Straightening the mouth area',
	findingTeeth: 'Finding your teeth',
	splittingArches: 'Separating upper and lower teeth',
	findingDivisions: 'Finding each tooth',
	finishing: 'Finishing up'
} as const;

/** WP-05: unexpected analysis failure (not a quality gate). */
export const visionError = {
	title: 'Something went wrong',
	message: 'We could not analyse this photo. Please try again or choose a different photo.',
	action: 'Choose another photo'
} as const;

/** WP-07: minimal review screen (analyse -> review -> adjust). */
export const reviewScreen = {
	heading: 'Found your teeth',
	detail: 'Turn a dial to try a new look.',
	continue: 'Adjust my smile',
	chooseAnother: 'Choose a different photo',
	/** WP-08: entry to the fix tools (SPEC-020/021/022/023). */
	fixOutline: 'Fix the outline'
} as const;

/**
 * WP-07: adjust screen copy (SPEC-030 to SPEC-040, SPEC-103).
 * Sentence case, no banned terms, no em dashes.
 */
export const adjustScreen = {
	heading: 'Adjust your smile',
	undo: 'Undo',
	redo: 'Redo',
	resetDials: 'Reset dials',
	holdToCompare: 'Hold to compare',
	showOriginal: 'Show original',
	save: 'Save picture',
	backToReview: 'Back to review',
	/** SPEC-039: spacing unavailable while tooth edges are uncertain. */
	spacingUncertainTitle: 'Spacing is unavailable',
	spacingUncertainDetail:
		'We are not sure where each tooth ends, so spacing could look wrong. Take a look at the tooth edges first.',
	showToothEdges: 'Show tooth edges',
	hideToothEdges: 'Hide tooth edges',
	/** WP-08: SPEC-039 one-step path into edge marking (SPEC-023). */
	markToothEdges: 'Mark tooth edges',
	/** SPEC-103: size growth mostly hidden by the lips, once per session. */
	sizeHiddenTitle: 'Lips cover the extra length',
	sizeHiddenDetail:
		'Your lips cover most of the added length, like they would in real life. Try the split view or a photo with a wider smile.',
	sizeHiddenDismiss: 'Got it',
	/** Renderer could not start on this device. */
	renderUnsupportedTitle: 'Preview is unavailable',
	renderUnsupportedDetail:
		'This device could not start the photo preview. Try a newer browser or a different device.',
	/** No teeth outline available (segment worker failed). */
	noOutlineTitle: 'Teeth outline missing',
	noOutlineDetail:
		'We could not find your teeth clearly enough to adjust them. Try a brighter photo with an open smile.',
	chooseAnotherPhoto: 'Choose another photo'
} as const;

/**
 * WP-08: fix tools screen copy (SPEC-020, SPEC-021, SPEC-022, SPEC-023).
 * Sentence case, no banned terms, no em dashes.
 */
export const fixTools = {
	heading: 'Fix the outline',
	detail: 'Tap or brush to correct the teeth outline. Every change can be undone.',
	toolTap: 'Tap',
	toolBrush: 'Brush',
	toolPan: 'Move',
	tapAdd: 'Add',
	tapRemove: 'Remove',
	tapHintAdd: 'Tap a tooth area the outline missed.',
	tapHintRemove: 'Tap an outline area that is not teeth.',
	brushAdd: 'Add',
	brushErase: 'Erase',
	brushSize: 'Brush size',
	brushSoftness: 'Soft edge',
	zoomIn: 'Zoom in',
	zoomOut: 'Zoom out',
	zoomReset: 'Reset view',
	zoomLevel: 'Zoom',
	undo: 'Undo',
	redo: 'Redo',
	restoreAutomatic: 'Restore automatic outline',
	done: 'Done',
	editToothEdges: 'Edit tooth edges',
	toothEdgesHint:
		'Drag an edge line to move it. Tap between two edges to add one. Double tap an edge to remove it.',
	previewHeading: 'Preview'
} as const;

/**
 * WP-08: manual marking copy (SPEC-017).
 * Sentence case, no banned terms, no em dashes.
 */
export const manualMark = {
	heading: 'Mark your teeth',
	detail:
		'Tap once on your teeth. Add more taps if the outline misses teeth, then continue when it looks right.',
	continue: 'Continue',
	startOver: 'Start over',
	tapsUsed: 'Taps so far'
} as const;

/**
 * WP-12: advanced panel copy (SPEC-060 to SPEC-062).
 * Sentence case, no banned terms, no em dashes.
 */
export const advancedPanel = {
	moreControls: 'More controls',
	looksHeading: 'Looks',
	colourHeading: 'Colour',
	shapeHeading: 'Shape',
	gumsHeading: 'Gums',
	resetFineTune: 'Reset fine tune',
	followSizeDial: 'Follow size dial',
	hue: 'Hue',
	hueDescription: 'Shift the colour tone of your teeth',
	saturation: 'Saturation',
	saturationDescription: 'Make tooth colour richer or more muted',
	brightness: 'Brightness',
	brightnessDescription: 'Fine tune the brightness',
	contrast: 'Contrast',
	contrastDescription: 'Deepen light and dark detail',
	translucency: 'Translucent edges',
	translucencyDescription: 'Soften the biting edges',
	warmth: 'Warmth near gums',
	warmthDescription: 'Add warmth where teeth meet the gums',
	shine: 'Shine',
	shineDescription: 'Lift the brightest highlights',
	toothLength: 'Tooth length',
	toothLengthDescription: 'Taller or shorter teeth',
	toothWidth: 'Tooth width',
	toothWidthDescription: 'Wider or narrower teeth',
	gumHue: 'Gum hue',
	gumHueDescription: 'Shift the gum colour tone',
	gumRichness: 'Gum richness',
	gumRichnessDescription: 'Make gums richer or more muted',
	gumLightness: 'Gum lightness',
	gumLightnessDescription: 'Lighten or darken the gums',
	/** SPEC-061: shown under the Whiteness dial while brightness moves it. */
	brightnessNote: 'Includes the brightness fine tune'
} as const;

/**
 * WP-10: export screen copy (SPEC-050 to SPEC-054, SPEC-101).
 * Sentence case, no banned terms, no em dashes.
 */
export const exportScreen = {
	heading: 'Save your smile preview',
	detail: 'Save the adjusted photo, a card for your dentist, or share them straight from here.',
	savePhoto: 'Save photo',
	saveCard: 'Save dentist card',
	saveCardPdf: 'Save printable card (PDF)',
	pageSizeLabel: 'Page size',
	sharePhoto: 'Share photo',
	shareCard: 'Share card',
	formatLabel: 'Photo format',
	formatJpeg: 'JPEG (smaller file)',
	formatPng: 'PNG (best quality)',
	cardStyleLabel: 'Dentist card style',
	cardFull: 'Full face and close-up',
	cardMouthOnly: 'Mouth only',
	cardMouthOnlyDetail: 'Hides the rest of your face for privacy when sending it.',
	working: 'Preparing your files. This can take a moment on large photos.',
	photoSaved: 'Photo saved.',
	cardSaved: 'Dentist card saved.',
	sharedOk: 'Shared.',
	shareUnavailable:
		'Sharing is not available on this device, so the file was saved to your downloads instead.',
	exportFailedTitle: 'Could not save',
	exportFailedDetail: 'Something went wrong while saving. Please try again.',
	keepAdjusting: 'Keep adjusting',
	startOver: 'Start a new photo',
	/** Shown once, dismissible (SPEC-101). Repeated on the dentist card. */
	visualAidTitle: 'A note before you save',
	visualAidBody:
		'This preview is a visual aid only. It is not a clinical measurement and not a promise of how your teeth will look after treatment.',
	visualAidDismiss: 'Got it',
	/** Shown when the photo had to be saved smaller than the original. */
	smallerTitle: 'Saved at a smaller size',
	smallerDetail:
		'This device ran out of memory for the full-size photo, so it was saved smaller. The preview is unchanged.'
} as const;

/**
 * WP-10: dentist card labels (SPEC-051, SPEC-052, SPEC-054, SPEC-101).
 * Drawn onto the card image and the printable page.
 */
export const dentistCard = {
	brandLine: 'SmileDraft smile preview',
	before: 'Before',
	after: 'After',
	fullFace: 'Full face',
	closeUp: 'Close-up',
	settingsHeading: 'Settings used',
	shadeHeading: 'Closest shade',
	shadeAccuracyNote: 'approximate, from an ordinary photo',
	/** Short disclaimer printed on every card (SPEC-101). */
	disclaimer: 'Visual aid only. Not a clinical measurement and not a promise of treatment results.'
} as const;

/**
 * WP-09: compare, variants and history copy (SPEC-038, SPEC-040,
 * SPEC-041, SPEC-042). Sentence case, no banned terms, no em dashes.
 */
export const compareScreen = {
	/** SPEC-040: draggable before/after split view. */
	splitView: 'Split view',
	exitSplitView: 'Exit split view',
	dividerLabel: 'Before and after divider',
	dividerHint: 'Drag the divider or use the arrow keys to move it',
	originalSide: 'Original',
	editedSide: 'Edited',
	/** SPEC-042: one-action mouth zoom toggle. */
	zoomToMouth: 'Zoom to mouth',
	showFullFace: 'Show full face',
	/** SPEC-041: saved looks tray. */
	trayHeading: 'Kept looks',
	keepThisLook: 'Keep this look',
	lookNameLabel: 'Name this look',
	saveLook: 'Save look',
	cancel: 'Cancel',
	lookSaved: 'Look saved',
	trayFull: 'You can keep up to six looks. Remove one to save a new one.',
	useLook: 'Use this look',
	removeLook: 'Remove this look',
	trayEmpty: 'No kept looks yet. Keep a look to compare it later.',
	/** SPEC-041: side-by-side comparison grid. */
	compareLooks: 'Compare looks',
	gridHeading: 'Compare looks',
	gridHint: 'Choose 2 to 4 looks to see them side by side.',
	gridNeedMore: 'Save at least two looks to compare them side by side.',
	gridChoosePrompt: 'Looks to compare',
	currentLook: 'Current',
	useThisLook: 'Use this look',
	close: 'Close',
	/** SPEC-038: visible history of undo steps. */
	historyHeading: 'History',
	history: 'History',
	historyEmpty: 'No changes yet.',
	historyCurrent: 'Current',
	goBackToStep: 'Go back to this step'
} as const;

/**
 * WP-14: saved-work section on the start screen (SPEC-091, SPEC-094,
 * SPEC-212). Sentence case, no banned terms, no em dashes.
 */
export const storage = {
	sectionHeading: 'Your saved work',
	restoreTitle: 'Pick up where you left off',
	restoreDetail: 'Your last photo, outline and settings are saved on this device.',
	restoreWhen: 'Saved {when}.',
	continue: 'Continue with my last photo',
	startFresh: 'Start fresh',
	keepLabel: "Don't keep my photo on this device",
	keepDetail:
		'When this is on, nothing is kept after you close this tab. Use it on a shared computer.',
	delete: 'Delete all my stored data',
	deleteTitle: 'Delete everything stored on this device?',
	deleteDetail:
		'This removes your saved photo, outline and settings from this device. This cannot be undone.',
	confirmDelete: 'Yes, delete everything',
	cancel: 'Keep my data',
	deleted: 'All stored data is deleted.',
	newerVersionTitle: 'Saved data is from a newer version',
	newerVersionDetail:
		'Your saved work was stored by a newer version of this app and cannot be opened here. You can clear it and start fresh.',
	clearAndStartFresh: 'Clear it and start fresh'
} as const;

/**
 * WP-14: large-download consent dialog (SPEC-095). Sentence case, no
 * banned terms, no em dashes. {size} is replaced with e.g. "114 MB".
 */
export const downloadConsent = {
	title: 'Large download',
	detail:
		'Your connection looks like it saves data or charges for what you use. The sharper teeth outline needs a one-time download of {size}. You can continue without it and the app still works.',
	downloadNow: 'Download now',
	continueWithout: 'Continue without it'
} as const;

/**
 * WP-13: shade guides and calibration copy (SPEC-070 to SPEC-075).
 * Sentence case, no banned terms, no em dashes.
 */
export const shade = {
	heading: 'Tooth shade',
	detail:
		'Pick a shade guide to preview your teeth in that shade. Names are approximate unless you add a reference.',
	libraryLabel: 'Shade guide',
	noLibrary: 'No shade guide',
	orderingOnlyNote:
		'This guide ships with the shade order only, so closest-shade names are unavailable.',
	targetLabel: 'Shade to try',
	noTarget: 'No shade chosen',
	closestShade: 'Closest shade',
	/** SPEC-073. */
	calibrateHeading: 'Check the shade more closely',
	greyCardButton: 'Use a grey card',
	greyCardDetail:
		'Place a neutral grey card next to the teeth in the photo, then tap the card below.',
	greyCardTapHint: 'Tap the grey card in the photo',
	greyCardSet: 'Grey card set',
	greyCardRemove: 'Remove grey card',
	greyCardNotGrey: 'That does not look like a grey card. Tap the middle of the card and try again.',
	greyCardTooSmall: 'Tap a larger area of the card so it can be measured.',
	/** SPEC-074. */
	tabButton: 'Use a shade tab',
	tabDetail:
		'Hold a real shade tab next to the teeth, include it in the photo, then tap the tab below and tell us which one it is.',
	tabTapHint: 'Tap the shade tab in the photo',
	tabNameLabel: 'Which tab is this?',
	tabSet: 'Shade tab set',
	tabRemove: 'Remove shade tab',
	/** Shared tap flow. */
	tapMissed: 'Nothing found there. Tap the middle of the card or tab.',
	confirmTap: 'Use this area',
	tapAgain: 'Tap again',
	cancel: 'Cancel',
	/** SPEC-075. */
	importButton: 'Load a clinic guide',
	importHint: 'Your clinic can send you its measured shade guide as a file.',
	importLoaded: 'Clinic guide loaded',
	importFailed: 'That guide could not be loaded',
	chooseFile: 'Choose file',
	/** Accuracy explainer shown under the readout. */
	approximateNote:
		'Approximate: phone photos shift colour with the light, so this name is a rough guide only.',
	lightCorrectedNote: 'Light-corrected: measured against the grey card in this photo.',
	tabCalibratedNote: 'Calibrated: measured against the shade tab in this photo.'
} as const;
