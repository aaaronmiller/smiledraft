/**
 * Renderer shaders (WP-07).
 *
 * Three WebGL2 passes implementing imaging-pipeline.md sections 9, 10.3
 * and 11 over the levelled mouth ROI:
 *
 *  1. geometry — inverse warp for size and spacing (section 9), per arch in
 *     (u, v) space, lips occlude via M_open (9.4). Outputs warped colour +
 *     alpha, and a flags target (fill / warped-reveal flags).
 *  2. colour — whiteness in CIELAB (10.3) using WP-03's generated
 *     color.glsl (CPU/GPU parity proven by WP-03). Runs only when w != 0.
 *  3. composite — out = mix(original, adjusted, alpha) (11), light-wrap on
 *     the soft edge, grain on synthesised pixels (9.5), per-pixel
 *     short-circuit to the original texel when alpha and fill flags are
 *     zero (SPEC-030/031 exactness).
 *
 * Coordinate rule (see renderer.ts): every shader works in image pixel
 * coordinates, y down, matching ImageData row order. Uploaded textures are
 * addressed directly; pass-produced (FBO) textures are addressed with the
 * y-flipped fboUV helper.
 *
 * Sampler note: sampler arrays are deliberately avoided — strict drivers
 * (ANGLE/D3D) reject dynamically indexed sampler arrays, so the two arches
 * are unrolled into explicit uniform samplers.
 */

import colorGlsl from '$lib/shade/color.glsl?raw';
import { GAP_SENTINEL, SPACING_TEXELS } from './maps';

/** color.glsl carries its own precision statement; strip it for inclusion. */
const COLOR_GLSL = colorGlsl.replace(/^precision\s+highp\s+float;\s*$/m, '');

export const VERT_SRC = `#version 300 es
layout(location = 0) in vec2 a_pos;
void main() {
	gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/**
 * Shared chunk: image-pixel coordinates, gap-map inversion, per-arch warp.
 * Expects these uniforms to exist: u_res, u_midX, u_mouthW, u_scaleW,
 * u_scaleL, u_gapG, u_archCount, u_archGum0/1 (vec3), u_archUpper0/1
 * (float), u_archBite0/1 + u_gapMap0/1 (sampler2D), u_gapUMin, u_gapDu.
 */
const WARP_CHUNK = `
vec2 imgPx(vec2 res) {
	return vec2(gl_FragCoord.x - 0.5, res.y - gl_FragCoord.y - 0.5);
}

// Address a pass-produced (FBO) texture in image pixel coords.
ivec2 fboUV(vec2 res, vec2 ipx) {
	return ivec2(int(ipx.x), int(res.y - 1.0 - ipx.y));
}

// Inverse spacing map: warped u -> neutral u, or GAP_SENTINEL inside an
// inserted gap. 9-iteration binary search over the monotone 512-texel map
// (CPU mirror: invertSpacingMap in maps.ts).
float invertGap(sampler2D gapMap, float uMin, float du, float g, float uWarped) {
	float v0 = texelFetch(gapMap, ivec2(0, 0), 0).r;
	float vN = texelFetch(gapMap, ivec2(${SPACING_TEXELS - 1}, 0), 0).r;
	if (uWarped <= v0) return uMin;
	if (uWarped >= vN) return uMin + float(${SPACING_TEXELS - 1}) * du;
	float lo = 0.0;
	float hi = float(${SPACING_TEXELS - 1});
	for (int k = 0; k < 9; k++) {
		float mid = floor((lo + hi) * 0.5);
		float vm = texelFetch(gapMap, ivec2(int(mid), 0), 0).r;
		if (vm <= uWarped) lo = mid; else hi = mid;
	}
	float vlo = texelFetch(gapMap, ivec2(int(lo), 0), 0).r;
	float vhi = texelFetch(gapMap, ivec2(int(hi), 0), 0).r;
	if (g > 0.0 && (vhi - vlo) > du * 1.5) return float(${GAP_SENTINEL});
	float t = (vhi > vlo) ? (uWarped - vlo) / (vhi - vlo) : 0.0;
	return uMin + (lo + t) * du;
}

// Bilinear sample of an uploaded RGBA8 texture at image pixel coords.
vec3 sampleBilinear(sampler2D tex, vec2 res, vec2 p) {
	vec2 uv = (p + 0.5) / res;
	return texture(tex, uv).rgb;
}

// Bilinear sample of an uploaded R32F texture (manual: 32F is not
// filterable in core WebGL2, so texture() cannot be used).
float sampleBilinearF(sampler2D tex, vec2 res, vec2 p) {
	vec2 c = clamp(p, vec2(0.0), res - vec2(1.0));
	vec2 i0 = floor(c);
	vec2 f = c - i0;
	ivec2 i = ivec2(i0);
	int x1 = min(i.x + 1, int(res.x) - 1);
	int y1 = min(i.y + 1, int(res.y) - 1);
	float v00 = texelFetch(tex, i, 0).r;
	float v10 = texelFetch(tex, ivec2(x1, i.y), 0).r;
	float v01 = texelFetch(tex, ivec2(i.x, y1), 0).r;
	float v11 = texelFetch(tex, ivec2(x1, y1), 0).r;
	return mix(mix(v00, v10, f.x), mix(v01, v11, f.x), f.y);
}

// 3-channel variant for the RGBA32F base-layer texture.
vec3 sampleBilinearF3(sampler2D tex, vec2 res, vec2 p) {
	vec2 c = clamp(p, vec2(0.0), res - vec2(1.0));
	vec2 i0 = floor(c);
	vec2 f = c - i0;
	ivec2 i = ivec2(i0);
	int x1 = min(i.x + 1, int(res.x) - 1);
	int y1 = min(i.y + 1, int(res.y) - 1);
	vec3 v00 = texelFetch(tex, i, 0).rgb;
	vec3 v10 = texelFetch(tex, ivec2(x1, i.y), 0).rgb;
	vec3 v01 = texelFetch(tex, ivec2(i.x, y1), 0).rgb;
	vec3 v11 = texelFetch(tex, ivec2(x1, y1), 0).rgb;
	return mix(mix(v00, v10, f.x), mix(v01, v11, f.x), f.y);
}

// One arch's inverse warp. Returns true when px is inside this arch's
// influence region; srcP is the source sample position, or
// (GAP_SENTINEL, vFrac) when px falls inside an inserted gap.
bool archWarp(
	vec2 res, vec2 px, float midX, float mouthW, float scaleW, float scaleL,
	float gapG, vec3 gum, float up, sampler2D biteTex, sampler2D gapMap,
	float gapUMin, float gapDu,
	out vec2 srcP, out vec2 gumBite
) {
	float uOut = px.x - midX;
	float pad = abs(scaleW - 1.0) * mouthW * 0.5 + 4.0;
	float gy = gum.x * px.x * px.x + gum.y * px.x + gum.z;
	float by = texelFetch(biteTex, ivec2(int(clamp(px.x, 0.0, res.x - 1.0)), 0), 0).r;
	float yA = mix(by - pad, gy - pad * 0.3, up);
	float yB = mix(gy + pad * 0.3, by + pad, up);
	if (px.y < yA || px.y > yB) return false;
	float vOut = mix(gy - px.y, px.y - gy, up);
	float u1 = uOut / scaleW;
	float v1 = vOut / scaleL;
	float uSrc = invertGap(gapMap, gapUMin, gapDu, gapG, u1);
	bool inGap = uSrc > 1e29;
	float xSrc = midX + (inGap ? u1 : uSrc);
	float ySrc = mix(gy - v1, gy + v1, up);
	srcP = inGap ? vec2(float(${GAP_SENTINEL}), v1) : vec2(xSrc, ySrc);
	gumBite = vec2(gy, by);
	return true;
}
`;

/** Warp uniforms shared by the geometry and colour passes. */
const WARP_UNIFORMS = `
uniform vec2 u_res;
uniform float u_midX;
uniform float u_mouthW;
uniform float u_scaleW;
uniform float u_scaleL;
uniform float u_gapG;
uniform int u_archCount;
uniform vec3 u_archGum0;
uniform vec3 u_archGum1;
uniform float u_archUpper0;
uniform float u_archUpper1;
uniform sampler2D u_archBite0;
uniform sampler2D u_archBite1;
uniform sampler2D u_gapMap0;
uniform sampler2D u_gapMap1;
uniform float u_gapUMin;
uniform float u_gapDu;
`;

export const GEOM_FRAG_SRC = `#version 300 es
precision highp float;
${WARP_UNIFORMS}
uniform sampler2D u_src;
uniform sampler2D u_alpha;
uniform sampler2D u_open;
uniform sampler2D u_gumMask;
uniform float u_gumActive;
uniform vec3 u_gumLab;
uniform vec3 u_cavityLab;
uniform float u_archH0;
uniform float u_archH1;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outFlags;
${COLOR_GLSL}
${WARP_CHUNK}
void main() {
	vec2 px = imgPx(u_res);
	ivec2 ipx = ivec2(int(px.x), int(px.y));
	vec3 srcExact = texelFetch(u_src, ipx, 0).rgb;
	float mOpen = texelFetch(u_open, ipx, 0).r;

	vec2 srcP; vec2 gumBite;
	bool hit = false;
	float archH = 1.0;
	if (u_archCount > 0) {
		hit = archWarp(u_res, px, u_midX, u_mouthW, u_scaleW, u_scaleL, u_gapG,
			u_archGum0, u_archUpper0, u_archBite0, u_gapMap0, u_gapUMin, u_gapDu,
			srcP, gumBite);
		archH = u_archH0;
	}
	if (!hit && u_archCount > 1) {
		hit = archWarp(u_res, px, u_midX, u_mouthW, u_scaleW, u_scaleL, u_gapG,
			u_archGum1, u_archUpper1, u_archBite1, u_gapMap1, u_gapUMin, u_gapDu,
			srcP, gumBite);
		archH = u_archH1;
	}

	vec3 rgb;
	float alphaOut;
	float fillFlag = 0.0;
	float warpedFlag = 0.0;

	// Gum-region flag for the tint control (10.4, SPEC-060): soft weights
	// inside the mouth opening; the colour pass applies the tint where this
	// is set. Zero unless the gum tint is active, so the SPEC-031
	// exactness short-circuit is untouched otherwise.
	float gumFlag = 0.0;
	if (u_gumActive > 0.5 && mOpen > 0.5) {
		gumFlag = clamp(texelFetch(u_gumMask, ipx, 0).r, 0.0, 1.0);
	}

	if (!hit) {
		// Outside every arch influence region: original texel, exactly.
		rgb = srcExact;
		alphaOut = 0.0;
	} else if (srcP.x > 1e29) {
		// Inserted gap (spacing open): embrasure shading (9.5), or the
		// original pixel when outside the mouth opening (9.4).
		if (mOpen > 0.5) {
			float vFrac = clamp(srcP.y / max(1.0, archH), 0.0, 1.0);
			vec3 fc = sd_lab_to_srgb(mix(u_gumLab, u_cavityLab, vFrac));
			float shade = 0.35 + 0.65 * vFrac;
			float taper = 1.0 - 0.4 * (1.0 - vFrac);
			rgb = fc * taper * shade + vec3(20.0, 12.0, 12.0) / 255.0 * (1.0 - shade);
			alphaOut = 1.0;
			fillFlag = 1.0;
		} else {
			rgb = srcExact;
			alphaOut = 0.0;
		}
	} else {
		vec3 warpRgb = sampleBilinear(u_src, u_res, srcP);
		float srcA = sampleBilinearF(u_alpha, u_res, srcP);
		alphaOut = clamp(srcA, 0.0, 1.0) * mOpen;
		if (alphaOut >= 0.5) {
			rgb = warpRgb;
		} else {
			float origA = texelFetch(u_alpha, ipx, 0).r;
			if (mOpen > 0.5 && origA > 0.5) {
				// Revealed area (size shrink): the source location holds
				// real mouth interior, so sample it directly instead of
				// synthesising a fill (spike fix, outcome 0018).
				rgb = warpRgb;
				alphaOut = 1.0;
				warpedFlag = 1.0;
			} else {
				rgb = srcExact;
				alphaOut = 0.0;
			}
		}
	}
	outColor = vec4(rgb, alphaOut);
	outFlags = vec4(fillFlag, warpedFlag, gumFlag, 1.0);
}
`;

export const COLOUR_FRAG_SRC = `#version 300 es
precision highp float;
${WARP_UNIFORMS}
uniform sampler2D u_geom;
uniform sampler2D u_flags;
uniform sampler2D u_src;
uniform sampler2D u_base;
uniform float u_dL;
uniform float u_db;
uniform float u_da;
uniform float u_detailGain;
uniform float u_lmax;
// Advanced colour (10.4, SPEC-060).
uniform float u_hueDeg;
uniform float u_sat;
uniform float u_bright;
uniform float u_contrast;
uniform float u_tra;
uniform float u_warmth;
uniform float u_gloss;
uniform float u_glossT;
// Gum tint (10.4, SPEC-060): LCh shifts on the gum region only.
uniform float u_gumHue;
uniform float u_gumSat;
uniform float u_gumLight;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outFlags;
${COLOR_GLSL}
${WARP_CHUNK}

// Soft highlight knee: L* above 97 compresses instead of clipping (10.3,
// SPEC-031: highlights stay highlights at maximum whiteness).
float softKnee(float l) {
	if (l <= 97.0) return l;
	float over = l - 97.0;
	return 97.0 + over / (1.0 + 0.05 * over);
}

void main() {
	vec2 px = imgPx(u_res);
	ivec2 fuv = fboUV(u_res, px);
	vec4 g = texelFetch(u_geom, fuv, 0);
	vec4 fl = texelFetch(u_flags, fuv, 0);
	ivec2 ipx = ivec2(int(px.x), int(px.y));

	if (g.a == 0.0 && fl.r == 0.0 && fl.b == 0.0) {
		// SPEC-030/031 exactness: pixels the warp did not touch return the
		// original texel with no colour-space round trip.
		outColor = vec4(texelFetch(u_src, ipx, 0).rgb, 0.0);
		outFlags = fl;
		return;
	}

	vec3 rgb = g.rgb;
	if (fl.b > 0.0) {
		// Gum tint (10.4): hue, saturation and lightness shifts in LCh on
		// gum-region pixels only, weighted by the soft gum flag. g.rgb is
		// the untouched source texel here.
		vec3 lab = sd_srgb_to_lab(g.rgb);
		float C = length(lab.yz);
		float hh = atan(lab.z, lab.y);
		float L2 = lab.x + u_gumLight * fl.b;
		float C2 = max(0.0, C * (1.0 + u_gumSat * fl.b));
		float h2 = hh + radians(u_gumHue) * fl.b;
		rgb = sd_lab_to_srgb(vec3(L2, C2 * cos(h2), C2 * sin(h2)));
	} else if (fl.r < 0.5 && fl.g < 0.5) {
		// Whiteness (10.3) + advanced colour (10.4): adjust the base, keep
		// the detail. Recompute the source sample position so the base
		// layer is looked up in source space. Synthesised fill and
		// motion-revealed background keep their colours: these adjustments
		// apply to tooth content only (SPEC-031).
		vec2 srcP; vec2 gumBite;
		bool hit = false;
		float upHit = 1.0;
		vec2 gbHit = vec2(0.0);
		if (u_archCount > 0) {
			hit = archWarp(u_res, px, u_midX, u_mouthW, u_scaleW, u_scaleL, u_gapG,
				u_archGum0, u_archUpper0, u_archBite0, u_gapMap0, u_gapUMin, u_gapDu,
				srcP, gumBite);
			if (hit) { upHit = u_archUpper0; gbHit = gumBite; }
		}
		if (!hit && u_archCount > 1) {
			hit = archWarp(u_res, px, u_midX, u_mouthW, u_scaleW, u_scaleL, u_gapG,
				u_archGum1, u_archUpper1, u_archBite1, u_gapMap1, u_gapUMin, u_gapDu,
				srcP, gumBite);
			if (hit) { upHit = u_archUpper1; gbHit = gumBite; }
		}
		if (hit && srcP.x < 1e29) {
			vec3 base = sampleBilinearF3(u_base, u_res, srcP);
			vec3 lab = sd_srgb_to_lab(rgb);
			// Arch-local fraction gum -> bite for the band effects.
			float vOut = mix(gbHit.x - px.y, px.y - gbHit.x, upHit);
			float vFrac = clamp(vOut / max(1.0, abs(gbHit.y - gbHit.x)), 0.0, 1.0);

			float s = clamp(base.r / u_lmax, 0.0, 1.0);
			float bL = base.r + u_dL * s + u_bright * 10.0;
			vec2 bAB = vec2(base.g + u_da, base.b + u_db);
			// Translucency: incisal fifth toward a translucent tone.
			float tra = u_tra * smoothstep(0.8, 1.0, vFrac);
			bL = mix(bL, bL - 6.0, tra);
			bAB = mix(bAB, bAB + vec2(-1.0, -6.0), tra);
			// Warmth: cervical third, smoothstep-faded from the gum line.
			float wf = 1.0 - smoothstep(0.0, 0.33, vFrac);
			bAB += vec2(u_warmth * 2.0, u_warmth * 6.0) * wf;
			// Hue rotate, then chroma scale.
			float hr = radians(u_hueDeg);
			float ch = cos(hr);
			float sh = sin(hr);
			// Column-major: mat2(ch, sh, -sh, ch) * v rotates v by +hr.
			bAB = mat2(ch, sh, -sh, ch) * bAB;
			bAB *= (1.0 + u_sat);
			vec3 baseAdj = vec3(softKnee(bL), bAB);
			vec3 d = lab - base;
			vec3 labOut = baseAdj + vec3(
				d.x * u_detailGain * (1.0 + 0.5 * u_contrast),
				d.y * u_detailGain,
				d.z * u_detailGain);
			// Gloss: specular lift where detail L* tops the 98th percentile.
			if (d.x > u_glossT) labOut.x += u_gloss * 6.0;
			rgb = sd_lab_to_srgb(labOut);
		}
	}
	outColor = vec4(rgb, g.a);
	outFlags = fl;
}
`;

export const COMPOSITE_FRAG_SRC = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform sampler2D u_colour;
uniform sampler2D u_flags;
uniform sampler2D u_src;
uniform float u_noiseSigma;
uniform float u_seed;
uniform float u_flipColour;
layout(location = 0) out vec4 outColor;

vec2 imgPx(vec2 res) {
	return vec2(gl_FragCoord.x - 0.5, res.y - gl_FragCoord.y - 0.5);
}
ivec2 fboUV(vec2 res, vec2 ipx) {
	return ivec2(int(ipx.x), int(res.y - 1.0 - ipx.y));
}
// Deterministic per-pixel hash for grain (seeded per photo, 9.5).
float hash12(vec2 p, float seed) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031 + seed);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

void main() {
	vec2 px = imgPx(u_res);
	// u_colour is a pass-produced texture (y-flipped) in the render path,
	// but the uploaded source texture in the compare path (drawSource).
	vec4 c =
		u_flipColour > 0.5
			? texelFetch(u_colour, fboUV(u_res, px), 0)
			: texelFetch(u_colour, ivec2(int(px.x), int(px.y)), 0);
	vec4 fl =
		u_flipColour > 0.5
			? texelFetch(u_flags, fboUV(u_res, px), 0)
			: texelFetch(u_flags, ivec2(0, 0), 0);
	ivec2 ipx = ivec2(int(px.x), int(px.y));
	vec3 src = texelFetch(u_src, ipx, 0).rgb;

	vec3 rgb;
	if (c.a == 0.0 && fl.r == 0.0 && fl.b == 0.0) {
		// Exactness: untouched pixels are the original texel, bit for bit.
		rgb = src;
	} else {
		// Gum-tinted pixels (fl.b) carry their adjustment with zero alpha,
		// so the mix weight takes the stronger of alpha and the gum flag.
		float aMix = max(clamp(c.a, 0.0, 1.0), clamp(fl.b, 0.0, 1.0));
		rgb = mix(src, c.rgb, aMix);
		// Light-wrap (11): soften the soft edge toward the surrounding
		// colour so teeth never look cut out along the lip line.
		float edge = smoothstep(0.0, 0.35, c.a) * (1.0 - smoothstep(0.65, 1.0, c.a));
		rgb = mix(rgb, src, 0.3 * edge);
		// Grain on synthesised pixels only (9.5): inserted gaps and
		// motion-revealed areas, never on real photo pixels.
		if (fl.r > 0.5 || fl.g > 0.5) {
			float n = hash12(px, u_seed) - 0.5;
			rgb += n * 2.0 * u_noiseSigma / 255.0;
		}
	}
	outColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
}
`;
