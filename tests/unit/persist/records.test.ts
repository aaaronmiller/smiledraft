/**
 * SPEC-091: photo, outline and variant records round-trip through the
 * persisted shapes. Bitmaps are never stored; the exact original file is.
 */
import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import type { IngestedPhoto } from '$lib/ingest/types';
import type { Variant } from '$lib/stores/variants';
import {
	photoToRecord,
	recordToPhoto,
	recordToVariant,
	variantToRecord
} from '$lib/persist/records';

function fakePhoto(overrides: Partial<IngestedPhoto> = {}): IngestedPhoto {
	const bitmap = {} as ImageBitmap;
	return {
		id: 'ulid-1',
		schema: 1,
		createdAt: 1700000000000,
		source: 'upload',
		format: 'jpeg',
		width: 3000,
		height: 2000,
		original: new Blob(['fake-bytes'], { type: 'image/jpeg' }),
		upright: bitmap,
		analysis: bitmap,
		preview: bitmap,
		mirrored: true,
		colorSpace: 'srgb',
		workingScale: 0.16,
		exifOrientation: 6,
		...overrides
	};
}

describe('SPEC-091 record transforms', () => {
	test('photoToRecord keeps the exact file and metadata, drops the bitmaps', () => {
		const photo = fakePhoto();
		const record = photoToRecord(photo);
		expect(record.id).toBe('ulid-1');
		expect(record.mirrored).toBe(true);
		expect(record.exifOrientation).toBe(6);
		expect(record.original).toBe(photo.original);
		expect('upright' in record).toBe(false);
		expect('analysis' in record).toBe(false);
		expect('preview' in record).toBe(false);
	});

	test('recordToPhoto reattaches decoded bitmaps and keeps id and mirror answer', () => {
		const record = photoToRecord(fakePhoto());
		const bitmap = {} as ImageBitmap;
		const restored = recordToPhoto(record, {
			upright: bitmap,
			analysis: bitmap,
			preview: bitmap
		});
		expect(restored.id).toBe('ulid-1');
		expect(restored.mirrored).toBe(true);
		expect(restored.original).toBe(record.original);
		expect(restored.upright).toBe(bitmap);
		expect(restored.width).toBe(3000);
	});

	test('variantToRecord/recordToVariant round-trip name, dials and null thumb', async () => {
		const variant: Variant = {
			id: 'variant-1',
			name: 'Bright',
			dials: { w: 0.5, s: -0.2, g: 0.1 },
			thumb: null
		};
		const record = await variantToRecord(variant, 'p1', 0);
		expect(record.photoId).toBe('p1');
		expect(record.order).toBe(0);
		expect(record.thumb).toBeNull();
		const back = await recordToVariant(record);
		expect(back).toEqual(variant);
	});
});
