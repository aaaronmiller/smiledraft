/**
 * SPEC-031 / SPEC-070 support — CIEDE2000 validated against the 34 reference
 * pairs published by Sharma, Wu & Dalal (2005). Each pair is its own test so
 * a regression names the exact pair.
 *
 * Tolerance 1e-4 matches the last digit the published table prints.
 */
import { describe, expect, test } from "vitest";
import { ciede2000, type Lab } from "../color.js";
import { SHARMA_PAIRS } from "./fixtures/sharma-pairs.js";

describe("SPEC-031/SPEC-070 CIEDE2000", () => {
  for (let i = 0; i < SHARMA_PAIRS.length; i++) {
    const pair = SHARMA_PAIRS[i];
    if (!pair) throw new Error(`fixture pair ${i + 1} missing`);
    const { lab1, lab2, expected } = pair;
    test(`SPEC-031 CIEDE2000 matches Sharma pair ${i + 1}`, () => {
      const l1: Lab = { L: lab1[0], a: lab1[1], b: lab1[2] };
      const l2: Lab = { L: lab2[0], a: lab2[1], b: lab2[2] };
      expect(Math.abs(ciede2000(l1, l2) - expected)).toBeLessThan(1e-4);
    });
  }

  test("SPEC-070 CIEDE2000 is symmetric under argument swap", () => {
    for (const { lab1, lab2 } of SHARMA_PAIRS) {
      const a: Lab = { L: lab1[0], a: lab1[1], b: lab1[2] };
      const b: Lab = { L: lab2[0], a: lab2[1], b: lab2[2] };
      expect(ciede2000(a, b)).toBeCloseTo(ciede2000(b, a), 12);
    }
  });

  test("SPEC-070 CIEDE2000 of a colour with itself is zero", () => {
    for (const { lab1 } of SHARMA_PAIRS) {
      const a: Lab = { L: lab1[0], a: lab1[1], b: lab1[2] };
      expect(ciede2000(a, a)).toBe(0);
    }
  });
});
