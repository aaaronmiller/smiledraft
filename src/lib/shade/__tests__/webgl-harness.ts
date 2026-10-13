/**
 * webgl-harness.ts — runs the generated color.glsl conversions on a headless
 * GPU (SwiftShader via chrome-headless-shell) and reads the Lab results back.
 *
 * Why not Playwright: the Playwright browser cache on this VM is empty and
 * the repo already ships a chrome-headless-shell with SwiftShader
 * (libvk_swiftshader.so). This harness drives it directly over CDP — the same
 * Chromium + SwiftShader stack Playwright would use — with zero new
 * dependencies (global WebSocket + node:child_process only).
 *
 * Pure test infrastructure: never imported by library code.
 */

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";

const CDP_PORT = 9337;

function findChrome(): string {
  const candidates = [
    process.env.CHROME_HEADLESS_SHELL,
    "/home/hatch/workspace/browser-agent/chrome-headless-shell-linux64/chrome-headless-shell",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ];
  for (const c of candidates) {
    if (c && existsSync(c)) return c;
  }
  throw new Error(
    "GPU agreement test needs a headless Chromium with SwiftShader: set " +
      "CHROME_HEADLESS_SHELL or install chrome-headless-shell. " +
      "See imaging-pipeline.md §10.1.",
  );
}

async function waitForDebugger(port: number, timeoutMs: number): Promise<void> {
  const t0 = Date.now();
  for (;;) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    if (Date.now() - t0 > timeoutMs) {
      throw new Error(`chrome did not expose CDP on :${port} in time`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

/**
 * Page-side program. Self-contained: serialised with toString() and evaluated
 * in the headless page, so it must not reference anything outside its body.
 */
async function gpuLabPage(
  glslSource: string,
  flatRgba: number[],
  width: number,
  height: number,
): Promise<number[]> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const gl = canvas.getContext("webgl2");
  if (!gl) throw new Error("webgl2 context unavailable");
  if (!gl.getExtension("EXT_color_buffer_float")) {
    throw new Error("EXT_color_buffer_float unavailable");
  }

  const compile = (type: number, src: string): WebGLShader => {
    const sh = gl.createShader(type);
    if (!sh) throw new Error("createShader failed");
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(`shader compile failed: ${gl.getShaderInfoLog(sh)}`);
    }
    return sh;
  };

  const vsSrc = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
  const fsSrc =
    "#version 300 es\n" +
    glslSource +
    `
uniform sampler2D u_colors;
out vec4 outColor;
void main() {
  ivec2 xy = ivec2(gl_FragCoord.xy);
  vec3 srgb = texelFetch(u_colors, xy, 0).rgb;
  vec3 lab = sd_srgb_to_lab(srgb);
  outColor = vec4(lab, 1.0);
}`;

  const prog = gl.createProgram();
  if (!prog) throw new Error("createProgram failed");
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`program link failed: ${gl.getProgramInfoLog(prog)}`);
  }
  gl.useProgram(prog);

  const input = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, input);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA32F,
    width,
    height,
    0,
    gl.RGBA,
    gl.FLOAT,
    new Float32Array(flatRgba),
  );

  const target = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, target);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  const fbStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (fbStatus !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error(`framebuffer incomplete: ${fbStatus}`);
  }

  gl.viewport(0, 0, width, height);
  // Re-bind the input texture: binding TEXTURE_2D currently points at the
  // framebuffer's own target texture (sampling that would be a feedback loop).
  gl.bindTexture(gl.TEXTURE_2D, input);
  const samplerLoc = gl.getUniformLocation(prog, "u_colors");
  gl.uniform1i(samplerLoc, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const err = gl.getError();
  if (err !== gl.NO_ERROR) throw new Error(`GL error after draw: ${err}`);

  const px = new Float32Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, px);
  const err2 = gl.getError();
  if (err2 !== gl.NO_ERROR) throw new Error(`GL error after readPixels: ${err2}`);
  return Array.from(px);
}

/** Evaluate an expression on a fresh page target via CDP. */
async function cdpEvaluate(ws: WebSocket, expression: string): Promise<unknown> {
  const id = Math.floor(Math.random() * 1e9);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.removeEventListener("message", onMessage);
      reject(new Error("CDP evaluate timed out"));
    }, 60000);
    const onMessage = (ev: MessageEvent): void => {
      let m: { id?: number; result?: { result?: { value?: unknown }; exceptionDetails?: { text?: string; exception?: { description?: string } } }; error?: unknown };
      try {
        m = JSON.parse(String(ev.data)) as typeof m;
      } catch {
        return;
      }
      if (m.id !== id) return;
      clearTimeout(timer);
      ws.removeEventListener("message", onMessage);
      if (m.error) {
        reject(new Error(`CDP error: ${JSON.stringify(m.error)}`));
        return;
      }
      const ex = m.result?.exceptionDetails;
      if (ex) {
        reject(
          new Error(
            `page threw: ${ex.text ?? ""} ${ex.exception?.description ?? ""}`.trim(),
          ),
        );
        return;
      }
      resolve(m.result?.result?.value);
    };
    ws.addEventListener("message", onMessage);
    ws.send(
      JSON.stringify({
        id,
        method: "Runtime.evaluate",
        params: { expression, awaitPromise: true, returnByValue: true },
      }),
    );
  });
}

export interface GpuLabRun {
  /** Lab triples in row-major texel order. */
  lab: Array<[number, number, number]>;
}

/**
 * Convert sRGB colours to Lab on the headless GPU using the generated
 * color.glsl. `colors` are [r, g, b] triples in [0, 1].
 */
export async function runGpuLab(
  colors: Array<[number, number, number]>,
  glslSource: string,
): Promise<GpuLabRun> {
  const chrome = findChrome();
  const width = 40;
  const height = Math.ceil(colors.length / width);
  if (width * height !== colors.length) {
    throw new Error(`colour count ${colors.length} must fill a ${width}x${height} grid`);
  }

  const proc: ChildProcess = spawn(
    chrome,
    [
      "--headless",
      `--remote-debugging-port=${CDP_PORT}`,
      "--no-sandbox",
      "--disable-gpu",
      "--use-angle=swiftshader-webgl",
      "--enable-unsafe-swiftshader",
      "--disable-dev-shm-usage",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "ignore"] },
  );

  try {
    await waitForDebugger(CDP_PORT, 30000);
    const target = (await (
      await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" })
    ).json()) as { webSocketDebuggerUrl: string };

    const flat: number[] = [];
    for (const [r, g, b] of colors) flat.push(r, g, b, 1);

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener("open", () => resolve());
      ws.addEventListener("error", () => reject(new Error("CDP websocket failed")));
    });
    try {
      const expression =
        `(${gpuLabPage.toString()})` +
        `(${JSON.stringify(glslSource)},${JSON.stringify(flat)},${width},${height})`;
      const value = (await cdpEvaluate(ws, expression)) as number[];
      if (!Array.isArray(value) || value.length !== colors.length * 4) {
        throw new Error(`unexpected readback length: ${value.length}`);
      }
      const lab: Array<[number, number, number]> = [];
      for (let i = 0; i < colors.length; i++) {
        const L = value[i * 4];
        const a = value[i * 4 + 1];
        const b = value[i * 4 + 2];
        if (L === undefined || a === undefined || b === undefined) {
          throw new Error(`readback missing texel ${i}`);
        }
        lab.push([L, a, b]);
      }
      return { lab };
    } finally {
      ws.close();
    }
  } finally {
    proc.kill("SIGKILL");
  }
}
