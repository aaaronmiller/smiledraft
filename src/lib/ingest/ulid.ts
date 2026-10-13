/**
 * Minimal ULID generator (design.md 3.1: record ids are ULIDs).
 * Crockford base32, 48-bit millisecond timestamp + 80 random bits.
 * No dependency: the shape is small enough to own.
 */

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function encodeTime(time: number, length: number): string {
	let out = '';
	let value = time;
	for (let i = 0; i < length; i++) {
		out = CROCKFORD[value % 32] + out;
		value = Math.floor(value / 32);
	}
	return out;
}

function encodeRandom(length: number): string {
	let out = '';
	const bytes = new Uint8Array(length);
	crypto.getRandomValues(bytes);
	for (let i = 0; i < length; i++) {
		out += CROCKFORD[(bytes[i] ?? 0) % 32];
	}
	return out;
}

export function ulid(time: number = Date.now()): string {
	return encodeTime(time, 10) + encodeRandom(16);
}
