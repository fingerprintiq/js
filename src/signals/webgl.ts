import type { WebGLSignal } from "../types";
import { sha256 } from "../hash";

/** Not "mesa": that is the driver of every real Linux graphics card. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|microsoft basic render|apple software renderer/i;
/** Texture, vertex attribute and uniform limits. */
const LIMITS = [0x0d33, 0x8869, 0x8dfb, 0x8dfc, 0x8dfd];

function shaderPrecision(gl: WebGLRenderingContext): string {
  const formats = [gl.LOW_FLOAT, gl.MEDIUM_FLOAT, gl.HIGH_FLOAT, gl.LOW_INT, gl.MEDIUM_INT, gl.HIGH_INT];
  return [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER]
    .map((shader) =>
      formats
        .map((format) => {
          const p = gl.getShaderPrecisionFormat(shader, format);
          return p ? `${p.rangeMin}.${p.rangeMax}.${p.precision}` : "";
        })
        .join(),
    )
    .join(";");
}

export async function collectWebGL(): Promise<WebGLSignal | null> {
  const gl = document.createElement("canvas").getContext("webgl");
  if (!gl) return null;
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const read = (name?: number) => (name ? String(gl.getParameter(name)) : "unknown");
  const renderer = read(info?.UNMASKED_RENDERER_WEBGL);
  const vendor = read(info?.UNMASKED_VENDOR_WEBGL);
  const precision = shaderPrecision(gl);
  const facts = [gl.getSupportedExtensions()?.sort(), LIMITS.map((name) => gl.getParameter(name)), precision];
  // Browsers allow about 16 live contexts, and the page may want them. Firefox would print a warning.
  if (!navigator.userAgent.includes("Firefox/")) gl.getExtension("WEBGL_lose_context")?.loseContext();
  return {
    renderer,
    vendor,
    isSoftwareRenderer: SOFTWARE_RENDERER.test(renderer),
    precision,
    digest: await sha256(facts.join("|")),
  };
}
