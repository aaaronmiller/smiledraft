/**
 * SPEC-031 support — CPU/GPU agreement (imaging-pipeline.md §10.1).
 *
 * "A unit test asserts both produce the same Lab for 1,000 random colours
 * within 0.05." The GPU side runs the generated color.glsl in a fragment
 * shader on headless Chromium (SwiftShader software GL — this VM has no GPU;
 * verified working 2026-10-13) and reads Lab back from a float framebuffer.
 */
import { describe, expect, test } from "vitest";
import { srgbToLab } from "../color.js";
import colorGlsl from "../color.glsl?raw";
import { runGpuLab } from "./webgl-harness.js";

/** Deterministic PRNG (mulberry32) — fixed corpus across runs. */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COUNT = 1000;

function makeCorpus(): Array<[number, number, number]> {
  const rand = mulberry32(0xc010);
  const colors: Array<[number, number, number]> = [
    [0, 0, 0],
    [1, 1, 1],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  while (colors.length < COUNT) {
    colors.push([rand(), rand(), rand()]);
  }
  return colors;
}

describe("SPEC-031 CPU/GPU Lab agreement", () => {
  test(
    "SPEC-031 CPU and GPU Lab agree within 0.05 on 1000 colours",
    async () => {
      const colors = makeCorpus();
      const { lab: gpu } = await runGpuLab(colors, colorGlsl);

      let worst = 0;
      let worstIdx = -1;
      for (let i = 0; i < colors.length; i++) {
        const c = colors[i];
        if (!c) throw new Error(`corpus colour ${i} missing`);
        const cpu = srgbToLab({ r: c[0], g: c[1], b: c[2] });
        const g = gpu[i];
        if (!g) throw new Error(`GPU result ${i} missing`);
        const d = Math.max(
          Math.abs(cpu.L - g[0]),
          Math.abs(cpu.a - g[1]),
          Math.abs(cpu.b - g[2]),
        );
        if (d > worst) {
          worst = d;
          worstIdx = i;
        }
      }
      console.info(`SPEC-031 GPU agreement: worst ΔLab = ${worst.toFixed(6)} at colour ${worstIdx}`);
      expect(worst).toBeLessThanOrEqual(0.05);
    },
    120000,
  );
});
