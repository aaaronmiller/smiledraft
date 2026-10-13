/**
 * Three-second auto-capture countdown (WP-11, SPEC-005).
 *
 * Starts only when the caller says every capture condition holds, ticks
 * once per second for the overlay, and fires onDone at zero. Any new
 * guidance evaluation that is not ready must cancel it (the view owns
 * that wiring). The clock is injectable so the start/cancel/fire rules
 * are unit-testable without timers.
 */

export interface CountdownClock {
	setTimeout(fn: () => void, ms: number): unknown;
	clearTimeout(id: unknown): void;
}

const realClock: CountdownClock = {
	setTimeout: (fn, ms) => setTimeout(fn, ms),
	clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>)
};

/** Seconds per SPEC-005. */
export const COUNTDOWN_SECONDS = 3;

export class Countdown {
	private timer: unknown = null;
	private remaining = 0;
	private onTick: ((remaining: number) => void) | null = null;
	private onDone: (() => void) | null = null;

	constructor(private readonly clock: CountdownClock = realClock) {}

	get running(): boolean {
		return this.timer !== null;
	}

	get secondsLeft(): number {
		return this.remaining;
	}

	/**
	 * Begin the countdown. Calls onTick immediately with the full count,
	 * then each second, then onDone. Restarting while running restarts.
	 */
	start(onTick: (remaining: number) => void, onDone: () => void): void {
		this.cancel();
		this.onTick = onTick;
		this.onDone = onDone;
		this.remaining = COUNTDOWN_SECONDS;
		onTick(this.remaining);
		this.schedule();
	}

	/** Stop the countdown; onDone never fires after a cancel. */
	cancel(): void {
		if (this.timer !== null) {
			this.clock.clearTimeout(this.timer);
			this.timer = null;
		}
		this.remaining = 0;
		this.onTick = null;
		this.onDone = null;
	}

	private schedule(): void {
		this.timer = this.clock.setTimeout(() => {
			this.timer = null;
			this.remaining -= 1;
			if (this.remaining <= 0) {
				const done = this.onDone;
				this.cancel();
				done?.();
			} else {
				this.onTick?.(this.remaining);
				this.schedule();
			}
		}, 1000);
	}
}
