/* The real Zijin Mountain / Nanjing terrain around the site, baked by tools/terrain.py into heightmaps laid out in
 * world coordinates relative to the hall (x east of the axis, dz = z - hallZ south). Heights are uint16 decimetres
 * + 200 m in R,G; {name}.png carries the water cover in B, {name}-water.png the water surface.
 * The scene runs without it (procedural hill only). */

/** h: ground height; cover: water cover 0..1; surface: water surface height, or 0 where there is none. */
export type Grid = {
  half: number;
  size: number;
  h: Float32Array;
  cover: Float32Array;
  surface: Float32Array;
};
export type Region = { core: Grid; far: Grid };

let region: Region | null = null;
export const getRegion = () => region;

async function pixels(url: string, size: number) {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return ctx.getImageData(0, 0, size, size).data;
}

async function grid(base: string, half: number, size: number): Promise<Grid> {
  const [d, w] = await Promise.all([
    pixels(`${base}.png`, size),
    pixels(`${base}-water.png`, size),
  ]);
  const n = size * size,
    h = new Float32Array(n),
    cover = new Float32Array(n),
    surface = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    h[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / 10 - 200;
    cover[i] = d[i * 4 + 2] / 255;
    const s = w[i * 4] * 256 + w[i * 4 + 1];
    surface[i] = s ? s / 10 - 200 : 0;
  }
  return { half, size, h, cover, surface };
}

/** Load once before the site is built; on failure the procedural terrain stands alone. */
export async function loadRegion(base: string) {
  try {
    const meta = await (await fetch(`${base}terrain/meta.json`)).json();
    const [core, far] = await Promise.all([
      grid(`${base}terrain/core`, meta.core.half, meta.core.size),
      grid(`${base}terrain/far`, meta.far.half, meta.far.size),
    ]);
    region = { core, far };
  } catch (e) {
    console.warn("terrain unavailable", e);
    region = null;
  }
}

/** Bilinear height of a grid at (x, dz), or null outside it. */
export function sample(g: Grid, x: number, dz: number) {
  const step = (2 * g.half) / (g.size - 1);
  const fx = (x + g.half) / step,
    fz = (dz + g.half) / step;
  if (fx < 0 || fz < 0 || fx > g.size - 1 || fz > g.size - 1) return null;
  const i = Math.min(g.size - 2, Math.floor(fx)),
    j = Math.min(g.size - 2, Math.floor(fz));
  const tx = fx - i,
    tz = fz - j,
    k = j * g.size + i;
  const a = g.h[k] * (1 - tx) + g.h[k + 1] * tx,
    b = g.h[k + g.size] * (1 - tx) + g.h[k + g.size + 1] * tx;
  return a * (1 - tz) + b * tz;
}

/** Real ground height at (x, dz), from the finest grid that covers it. */
export function regionY(x: number, dz: number) {
  if (!region) return null;
  return sample(region.core, x, dz) ?? sample(region.far, x, dz);
}
