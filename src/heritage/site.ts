import * as THREE from "three";
import { HeritageBuilder, type Point } from "./builder";
import { worldBox, variation, smooth, frame, TAU } from "./geom";
import { pentEave } from "./roofs";
import { courseRun } from "./masonry";
import { T } from "./timeline";
import { getRegion, nearRoad, nearSite, regionY, sample, type Grid } from "./region";

/* ───────── axis layout ─────────
 * s = distance north from the south rim of the half-moon plaza; world z = Z0 - s (south is +z).
 * Step counts follow the record: 392 steps, 10 platforms, 13 flights —
 * 24 before the archway, 20 to the first platform, 20 to the gate, 29 to the stele platform,
 * 290 in eight flights to the hall platform (the last three are 30, 42, 54), and 9 at the hall terrace.
 * The split of the first five of those eight flights (164 steps) is not recorded in our sources; it is estimated.
 * The 480 m 墓道 is shortened to 130 m. */
export const RISE = 0.16,
  TREAD = 0.33,
  Z0 = 270;
export const zOf = (s: number) => Z0 - s;
export type Seg = {
  kind: "flat" | "stairs" | "ramp";
  name: string;
  s0: number;
  s1: number;
  y0: number;
  y1: number;
  n: number;
  hw: number;
  lanes: boolean;
};
export const SEGS: Seg[] = [];
let s = 0,
  y = 0;
function push(
  kind: Seg["kind"],
  name: string,
  len: number,
  rise: number,
  hw: number,
  n = 0,
  lanes = false,
) {
  SEGS.push({ kind, name, s0: s, s1: s + len, y0: y, y1: y + rise, n, hw, lanes });
  s += len;
  y += rise;
}
const flat = (name: string, len: number, hw: number) => push("flat", name, len, 0, hw);
const stairs = (name: string, n: number, hw: number, lanes = false) =>
  push("stairs", name, n * TREAD, n * RISE, hw, n, lanes);
flat("halfmoon", 30, 28);
stairs("boai-steps", 24, 12);
flat("boai-terrace", 16, 14);
push("ramp", "mudao", 130, 8, 20);
stairs("p1-steps", 20, 22);
flat("plaza", 36, 45);
stairs("gate-steps", 20, 17);
flat("gate-podium", 12, 17);
stairs("p2-steps", 29, 18);
flat("p2", 26, 24);
export const FLIGHTS = [32, 32, 33, 33, 34, 30, 42, 54];
FLIGHTS.forEach((n, i) => {
  stairs(`f${i}`, n, i < 5 ? 23 : 21, i >= 5);
  if (i < 7) flat(`p${i + 3}`, i < 5 ? 7 : 6, i < 5 ? 23 : 21);
});
flat("p10", 28, 36);
stairs("hall-steps", 9, 18);
flat("hall-terrace", 62, 23);
export const S_END = s,
  Y_TOP = y;
export const seg = (name: string) => SEGS.find((g) => g.name === name)!;
const mid = (g: Seg) => (g.s0 + g.s1) / 2;

/* Landmarks (s, floor y). */
export const LM = {
  boai: { s: seg("boai-terrace").s0 + 7, y: seg("boai-terrace").y0 },
  gate: { s: mid(seg("gate-podium")), y: seg("gate-podium").y0 },
  pavilion: { s: seg("p2").s0 + 13, y: seg("p2").y0 },
  hall: { s: seg("hall-terrace").s0 + 4 + 12.5, y: Y_TOP + 0.6 },
  tomb: { s: seg("hall-terrace").s0 + 4 + 12.5 + 26.2, y: Y_TOP + 0.6 },
  plaza: { s: mid(seg("plaza")), y: seg("plaza").y0 },
};

export function axisY(s: number) {
  if (s <= 0) return 0;
  for (const g of SEGS) if (s <= g.s1) return g.y0 + ((g.y1 - g.y0) * (s - g.s0)) / (g.s1 - g.s0);
  return Y_TOP;
}
export function zoneHW(s: number) {
  if (s < 0) return 6;
  if (s < 28) return Math.sqrt(Math.max(0, 28 * 28 - (28 - s) ** 2));
  for (const g of SEGS) if (s >= g.s0 && s <= g.s1) return g.kind === "ramp" ? 6 : g.hw;
  return 0;
}
/** Enclosure wall (the bell outline): flares at the gate line, rounds off behind the tomb. */
const S_GATE = LM.gate.s,
  S_TOP = LM.tomb.s + 16;
export function encHW(s: number) {
  if (s < S_GATE || s > S_TOP) return -1;
  const t = (s - S_GATE) / (S_TOP - S_GATE);
  let hw = 46 + 22 * Math.exp(-Math.pow(t / 0.1, 2));
  if (t > 0.8) hw *= Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.8) / 0.2, 2)));
  return hw;
}
/** Half width of the formal, landscaped zone; beyond it the natural hillside takes over. */
function formalHW(s: number) {
  if (s < -10) return 8;
  if (s < 30) return 34;
  if (s < 54) return 22;
  if (s < seg("mudao").s1) return 26;
  if (s < S_GATE) return 52;
  const e = encHW(s);
  return e > 0 ? e + 4 : 24;
}
const SM: number[] = [];
for (let i = 0; i <= 900; i++) {
  let acc = 0,
    n = 0;
  for (let k = -24; k <= 24; k += 2) {
    acc += axisY(i - 100 + k);
    n++;
  }
  SM.push(acc / n);
}
const smoothY = (s: number) => {
  const f = Math.min(899, Math.max(0, s + 100)),
    i = Math.floor(f),
    t = f - i;
  return SM[i] * (1 - t) + SM[i + 1] * t;
};

/* The procedural hill covers the near grid (|x| <= NEAR_X, NEAR_S0 <= s <= NEAR_S1); towards its edges it blends
 * into the real terrain (region.ts), so the two meet without a seam. */
const NEAR_X = 220,
  NEAR_S0 = -90,
  NEAR_S1 = 660;

/** 0 at the centre of the near grid, 1 on a rounded rectangle just inside its edge. */
function nearShape(x: number, s: number) {
  const u = Math.abs(x) / (NEAR_X - 5),
    v = Math.abs(s - (NEAR_S0 + NEAR_S1) / 2) / ((NEAR_S1 - NEAR_S0) / 2 - 5);
  return Math.pow(u ** 4 + v ** 4, 0.25);
}

export function groundY(x: number, s: number) {
  const own = siteGroundY(x, s);
  const real = regionY(x, LM.hall.s - s);
  if (real === null) return own;
  const m =
    (1 - smooth(120, NEAR_X - 15, Math.abs(x))) *
    smooth(NEAR_S0 + 5, NEAR_S0 + 60, s) *
    (1 - smooth(NEAR_S1 - 100, NEAR_S1 - 10, s));
  return m * own + (1 - m) * real;
}

function siteGroundY(x: number, s: number) {
  const ax = Math.abs(x),
    f = formalHW(s);
  const w = smooth(f, f + 26, ax);
  let yy = (1 - w) * (axisY(s) - 0.3) + w * (smoothY(s) - 1.2);
  // The axis runs along a spur: beyond the formal zone the hillside takes the real rise and fall across it,
  // measured from the formal edge, while heights on the axis itself stay those of the recorded steps.
  const dz = LM.hall.s - s,
    side = regionY(x, dz),
    edge = regionY(Math.sign(x) * f, dz);
  const relief =
    side !== null && edge !== null
      ? side - edge + 0.8 * Math.sin(x * 0.047 - s * 0.031)
      : 2.4 * Math.sin(x * 0.021 + s * 0.013) +
        1.6 * Math.sin(x * 0.047 - s * 0.031) +
        0.0005 * Math.max(0, ax - 70) ** 2;
  yy += w * relief;
  if (Math.hypot(x, s - LM.tomb.s) < 10.6) yy -= 4;
  const back = s - (LM.tomb.s + 14);
  if (back > 0) yy += 0.5 * back * smooth(0, 20, back) + 0.0015 * back * back;
  if (s < -10) yy -= 0.03 * (-10 - s);
  return yy;
}

/* ───────── terrain and planting ───────── */
function terrain(b: HeritageBuilder) {
  const xs: number[] = [];
  for (let i = 0; i <= 150; i++) {
    const u = i / 75 - 1;
    xs.push(NEAR_X * Math.sign(u) * Math.pow(Math.abs(u), 1.55));
  }
  const ss: number[] = [];
  for (let v = NEAR_S0; v <= NEAR_S1; v += 2) ss.push(v);
  const nx = xs.length,
    pos: number[] = [],
    uv: number[] = [];
  for (const sv of ss)
    for (const xv of xs) {
      pos.push(xv, groundY(xv, sv), zOf(sv));
      uv.push(xv / 6, sv / 6);
    }
  const inner: number[] = [],
    outer: number[] = [];
  for (let j = 0; j < ss.length - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i,
        bb = a + 1,
        c = a + nx,
        d = c + 1;
      const cxm = Math.abs((xs[i] + xs[i + 1]) / 2),
        sm = (ss[j] + ss[j + 1]) / 2;
      const tgt = cxm < formalHW(sm) + 3 ? inner : outer;
      tgt.push(a, bb, c, bb, d, c);
    }
  for (const [idx, mat] of [
    [inner, "lawn"],
    [outer, "forest"],
  ] as [number[], string][]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    b.add(g, mat, -1, { lift: 0, shade: mat === "lawn" ? 0.95 : 0.8 });
    g.dispose();
  }
  regionTerrain(b);
}

/* ───────── the real terrain beyond the site ───────── */
// THREE.Color parses hex as sRGB and stores linear values, matching the palette materials.
const SRGB = (hex: string) => new THREE.Color(hex);
const FIELD = SRGB("#b9b48b"),
  HILL = SRGB("#7c8c52"),
  ROCK = SRGB("#9c9681"),
  // The near grid's "forest" ground (palette #38592c at shade 0.8), so the two meet in the same colour.
  WOOD = SRGB("#38592c").multiplyScalar(0.8);

/** One grid as land and water meshes; `under(x, dz)` gives the height for vertices inside the finer layer it
 * surrounds (sunk below that layer), and triangles wholly inside `inner` are left out. */
function gridMeshes(
  b: HeritageBuilder,
  g: Grid,
  inside: (x: number, dz: number) => boolean,
  inner: (x: number, dz: number) => boolean,
  under: (x: number, dz: number, h: number) => number,
) {
  const n = g.size,
    step = (2 * g.half) / (n - 1),
    hz = zOf(LM.hall.s);
  const pos = new Float32Array(n * n * 3),
    col = new Float32Array(n * n * 3),
    uv = new Float32Array(n * n * 2),
    wpos = new Float32Array(n * n * 3);
  const c = new THREE.Color();
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = -g.half + i * step,
        dz = -g.half + j * step;
      const h = inside(x, dz) ? under(x, dz, g.h[k]) : g.h[k];
      pos.set([x, h, hz + dz], k * 3);
      wpos.set([x, g.surface[k], hz + dz], k * 3);
      uv.set([x / 40, dz / 40], k * 2);
      // Colour: fields on the plain, scrub on the hills, bare rock where steep; dark planting near the site.
      const asl = g.h[k] + 84;
      const gx =
          (g.h[j * n + Math.min(n - 1, i + 1)] - g.h[j * n + Math.max(0, i - 1)]) / (2 * step),
        gz = (g.h[Math.min(n - 1, j + 1) * n + i] - g.h[Math.max(0, j - 1) * n + i]) / (2 * step);
      const slope = Math.hypot(gx, gz);
      c.copy(FIELD)
        .lerp(HILL, smooth(20, 60, asl))
        .lerp(ROCK, smooth(0.35, 0.7, slope));
      c.lerp(WOOD, 1 - smooth(0.9, 3.2, nearShape(x, LM.hall.s - dz)));
      col.set([c.r, c.g, c.b], k * 3);
    }
  const land: number[] = [],
    water: number[] = [];
  const xOf = (k: number) => -g.half + (k % n) * step,
    zOfK = (k: number) => -g.half + Math.floor(k / n) * step;
  const skip = (a: number, bb: number, cc: number) =>
    [a, bb, cc].every((k) => inner(xOf(k), zOfK(k)));
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i,
        bb = a + 1,
        cc = a + n,
        d = cc + 1;
      for (const [p, q, r] of [
        [a, cc, bb],
        [bb, cc, d],
      ]) {
        if (skip(p, q, r)) continue;
        land.push(p, q, r);
        if (g.surface[p] && g.surface[q] && g.surface[r]) water.push(p, q, r);
      }
    }
  for (const [idx, mat, p] of [
    [land, "land", pos],
    [water, "water", wpos],
  ] as [number[], string, Float32Array][]) {
    if (!idx.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(p, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    b.add(geo, mat, -1, { lift: 0, keepColor: mat === "land" });
    geo.dispose();
  }
}

/** Young pines scattered over the hills: Zijin Mountain was replanted from 1928, so in 1931 the slopes beyond the
 * mausoleum park carry saplings, thinning with distance. */
function saplings(b: HeritageBuilder, g: Grid, sNear: (dz: number) => number) {
  let seed = 7;
  const hz = zOf(LM.hall.s);
  for (let x = -1300; x <= 1300; x += 20)
    for (let dz = -1300; dz <= 1500; dz += 20) {
      seed++;
      const px = x + (variation(seed * 2.3) - 0.5) * 18,
        pz = dz + (variation(seed * 4.1) - 0.5) * 18,
        s = sNear(pz);
      const e = nearShape(px, s);
      if (e < 0.8) continue;
      const out = Math.max(Math.abs(px) - NEAR_X, NEAR_S0 - s, s - NEAR_S1, 0);
      const density = 0.7 * (1 - smooth(0, 1200, out)) * smooth(0.8, 1, e);
      if (variation(seed * 7.7) > density) continue;
      const h = sample(g, px, pz);
      if (h === null || h + 84 < 18 || nearRoad(px, pz, 3) || nearSite(px, pz, 3)) continue;
      const k = 0.8 + variation(seed * 5.3) * 0.9;
      b.cylinder(
        0.02,
        1.6 * k,
        4.2 * k,
        [px, groundY(px, s) + 2.3 * k, hz + pz],
        "forest",
        -1,
        { lift: 0, shade: 0.6 + variation(seed * 3.7) * 0.25, tint: [0.85, 0.95, 0.85] },
        5,
      );
    }
}

function regionTerrain(b: HeritageBuilder) {
  const r = getRegion();
  if (!r) return;
  const sNear = (dz: number) => LM.hall.s - dz;
  const inNear = (x: number, dz: number, pad: number) =>
    Math.abs(x) < NEAR_X - pad && sNear(dz) > NEAR_S0 + pad && sNear(dz) < NEAR_S1 - pad;
  gridMeshes(
    b,
    r.core,
    (x, dz) => inNear(x, dz, 0),
    (x, dz) => inNear(x, dz, 30),
    (x, dz, h) => Math.min(h, groundY(x, sNear(dz))) - 2,
  );
  saplings(b, r.core, sNear);
  const ch = r.core.half;
  gridMeshes(
    b,
    r.far,
    (x, dz) => Math.abs(x) < ch && Math.abs(dz) < ch,
    (x, dz) => Math.abs(x) < ch - 130 && Math.abs(dz) < ch - 130,
    (x, dz, h) => Math.min(h, sample(r.core, x, dz) ?? h) - 3,
  );
}

function treeClear(x: number, s: number) {
  const ax = Math.abs(x);
  if (s < 0 && (nearRoad(x, LM.hall.s - s, 4) || nearSite(x, LM.hall.s - s, 4))) return true;
  if (s < 30) {
    if (Math.hypot(x, 28 - s) < 34) return true;
    return s < -8 ? ax < 10 : false;
  }
  if (s < 54) return ax < 20;
  if (s < seg("mudao").s1) return ax < 24;
  if (s < S_GATE) return ax < 52;
  if (Math.hypot(x, s - LM.tomb.s) < 18) return true;
  const e = encHW(s);
  if (e > 0 && Math.abs(ax - e) < 3) return true;
  if (s > seg("hall-terrace").s0 - 2 && s < LM.tomb.s + 12) return ax < 27;
  // Allow for the full overhang of broadleaf crowns along the upper stair flights.
  const clearance = s >= seg("f0").s0 && s <= seg("p10").s1 ? 7 : 5;
  return ax < zoneHW(s) + clearance;
}

/** Broadleaf canopy, or a dark conifer, low-poly but with a believable silhouette. */
function forestTree(b: HeritageBuilder, x: number, s: number, seed: number, start = -1) {
  const gy = groundY(x, s),
    z = zOf(s),
    v = variation(seed);
  if (v < 0.3) {
    const h = 9 + variation(seed + 1) * 7;
    b.cylinder(0.18, 0.3, 2.2, [x, gy + 1, z], "wood", start, { lift: 0 }, 5);
    b.cylinder(
      0.02,
      h * 0.28,
      h * 0.75,
      [x, gy + 1.6 + h * 0.37, z],
      "forest",
      start,
      { lift: 0, shade: 0.62 + variation(seed + 2) * 0.2, tint: [0.82, 0.95, 0.85] },
      7,
    );
  } else {
    const r = 3.2 + variation(seed + 3) * 2.6,
      hh = 2.4 + variation(seed + 4) * 2,
      tr = 2 + variation(seed + 5) * 2.5;
    b.cylinder(0.16, 0.26, tr + 0.8, [x, gy + (tr + 0.8) / 2, z], "wood", start, { lift: 0 }, 5);
    b.blob([x, gy + tr + hh * 0.8, z], [r, hh, r * 0.92], "forest", start, {
      lift: 0,
      r: [0, v * 6, 0],
      shade: 0.75 + variation(seed + 6) * 0.35,
      tint: [0.9 + variation(seed + 7) * 0.15, 1, 0.82],
    });
    if (variation(seed + 8) > 0.45)
      b.blob(
        [x + r * 0.45, gy + tr + hh * 1.25, z - r * 0.3],
        [r * 0.62, hh * 0.7, r * 0.6],
        "forest",
        start,
        { lift: 0, shade: 0.85 + variation(seed + 9) * 0.3, tint: [0.95, 1, 0.85] },
      );
  }
}
/** Tiered, broad, drooping cedar. */
function cedar(b: HeritageBuilder, x: number, s: number, seed: number, start: number) {
  const gy = groundY(x, s),
    z = zOf(s),
    h = 14 + variation(seed) * 5;
  b.cylinder(
    0.25,
    0.45,
    h * 0.45,
    [x, gy + h * 0.22, z],
    "wood",
    start,
    { lift: 0.5, duration: 0.012 },
    6,
  );
  for (let i = 0; i < 5; i++) {
    const t = i / 5,
      r = (1 - t) * 4.2 + 0.6,
      yy = gy + 2.5 + t * h * 0.78;
    b.cylinder(
      r * 0.35,
      r,
      h * 0.2,
      [x, yy, z],
      "forest",
      start + 0.002 * i,
      {
        lift: 0.5,
        duration: 0.012,
        shade: 0.55 + variation(seed + i) * 0.12,
        tint: [0.8, 0.95, 0.95],
        r: [0, i, 0],
      },
      8,
    );
  }
}
/** Narrow columnar juniper. */
function juniper(b: HeritageBuilder, x: number, s: number, seed: number, start: number) {
  const gy = groundY(x, s),
    z = zOf(s),
    h = 6 + variation(seed) * 3;
  b.blob(
    [x, gy + h * 0.5, z],
    [1.3, h * 0.55, 1.3],
    "hedge",
    start,
    { lift: 0.4, duration: 0.012, shade: 0.7 + variation(seed + 1) * 0.15 },
    1,
  );
}

function forest(b: HeritageBuilder) {
  let seed = 0;
  for (let gx = -215; gx <= 215; gx += 8)
    for (let gs = -80; gs <= 650; gs += 8) {
      seed++;
      const x = gx + (variation(seed * 3.1) - 0.5) * 7,
        sv = gs + (variation(seed * 5.7) - 0.5) * 7;
      if (treeClear(x, sv)) continue;
      // Thin out towards the edge of the near grid, so the planted park fades into the open hills around it.
      if (variation(seed * 9.3) > 1 - 0.85 * smooth(0.6, 1, nearShape(x, sv))) continue;
      forestTree(b, x, sv, seed * 11);
    }
}

/* ───────── paving, steps, platforms ───────── */
const slab = (
  b: HeritageBuilder,
  size: Point,
  p: Point,
  mat: string,
  start: number,
  o: Parameters<HeritageBuilder["add"]>[3] = {},
) =>
  b.add(
    b.geo(`wb:${size.map((v) => v.toFixed(3)).join(",")}`, () =>
      worldBox(size[0], size[1], size[2]),
    ),
    mat,
    start,
    { ...o, p },
  );

function platform(b: HeritageBuilder, g: Seg, start: number) {
  const len = g.s1 - g.s0;
  slab(b, [2 * g.hw, 4, len + 0.02], [0, g.y0 - 2, zOf(mid(g))], "granite", start, {
    duration: 0.02,
    lift: 0.6,
    shade: 0.93,
  });
  for (const sg of [-1, 1])
    slab(
      b,
      [0.6, 0.3, len],
      [sg * (g.hw + 0.3), g.y0 + 0.1, zOf(mid(g))],
      "granite",
      start + 0.004,
      { shade: 0.86 },
    );
}

const LANES: [number, number][] = [
  [-21, -9.4],
  [-7, 7],
  [9.4, 21],
];
function flight(b: HeritageBuilder, g: Seg, start: number, dur: number) {
  for (let i = 0; i < g.n; i++) {
    const top = g.y0 + (i + 1) * RISE,
      sc = g.s0 + (i + 0.5) * TREAD;
    const parts: [number, number][] = g.lanes ? LANES : [[-g.hw, g.hw]];
    // Dark riser mass with a thin bright tread cap that overhangs slightly (nosing) so every step reads.
    for (const [x0, x1] of parts) {
      const st = start + (dur * i) / g.n;
      slab(
        b,
        [x1 - x0, 4, TREAD + 0.008],
        [(x0 + x1) / 2, top - 0.05 - 2, zOf(sc)],
        "granite",
        st,
        { duration: 0.007, lift: 0.35, shade: 0.6 + (i % 2) * 0.04 },
      );
      slab(
        b,
        [x1 - x0, 0.07, TREAD + 0.05],
        [(x0 + x1) / 2, top - 0.035, zOf(sc) + 0.03],
        "granite",
        st,
        { duration: 0.007, lift: 0.35, shade: 1.08 + (i % 2) * 0.05 },
      );
    }
  }
  const len = g.s1 - g.s0,
    ang = Math.atan2(g.y1 - g.y0, len),
    L = Math.hypot(len, g.y1 - g.y0);
  for (const sg of [-1, 1])
    slab(
      b,
      [1, 1.4, L],
      [sg * (g.hw + 0.5), (g.y0 + g.y1) / 2 + 0.2, zOf(mid(g))],
      "granite",
      start,
      { r: [ang, 0, 0], duration: dur, lift: 0.5, shade: 0.88 },
    );
  if (g.lanes) {
    // Two planted dividers split these flights into three lanes; stone balustrades run along both sides.
    for (const sg of [-1, 1]) {
      const xc = sg * 8.2;
      slab(b, [2.4, 1.2, L], [xc, (g.y0 + g.y1) / 2 - 0.1, zOf(mid(g))], "granite", start, {
        r: [ang, 0, 0],
        duration: dur,
        lift: 0.4,
        shade: 0.9,
      });
      for (const e of [-1, 1])
        slab(
          b,
          [0.25, 0.6, L],
          [xc + e * 1.08, (g.y0 + g.y1) / 2 + 0.72, zOf(mid(g))],
          "granite",
          start + dur * 0.5,
          { r: [ang, 0, 0], duration: dur * 0.5, shade: 0.97 },
        );
      slab(
        b,
        [1.9, 0.9, L - 0.4],
        [xc, (g.y0 + g.y1) / 2 + 0.85, zOf(mid(g))],
        "hedge",
        start + dur,
        { r: [ang, 0, 0], duration: 0.01, lift: 0.2, shade: 0.85 },
      );
      balustrade(b, sg * (g.hw + 0.5), g.s0, g.s1, g.y0 + 0.6, g.y1 + 0.6, start + dur * 0.8);
    }
  }
}

/** Stone balustrade: posts, a moulded top rail and a bottom rail, following a slope if y0 != y1. */
function balustrade(
  b: HeritageBuilder,
  x: number,
  s0: number,
  s1: number,
  y0: number,
  y1: number,
  start: number,
  alongX = false,
  zFix = 0,
) {
  const len = s1 - s0,
    n = Math.max(1, Math.round(len / 2.1));
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      sv = s0 + len * t,
      yy = y0 + (y1 - y0) * t;
    const p: Point = alongX ? [sv, yy + 0.55, zFix] : [x, yy + 0.55, zOf(sv)];
    b.box([0.32, 1.1, 0.32], p, "granite", start + t * 0.008, { shade: 1.02 });
    b.sphere([p[0], yy + 1.18, p[2]], [0.15, 0.13, 0.15], "granite", start + t * 0.008 + 0.001);
  }
  const ang = alongX ? 0 : Math.atan2(y1 - y0, len),
    L = Math.hypot(len, y1 - y0);
  for (const [h, th] of [
    [0.95, 0.2],
    [0.18, 0.22],
  ] as [number, number][]) {
    const p: Point = alongX
      ? [(s0 + s1) / 2, (y0 + y1) / 2 + h, zFix]
      : [x, (y0 + y1) / 2 + h, zOf((s0 + s1) / 2)];
    slab(b, alongX ? [L, th, 0.22] : [0.22, th, L], p, "granite", start + 0.004, {
      r: alongX ? [0, 0, 0] : [ang, 0, 0],
      shade: 0.98,
    });
  }
  for (let i = 0; i < n * 3; i++) {
    const t = (i + 0.5) / (n * 3),
      sv = s0 + len * t,
      yy = y0 + (y1 - y0) * t;
    b.cylinder(
      0.06,
      0.08,
      0.7,
      alongX ? [sv, yy + 0.55, zFix] : [x, yy + 0.55, zOf(sv)],
      "granite",
      start + 0.006,
      { shade: 0.96 },
      6,
    );
  }
}

/* ───────── fittings ───────── */
/** Carved ornamental column (huabiao), about 12.6 m. */
function huabiao(b: HeritageBuilder, x: number, yb: number, z: number, start: number) {
  slab(b, [2.6, 0.7, 2.6], [x, yb + 0.35, z], "granite", start, { shade: 0.96 });
  slab(b, [2.1, 0.6, 2.1], [x, yb + 1.0, z], "granite", start + 0.002, { shade: 1 });
  b.cylinder(0.62, 0.62, 0.35, [x, yb + 1.45, z], "granite", start + 0.003, {}, 16);
  b.cylinder(
    0.5,
    0.56,
    8.9,
    [x, yb + 6.05, z],
    "granite",
    start + 0.005,
    { duration: 0.02, lift: 1.5 },
    8,
  );
  const pts: Point[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40,
      a = t * TAU * 2.2;
    pts.push([x + Math.cos(a) * 0.55, yb + 2.4 + t * 6.6, z + Math.sin(a) * 0.55]);
  }
  b.tube(pts, 0.09, "granite", start + 0.008, { shade: 0.92 }, 80, 5);
  slab(b, [2.4, 0.55, 0.3], [x, yb + 9.2, z], "granite", start + 0.01, { shade: 0.98 });
  b.cylinder(0.95, 0.75, 0.45, [x, yb + 10.75, z], "granite", start + 0.012, {}, 16);
  b.cylinder(0.6, 0.95, 0.4, [x, yb + 11.15, z], "granite", start + 0.013, {}, 16);
  b.blob([x, yb + 11.85, z], [0.55, 0.7, 0.75], "granite", start + 0.015, {}, 1);
}
/** Bronze ding: round body, three legs, two upright handles. */
function ding(b: HeritageBuilder, x: number, yb: number, z: number, sc: number, start: number) {
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3;
    b.cylinder(
      0.12 * sc,
      0.16 * sc,
      1 * sc,
      [x + Math.cos(a) * 0.62 * sc, yb + 0.5 * sc, z + Math.sin(a) * 0.62 * sc],
      "bronze",
      start,
      {},
      8,
    );
  }
  b.cylinder(1.0 * sc, 0.8 * sc, 1.0 * sc, [x, yb + 1.35 * sc, z], "bronze", start + 0.002, {}, 20);
  b.cylinder(
    1.08 * sc,
    1.08 * sc,
    0.12 * sc,
    [x, yb + 1.86 * sc, z],
    "bronze",
    start + 0.003,
    {},
    20,
  );
  for (const sg of [-1, 1]) {
    const t = new THREE.TorusGeometry(0.3 * sc, 0.07 * sc, 6, 14, Math.PI);
    b.add(t, "bronze", start + 0.004, {
      p: [x + sg * 0.7 * sc, yb + 1.92 * sc, z],
      r: [0, Math.PI / 2, 0],
    });
    t.dispose();
  }
}
/** Guard room / rest room on the plaza: rolled-ridge flush-gable roof in blue tile; long side faces the axis. */
function lodge(b: HeritageBuilder, x: number, yb: number, z: number, rot: number, start: number) {
  const hw = 4.0,
    hd = 2.8,
    P = frame(x, z, rot, yb),
    PB = frame(x, z, rot + Math.PI, yb);
  for (let j = 0; j < 6; j++) {
    const st = start + j * 0.002;
    if (j < 4) {
      courseRun(b, P, rot, -hw, -0.75, hd - 0.3, 0.6, j * 0.6, 0.6, j, 1.6, st);
      courseRun(b, P, rot, 0.75, hw, hd - 0.3, 0.6, j * 0.6, 0.6, j, 1.6, st);
    } else courseRun(b, P, rot, -hw, hw, hd - 0.3, 0.6, j * 0.6, 0.6, j, 1.6, st);
    courseRun(b, PB, rot + Math.PI, -hw, hw, hd - 0.3, 0.6, j * 0.6, 0.6, j, 1.6, st);
    for (const sg of [-1, 1])
      b.box([0.6, 0.586, 2 * hd - 1.2], P(sg * (hw - 0.3), j * 0.6 + 0.3, 0), "granite", st, {
        r: [0, rot, 0],
        shade: 0.95,
      });
  }
  for (const F of [P, PB])
    b.box([2 * hw, 0.5, 0.6], F(0, 3.85, hd - 0.3), "granite", start + 0.012, {
      r: [0, rot, 0],
      shade: 0.93,
    });
  b.box([1.4, 2.3, 0.12], P(0, 1.15, hd - 0.28), "bronze", start + 0.013, {
    r: [0, rot, 0],
    shade: 0.6,
  });
  for (const sg of [-1, 1]) {
    const s = new THREE.Shape();
    s.moveTo(-hd - 0.1, 0);
    s.lineTo(hd + 0.1, 0);
    s.lineTo(0.35, 1.75);
    s.quadraticCurveTo(0, 2.0, -0.35, 1.75);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, 0, -0.3);
    b.add(g, "granite", start + 0.014, {
      p: P(sg * (hw - 0.3), 3.6, 0),
      r: [0, rot + Math.PI / 2, 0],
      shade: 0.98,
    });
    g.dispose();
  }
  for (const [F, a] of [
    [P, rot],
    [PB, rot + Math.PI],
  ] as [typeof P, number][])
    pentEave(b, {
      P: F,
      a,
      u0: -hw - 0.5,
      u1: hw + 0.5,
      vIn: 0.3,
      vOut: hd + 0.9,
      yIn: 5.35,
      yOut: 3.75,
      start: start + 0.016,
      k: 0.7,
      span: 0.02,
      cap: false,
    });
  const roll = new THREE.CylinderGeometry(0.42, 0.42, 2 * hw + 1, 12, 1, false, 0, Math.PI);
  roll.rotateZ(Math.PI / 2);
  b.add(roll, "blueTile", start + 0.03, { p: P(0, 5.3, 0), r: [0, rot, 0], shade: 1.05 });
  roll.dispose();
}

/** Ball-clipped evergreen and umbrella pine. */
const ballShrub = (b: HeritageBuilder, x: number, yb: number, z: number, st: number) =>
  b.blob([x, yb + 1.3, z], [1.5, 1.3, 1.5], "hedge", st, { lift: 0.3, shade: 0.85 }, 1);
function umbrellaPine(b: HeritageBuilder, x: number, yb: number, z: number, st: number) {
  b.cylinder(0.2, 0.3, 2, [x, yb + 1, z], "wood", st, { lift: 0.3 }, 6);
  b.blob(
    [x, yb + 3, z],
    [3.4, 1.7, 3.4],
    "forest",
    st + 0.002,
    { lift: 0.3, shade: 0.6, tint: [0.85, 1, 0.9] },
    1,
  );
}

/* ───────── enclosure wall ───────── */
function enclosure(b: HeritageBuilder, start: number) {
  const pts: [number, number][] = [];
  for (let x = 13.8; x <= encHW(S_GATE); x += 3) pts.push([x, S_GATE]);
  for (let sv = S_GATE + 1; sv <= S_TOP; sv += 2.5) {
    const e = encHW(sv);
    if (e < 1) break;
    pts.push([e, sv]);
  }
  pts.push([0, S_TOP]);
  for (const sg of [-1, 1])
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, s0] = pts[i],
        [x1, s1] = pts[i + 1],
        xm = (sg * (x0 + x1)) / 2,
        sm = (s0 + s1) / 2;
      const len = Math.hypot(x1 - x0, s1 - s0),
        ang = Math.atan2(sg * (x1 - x0), -(s1 - s0));
      const gy = groundY(xm, sm);
      const st = start + (i / pts.length) * 0.025;
      slab(b, [0.9, 2.9, len + 0.06], [xm, gy + 0.95, zOf(sm)], "granite", st, {
        r: [0, ang, 0],
        shade: 0.92,
        duration: 0.006,
        lift: 0.4,
      });
      slab(b, [1.25, 0.3, len + 0.1], [xm, gy + 2.5, zOf(sm)], "blueTile", st + 0.003, {
        r: [0, ang, 0],
        shade: 0.9,
        duration: 0.006,
      });
    }
}

/* ───────── everything along the axis ───────── */
export function landscape(b: HeritageBuilder) {
  terrain(b);
  forest(b);
}

export function siteWorks(b: HeritageBuilder) {
  platform(b, seg("p10"), T.hallBase);
  flight(b, seg("hall-steps"), T.hallBase + 0.008, 0.006);
  {
    const g = seg("hall-terrace"),
      cut0 = LM.tomb.s - 10.5,
      cut1 = LM.tomb.s + 10.5;
    platform(b, { ...g, s1: cut0 }, T.hallBase + 0.012);
    for (const sg of [-1, 1])
      slab(
        b,
        [g.hw - 10.5, 4, cut1 - cut0],
        [(sg * (g.hw + 10.5)) / 2, g.y0 - 2, zOf((cut0 + cut1) / 2)],
        "granite",
        T.hallBase + 0.014,
        { duration: 0.02, lift: 0.6, shade: 0.93 },
      );
    platform(b, { ...g, s0: cut1 }, T.hallBase + 0.016);
  }
  const up = ["f5", "p8", "f6", "p9", "f7"];
  up.forEach((n, i) => {
    const g = seg(n),
      st = T.topFlights + i * 0.0065;
    g.kind === "flat" ? platform(b, g, st) : flight(b, g, st, 0.006);
  });
  const low = ["p2", "f0", "p3", "f1", "p4", "f2", "p5", "f3", "p6", "f4", "p7"];
  low.forEach((n, i) => {
    const g = seg(n),
      st = T.phase2 + i * 0.011;
    g.kind === "flat" ? platform(b, g, st) : flight(b, g, st, 0.009);
  });
  flight(b, seg("p2-steps"), T.phase2End - 0.012, 0.01);
  platform(b, seg("plaza"), T.plaza);
  flight(b, seg("p1-steps"), T.plaza + 0.004, 0.008);
  flight(b, seg("gate-steps"), T.plaza + 0.008, 0.008);
  platform(b, seg("gate-podium"), T.plaza + 0.014);
  flight(b, seg("boai-steps"), T.boaiSite, 0.008);
  platform(b, seg("boai-terrace"), T.boaiSite + 0.006);
  const moon = new THREE.Shape();
  moon.moveTo(-28, 0);
  moon.absarc(0, 0, 28, Math.PI, 2 * Math.PI, false);
  moon.closePath();
  const mg = new THREE.ExtrudeGeometry(moon, {
    depth: 1.5,
    bevelEnabled: false,
    curveSegments: 40,
  });
  mg.rotateX(-Math.PI / 2);
  b.add(mg, "paving", T.boaiSite - 0.006, { p: [0, -1.5, zOf(28)], lift: 0.4, duration: 0.012 });
  mg.dispose();

  const p10 = seg("p10");
  for (const sg of [-1, 1]) {
    balustrade(
      b,
      0,
      sg * 21.6,
      sg * 36,
      p10.y0 + 0,
      p10.y0,
      T.hallBase + 0.03,
      true,
      zOf(p10.s0) - 0.3,
    );
    balustrade(b, sg * 36.2, p10.s0, p10.s1, p10.y0, p10.y0, T.hallBase + 0.032);
    for (const n of ["p8", "p9"]) {
      const g = seg(n);
      balustrade(b, sg * (g.hw + 0.5), g.s0, g.s1, g.y0 + 0.6, g.y0 + 0.6, T.topFlights + 0.03);
    }
    for (const n of ["p8", "p9"]) {
      const g = seg(n);
      slab(
        b,
        [2.4, 0.9, g.s1 - g.s0],
        [sg * 8.2, g.y0 + 0.45, zOf(mid(g))],
        "granite",
        T.topFlights + 0.03,
        { shade: 0.92 },
      );
      slab(
        b,
        [1.9, 0.8, g.s1 - g.s0 - 0.3],
        [sg * 8.2, g.y0 + 1.2, zOf(mid(g))],
        "hedge",
        T.topFlights + 0.035,
        { lift: 0.2, shade: 0.85 },
      );
    }
    slab(
      b,
      [3, 1.4, p10.s1 - p10.s0 - 2],
      [sg * 39.5, p10.y0 + 0.7, zOf(mid(p10))],
      "hedge",
      T.hallBase + 0.035,
      { lift: 0.3, shade: 0.8 },
    );
  }
  const ht = seg("hall-terrace");
  for (const sg of [-1, 1]) huabiao(b, sg * 20, ht.y0, zOf(ht.s0 + 2.2), T.hallDetail + 0.01);
  for (const sg of [-1, 1]) ding(b, sg * 10, p10.y0, zOf(p10.s0 + 11), 0.85, T.hallDetail + 0.02);
  const p5 = seg("p5");
  ding(b, 0, p5.y0, zOf(mid(p5)), 1.2, T.phase2End - 0.02);

  const pl = seg("plaza"),
    py = pl.y0,
    pz = zOf(mid(pl)),
    plen = pl.s1 - pl.s0;
  for (const sg of [-1, 1]) {
    for (const half of [-1, 1]) {
      const lx = sg * 26,
        lz = pz + half * (plen / 4),
        lw = 18,
        ld = plen / 2 - 4;
      slab(b, [lw, 0.25, ld], [lx, py + 0.12, lz], "lawn", T.plaza + 0.01, {
        lift: 0.2,
        shade: 0.9,
      });
      for (const e of [-1, 1]) {
        slab(b, [lw, 0.6, 0.7], [lx, py + 0.3, lz + (e * ld) / 2], "hedge", T.plaza + 0.012, {
          lift: 0.2,
          shade: 0.8,
        });
        slab(b, [0.7, 0.6, ld], [lx + (e * lw) / 2, py + 0.3, lz], "hedge", T.plaza + 0.012, {
          lift: 0.2,
          shade: 0.8,
        });
      }
    }
    for (let i = 0; i < 5; i++)
      ballShrub(
        b,
        sg * (19.5 + i * 3.6),
        py + 0.25,
        pz + (i % 2 ? -1 : 1) * (plen / 4),
        T.plaza + 0.014 + i * 0.001,
      );
    for (let i = 0; i < 3; i++)
      umbrellaPine(
        b,
        sg * (23 + (i % 2) * 7),
        py + 0.25,
        pz + ((i - 1) * plen) / 4 + (i === 1 ? 0 : i ? -2 : 2),
        T.plaza + 0.016 + i * 0.001,
      );
    lodge(b, sg * 40.5, py, pz, sg > 0 ? -Math.PI / 2 : Math.PI / 2, T.houses);
  }
  enclosure(b, T.walls);
}

/** The tomb road: concrete centre road, asphalt side roads, rows of cedar and juniper. */
export function mudao(b: HeritageBuilder) {
  const g = seg("mudao"),
    len = g.s1 - g.s0,
    ang = Math.atan2(g.y1 - g.y0, len),
    L = Math.hypot(len, g.y1 - g.y0),
    ym = (g.y0 + g.y1) / 2,
    zm = zOf(mid(g));
  slab(b, [12, 0.6, L], [0, ym - 0.25, zm], "paving", T.mudao, {
    r: [ang, 0, 0],
    duration: 0.012,
    lift: 0.3,
  });
  for (const sg of [-1, 1]) {
    slab(b, [4.2, 0.5, L], [sg * 15.7, ym - 0.25, zm], "asphalt", T.mudao + 0.004, {
      r: [ang, 0, 0],
      duration: 0.012,
      lift: 0.3,
    });
    for (const xe of [6.2, 13.5, 17.9])
      slab(b, [0.3, 0.6, L], [sg * xe, ym - 0.15, zm], "granite", T.mudao + 0.006, {
        r: [ang, 0, 0],
        duration: 0.01,
        shade: 0.9,
      });
  }
  let seed = 500;
  for (let sv = g.s0 + 5; sv < g.s1 - 3; sv += 8)
    for (const sg of [-1, 1]) cedar(b, sg * 9.9, sv, seed++, T.trees + ((sv - g.s0) / len) * 0.03);
  for (let sv = g.s0 + 3; sv < g.s1 - 2; sv += 5)
    for (const sg of [-1, 1])
      for (const xr of [12.2, 19.6])
        juniper(b, sg * xr, sv, seed++, T.trees + 0.005 + ((sv - g.s0) / len) * 0.03);
}
