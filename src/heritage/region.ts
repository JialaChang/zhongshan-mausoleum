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
/** The Ming city wall and the 1929 funeral road, from tools/features.py: centre lines in (x, dz). */
export type Features = {
  wall: [number, number][];
  /** s: distance along the wall from its first vertex. */
  gates: { name: string; s: number }[];
  roads: { name: string; w: number; year: number; pts: [number, number][] }[];
  /** Footprint centre (x, dz), angle of its long side from +x, and size; a, w and d are 0 for a point. */
  sites: Record<string, { x: number; dz: number; a: number; w: number; d: number }>;
  paths: Record<string, [number, number][][]>;
  /** Built-up density per cell (base64 bytes, row-major from (x0, dz0)), 0 off the city. */
  blocks?: { x0: number; dz0: number; cell: number; nx: number; ny: number; data: string };
};
export type Region = { core: Grid; far: Grid; features: Features | null };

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
    const [core, far, features] = await Promise.all([
      grid(`${base}terrain/core`, meta.core.half, meta.core.size),
      grid(`${base}terrain/far`, meta.far.half, meta.far.size),
      fetch(`${base}terrain/features.json`)
        .then((r) => r.json() as Promise<Features>)
        .catch(() => null),
    ]);
    if (features) grade(core, features);
    region = { core, far, features };
  } catch (e) {
    console.warn("terrain unavailable", e);
    region = null;
  }
}

/** The 音樂台 lawn was graded into an even bowl; the elevation grid, 25 m a cell, also tilts it sideways. Over a
 * disc round the stage the ground becomes a plane that keeps only its fall along the stage's axis, faded back
 * into the real ground beyond. */
function grade(g: Grid, f: Features) {
  const s = f.sites.yinyuetai;
  if (!s) return;
  const cx = s.x - Math.sin(s.a) * (s.d / 2),
    cz = s.dz + Math.cos(s.a) * (s.d / 2),
    ax = -Math.sin(s.a),
    az = Math.cos(s.a),
    r0 = 72,
    r1 = 110,
    step = (2 * g.half) / (g.size - 1);
  const cells: { k: number; d: number; v: number }[] = [];
  for (let j = 0; j < g.size; j++)
    for (let i = 0; i < g.size; i++) {
      const x = -g.half + i * step,
        dz = -g.half + j * step,
        d = Math.hypot(x - cx, dz - cz);
      if (d < r1) cells.push({ k: j * g.size + i, d, v: (x - cx) * ax + (dz - cz) * az });
    }
  const inner = cells.filter((c) => c.d < r0);
  if (inner.length < 3) return;
  // Least squares h = m + slope * v over the disc.
  const n = inner.length,
    mv = inner.reduce((a, c) => a + c.v, 0) / n,
    mh = inner.reduce((a, c) => a + g.h[c.k], 0) / n;
  let num = 0,
    den = 0;
  for (const c of inner) {
    num += (c.v - mv) * (g.h[c.k] - mh);
    den += (c.v - mv) ** 2;
  }
  const slope = den ? num / den : 0;
  for (const c of cells) {
    const plane = mh + slope * (c.v - mv),
      t = c.d < r0 ? 1 : 1 - (c.d - r0) / (r1 - r0);
    g.h[c.k] += (plane - g.h[c.k]) * t * t * (3 - 2 * t);
  }
}

/** Height of a grid at (x, dz) on its triangulated surface, or null outside it. */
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
  // The same two triangles per cell as the terrain mesh (split from (i+1, j) to (i, j+1)), so whatever is
  // placed on the ground sits on the drawn surface.
  const h00 = g.h[k],
    h10 = g.h[k + 1],
    h01 = g.h[k + g.size],
    h11 = g.h[k + g.size + 1];
  return tx + tz <= 1
    ? h00 + (h10 - h00) * tx + (h01 - h00) * tz
    : h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
}

/** Real ground height at (x, dz), from the finest grid that covers it. */
export function regionY(x: number, dz: number) {
  if (!region) return null;
  return sample(region.core, x, dz) ?? sample(region.far, x, dz);
}

/** Whether the drawn water covers (x, dz): the ground there lies below a nearby water surface (far grid). */
export function wet(x: number, dz: number) {
  const g = region?.far;
  if (!g) return false;
  const step = (2 * g.half) / (g.size - 1);
  const i = Math.round((x + g.half) / step),
    j = Math.round((dz + g.half) / step);
  if (i < 0 || j < 0 || i >= g.size || j >= g.size) return false;
  const level = g.surface[j * g.size + i];
  return !!level && (sample(g, x, dz) ?? Infinity) < level + 0.3;
}

/** Whether (x, dz) lies on one of the roads, `pad` metres beyond its edge included (keeps trees off them). */
export function nearRoad(x: number, dz: number, pad: number) {
  for (const r of region?.features?.roads ?? []) {
    const reach = r.w / 2 + pad;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1],
        [bx, bz] = r.pts[i];
      const ex = bx - ax,
        ez = bz - az,
        t = Math.max(0, Math.min(1, ((x - ax) * ex + (dz - az) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(x - ax - ex * t, dz - az - ez * t) < reach) return true;
    }
  }
  return false;
}

/** Whether (x, dz) lies within a building's footprint or the 明孝陵 spirit way, `pad` metres beyond included. */
export function nearSite(x: number, dz: number, pad: number) {
  const f = region?.features;
  if (!f?.sites) return false;
  for (const st of Object.values(f.sites)) {
    const reach = (st.w ? Math.max(st.w, st.d) / 2 : 12) + pad;
    if (Math.abs(x - st.x) < reach && Math.abs(dz - st.dz) < reach) return true;
  }
  for (const line of f.paths.shendao ?? [])
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1],
        [bx, bz] = line[i];
      const ex = bx - ax,
        ez = bz - az,
        t = Math.max(0, Math.min(1, ((x - ax) * ex + (dz - az) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(x - ax - ex * t, dz - az - ez * t) < 9 + pad) return true;
    }
  return false;
}
