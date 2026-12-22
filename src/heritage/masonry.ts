import * as THREE from "three";
import { HeritageBuilder } from "./builder";
import { variation, slab2D, type Frame } from "./geom";

/** One masonry course along a facade, broken into dressed blocks with staggered joints. */
export function courseRun(
  b: HeritageBuilder,
  P: Frame,
  a: number,
  u0: number,
  u1: number,
  v: number,
  thick: number,
  y: number,
  ch: number,
  j: number,
  bw: number,
  start: number,
  mat = "granite",
  shade = 1,
) {
  const w = u1 - u0;
  if (w < 0.08) return;
  const n = Math.max(1, Math.round(w / bw) + (j % 2 && w > bw * 1.2 ? 1 : 0)),
    bwid = w / n;
  for (let i = 0; i < n; i++) {
    b.box([bwid - 0.014, ch - 0.014, thick], P(u0 + (i + 0.5) * bwid, y + ch / 2, v), mat, start, {
      r: [0, a, 0],
      shade: shade * (0.95 + variation(j * 31 + i * 7 + u0 * 3.1) * 0.07),
      duration: 0.008,
      lift: 0.3,
    });
  }
}

function subtract(segs: [number, number][], g0: number, g1: number) {
  const out: [number, number][] = [];
  for (const [a, b] of segs) {
    if (g1 <= a || g0 >= b) {
      out.push([a, b]);
      continue;
    }
    if (g0 > a) out.push([a, g0]);
    if (g1 < b) out.push([g1, b]);
  }
  return out;
}

export type Opening = { x: number; r: number; spring: number; pad?: number };

/** A coursed wall with true arched voids; above each void a single carved arch block closes the opening. */
export function arcade(
  b: HeritageBuilder,
  P: Frame,
  a: number,
  o: {
    halfW: number;
    thick: number;
    v: number;
    y0?: number;
    ch?: number;
    n: number;
    openings?: Opening[];
    start: number;
    step: number;
    bw?: number;
    mat?: string;
    shade?: number;
  },
) {
  const ch = o.ch ?? 0.6,
    y0 = o.y0 ?? 0,
    mat = o.mat ?? "granite";
  const ops = (o.openings ?? []).map((op) => ({
    ...op,
    pad: op.pad ?? 0.45,
    top: op.spring + Math.ceil((op.r + 0.35) / ch),
  }));
  for (let j = 0; j < o.n; j++) {
    let segs: [number, number][] = [[-o.halfW, o.halfW]];
    for (const op of ops) {
      if (j < op.spring) segs = subtract(segs, op.x - op.r, op.x + op.r);
      else if (j < op.top) segs = subtract(segs, op.x - op.r - op.pad, op.x + op.r + op.pad);
    }
    for (const [u0, u1] of segs)
      courseRun(
        b,
        P,
        a,
        u0,
        u1,
        o.v,
        o.thick,
        y0 + j * ch,
        ch,
        j,
        o.bw ?? 2.2,
        o.start + j * o.step,
        mat,
        o.shade ?? 1,
      );
  }
  for (const op of ops) {
    const H = (op.top - op.spring) * ch,
      r = op.r,
      pad = op.pad;
    const s = new THREE.Shape();
    s.moveTo(-(r + pad), 0);
    s.lineTo(-r, 0);
    s.absarc(0, 0, r, Math.PI, 0, true);
    s.lineTo(r + pad, 0);
    s.lineTo(r + pad, H);
    s.lineTo(-(r + pad), H);
    s.closePath();
    const g = slab2D(s, o.thick, 28);
    b.add(g, mat, o.start + op.spring * o.step, {
      p: P(op.x, y0 + op.spring * ch, o.v),
      r: [0, a, 0],
      duration: o.step * 3,
      lift: 0.3,
      shade: o.shade ?? 1,
    });
    g.dispose();
  }
}

/** A raised, carved surround framing an arched opening, with keystone and cloud scrolls. */
export function archSurround(
  b: HeritageBuilder,
  P: Frame,
  a: number,
  o: {
    x: number;
    ySpring: number;
    yFloor?: number;
    r: number;
    v: number;
    w?: number;
    start: number;
    mat?: string;
    scrolls?: boolean;
    depth?: number;
  },
) {
  const w = o.w ?? 0.38,
    d = o.depth ?? 0.16,
    mat = o.mat ?? "granite",
    yF = o.yFloor ?? 0,
    { x, r } = o;
  const s = new THREE.Shape();
  s.moveTo(-(r + w), 0);
  s.absarc(0, 0, r + w, Math.PI, 0, true);
  s.lineTo(r, 0);
  s.absarc(0, 0, r, 0, Math.PI, false);
  s.closePath();
  const g = slab2D(s, d, 32);
  b.add(g, mat, o.start, { p: P(x, o.ySpring, o.v + d / 2), r: [0, a, 0], shade: 1.02 });
  g.dispose();
  const jh = o.ySpring - yF;
  for (const sg of [-1, 1])
    b.box([w, jh, d], P(x + sg * (r + w / 2), yF + jh / 2, o.v + d / 2), mat, o.start, {
      r: [0, a, 0],
      shade: 1.02,
    });
  b.box(
    [w * 1.1, w * 1.5, d + 0.08],
    P(x, o.ySpring + r + w * 0.55, o.v + d / 2 + 0.04),
    mat,
    o.start + 0.002,
    { r: [0, a, 0], shade: 0.97 },
  );
  if (o.scrolls) {
    for (const sg of [-1, 1]) {
      const pts = [];
      const cx = x + sg * (r * 0.72 + w),
        cy = o.ySpring + r * 0.78 + w;
      for (let i = 0; i <= 16; i++) {
        const t = i / 16,
          ang = t * Math.PI * 2.4,
          rr = w * (1.15 - t * 0.85);
        pts.push(P(cx + sg * Math.cos(ang) * rr, cy + Math.sin(ang) * rr, o.v + d + 0.05));
      }
      b.tube(
        pts as [number, number, number][],
        0.055,
        mat,
        o.start + 0.004,
        { shade: 0.94 },
        18,
        4,
      );
      b.tube(
        [
          P(x + sg * (w * 0.8), o.ySpring + r + w * 1.3, o.v + d + 0.05),
          P(x + sg * (r * 0.5), o.ySpring + r + w * 1.15, o.v + d + 0.05),
          P(cx, cy + w, o.v + d + 0.05),
        ],
        0.05,
        mat,
        o.start + 0.004,
        { shade: 0.94 },
        10,
        4,
      );
    }
  }
}

/** Solid masonry mass (pylon, pier): courses of two blocks, joints alternating each course. */
export function solidStack(
  b: HeritageBuilder,
  o: {
    x: number;
    z: number;
    y0: number;
    w: number;
    d: number;
    n: number;
    ch?: number;
    start: number;
    step: number;
    mat?: string;
  },
) {
  const ch = o.ch ?? 0.6,
    mat = o.mat ?? "granite";
  for (let j = 0; j < o.n; j++) {
    const y = o.y0 + j * ch + ch / 2,
      st = o.start + j * o.step,
      sh = (i: number) => 0.94 + variation(j * 17 + i * 5 + o.x * 3 + o.z) * 0.08;
    if (j % 2) {
      for (const sg of [-1, 1])
        b.box([o.w / 2 - 0.014, ch - 0.014, o.d], [o.x + (sg * o.w) / 4, y, o.z], mat, st, {
          shade: sh(sg),
          duration: 0.008,
          lift: 0.3,
        });
    } else {
      for (const sg of [-1, 1])
        b.box([o.w, ch - 0.014, o.d / 2 - 0.014], [o.x, y, o.z + (sg * o.d) / 4], mat, st, {
          shade: sh(sg + 3),
          duration: 0.008,
          lift: 0.3,
        });
    }
  }
}
