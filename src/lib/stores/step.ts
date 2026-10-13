/**
 * Current stepper position (design.md 6.1): photo | adjust | save.
 * Owned by the app state machine; WP-01 pins it to the start screen.
 */
import { writable } from 'svelte/store';

export type Step = 'photo' | 'adjust' | 'save';

export const step = writable<Step>('photo');
