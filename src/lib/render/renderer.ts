/**
 * WebGL2 renderer (WP-07, advanced controls WP-12).
 *
 * Three-pass pipeline over the levelled mouth ROI (imaging-pipeline.md
 * sections 9, 10.3/10.4, 11): geometry warp -> colour -> composite.
 * SPEC-030, SPEC-031, SPEC-032, SPEC-033, SPEC-034, SPEC-060, SPEC-061,
 * SPEC-202, SPEC-251.
 *
 * Exactness rules (decision 0053, extended by WP-12):
 * - All dials and all advanced controls neutral: no GL call at all; the
 *   source pixels are returned untouched (pipeline section 11 exactness
 *   rule, SPEC-030).
 * - w == 0 and no advanced colour control active: the colour pass is
 *   skipped; the geometry output feeds the composite directly, so no Lab
 *   round trip touches any pixel.
 * - s == g == 0 and length/width unset: the geometry warp is the identity
 *   (scale 1, identity spacing map) and samples texel centres exactly;
 *   teeth pixels reach the colour pass unblurred.
 * - Every shader short-circuits fragments with zero alpha and zero fill
 *   and zero gum flags to the original texel via texelFetch (SPEC-031:
 *   lips, gums and skin unchanged; outside-mouth diff zero at every dial
 *   extreme). The gum tint is the only control that touches gum-region
 *   pixels, and only where its own flag is set.
 *
 * No image data leaves the device: all textures are local, no network
 * calls (SPEC-220).
 */

import { buildSpacingMap, SPACING_TEXELS } from './maps';
import { whitenessUniforms } from './whiteness';
import { shadeShiftActive } from '$lib/shade/calibration';
import {
	advancedColourActive,
	effectiveScaleL,
	effectiveScaleW,
	isAdvancedNeutral,
	isGumTintNeutral,
	NEUTRAL_ADVANCED,
	type AdvancedSettings
} from '$lib/adjust/advanced';
import { COLOUR_FRAG_SRC, COMPOSITE_FRAG_SRC, GEOM_FRAG_SRC, VERT_SRC } from './shaders';
import type { RenderInputs, RenderOutput, RenderParams, RenderTimings } from './types';

/** Thrown when the device cannot provide a WebGL2 context. */
export class RendererUnsupportedError extends Error {
	constructor() {
		super('render-unsupported');
		this.name = 'RendererUnsupportedError';
	}
}

function compileShader(
	gl: WebGL2RenderingContext,
	type: number,
	src: string,
	label: string
): WebGLShader {
	const sh = gl.createShader(type);
	if (!sh) throw new Error(`could not create ${label} shader`);
	gl.shaderSource(sh, src);
	gl.compileShader(sh);
	if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
		const log = gl.getShaderInfoLog(sh);
		gl.deleteShader(sh);
		throw new Error(`${label} shader failed to compile: ${log}`);
	}
	return sh;
}

function linkProgram(
	gl: WebGL2RenderingContext,
	vs: WebGLShader,
	fs: WebGLShader,
	label: string
): WebGLProgram {
	const prog = gl.createProgram();
	if (!prog) throw new Error(`could not create ${label} program`);
	gl.attachShader(prog, vs);
	gl.attachShader(prog, fs);
	gl.bindAttribLocation(prog, 0, 'a_pos');
	gl.linkProgram(prog);
	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
		const log = gl.getProgramInfoLog(prog);
		gl.deleteProgram(prog);
		throw new Error(`${label} program failed to link: ${log}`);
	}
	return prog;
}

/**
 * The product renderer. One instance owns a canvas; `setInputs` is called
 * once per photo, `render` once per dial frame.
 */
export class Renderer {
	private gl: WebGL2RenderingContext;
	private canvas: HTMLCanvasElement | OffscreenCanvas;
	private inputs: RenderInputs | null = null;
	private w = 0;
	private h = 0;

	private progGeom: WebGLProgram;
	private progColour: WebGLProgram;
	private progComposite: WebGLProgram;

	private texSrc: WebGLTexture;
	private texAlpha: WebGLTexture;
	private texOpen: WebGLTexture;
	private texBase: WebGLTexture;
	private texBite: WebGLTexture[] = [];
	private texGap: WebGLTexture[] = [];
	/** 1x1 zero texture used as the flags input for drawSource(). */
	private texZero: WebGLTexture;
	/** Soft gum-region weights (SPEC-060, pipeline 10.4); uploaded per photo. */
	private texGum: WebGLTexture;

	private fboGeom: WebGLFramebuffer;
	private fboColour: WebGLFramebuffer;
	private geomTex: WebGLTexture;
	private geomFlagsTex: WebGLTexture;
	private colourTex: WebGLTexture;
	private colourFlagsTex: WebGLTexture;

	private gapGCache = Number.NaN;

	constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
		this.canvas = canvas;
		const gl: WebGL2RenderingContext | null = canvas.getContext('webgl2', {
			alpha: false,
			antialias: false,
			depth: false,
			stencil: false,
			preserveDrawingBuffer: false,
			powerPreference: 'high-performance'
		});
		if (!gl) throw new RendererUnsupportedError();
		this.gl = gl;

		const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC, 'vertex');
		this.progGeom = linkProgram(
			gl,
			vs,
			compileShader(gl, gl.FRAGMENT_SHADER, GEOM_FRAG_SRC, 'geometry'),
			'geometry'
		);
		this.progColour = linkProgram(
			gl,
			vs,
			compileShader(gl, gl.FRAGMENT_SHADER, COLOUR_FRAG_SRC, 'colour'),
			'colour'
		);
		this.progComposite = linkProgram(
			gl,
			vs,
			compileShader(gl, gl.FRAGMENT_SHADER, COMPOSITE_FRAG_SRC, 'composite'),
			'composite'
		);

		// Fullscreen triangle.
		const vbo = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		const vao = gl.createVertexArray();
		gl.bindVertexArray(vao);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

		const mkTex = (): WebGLTexture => {
			const t = gl.createTexture();
			if (!t) throw new Error('could not create texture');
			return t;
		};
		this.texSrc = mkTex();
		this.texAlpha = mkTex();
		this.texOpen = mkTex();
		this.texBase = mkTex();
		this.texGum = mkTex();
		this.texZero = mkTex();
		gl.bindTexture(gl.TEXTURE_2D, this.texZero);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.RGBA8,
			1,
			1,
			0,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			new Uint8Array(4)
		);
		this.geomTex = mkTex();
		this.geomFlagsTex = mkTex();
		this.colourTex = mkTex();
		this.colourFlagsTex = mkTex();

		const mkFbo = (t0: WebGLTexture, t1: WebGLTexture): WebGLFramebuffer => {
			// Allocate 1x1 placeholder storage so the framebuffer is
			// complete immediately; setInputs reallocates to real size.
			for (const t of [t0, t1]) {
				gl.bindTexture(gl.TEXTURE_2D, t);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
				gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			}
			const fbo = gl.createFramebuffer();
			if (!fbo) throw new Error('could not create framebuffer');
			gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t0, 0);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, t1, 0);
			gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
			if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
				throw new Error('framebuffer incomplete');
			}
			return fbo;
		};
		this.fboGeom = mkFbo(this.geomTex, this.geomFlagsTex);
		this.fboColour = mkFbo(this.colourTex, this.colourFlagsTex);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	/** Upload one photo's inputs (called once per photo, not per frame). */
	setInputs(inputs: RenderInputs): void {
		const gl = this.gl;
		this.inputs = inputs;
		this.w = inputs.source.width;
		this.h = inputs.source.height;
		this.canvas.width = this.w;
		this.canvas.height = this.h;
		this.gapGCache = Number.NaN;

		const upload = (
			tex: WebGLTexture,
			internal: number,
			format: number,
			type: number,
			w: number,
			h: number,
			data: ArrayBufferView | null,
			filter: number,
			label: string
		): void => {
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			// Drain any pre-existing GL errors so the upload check below is valid.
			while (gl.getError() !== gl.NO_ERROR) {
				/* drain */
			}
			gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
			const err = gl.getError();
			if (err !== gl.NO_ERROR) {
				throw new Error(
					`texture upload failed for ${label}: gl error ${err}, ${w}x${h}, data bytes ${data?.byteLength ?? 0}`
				);
			}
		};

		// Source: RGBA8, bilinear (the warp resamples it).
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		// WP-08 fix: single-byte R8 uploads (mOpen) fail with
		// INVALID_OPERATION when the row pitch is not a multiple of
		// the default unpack alignment of 4 (e.g. 819 px wide).
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		gl.bindTexture(gl.TEXTURE_2D, this.texSrc);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, inputs.source);

		const alphaF32 = new Float32Array(inputs.alpha);
		upload(this.texAlpha, gl.R32F, gl.RED, gl.FLOAT, this.w, this.h, alphaF32, gl.NEAREST, 'alpha');
		// The mask is 0/1 but R8 normalises bytes to [0,1]; scale to 0/255
		// so the shader's > 0.5 binary test behaves.
		const openScaled = new Uint8Array(inputs.mOpen.length);
		for (let i = 0; i < openScaled.length; i++) openScaled[i] = inputs.mOpen[i] ? 255 : 0;
		upload(
			this.texOpen,
			gl.R8,
			gl.RED,
			gl.UNSIGNED_BYTE,
			this.w,
			this.h,
			openScaled,
			gl.NEAREST,
			'mOpen'
		);
		upload(
			this.texBase,
			gl.RGB32F,
			gl.RGB,
			gl.FLOAT,
			this.w,
			this.h,
			inputs.baseLab,
			gl.NEAREST,
			'base'
		);
		upload(
			this.texGum,
			gl.R32F,
			gl.RED,
			gl.FLOAT,
			this.w,
			this.h,
			inputs.gumMask,
			gl.NEAREST,
			'gumMask'
		);

		// Per-arch bite-column and gap-map textures.
		for (const t of this.texBite) gl.deleteTexture(t);
		for (const t of this.texGap) gl.deleteTexture(t);
		this.texBite = [];
		this.texGap = [];
		for (const arch of inputs.arches) {
			const bite = gl.createTexture();
			const gap = gl.createTexture();
			if (!bite || !gap) throw new Error('could not create arch texture');
			upload(bite, gl.R32F, gl.RED, gl.FLOAT, this.w, 1, arch.biteY, gl.NEAREST, 'bite');
			upload(
				gap,
				gl.R32F,
				gl.RED,
				gl.FLOAT,
				SPACING_TEXELS,
				1,
				new Float32Array(SPACING_TEXELS),
				gl.NEAREST,
				'gap'
			);
			this.texBite.push(bite);
			this.texGap.push(gap);
		}

		// Pass targets.
		const target = (tex: WebGLTexture): void => {
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.w, this.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		};
		target(this.geomTex);
		target(this.geomFlagsTex);
		target(this.colourTex);
		target(this.colourFlagsTex);
	}

	/** Rebuild the spacing-map textures when g changes (CPU, 512 texels). */
	private ensureGapMaps(g: number): void {
		if (!this.inputs || g === this.gapGCache) return;
		const gl = this.gl;
		this.gapGCache = g;
		this.inputs.arches.forEach((arch, i) => {
			const gaps = this.inputs?.gapWidths[i] ?? [];
			const { map } = buildSpacingMap(
				arch.divisions,
				gaps,
				this.inputs?.midX ?? 0,
				this.inputs?.mouthW ?? 1,
				g
			);
			const gapTex = this.texGap[i];
			if (!gapTex) throw new Error('gap texture missing');
			gl.bindTexture(gl.TEXTURE_2D, gapTex);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, SPACING_TEXELS, 1, 0, gl.RED, gl.FLOAT, map);
		});
	}

	private loc(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
		return this.gl.getUniformLocation(prog, name);
	}

	private bindTex(unit: number, tex: WebGLTexture): void {
		const gl = this.gl;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, tex);
	}

	private setWarpUniforms(prog: WebGLProgram, params: RenderParams): void {
		const gl = this.gl;
		const inp = this.inputs;
		if (!inp) return;
		const adv: AdvancedSettings = params.advanced ?? NEUTRAL_ADVANCED;
		gl.uniform2f(this.loc(prog, 'u_res'), this.w, this.h);
		gl.uniform1f(this.loc(prog, 'u_midX'), inp.midX);
		gl.uniform1f(this.loc(prog, 'u_mouthW'), inp.mouthW);
		// Pipeline 9.1 (SPEC-060): advanced length/width override the size
		// dial on their axis when set.
		gl.uniform1f(this.loc(prog, 'u_scaleW'), effectiveScaleW(adv.width, params.s));
		gl.uniform1f(this.loc(prog, 'u_scaleL'), effectiveScaleL(adv.length, params.s));
		gl.uniform1f(this.loc(prog, 'u_gapG'), params.g);
		gl.uniform1i(this.loc(prog, 'u_archCount'), inp.arches.length);
		const gum = (i: number): [number, number, number] => {
			const a = inp.arches[i];
			return a ? [a.gum.a, a.gum.b, a.gum.c] : [0, 0, 0];
		};
		const g0 = gum(0);
		const g1 = gum(1);
		gl.uniform3f(this.loc(prog, 'u_archGum0'), g0[0], g0[1], g0[2]);
		gl.uniform3f(this.loc(prog, 'u_archGum1'), g1[0], g1[1], g1[2]);
		gl.uniform1f(this.loc(prog, 'u_archUpper0'), inp.arches[0]?.isUpper ? 1 : 0);
		gl.uniform1f(this.loc(prog, 'u_archUpper1'), inp.arches[1]?.isUpper ? 1 : 0);
		gl.uniform1i(this.loc(prog, 'u_archBite0'), 10);
		gl.uniform1i(this.loc(prog, 'u_archBite1'), 11);
		gl.uniform1i(this.loc(prog, 'u_gapMap0'), 12);
		gl.uniform1i(this.loc(prog, 'u_gapMap1'), 13);
		// Recompute uMin/du exactly as buildSpacingMap does.
		const uMin = -inp.mouthW * 0.75;
		const du = (inp.mouthW * 1.5) / (SPACING_TEXELS - 1);
		gl.uniform1f(this.loc(prog, 'u_gapUMin'), uMin);
		gl.uniform1f(this.loc(prog, 'u_gapDu'), du);
		this.bindTex(10, this.texBite[0]!);
		this.bindTex(11, this.texBite[1] ?? this.texBite[0]!);
		this.bindTex(12, this.texGap[0]!);
		this.bindTex(13, this.texGap[1] ?? this.texGap[0]!);
	}

	/** Draw the fullscreen triangle with the given program bound. */
	private draw(): void {
		const gl = this.gl;
		gl.viewport(0, 0, this.w, this.h);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	/**
	 * Render one dial frame. SPEC-034: called continuously while a dial
	 * moves; SPEC-202: must sustain 60 fps on a mid-range laptop.
	 */
	render(params: RenderParams): RenderOutput {
		const gl = this.gl;
		const inp = this.inputs;
		if (!inp) throw new Error('renderer has no inputs');
		const w = Math.max(-1, Math.min(1, params.w));
		const s = Math.max(-1, Math.min(1, params.s));
		const g = Math.max(-1, Math.min(1, params.g));
		const adv: AdvancedSettings = params.advanced ?? NEUTRAL_ADVANCED;

		// SPEC-030: neutral short-circuit — no GL, source pixels untouched.
		// Every advanced control must be neutral too (SPEC-060), and no
		// shade target may be active (WP-13, SPEC-071).
		if (
			w === 0 &&
			s === 0 &&
			g === 0 &&
			isAdvancedNeutral(adv) &&
			!shadeShiftActive(params.shade)
		) {
			const copy = new ImageData(
				new Uint8ClampedArray(inp.source.data),
				inp.source.width,
				inp.source.height
			);
			return { image: copy, timings: { geomMs: 0, colourMs: 0, compositeMs: 0, totalMs: 0 } };
		}

		this.ensureGapMaps(g);
		const timings: RenderTimings = { geomMs: 0, colourMs: 0, compositeMs: 0, totalMs: 0 };
		const gumOn = !isGumTintNeutral(adv.gumTint);

		// Pass 1: geometry warp -> fboGeom (colour + flags).
		let t0 = performance.now();
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboGeom);
		gl.useProgram(this.progGeom);
		this.setWarpUniforms(this.progGeom, { w, s, g, advanced: adv });
		gl.uniform1i(this.loc(this.progGeom, 'u_src'), 0);
		gl.uniform1i(this.loc(this.progGeom, 'u_alpha'), 1);
		gl.uniform1i(this.loc(this.progGeom, 'u_open'), 2);
		this.bindTex(0, this.texSrc);
		this.bindTex(1, this.texAlpha);
		this.bindTex(2, this.texOpen);
		gl.uniform1i(this.loc(this.progGeom, 'u_gumMask'), 4);
		this.bindTex(4, this.texGum);
		gl.uniform1f(this.loc(this.progGeom, 'u_gumActive'), gumOn ? 1 : 0);
		gl.uniform3f(this.loc(this.progGeom, 'u_gumLab'), inp.gumLab.L, inp.gumLab.a, inp.gumLab.b);
		gl.uniform3f(
			this.loc(this.progGeom, 'u_cavityLab'),
			inp.cavityLab.L,
			inp.cavityLab.a,
			inp.cavityLab.b
		);
		const archH = (i: number): number => {
			const a = inp.arches[i];
			if (!a) return 1;
			const x = Math.max(0, Math.min(this.w - 1, Math.round(inp.midX)));
			const gy = a.gum.a * x * x + a.gum.b * x + a.gum.c;
			return Math.max(1, Math.abs(a.biteY[x]! - gy));
		};
		gl.uniform1f(this.loc(this.progGeom, 'u_archH0'), archH(0));
		gl.uniform1f(this.loc(this.progGeom, 'u_archH1'), archH(1));
		this.draw();
		gl.finish();
		timings.geomMs = performance.now() - t0;

		// Pass 2: colour -> fboColour. Runs when whiteness, any advanced
		// colour/gum control, or a shade target is active; skipped otherwise
		// so no Lab round trip touches any pixel (SPEC-030/031 exactness).
		let colourTex = this.geomTex;
		let colourFlagsTex = this.geomFlagsTex;
		if (w !== 0 || advancedColourActive(adv) || gumOn || shadeShiftActive(params.shade)) {
			t0 = performance.now();
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboColour);
			gl.useProgram(this.progColour);
			this.setWarpUniforms(this.progColour, { w, s, g, advanced: adv });
			gl.uniform1i(this.loc(this.progColour, 'u_geom'), 0);
			gl.uniform1i(this.loc(this.progColour, 'u_flags'), 1);
			gl.uniform1i(this.loc(this.progColour, 'u_src'), 2);
			gl.uniform1i(this.loc(this.progColour, 'u_base'), 3);
			this.bindTex(0, this.geomTex);
			this.bindTex(1, this.geomFlagsTex);
			this.bindTex(2, this.texSrc);
			this.bindTex(3, this.texBase);
			const stats = {
				lMean: inp.baseLMean,
				aMean: inp.baseAMean,
				bMean: inp.baseBMean,
				lMax: inp.baseLMax
			};
			const u = whitenessUniforms(w, stats.lMean, stats.bMean, stats.aMean);
			// WP-13 (SPEC-071): fold the shade-target shift into the same
			// uniforms the whiteness dial uses — no shader change needed.
			if (params.shade) {
				u.dL += params.shade.dL;
				u.da += params.shade.da;
				u.db += params.shade.db;
			}
			gl.uniform1f(this.loc(this.progColour, 'u_dL'), u.dL);
			gl.uniform1f(this.loc(this.progColour, 'u_db'), u.db);
			gl.uniform1f(this.loc(this.progColour, 'u_da'), u.da);
			gl.uniform1f(this.loc(this.progColour, 'u_detailGain'), u.detailGain);
			gl.uniform1f(this.loc(this.progColour, 'u_lmax'), stats.lMax);
			// Advanced colour uniforms (10.4, SPEC-060).
			gl.uniform1f(this.loc(this.progColour, 'u_hueDeg'), adv.hueDeg);
			gl.uniform1f(this.loc(this.progColour, 'u_sat'), adv.saturation);
			gl.uniform1f(this.loc(this.progColour, 'u_bright'), adv.brightness);
			gl.uniform1f(this.loc(this.progColour, 'u_contrast'), adv.contrast);
			gl.uniform1f(this.loc(this.progColour, 'u_tra'), adv.translucency);
			gl.uniform1f(this.loc(this.progColour, 'u_warmth'), adv.warmth);
			gl.uniform1f(this.loc(this.progColour, 'u_gloss'), adv.gloss);
			gl.uniform1f(this.loc(this.progColour, 'u_glossT'), inp.glossThreshold);
			gl.uniform1f(this.loc(this.progColour, 'u_gumHue'), adv.gumTint.hueDeg);
			gl.uniform1f(this.loc(this.progColour, 'u_gumSat'), adv.gumTint.saturation);
			gl.uniform1f(this.loc(this.progColour, 'u_gumLight'), adv.gumTint.lightness);
			this.draw();
			gl.finish();
			timings.colourMs = performance.now() - t0;
			colourTex = this.colourTex;
			colourFlagsTex = this.colourFlagsTex;
		}

		// Pass 3: composite -> canvas.
		t0 = performance.now();
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.useProgram(this.progComposite);
		gl.uniform2f(this.loc(this.progComposite, 'u_res'), this.w, this.h);
		gl.uniform1i(this.loc(this.progComposite, 'u_colour'), 0);
		gl.uniform1i(this.loc(this.progComposite, 'u_flags'), 1);
		gl.uniform1i(this.loc(this.progComposite, 'u_src'), 2);
		this.bindTex(0, colourTex);
		this.bindTex(1, colourFlagsTex);
		this.bindTex(2, this.texSrc);
		gl.uniform1f(this.loc(this.progComposite, 'u_noiseSigma'), inp.noiseSigma);
		gl.uniform1f(this.loc(this.progComposite, 'u_seed'), 12345);
		gl.uniform1f(this.loc(this.progComposite, 'u_flipColour'), 1);
		this.draw();
		gl.finish();
		timings.compositeMs = performance.now() - t0;
		timings.totalMs = timings.geomMs + timings.colourMs + timings.compositeMs;

		// Read back into an ImageData (row order corrected).
		return { image: this.readCanvasPixels(), timings };
	}

	/** Draw the unedited source to the canvas (compare-hold, SPEC-040). */
	drawSource(): void {
		const gl = this.gl;
		if (!this.inputs) return;
		// Composite with zero flags takes the exact path: every fragment
		// returns the original texel, so the canvas shows the source photo
		// bit for bit.
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.useProgram(this.progComposite);
		gl.uniform2f(this.loc(this.progComposite, 'u_res'), this.w, this.h);
		gl.uniform1i(this.loc(this.progComposite, 'u_colour'), 0);
		gl.uniform1i(this.loc(this.progComposite, 'u_flags'), 1);
		gl.uniform1i(this.loc(this.progComposite, 'u_src'), 2);
		this.bindTex(0, this.texSrc);
		this.bindTex(1, this.texZero);
		this.bindTex(2, this.texSrc);
		gl.uniform1f(this.loc(this.progComposite, 'u_noiseSigma'), 0);
		gl.uniform1f(this.loc(this.progComposite, 'u_seed'), 0);
		gl.uniform1f(this.loc(this.progComposite, 'u_flipColour'), 0);
		this.draw();
	}

	/**
	 * Read the canvas's current content as ImageData (row order corrected).
	 * Must be called synchronously after the draw it inspects (the context
	 * is created without preserveDrawingBuffer).
	 */
	readCanvasPixels(): ImageData {
		const gl = this.gl;
		const rb = new Uint8Array(this.w * this.h * 4);
		gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, rb);
		const out = new ImageData(this.w, this.h);
		const rowBytes = this.w * 4;
		for (let y = 0; y < this.h; y++) {
			out.data.set(rb.subarray(y * rowBytes, (y + 1) * rowBytes), (this.h - 1 - y) * rowBytes);
		}
		return out;
	}

	dispose(): void {
		const gl = this.gl;
		for (const t of [
			this.texSrc,
			this.texAlpha,
			this.texOpen,
			this.texBase,
			this.texGum,
			this.texZero,
			...this.texBite,
			...this.texGap,
			this.geomTex,
			this.geomFlagsTex,
			this.colourTex,
			this.colourFlagsTex
		]) {
			gl.deleteTexture(t);
		}
		gl.deleteFramebuffer(this.fboGeom);
		gl.deleteFramebuffer(this.fboColour);
		gl.deleteProgram(this.progGeom);
		gl.deleteProgram(this.progColour);
		gl.deleteProgram(this.progComposite);
	}
}
