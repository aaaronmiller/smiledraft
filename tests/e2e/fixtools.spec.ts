/**
 * Fix tools end-to-end tests (WP-08).
 *
 * SPEC-020: three taps fix a deliberately broken outline and the render
 * updates. SPEC-021: brush strokes paint/erase; zoom reaches 400%+.
 * SPEC-022: twenty mixed edits fully undo and redo. SPEC-023: division
 * drag/add/remove change the spacing render. SPEC-017: manual marking
 * from one tap reaches the review state.
 *
 * Runs against the /dev/fixtools harness (analytic scene, no photos, no
 * models) on this worktree's dev server (port 5179).
 */

import { test, expect } from '@playwright/test';

declare global {
	interface Window {
		__fixtools: {
			ready: boolean;
			defects: Array<{ x: number; y: number; mode: 'add' | 'remove' }>;
			outlineIoU(): number;
			whitenessFootprint(): number;
			spacingFootprint(): number;
			renderSignature(params: { w: number; s: number; g: number }): string;
			maskHash(): string;
			applyTap(x: number, y: number, mode: 'add' | 'remove'): void;
			stroke(pts: Array<{ x: number; y: number }>, value: 0 | 1): void;
			undo(): void;
			redo(): void;
			setDivisions(d: { upper: number[]; lower: number[] }): void;
			divisions(): { upper: number[]; lower: number[] } | null;
			appState(): string;
		};
		__manualmark: {
			ready: boolean;
			toothTarget(): { x: number; y: number } | null;
			tapsText(): string | undefined;
			continueEnabled(): boolean | null;
			segmentCoverage(): number;
			manualVision(): boolean;
			appState(): string;
		};
	}
}

const SCENE_W = 640;
const SCENE_H = 480;

/** Map scene coords to page coords on the fix canvas (mirrors fitView). */
async function sceneToPage(
	page: import('@playwright/test').Page,
	x: number,
	y: number
): Promise<{ x: number; y: number }> {
	const box = await page.locator('[data-testid="fix-canvas"]').boundingBox();
	if (!box) throw new Error('fix canvas not found');
	const scale = Math.min(box.width / SCENE_W, box.height / SCENE_H);
	const tx = (box.width - SCENE_W * scale) / 2;
	const ty = (box.height - SCENE_H * scale) / 2;
	return { x: box.x + tx + x * scale, y: box.y + ty + y * scale };
}

async function gotoHarness(page: import('@playwright/test').Page, mode?: string): Promise<void> {
	await page.goto(mode ? `/dev/fixtools?mode=${mode}` : '/dev/fixtools');
	await page.waitForFunction(() => window.__fixtools?.ready === true, null, { timeout: 30000 });
}

test('SPEC-020 three taps fix the broken outline and the render updates', async ({ page }) => {
	await gotoHarness(page);
	const defects = await page.evaluate(() => window.__fixtools.defects);
	const iouBefore = await page.evaluate(() => window.__fixtools.outlineIoU());
	expect(iouBefore).toBeLessThan(0.92);
	const footprintBefore = await page.evaluate(() => window.__fixtools.whitenessFootprint());

	for (const d of defects) {
		if (d.mode === 'remove') {
			await page.getByRole('button', { name: 'Remove', exact: true }).click();
		} else {
			await page.getByRole('button', { name: 'Add', exact: true }).click();
		}
		const target = await sceneToPage(page, d.x, d.y);
		await page.mouse.click(target.x, target.y);
		// Let the matte + renderer preview settle before the next tap.
		await page.waitForTimeout(3000);
	}

	const iouAfter = await page.evaluate(() => window.__fixtools.outlineIoU());
	expect(iouAfter).toBeGreaterThan(0.93);
	expect(iouAfter - iouBefore).toBeGreaterThan(0.05);

	// The render updates: the whitened-teeth footprint changes.
	const footprintAfter = await page.evaluate(() => window.__fixtools.whitenessFootprint());
	expect(Math.abs(footprintAfter - footprintBefore)).toBeGreaterThan(500);
});

test('SPEC-021 brush stroke paints and erases through the UI', async ({ page }) => {
	await gotoHarness(page);
	const before = await page.evaluate(() => window.__fixtools.maskHash());
	await page.getByRole('button', { name: 'Brush', exact: true }).click();
	const a = await sceneToPage(page, 200, 312);
	const b = await sceneToPage(page, 240, 318);
	await page.mouse.move(a.x, a.y);
	await page.mouse.down();
	await page.mouse.move(b.x, b.y, { steps: 12 });
	await page.mouse.up();
	await page.waitForTimeout(3000);
	const painted = await page.evaluate(() => window.__fixtools.maskHash());
	expect(painted).not.toBe(before);

	// Erase it back with the erase brush.
	await page.getByRole('button', { name: 'Erase', exact: true }).click();
	await page.mouse.move(a.x, a.y);
	await page.mouse.down();
	await page.mouse.move(b.x, b.y, { steps: 12 });
	await page.mouse.up();
	await page.waitForTimeout(3000);
	const erased = await page.evaluate(() => window.__fixtools.maskHash());
	expect(erased).not.toBe(painted);

	// Undo the erase, redo it.
	await page.getByRole('button', { name: 'Undo' }).click();
	expect(await page.evaluate(() => window.__fixtools.maskHash())).toBe(painted);
	await page.getByRole('button', { name: 'Redo' }).click();
	expect(await page.evaluate(() => window.__fixtools.maskHash())).toBe(erased);
});

test('SPEC-021 zoom reaches 400 percent', async ({ page }) => {
	await gotoHarness(page);
	for (let i = 0; i < 8; i++) {
		await page.getByRole('button', { name: 'Zoom in' }).click();
	}
	const text = await page.getByTestId('zoom-level').textContent();
	expect(parseInt(text ?? '0', 10)).toBeGreaterThanOrEqual(400);
	// Pan at high zoom keeps the view valid (no exception, zoom kept).
	await page.getByRole('button', { name: 'Move', exact: true }).click();
	const box = await page.locator('[data-testid="fix-canvas"]').boundingBox();
	if (!box) throw new Error('fix canvas not found');
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	await page.mouse.down();
	await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 - 40, { steps: 8 });
	await page.mouse.up();
	const textAfter = await page.getByTestId('zoom-level').textContent();
	expect(parseInt(textAfter ?? '0', 10)).toBeGreaterThanOrEqual(400);
});

test('SPEC-022 twenty mixed edits fully undo and redo', async ({ page }) => {
	await gotoHarness(page);
	const original = await page.evaluate(() => window.__fixtools.maskHash());
	await page.evaluate(() => {
		const f = window.__fixtools;
		f.applyTap(190, 315, 'add'); // 1
		f.applyTap(372, 300, 'add'); // 2
		f.applyTap(250, 260, 'remove'); // 3
		f.stroke(
			[
				{ x: 200, y: 310 },
				{ x: 230, y: 320 }
			],
			1
		); // 4
		f.stroke(
			[
				{ x: 300, y: 300 },
				{ x: 330, y: 310 }
			],
			0
		); // 5
		f.setDivisions({ upper: [200, 260, 320, 380], lower: [] }); // 6
		f.applyTap(210, 320, 'add'); // 7
		f.applyTap(350, 305, 'remove'); // 8
		f.stroke(
			[
				{ x: 400, y: 300 },
				{ x: 420, y: 310 }
			],
			1
		); // 9
		f.setDivisions({ upper: [205, 265, 325, 385], lower: [] }); // 10
		f.applyTap(230, 312, 'add'); // 11
		f.applyTap(320, 300, 'remove'); // 12
		f.stroke(
			[
				{ x: 180, y: 300 },
				{ x: 200, y: 330 }
			],
			0
		); // 13
		f.applyTap(260, 318, 'add'); // 14
		f.setDivisions({ upper: [198, 258, 318, 378], lower: [] }); // 15
		f.applyTap(390, 302, 'remove'); // 16
		f.stroke(
			[
				{ x: 250, y: 290 },
				{ x: 280, y: 300 }
			],
			1
		); // 17
		f.applyTap(300, 322, 'add'); // 18
		f.applyTap(340, 296, 'remove'); // 19
		f.setDivisions({ upper: [202, 262, 322, 382], lower: [] }); // 20
	});
	const edited = await page.evaluate(() => window.__fixtools.maskHash());
	expect(edited).not.toBe(original);

	for (let i = 0; i < 20; i++) await page.evaluate(() => window.__fixtools.undo());
	expect(await page.evaluate(() => window.__fixtools.maskHash())).toBe(original);

	for (let i = 0; i < 20; i++) await page.evaluate(() => window.__fixtools.redo());
	expect(await page.evaluate(() => window.__fixtools.maskHash())).toBe(edited);
});

test('SPEC-022 restore returns the automatic outline', async ({ page }) => {
	await gotoHarness(page);
	const original = await page.evaluate(() => window.__fixtools.maskHash());
	await page.evaluate(() => window.__fixtools.applyTap(190, 315, 'add'));
	expect(await page.evaluate(() => window.__fixtools.maskHash())).not.toBe(original);
	await page.getByTestId('restore-automatic').click();
	await page.waitForTimeout(2000);
	expect(await page.evaluate(() => window.__fixtools.maskHash())).toBe(original);
});

test('SPEC-023 dragging a division changes the spacing render', async ({ page }) => {
	await gotoHarness(page);
	await page.getByTestId('edge-mode-toggle').click();
	const sigBefore = await page.evaluate(() =>
		window.__fixtools.renderSignature({ w: 0, s: 0, g: 1 })
	);

	const divs = await page.evaluate(() => window.__fixtools.divisions());
	if (!divs || divs.upper.length < 3) throw new Error('no divisions to drag');
	const u = divs.upper[2] as number;
	// Identity ROI->analysis mapping in the harness; analysis == preview px.
	const handle = await sceneToPage(page, u, 300);
	await page.mouse.move(handle.x, handle.y);
	await page.mouse.down();
	await page.mouse.move(handle.x + 40, handle.y, { steps: 10 });
	await page.mouse.up();
	await page.waitForTimeout(3000);

	const moved = await page.evaluate(() => window.__fixtools.divisions());
	expect(Math.abs((moved?.upper[2] as number) - u)).toBeGreaterThan(5);
	// The spacing render itself changes for the neighbouring teeth.
	const sigAfter = await page.evaluate(() =>
		window.__fixtools.renderSignature({ w: 0, s: 0, g: 1 })
	);
	expect(sigAfter).not.toBe(sigBefore);
});

test('SPEC-023 divisions can be added and removed', async ({ page }) => {
	await gotoHarness(page);
	await page.getByTestId('edge-mode-toggle').click();
	const before = await page.evaluate(() => window.__fixtools.divisions());
	const countBefore = before?.upper.length ?? 0;

	// Tap between two divisions to add one.
	const u0 = before?.upper[1] as number;
	const u1 = before?.upper[2] as number;
	const target = await sceneToPage(page, (u0 + u1) / 2, 300);
	await page.mouse.click(target.x, target.y);
	await page.waitForTimeout(1000);
	const added = await page.evaluate(() => window.__fixtools.divisions());
	expect(added?.upper.length ?? 0).toBe(countBefore + 1);

	// Double-click a division to remove it.
	const u = added?.upper[2] as number;
	const handle = await sceneToPage(page, u, 300);
	await page.mouse.dblclick(handle.x, handle.y);
	await page.waitForTimeout(1000);
	const removed = await page.evaluate(() => window.__fixtools.divisions());
	expect(removed?.upper.length ?? 0).toBe(countBefore);
});

test('SPEC-017 manual marking from one tap reaches the review state', async ({ page }) => {
	await page.goto('/dev/fixtools?mode=manual');
	await page.getByTestId('mark-my-teeth').click();
	await page.waitForFunction(() => window.__manualmark?.ready === true, null, {
		timeout: 30000
	});
	const target = await page.evaluate(() => window.__manualmark.toothTarget());
	if (!target) throw new Error('no tooth target');
	await page.mouse.click(target.x, target.y);
	await expect(page.getByTestId('manual-mark-taps')).toContainText('1');
	expect(await page.evaluate(() => window.__manualmark.continueEnabled())).toBe(true);
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.waitForFunction(() => window.__manualmark.appState() === 'review', null, {
		timeout: 15000
	});
	expect(await page.evaluate(() => window.__manualmark.manualVision())).toBe(true);
	expect(await page.evaluate(() => window.__manualmark.segmentCoverage())).toBeGreaterThan(1000);
});
