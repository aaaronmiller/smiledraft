/**
 * WP-11 countdown tests. Every test names its SPEC clause.
 * SPEC-005: three-second automatic countdown when all capture conditions
 * are satisfied; cancels when they stop holding.
 */
import { describe, expect, test } from 'vitest';
import { Countdown, COUNTDOWN_SECONDS, type CountdownClock } from '$lib/capture/countdown';

/** Deterministic clock: run(ms) fires every timer due up to that point. */
function fakeClock() {
	let now = 0;
	const timers = new Map<number, { at: number; fn: () => void }>();
	let nextId = 1;
	const clock: CountdownClock = {
		setTimeout(fn, ms) {
			const id = nextId++;
			timers.set(id, { at: now + ms, fn });
			return id;
		},
		clearTimeout(id) {
			timers.delete(id as number);
		}
	};
	return {
		clock,
		run(ms: number): void {
			const end = now + ms;
			for (;;) {
				let dueId: number | null = null;
				let dueAt = Infinity;
				for (const [id, t] of timers) {
					if (t.at <= end && t.at < dueAt) {
						dueId = id;
						dueAt = t.at;
					}
				}
				if (dueId === null) break;
				now = dueAt;
				const t = timers.get(dueId)!;
				timers.delete(dueId);
				t.fn();
			}
			now = end;
		}
	};
}

describe('SPEC-005 auto-capture countdown', () => {
	test('SPEC-005 the countdown is three seconds', () => {
		expect(COUNTDOWN_SECONDS).toBe(3);
	});

	test('SPEC-005 the countdown ticks 3, 2, 1 then fires', () => {
		const fake = fakeClock();
		const clock = fake.clock;
		const ticks: number[] = [];
		let done = 0;
		const cd = new Countdown(clock);
		cd.start(
			(left) => ticks.push(left),
			() => {
				done++;
			}
		);
		expect(cd.running).toBe(true);
		fake.run(1000);
		fake.run(1000);
		fake.run(1000);
		expect(ticks).toEqual([3, 2, 1]);
		expect(done).toBe(1);
		expect(cd.running).toBe(false);
	});

	test('SPEC-005 cancelling stops the capture from firing', () => {
		const fake = fakeClock();
		const clock = fake.clock;
		let done = 0;
		const cd = new Countdown(clock);
		cd.start(
			() => {},
			() => {
				done++;
			}
		);
		fake.run(1500);
		cd.cancel();
		fake.run(5000);
		expect(done).toBe(0);
		expect(cd.running).toBe(false);
	});

	test('SPEC-005 restarting the countdown restarts the ticks', () => {
		const fake = fakeClock();
		const clock = fake.clock;
		const ticks: number[] = [];
		let done = 0;
		const cd = new Countdown(clock);
		cd.start(
			(left) => ticks.push(left),
			() => {
				done++;
			}
		);
		fake.run(2500);
		cd.start(
			(left) => ticks.push(left),
			() => {
				done++;
			}
		);
		fake.run(3000);
		expect(ticks).toEqual([3, 2, 1, 3, 2, 1]);
		expect(done).toBe(1);
	});
});
