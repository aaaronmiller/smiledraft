/**
 * SPEC-031 support — GLSL/CPU constant parity.
 *
 * imaging-pipeline.md §10.1: "Constants and matrices are shared between the
 * GPU shaders and the CPU shade engine". The sharing mechanism is codegen:
 * scripts/gen-color-glsl.ts renders src/lib/shade/color-constants.ts into
 * src/lib/shade/color.glsl. This test fails if the checked-in GLSL drifts
 * from generator output, so identical literals are enforced, not assumed.
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { renderColorGlsl } from "../../../../scripts/gen-color-glsl.js";
import {
  CIELAB,
  D65_WHITE,
  LINEAR_TRANSFER,
  SRGB_TO_XYZ,
  SRGB_TRANSFER,
  XYZ_TO_SRGB,
} from "../color-constants.js";

const glslPath = new URL("../color.glsl", import.meta.url);

describe("SPEC-031 GLSL/CPU constant parity", () => {
  test("SPEC-031 checked-in color.glsl matches generator output", () => {
    const checkedIn = readFileSync(glslPath, "utf8");
    expect(checkedIn).toBe(renderColorGlsl());
  });

  test("SPEC-031 every shared matrix row appears literally in the GLSL", () => {
    const checkedIn = readFileSync(glslPath, "utf8");
    for (const row of [...SRGB_TO_XYZ, ...XYZ_TO_SRGB]) {
      for (const v of row) {
        // The literal must appear as written in the constants file.
        expect(checkedIn).toContain(String(v));
      }
    }
  });

  test("SPEC-031 transfer, white-point and Lab constants appear in the GLSL", () => {
    const checkedIn = readFileSync(glslPath, "utf8");
    for (const v of [
      SRGB_TRANSFER.threshold,
      SRGB_TRANSFER.linearSlope,
      SRGB_TRANSFER.gamma,
      SRGB_TRANSFER.offset,
      LINEAR_TRANSFER.threshold,
      D65_WHITE[0],
      D65_WHITE[1],
      D65_WHITE[2],
    ]) {
      expect(checkedIn).toContain(String(v));
    }
    // invGamma, epsilon and kappa are irrational/exact rationals in TS;
    // GLSL carries 9 significant digits (identical once parsed as float32).
    expect(checkedIn).toContain("0.416666667");
    expect(Math.abs(LINEAR_TRANSFER.invGamma - 0.416666667)).toBeLessThan(1e-9);
    // Epsilon/kappa are exact rationals in TS; GLSL carries 9 significant digits.
    expect(checkedIn).toContain("0.00885645168");
    expect(checkedIn).toContain("903.296296");
    expect(Math.abs(CIELAB.epsilon - 0.00885645168)).toBeLessThan(1e-11);
    expect(Math.abs(CIELAB.kappa - 903.296296)).toBeLessThan(1e-6);
  });
});
