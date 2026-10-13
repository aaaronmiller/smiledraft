/**
 * WP-10 ExportScreen component tests. Every test names the SPEC clause it
 * covers: SPEC-101 the one-time dismissible visual-aid statement, SPEC-050
 * to SPEC-054 the export actions and options the screen offers.
 */
// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { afterEach, expect, test } from 'vitest';
import ExportScreen from '../../src/lib/components/ExportScreen.svelte';
import { exportScreen } from '../../src/lib/copy/strings';

afterEach(() => {
	cleanup();
	localStorage.clear();
});

test('SPEC-101 the visual-aid note shows once and dismisses', async () => {
	render(ExportScreen);
	const note = screen.getByTestId('visual-aid-note');
	expect(note.textContent).toContain(exportScreen.visualAidBody);
	await fireEvent.click(screen.getByRole('button', { name: exportScreen.visualAidDismiss }));
	expect(screen.queryByTestId('visual-aid-note')).toBeNull();
	expect(localStorage.getItem('smiledraft.visualAidSeen.v1')).toBe('1');
});

test('SPEC-101 a dismissed note stays dismissed on revisit', () => {
	localStorage.setItem('smiledraft.visualAidSeen.v1', '1');
	render(ExportScreen);
	expect(screen.queryByTestId('visual-aid-note')).toBeNull();
});

test('SPEC-050/051/052/053 the export actions are offered', () => {
	render(ExportScreen);
	expect(screen.getByRole('heading', { name: exportScreen.heading })).toBeTruthy();
	for (const name of [
		exportScreen.savePhoto,
		exportScreen.sharePhoto,
		exportScreen.saveCard,
		exportScreen.shareCard,
		exportScreen.saveCardPdf
	]) {
		expect(screen.getByRole('button', { name })).toBeTruthy();
	}
});

test('SPEC-050 the photo format choice is offered', () => {
	render(ExportScreen);
	expect(
		(screen.getByRole('radio', { name: exportScreen.formatJpeg }) as HTMLInputElement).checked
	).toBe(true);
	expect(screen.getByRole('radio', { name: exportScreen.formatPng })).toBeTruthy();
});

test('SPEC-054 the mouth-only card choice is offered', async () => {
	render(ExportScreen);
	const mouthOnly = screen.getByRole('radio', { name: exportScreen.cardMouthOnly });
	expect(mouthOnly).toBeTruthy();
	expect(screen.getByText(exportScreen.cardMouthOnlyDetail)).toBeTruthy();
	await fireEvent.click(mouthOnly);
	expect((mouthOnly as HTMLInputElement).checked).toBe(true);
});

test('SPEC-052 the printable page size choice is offered', () => {
	render(ExportScreen);
	const select = screen.getByLabelText(exportScreen.pageSizeLabel) as HTMLSelectElement;
	expect(select.value).toBe('letter');
	expect(select.querySelectorAll('option')).toHaveLength(2);
});

test('SPEC-210 the export state exits stay visible', () => {
	render(ExportScreen);
	expect(screen.getByRole('button', { name: exportScreen.keepAdjusting })).toBeTruthy();
	expect(screen.getByRole('button', { name: exportScreen.startOver })).toBeTruthy();
});
