import * as THREE from "three";
import { HeritageBuilder, type Point } from "./builder";
import { surfaceGrid, facePoint, variation, flip, type Frame } from "./geom";

/** Roof height above the eave reference line, at depth v from the ridge axis (u = distance along the eave).
 * The corner kick is restrained: these roofs read as straight, heavy eaves with a slight lift at the hips. */
export const roofProfile = (
  D: number,
  inner: number,
  height: number,
  v: number,
  u = 0,
  W = 1,
  kick = 0.4,
) => {
  const t = Math.min(1, Math.max(0, (v - inner) / (D - inner)));
  return (
    height * Math.pow(1 - t, 1.5) +
    0.12 * Math.pow(t, 5) +
    kick * Math.pow(Math.abs(u) / W, 8) * Math.pow(t, 3)
  );
};
/** Reference y for a roof whose soffit meets the wall top at depth vWall. */
export const roofYFor = (
  wallTop: number,
  vWall: number,
  D: number,
  inner: number,
  height: number,
) => wallTop - roofProfile(D, inner, height, vWall) + 0.25;

export type RoofOpts = {
  cx?: number;
  cz?: number;
  y: number;
  D: number; // half depth at the eave
  L?: number; // half length of the straight ridge (0 = square)
  inner: number; // half depth of the flat top
  height: number;
  start: number;
  span?: number;
  k?: number;
  kick?: number;
  tile?: string;
  trim?: string;
  under?: string;
  gable?: number; // depth at which the side hips stop and a vertical gable rises (0 = plain hip)
  ridge?: boolean; // main ridge with end ornaments (off for the lower skirt of a double eave)
};

/** Hip or hip-gable roof with curved eaves, built from real overlapping glazed tile shells. */
export function hipRoof(b: HeritageBuilder, o: RoofOpts) {
  const cx = o.cx ?? 0,
    cz = o.cz ?? 0,
    { y, D, inner, height, start } = o,
    L = o.L ?? 0,
    k = o.k ?? 1,
    c = Math.min(k, 1.5);
  const vc = Math.max(o.gable ?? 0, inner),
    f = (o.span ?? 0.08) / 0.08,
    tile = o.tile ?? "blueTile",
    trim = o.trim ?? "blueTile",
    under = o.under ?? "granite";
  const kick = o.kick ?? 0.2 * c;
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2,
      front = s % 2 === 0,
      spread = front ? L : 0,
      off = front ? 0 : L,
      W = D + spread,
      v0 = front ? inner : vc;
    const hw = (v: number) => (front ? Math.max(v, vc) : v) + spread;
    const P = (u: number, yy: number, v: number): Point => {
      const p = facePoint(u, yy, v + off, a);
      return [p[0] + cx, p[1], p[2] + cz];
    };
    const prof = (u: number, v: number) => roofProfile(D, inner, height, v, u, W, kick);
    const T = (t: number) => start + t * f;
    const deck = surfaceGrid(front ? 40 : 24, 16, (uu, vv) => {
      const v = v0 + vv * (D - v0),
        u = (uu * 2 - 1) * hw(v);
      return P(u, y + prof(u, v) - 0.045, v);
    });
    b.add(deck, tile, T(0), { duration: 0.025 * f, lift: 0.35, shade: 0.8 });
    deck.dispose();
    const soffit = flip(
      surfaceGrid(front ? 32 : 20, 10, (uu, vv) => {
        const v = v0 + vv * (D - v0),
          u = (uu * 2 - 1) * hw(v);
        return P(u, y + prof(u, v) - 0.26, v);
      }),
    );
    b.add(soffit, under, T(0), { shade: 0.72, lift: 0.35, duration: 0.025 * f });
    soffit.dispose();
    const fascia = flip(
      surfaceGrid(front ? 48 : 28, 1, (uu, vv) => {
        const u = (uu * 2 - 1) * W;
        return P(u, y + prof(u, D) - 0.26 + vv * 0.25, D);
      }),
    );
    b.add(fascia, tile, T(0.005), { shade: 0.7, lift: 0.35, duration: 0.02 * f });
    fascia.dispose();
    const rafters = Math.max(6, Math.round((W * 1.2) / k));
    for (let j = 0; j < rafters; j++) {
      const x = (j / (rafters - 1) - 0.5) * 2 * (W - 0.4),
        z0 = Math.max(v0, Math.abs(x) - spread > vc || !front ? Math.abs(x) - spread + 0.1 : inner);
      if (z0 >= D - 0.2) continue;
      const pts: Point[] = [];
      for (let q = 0; q < 4; q++) {
        const v = z0 + ((D - z0) * q) / 3;
        pts.push(P(x, y + prof(x, v) - 0.34, v));
      }
      b.tube(pts, 0.07 * c, under, T(0.004), { shade: 0.8, duration: 0.02 * f }, 4, 4);
    }
    const spacing = 0.29 * k,
      rowLen = 0.52 * k,
      rx = 0.145 * k,
      ry = 0.12 * k;
    const n = Math.floor((2 * W) / spacing);
    for (let i = 0; i <= n; i++) {
      const x = -W + i * spacing,
        z0 = Math.max(
          v0,
          Math.abs(x) - spread > vc || !front ? Math.abs(x) - spread + 0.055 * k : inner,
        );
      if (z0 >= D - 0.1) continue;
      const count = Math.max(1, Math.ceil((D - z0) / rowLen));
      for (let row = 0; row < count; row++) {
        const seed = i * 13 + row * 47 + s * 109 + y * 7 + cx * 3 + cz;
        const fr = D - row * rowLen,
          back = Math.max(z0, fr - rowLen - 0.04 * k);
        if (back >= fr - 0.035) continue;
        const tileG = surfaceGrid(4, 2, (u, v) => {
          const theta = (1 - u) * Math.PI,
            z = back + (fr - back) * v;
          const xx = x + Math.cos(theta) * rx;
          return P(xx, y + prof(xx, z) + Math.sin(theta) * ry + 0.025, z);
        });
        b.add(tileG, tile, T(0.014 + row * 0.003 + i * 0.00012), {
          shade: 0.92 + variation(seed) * 0.14,
          tint: [
            0.97 + variation(seed + 1) * 0.06,
            0.98 + variation(seed + 2) * 0.04,
            0.97 + variation(seed + 3) * 0.06,
          ],
          duration: 0.016 * f,
          lift: 0.22,
        });
        tileG.dispose();
      }
      if (Math.abs(x) < W - 0.12) {
        const disk = b.geo(`eaveDisk:${k}`, () => {
          const g = new THREE.CylinderGeometry(0.13 * k, 0.13 * k, 0.06 * k, 10);
          g.rotateX(Math.PI / 2);
          return g;
        });
        b.add(disk, tile, T(0.049), {
          p: P(x, y + prof(x, D) + 0.04 * k, D + 0.025),
          r: [0, a, 0],
          shade: 1.12,
        });
      }
    }
    const eave: Point[] = [];
    for (let i = 0; i <= 32; i++) {
      const x = -W + (2 * W * i) / 32;
      eave.push(P(x, y + prof(x, D) - 0.14, D));
    }
    b.tube(eave, 0.09 * c, tile, T(0.043), { lift: 0.3, shade: 0.95 }, 40);
    const ridge: Point[] = [];
    for (let i = 0; i <= 14; i++) {
      const v = vc + ((D - vc) * i) / 14,
        u = v + spread;
      ridge.push(P(u, y + prof(u, v) + 0.14 * c, v));
    }
    b.tube(ridge, 0.16 * c, trim, T(0.065), { shade: 1.15, lift: 0.3 }, 20, 6);
    const cy = y + prof(W, D) + 0.1;
    if (c > 0.8)
      b.tube(
        [
          P(W - 0.6 * c, cy - 0.12 * c, D - 0.6 * c),
          P(W + 0.1 * c, cy + 0.08 * c, D + 0.1 * c),
          P(W + 0.12 * c, cy + 0.22 * c, D + 0.12 * c),
        ],
        0.11 * c,
        trim,
        T(0.071),
        { lift: 0.25, shade: 1.12 },
        10,
        6,
      );
    if (c > 0.8)
      for (let q = 0; q < 3; q++) {
        const v = D - 0.8 * c - q * 0.4 * c,
          u = v + spread,
          yy = y + prof(u, v) + 0.26 * c;
        b.sphere(P(u, yy, v), [0.09 * c, 0.13 * c, 0.11 * c], trim, T(0.07 + q * 0.002), {
          shade: 1.1,
        });
      }
    if (front && vc > inner + 0.05) {
      for (const sg of [-1, 1]) {
        const pts: Point[] = [];
        for (let i = 0; i <= 8; i++) {
          const v = inner + ((vc - inner) * i) / 8,
            u = sg * (vc + spread);
          pts.push(P(u, y + prof(u, v) + 0.14 * c, v));
        }
        b.tube(pts, 0.14 * c, trim, T(0.066), { shade: 1.15, lift: 0.3 }, 10, 6);
      }
    }
  }
  const ty = y + height,
    ridgeHalf = L + vc;
  b.box(
    [2 * ridgeHalf + 0.12, 0.15, 2 * inner + 0.12],
    [cx, ty + 0.01, cz],
    tile,
    start + 0.068 * f,
  );
  if (vc > inner + 0.05) {
    const Wf = D + L,
      pf = (v: number) => roofProfile(D, inner, height, v, ridgeHalf, Wf, kick);
    const sh = new THREE.Shape();
    sh.moveTo(-vc, pf(vc) - 0.2);
    for (let i = 1; i <= 8; i++) {
      const v = vc - ((vc - inner) * i) / 8;
      sh.lineTo(-v, pf(v) - 0.05);
    }
    for (let i = 0; i <= 8; i++) {
      const v = inner + ((vc - inner) * i) / 8;
      sh.lineTo(v, pf(v) - 0.05);
    }
    sh.lineTo(vc, pf(vc) - 0.2);
    sh.closePath();
    for (const sg of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(sh, {
        depth: 0.2,
        bevelEnabled: false,
        curveSegments: 2,
      });
      g.translate(0, 0, -0.1);
      b.add(g, "blueTile", start + 0.06 * f, {
        p: [cx + sg * (ridgeHalf - 0.25), y, cz],
        r: [0, Math.PI / 2, 0],
        shade: 0.62,
        duration: 0.02 * f,
      });
      g.dispose();
      b.box(
        [0.6, 0.26 * c, 2 * vc + 0.2],
        [cx + sg * (ridgeHalf - 0.05), y + pf(vc) - 0.06, cz],
        trim,
        start + 0.062 * f,
        { shade: 1.08 },
      );
    }
  }
  if (o.ridge ?? true) {
    if (ridgeHalf > 0.6) {
      b.box(
        [2 * ridgeHalf + 0.6, 0.42 * c, 0.46 * c],
        [cx, ty + 0.24 * c, cz],
        trim,
        start + 0.07 * f,
        { shade: 1.15 },
      );
      for (const sg of [-1, 1]) {
        if (c > 0.8) {
          const bx = cx + sg * (ridgeHalf + 0.1),
            by = ty + 0.75 * c,
            sz = 1.3 * c;
          b.box([0.5 * c, sz, sz], [bx, by, cz], trim, start + 0.075 * f, { shade: 1.1 });
          for (const e of [-1, 1])
            for (const [q, sh] of [
              [0.82, 0.55],
              [0.6, 1.25],
              [0.4, 0.5],
              [0.2, 1.3],
            ] as [number, number][])
              b.box(
                [0.04 * c, sz * q, sz * q],
                [bx + e * (0.25 * c + 0.01 * c * (q < 0.5 ? 1.6 : 1)), by, cz],
                trim,
                start + 0.077 * f,
                { shade: sh },
              );
          b.tube(
            [
              [bx, by + sz / 2, cz],
              [bx - sg * 0.25 * c, by + sz / 2 + 0.28 * c, cz],
              [bx - sg * 0.55 * c, by + sz / 2 + 0.1 * c, cz],
            ],
            0.1 * c,
            trim,
            start + 0.078 * f,
            { shade: 1.15 },
            8,
            6,
          );
        } else
          b.box(
            [0.4 * c, 0.55 * c, 0.5 * c],
            [cx + sg * (ridgeHalf + 0.12), ty + 0.45 * c, cz],
            trim,
            start + 0.075 * f,
            { shade: 1.15 },
          );
      }
    } else {
      b.cylinder(0.05, 0.3 * c, 0.6 * c, [cx, ty + 0.4 * c, cz], "bronze", start + 0.072 * f);
      b.sphere([cx, ty + 0.8 * c, cz], [0.16 * c, 0.2 * c, 0.16 * c], "bronze", start + 0.078 * f);
    }
  }
}

/** A straight lean-to eave (waist-eave or rolled-ridge slope) running along a facade, from the wall (vIn) out to the eave (vOut). */
export function pentEave(
  b: HeritageBuilder,
  o: {
    P: Frame;
    a: number;
    u0: number;
    u1: number;
    vIn: number;
    vOut: number;
    yIn: number;
    yOut: number;
    start: number;
    k?: number;
    span?: number;
    cap?: boolean;
  },
) {
  const k = o.k ?? 1,
    f = (o.span ?? 0.05) / 0.05,
    T = (t: number) => o.start + t * f,
    { P, a, u0, u1, vIn, vOut, yIn, yOut } = o;
  const h = (v: number) => {
    const t = (v - vIn) / (vOut - vIn);
    return yIn + (yOut - yIn) * t - 0.1 * (yIn - yOut) * Math.sin(Math.PI * t);
  };
  const nu = Math.max(2, Math.ceil((u1 - u0) / 1.5));
  const deck = surfaceGrid(nu, 6, (uu, vv) => {
    const u = u0 + (u1 - u0) * uu,
      v = vIn + (vOut - vIn) * vv;
    return P(u, h(v) - 0.045, v);
  });
  b.add(deck, "blueTile", T(0), { duration: 0.02 * f, lift: 0.3, shade: 0.8 });
  deck.dispose();
  const soffit = flip(
    surfaceGrid(nu, 4, (uu, vv) => {
      const u = u0 + (u1 - u0) * uu,
        v = vIn + (vOut - vIn) * vv;
      return P(u, h(v) - 0.26, v);
    }),
  );
  b.add(soffit, "granite", T(0), { shade: 0.72, duration: 0.02 * f, lift: 0.3 });
  soffit.dispose();
  const fascia = flip(
    surfaceGrid(nu, 1, (uu, vv) => {
      const u = u0 + (u1 - u0) * uu;
      return P(u, h(vOut) - 0.26 + vv * 0.25, vOut);
    }),
  );
  b.add(fascia, "blueTile", T(0.005), { shade: 0.7, duration: 0.02 * f, lift: 0.3 });
  fascia.dispose();
  const spacing = 0.29 * k,
    rowLen = 0.52 * k,
    rx = 0.145 * k,
    ry = 0.12 * k;
  for (let x = u0 + spacing / 2; x < u1 - spacing / 3; x += spacing) {
    const count = Math.ceil((vOut - vIn) / rowLen);
    for (let row = 0; row < count; row++) {
      const fr = vOut - row * rowLen,
        back = Math.max(vIn, fr - rowLen - 0.04 * k);
      if (back >= fr - 0.035) continue;
      const seed = x * 31 + row * 7 + yIn * 3;
      const tg = surfaceGrid(4, 2, (uu, vv) => {
        const th = (1 - uu) * Math.PI,
          z = back + (fr - back) * vv,
          xx = x + Math.cos(th) * rx;
        return P(xx, h(z) + Math.sin(th) * ry + 0.025, z);
      });
      b.add(tg, "blueTile", T(0.012 + row * 0.003 + (x - u0) * 0.0002), {
        shade: 0.92 + variation(seed) * 0.14,
        duration: 0.014 * f,
        lift: 0.2,
      });
      tg.dispose();
    }
    const disk = b.geo(`eaveDisk:${k}`, () => {
      const g = new THREE.CylinderGeometry(0.13 * k, 0.13 * k, 0.06 * k, 10);
      g.rotateX(Math.PI / 2);
      return g;
    });
    b.add(disk, "blueTile", T(0.04), {
      p: P(x, h(vOut) + 0.04 * k, vOut + 0.025),
      r: [0, a, 0],
      shade: 1.12,
    });
  }
  b.tube(
    [
      P(u0, h(vOut) - 0.14, vOut),
      P((u0 + u1) / 2, h(vOut) - 0.14, vOut),
      P(u1, h(vOut) - 0.14, vOut),
    ],
    0.09 * k,
    "blueTile",
    T(0.04),
    { shade: 0.95 },
    12,
  );
  if (o.cap ?? true)
    b.box(
      [u1 - u0, 0.34 * k, 0.42 * k],
      P((u0 + u1) / 2, yIn + 0.1, vIn + 0.12),
      "blueTile",
      T(0.045),
      { r: [0, a, 0], shade: 1.12 },
    );
}

/** Stone bracket sets (dougong) under an eave: block, crossed arms, projecting arm and the beams they carry. */
export function bracketRow(
  b: HeritageBuilder,
  o: {
    P: Frame;
    a: number;
    u0: number;
    u1: number;
    v: number;
    y: number;
    spacing: number;
    k?: number;
    start: number;
    mat?: string;
  },
) {
  const k = o.k ?? 1,
    { P, a, v, y } = o,
    mat = o.mat ?? "granite";
  const arm = b.geo(`arm:${k}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-0.62 * k, 0.12 * k);
    s.lineTo(0.62 * k, 0.12 * k);
    s.lineTo(0.56 * k, -0.03 * k);
    s.bezierCurveTo(0.34 * k, -0.04 * k, 0.31 * k, -0.2 * k, 0.12 * k, -0.21 * k);
    s.lineTo(-0.12 * k, -0.21 * k);
    s.bezierCurveTo(-0.31 * k, -0.2 * k, -0.34 * k, -0.04 * k, -0.56 * k, -0.03 * k);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.24 * k,
      bevelEnabled: false,
      curveSegments: 4,
    });
    g.translate(0, 0, -0.12 * k);
    return g;
  });
  const len = o.u1 - o.u0;
  b.box([len, 0.36 * k, 0.42 * k], P((o.u0 + o.u1) / 2, y - 0.2 * k, v + 0.2 * k), mat, o.start, {
    r: [0, a, 0],
    shade: 0.96,
  });
  const n = Math.max(1, Math.round(len / o.spacing));
  for (let i = 0; i <= n; i++) {
    const u = o.u0 + (len * i) / n,
      st = o.start + 0.002 + i * 0.00015;
    b.box([0.42 * k, 0.26 * k, 0.42 * k], P(u, y + 0.11 * k, v + 0.24 * k), mat, st, {
      r: [0, a, 0],
      shade: 0.9,
    });
    b.add(arm, mat, st + 0.001, { p: P(u, y + 0.36 * k, v + 0.3 * k), r: [0, a, 0], shade: 0.95 });
    b.add(arm, mat, st + 0.001, {
      p: P(u, y + 0.5 * k, v + 0.55 * k),
      r: [0, a + Math.PI / 2, 0],
      s: [0.9, 1, 1],
      shade: 0.92,
    });
    for (const sg of [-1, 1])
      b.box(
        [0.22 * k, 0.18 * k, 0.26 * k],
        P(u + sg * 0.5 * k, y + 0.58 * k, v + 0.3 * k),
        mat,
        st + 0.002,
        { r: [0, a, 0], shade: 0.88 },
      );
    b.box([0.28 * k, 0.2 * k, 0.38 * k], P(u, y + 0.72 * k, v + 1.0 * k), mat, st + 0.003, {
      r: [0, a, 0],
      shade: 0.86,
    });
  }
  b.box(
    [len + 0.4 * k, 0.3 * k, 0.32 * k],
    P((o.u0 + o.u1) / 2, y + 0.82 * k, v + 0.62 * k),
    mat,
    o.start + 0.004,
    { r: [0, a, 0], shade: 0.94 },
  );
  b.box(
    [len + 0.6 * k, 0.26 * k, 0.3 * k],
    P((o.u0 + o.u1) / 2, y + 0.88 * k, v + 1.05 * k),
    mat,
    o.start + 0.005,
    { r: [0, a, 0], shade: 0.9 },
  );
}
