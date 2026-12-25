import * as THREE from "three";
import { HeritageBuilder, type Point } from "./builder";
import { frame, worldBox, slab2D, flip, sector, surfaceGrid, TAU, type Frame } from "./geom";
import { arcade, archSurround, solidStack, courseRun, type Opening } from "./masonry";
import { hipRoof, roofYFor, pentEave, bracketRow } from "./roofs";
import { LM, zOf } from "./site";
import { T } from "./timeline";

type Opts = NonNullable<Parameters<HeritageBuilder["add"]>[3]>;
const slab = (
  b: HeritageBuilder,
  size: Point,
  p: Point,
  mat: string,
  start: number,
  o: Opts = {},
) =>
  b.add(
    b.geo(`wb:${size.map((v) => v.toFixed(3)).join(",")}`, () =>
      worldBox(size[0], size[1], size[2]),
    ),
    mat,
    start,
    { ...o, p },
  );

/** Arched lattice door leaves (plum-blossom lattice, bronze) filling an opening, visible from both sides. */
function latticeDoor(
  b: HeritageBuilder,
  P: Frame,
  a: number,
  x: number,
  r: number,
  hs: number,
  v: number,
  start: number,
  mat = "tex:lattice",
  solid = 0,
) {
  // solid>0: below that height a pair of dark studded bronze leaves, standing open; lattice only above it.
  const sh = new THREE.Shape(),
    cut = solid,
    rr = r - 0.04;
  if (cut > 0) {
    sh.moveTo(-rr, cut);
    sh.lineTo(rr, cut);
  } else {
    sh.moveTo(-rr, 0);
    sh.lineTo(rr, 0);
  }
  sh.lineTo(rr, hs);
  sh.absarc(0, hs, rr, 0, Math.PI, false);
  sh.lineTo(-rr, cut > 0 ? cut : 0);
  const g = new THREE.ShapeGeometry(sh, 24);
  b.add(g, mat, start, { p: P(x, 0, v), r: [0, a, 0], duration: 0.01, lift: 0.3, shade: 0.95 });
  const back = flip(g.clone());
  b.add(back, mat, start, {
    p: P(x, 0, v - 0.03),
    r: [0, a, 0],
    duration: 0.01,
    lift: 0.3,
    shade: 0.8,
  });
  g.dispose();
  back.dispose();
  // A dark frame gives the lattice depth: a transom at the top of the leaves and a band round the arch.
  const ring: Point[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = (Math.PI * i) / 16;
    ring.push(P(x + rr * Math.cos(t), hs + rr * Math.sin(t), v - 0.015));
  }
  b.tube(ring, 0.07, "blackMarble", start, { duration: 0.01, lift: 0.3, shade: 0.6 }, 24, 6);
  for (const sg of [-1, 1])
    b.box([0.12, hs - cut, 0.16], P(x + sg * rr, (hs + cut) / 2, v - 0.015), "blackMarble", start, {
      r: [0, a, 0],
      duration: 0.01,
      lift: 0.3,
      shade: 0.6,
    });
  if (cut > 0) {
    b.box([2 * rr + 0.1, 0.2, 0.24], P(x, cut + 0.05, v - 0.015), "blackMarble", start, {
      r: [0, a, 0],
      duration: 0.01,
      lift: 0.3,
      shade: 0.55,
    });
    // The two leaves stand open, swung in against the reveals, so the doorway can be walked through: each a
    // 9 cm dark slab, the studded bronze face on both sides.
    const w = rr - 0.06,
      th = 0.09;
    const leaf = b.geo(`leaf:${w}/${cut}`, () => new THREE.PlaneGeometry(w, cut));
    for (const sg of [-1, 1]) {
      const lx = x + sg * (rr - 0.04 - th / 2),
        lv = v - 0.03 - w / 2,
        ra = a - (sg * Math.PI) / 2;
      b.box([w, cut, th], P(lx, cut / 2, lv), "blackMarble", start, {
        r: [0, ra, 0],
        duration: 0.01,
        lift: 0.3,
        shade: 0.6,
      });
      for (const side of [-1, 1])
        b.add(side > 0 ? leaf : flip(leaf.clone()), "tex:doorLeaf", start, {
          p: P(lx - sg * side * (th / 2 + 0.003), cut / 2, lv),
          r: [0, ra, 0],
          duration: 0.01,
          lift: 0.3,
          shade: side > 0 ? 0.9 : 0.75,
        });
    }
  }
}

/** Sacrificial hall: 30 m wide, 25 m deep, 29 m high, four corner bastions, double-eave hip-gable roof. */
export function hall(b: HeritageBuilder) {
  placements.length = 0;
  const cy = LM.hall.y,
    cz = zOf(LM.hall.s),
    cx = 0;
  const F = (a: number) => frame(cx, cz, a, cy);
  const W = (x: number, yy: number, z: number): Point => [cx + x, cy + yy, cz + z];
  const t0 = T.hallWalls,
    step = 0.0058;
  slab(b, [30.6, 0.6, 25.6], W(0, -0.3, 0), "granite", t0 - 0.008, {
    duration: 0.012,
    lift: 0.4,
    shade: 0.95,
  });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      solidStack(b, {
        x: cx + sx * 11.9,
        z: cz + sz * 9.4,
        y0: cy,
        w: 6.2,
        d: 6.2,
        n: 26,
        start: t0,
        step,
      });
      for (const [w, h, dy] of [
        [6.5, 0.28, 0.14],
        [6.8, 0.24, 0.4],
        [6.4, 0.42, 0.73],
      ] as [number, number, number][])
        b.box([w, h, w], W(sx * 11.9, 15.6 + dy, sz * 9.4), "granite", t0 + 26 * step + 0.004, {
          shade: 0.97,
        });
    }
  // One step up from the terrace to the hall's 0.6 m plinth, across the front between the bastions.
  slab(b, [17.6, 0.3, 0.8], W(0, -0.45, 13.2), "granite", t0 - 0.008, {
    duration: 0.012,
    shade: 0.93,
  });
  const front: Opening[] = [
    { x: 0, r: 1.8, spring: 7 },
    { x: -5.5, r: 1.5, spring: 7 },
    { x: 5.5, r: 1.5, spring: 7 },
  ];
  arcade(b, F(0), 0, { halfW: 8.8, thick: 1.4, v: 10.1, n: 17, openings: front, start: t0, step });
  arcade(b, F(Math.PI), Math.PI, {
    halfW: 8.8,
    thick: 1.4,
    v: 10.1,
    n: 17,
    // The tomb door is square-headed: spring the relieving arch above its lintel.
    openings: [{ x: 0, r: 1.4, spring: 9 }],
    start: t0,
    step,
  });
  for (const a of [Math.PI / 2, -Math.PI / 2])
    arcade(b, F(a), a, { halfW: 6.3, thick: 5.6, v: 11.2, n: 17, start: t0, step });
  for (const a of [0, Math.PI])
    b.box([17.6, 0.8, 1.4], F(a)(0, 10.6, 10.1), "granite", t0 + 17 * step, {
      r: [0, a, 0],
      shade: 0.96,
    });
  for (const a of [Math.PI / 2, -Math.PI / 2])
    b.box([12.6, 0.8, 5.6], F(a)(0, 10.6, 11.2), "granite", t0 + 17 * step, {
      r: [0, a, 0],
      shade: 0.96,
    });

  for (const [a, halfU, vFace, vIn, vOut] of [
    [0, 8.8, 10.8, 8, 12.7],
    [Math.PI, 8.8, 10.8, 8, 12.7],
    [Math.PI / 2, 6.3, 14, 10.4, 15.9],
    [-Math.PI / 2, 6.3, 14, 10.4, 15.9],
  ] as number[][]) {
    const P = F(a);
    b.box([2 * halfU, 1.4, 0.5], P(0, 7.9, vFace + 0.25), "granite", T.hallBrackets - 0.008, {
      r: [0, a, 0],
      shade: 0.97,
    });
    if (a !== 0)
      for (let i = 0; i < Math.round(halfU / 2.2); i++)
        for (const sg of [-1, 1])
          b.box(
            [1.6, 0.6, 0.08],
            P(sg * (1.1 + i * 2.2), 7.9, vFace + 0.52),
            "granite",
            T.hallBrackets - 0.006,
            { r: [0, a, 0], shade: 0.92 },
          );
    bracketRow(b, {
      P,
      a,
      u0: -halfU + 0.35,
      u1: halfU - 0.35,
      v: vFace,
      y: 9.0,
      spacing: 1.42,
      k: 1.1,
      start: T.hallBrackets,
    });
    pentEave(b, {
      P,
      a,
      u0: -halfU,
      u1: halfU,
      vIn,
      vOut,
      yIn: 13.0,
      yOut: 10.15,
      start: T.hallPent,
      k: 1.15,
      span: 0.03,
    });
  }
  const P0 = F(0);
  for (const x of [-7.95, -2.9, 2.9, 7.95]) {
    b.box([0.8, 7.2, 0.35], P0(x, 3.6, 10.97), "granite", T.hallBrackets - 0.012, { shade: 1.02 });
    b.box([1.0, 0.35, 0.5], P0(x, 7.05, 11.0), "granite", T.hallBrackets - 0.01, { shade: 0.95 });
  }
  for (const o of front) {
    archSurround(b, P0, 0, {
      x: o.x,
      ySpring: 4.2,
      r: o.r,
      v: 10.8,
      w: 0.46,
      depth: 0.3,
      start: T.hallBrackets - 0.015,
      scrolls: true,
    });
    archSurround(b, P0, 0, {
      x: o.x,
      ySpring: 4.2,
      r: o.r + 0.46,
      v: 10.8,
      w: 0.26,
      depth: 0.14,
      start: T.hallBrackets - 0.013,
    });
    latticeDoor(b, P0, 0, o.x, o.r, 4.2, 10.45, T.hallDetail, "tex:lattice", 2.5);
  }
  (
    [
      ["tex:minquan", -5.5],
      ["tex:minsheng", 0],
      ["tex:minzu", 5.5],
    ] as [string, number][]
  ).forEach(([m, x]) => {
    b.box([2.6, 1.3, 0.1], P0(x, 7.9, 11.33), "granite", T.hallDetail, { shade: 0.9 });
    b.plane(
      2.4,
      (2.4 * (m === "tex:minquan" ? 520 : 494)) / 1024,
      P0(x, 7.9, 11.39),
      m,
      T.hallDetail + 0.004,
      { lift: 0.2 },
    );
  });

  for (const a of [0, Math.PI])
    arcade(b, F(a), a, {
      halfW: 10.4,
      thick: 1.2,
      v: 7.4,
      y0: 10.2,
      n: 15,
      start: T.hallUpper,
      step: 0.0034,
    });
  for (const a of [Math.PI / 2, -Math.PI / 2])
    arcade(b, F(a), a, {
      halfW: 6.8,
      thick: 2.4,
      v: 9.2,
      y0: 10.2,
      n: 15,
      start: T.hallUpper,
      step: 0.0034,
    });
  for (const [a, halfU, v] of [
    [Math.PI, 10.2, 8],
    [Math.PI / 2, 7.8, 10.4],
    [-Math.PI / 2, 7.8, 10.4],
  ] as number[][])
    bracketRow(b, {
      P: F(a),
      a,
      u0: -halfU + 0.3,
      u1: halfU - 0.3,
      v,
      y: 17.9,
      spacing: 1.42,
      k: 1.1,
      start: T.hallUpper + 0.052,
    });
  hallTablet(b, P0, T.hallUpper + 0.052);
  hipRoof(b, {
    cx,
    cz,
    y: roofYFor(cy + 19.2, 8, 10.3, 1.2, 4.7),
    D: 10.3,
    L: 2.4,
    inner: 1.2,
    height: 4.7,
    gable: 6.0,
    k: 1.35,
    start: T.hallRoof,
    span: 0.055,
  });

  /* Interior: marble floor, twelve black columns, clerestory with painted frieze and coffered ceiling,
   * dark marble dado inscribed with 建國大綱 (east, west) and 總理遺囑 (north), the seated statue and the bronze door to the tomb. */
  const ti = T.hallInterior;
  slab(b, [16.8, 0.12, 18.8], W(0, 0.06, 0), "marble", ti - 0.02, { shade: 0.96 });
  const cols: [number, number][] = [];
  for (const x of [-7.4, -2.47, 2.47, 7.4]) for (const z of [-6.2, 6.2]) cols.push([x, z]);
  for (const x of [-7.4, 7.4]) for (const z of [-2.07, 2.07]) cols.push([x, z]);
  cols.forEach(([x, z], i) => {
    slab(b, [1.0, 0.3, 1.0], W(x, 0.15, z), "granite", T.hallCols + i * 0.002, { shade: 0.9 });
    b.cylinder(
      0.42,
      0.42,
      10.0,
      W(x, 5.3, z),
      "blackMarble",
      T.hallCols + i * 0.002,
      { duration: 0.03, lift: 2 },
      18,
    );
    slab(b, [0.95, 0.3, 0.95], W(x, 10.45, z), "blackMarble", T.hallCols + 0.03 + i * 0.002);
  });
  for (const sz of [-1, 1]) b.box([15.6, 0.8, 0.7], W(0, 11.0, sz * 6.5), "tex:frieze", ti);
  for (const sx of [-1, 1]) b.box([0.7, 0.8, 12.3], W(sx * 7.75, 11.0, 0), "tex:frieze", ti);
  for (const sz of [-1, 1])
    slab(b, [16.8, 0.3, 2.55], W(0, 10.75, sz * 8.12), "granite", ti, { shade: 0.78 });
  for (const sz of [-1, 1])
    b.plane(16, 0.7, W(0, 14.9, sz * 6.78), "tex:frieze", ti + 0.004, {
      r: [0, sz > 0 ? Math.PI : 0, 0],
    });
  for (const sx of [-1, 1])
    b.plane(13.6, 0.7, W(sx * 7.98, 14.9, 0), "tex:frieze", ti + 0.004, {
      r: [0, (-sx * Math.PI) / 2, 0],
    });
  // NOTE: 斗式藻井 (stepped caisson ceiling) is the four coffered slopes plus the flat blue centre.
  const cove = (o: [number, number], i: [number, number], y0: number, y1: number) => {
    const sides: [number, number, number, number][] = [
      [-1, 1, 1, 1],
      [1, 1, 1, -1],
      [1, -1, -1, -1],
      [-1, -1, -1, 1],
    ];
    for (const [ax, az, bx, bz] of sides) {
      const g = surfaceGrid(
        1,
        1,
        (u, v) => {
          const ox = o[0] * (ax + (bx - ax) * u),
            oz = o[1] * (az + (bz - az) * u),
            ix = i[0] * (ax + (bx - ax) * u),
            iz = i[1] * (az + (bz - az) * u);
          return W(ox + (ix - ox) * v, y0 + (y1 - y0) * v, oz + (iz - oz) * v);
        },
        (u, v) => [
          (u * (Math.abs(bx - ax) * o[0] + Math.abs(bz - az) * o[1])) / 1.7,
          (v * 3.2) / 1.7,
        ],
      );
      g.computeVertexNormals();
      if (g.getAttribute("normal").getY(0) > 0) flip(g);
      b.add(g, "tex:coffers", ti + 0.006, { lift: 0.3 });
      g.dispose();
    }
  };
  cove([8, 6.8], [4.8, 3.6], 15.6, 17.5);
  b.plane(9.6, 7.2, W(0, 17.5, 0), "tex:ceilingCenter", ti + 0.008, {
    r: [Math.PI / 2, 0, 0],
    lift: 0.3,
  });
  for (const sx of [-1, 1]) {
    slab(b, [0.12, 3.4, 18.6], W(sx * 8.34, 1.7, 0), "blackMarble", ti + 0.008);
    b.plane(18.2, 3.1, W(sx * 8.27, 1.75, 0), sx > 0 ? "tex:wallEast" : "tex:wallWest", ti + 0.01, {
      r: [0, (-sx * Math.PI) / 2, 0],
    });
  }
  for (const [x0, x1] of [
    [-8.4, -7.0],
    [-4.0, -1.8],
    [1.8, 4.0],
    [7.0, 8.4],
  ])
    slab(b, [x1 - x0, 3.4, 0.12], W((x0 + x1) / 2, 1.7, 9.34), "blackMarble", ti + 0.008);
  for (const [x0, x1] of [
    [-8.4, -1.4],
    [1.4, 8.4],
  ])
    slab(b, [x1 - x0, 3.4, 0.12], W((x0 + x1) / 2, 1.7, -9.34), "blackMarble", ti + 0.008);
  // 總理遺囑 east of the tomb door; which half it took on the north wall is not recorded in our sources.
  b.plane(5.7, 3.05, W(5.35, 1.75, -9.27), "tex:wallNorth", ti + 0.01);
  const wp = (w: number, h: number) =>
    b.geo(`wallpane:${w}/${h}`, () => {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 12, (uv.getY(i) * h) / 6);
      return g;
    });
  const wpane = (w: number, h: number, p: Point, ry: number, dt = 0) =>
    b.add(wp(w, h), "tex:hallWall", ti + 0.009 + dt, {
      p,
      r: [0, ry, 0],
      shade: 0.9,
      duration: 0.01,
      lift: 0.3,
    });
  for (const sx of [-1, 1]) wpane(18.6, 7.3, W(sx * 8.3, 7.05, 0), (-sx * Math.PI) / 2);
  // North wall: leave the doorway to the tomb open.
  for (const sx of [-1, 1]) wpane(6.55, 7.3, W(sx * 5.125, 7.05, -9.31), 0);
  wpane(3.7, 4.65, W(0, 8.375, -9.31), 0);
  for (const [x0, x1] of [
    [-8.4, -7.0],
    [-4.0, -1.8],
    [1.8, 4.0],
    [7.0, 8.4],
  ])
    wpane(x1 - x0, 7.3, W((x0 + x1) / 2, 7.05, 9.31), Math.PI);
  for (const [x0, x1] of [
    [-7.0, -4.0],
    [-1.8, 1.8],
    [4.0, 7.0],
  ])
    wpane(x1 - x0, 4.1, W((x0 + x1) / 2, 8.65, 9.31), Math.PI);
  const nz = -9.2,
    dk = { shade: 0.55 };
  // Tomb doorway surround, after the 1929 photograph: pilasters with sunk panels on plinths, a lintel with
  // 浩氣長存 between carved panels, a key-fret cornice and a cresting of scalloped crests.
  for (const sg of [-1, 1]) {
    b.box([0.9, 4.6, 0.4], W(sg * 1.85, 2.95, nz), "blackMarble", ti + 0.012, dk);
    b.plane(0.9, 4.6, W(sg * 1.85, 2.95, nz + 0.201), "tex:tombPilaster", ti + 0.013, dk);
    b.box([1.04, 0.65, 0.5], W(sg * 1.85, 0.325, nz + 0.02), "blackMarble", ti + 0.012, dk);
    b.plane(1.04, 0.65, W(sg * 1.85, 0.325, nz + 0.271), "tex:tombPlinth", ti + 0.013, dk);
  }
  b.box([4.7, 1.45, 0.46], W(0, 5.975, nz + 0.01), "blackMarble", ti + 0.012, dk);
  b.box([2.9, 0.9, 1.8], W(0, 5.75, nz - 0.85), "blackMarble", ti + 0.012, dk);
  b.plane(4.7, 1.45, W(0, 5.975, nz + 0.241), "tex:tombLintel", ti + 0.013, dk);
  b.plane(2.5, 0.716, W(0, 5.975, nz + 0.243), "tex:haoqi", ti + 0.014);
  b.box([5.0, 0.36, 0.62], W(0, 6.88, nz + 0.05), "blackMarble", ti + 0.013, dk);
  b.plane(5.0, 0.36, W(0, 6.88, nz + 0.361), "tex:tombFret", ti + 0.014, dk);
  b.box([5.3, 0.14, 0.72], W(0, 7.13, nz + 0.06), "blackMarble", ti + 0.013, dk);
  for (let i = 0; i < 11; i++)
    b.box([0.3, 0.3, 0.16], W(-2.4 + i * 0.48, 7.36, nz + 0.12), "blackMarble", ti + 0.014, {
      r: [0, 0, Math.PI / 4],
      shade: 0.55,
    });
  // First tomb door: double-leaf bronze safety door, shown standing open against the passage walls.
  for (const sg of [-1, 1]) {
    const ry = (-sg * Math.PI) / 2,
      x = sg * 1.34,
      z = nz - 0.95;
    b.box([1.4, 5.3, 0.09], W(x, 2.65, z), "bronze", ti + 0.013, { r: [0, ry, 0], shade: 0.75 });
    b.plane(1.38, 5.26, W(x - sg * 0.047, 2.65, z), "tex:tombDoor", ti + 0.014, { r: [0, ry, 0] });
  }
  for (const sg of [-1, 1])
    b.box([0.14, 5.3, 0.5], W(sg * 1.5, 2.65, nz + 0.02), "blackMarble", ti + 0.012, {
      shade: 0.7,
    });
  statue(b, (x, yy, z) => W(x, yy, -5.2 + z), T.statue);
  return { cy, cz };
}

/** The central stone tablet interrupts both the frieze and the bracket courses. */
function hallTablet(b: HeritageBuilder, P: Frame, start: number) {
  const base = 13.33,
    top = 18.25,
    mid = (base + top) / 2;
  for (const side of [-1, 1]) {
    const [u0, u1] = side < 0 ? [-9.85, -2.2] : [2.2, 9.85];
    for (const y of [15.45, 16.7, 17.86]) {
      bracketRow(b, { P, a: 0, u0, u1, v: 8, y, spacing: 1.04, k: 0.94, start });
    }
    for (let i = 0; i < 3; i++) {
      const x = side * (2.84 + i * 2.77);
      b.box([2.72, 1.65, 0.34], P(x, 14.26, 8.15), "granite", start, { shade: 0.92 });
      b.box([2.48, 1.37, 0.065], P(x, 14.26, 8.34), "granite", start, { shade: 0.82 });
      for (const dx of [-0.99, 0.99]) {
        b.tube(
          [P(x + dx, 13.66, 8.405), P(x + dx * 0.59, 14.26, 8.405), P(x + dx, 14.86, 8.405)],
          0.045,
          "granite",
          start,
          { shade: 1.06 },
          8,
          6,
        );
      }
    }
    const edge = new THREE.Shape();
    edge.moveTo(0.88, base);
    edge.lineTo(1.64, base);
    edge.bezierCurveTo(1.74, base + 0.36, 1.39, base + 0.6, 1.41, base + 1.06);
    for (let i = 0; i < 8; i++) {
      const y = base + 1.06 + i * 0.35;
      edge.quadraticCurveTo(1.55, y + 0.16, 1.41, y + 0.35);
    }
    edge.bezierCurveTo(1.38, top - 0.55, 1.76, top - 0.42, 1.64, top);
    edge.lineTo(0.88, top);
    edge.closePath();
    const wing = slab2D(edge, 0.56);
    b.add(wing, "granite", start, { p: P(0, 0, 8.56), r: [0, side < 0 ? Math.PI : 0, 0] });
    wing.dispose();
    for (const end of [-1, 1]) {
      const scroll: Point[] = [];
      for (let k = 0; k <= 28; k++) {
        const f = k / 28,
          angle = f * TAU * 1.22,
          r = 0.28 * (1 - 0.86 * f);
        scroll.push(
          P(
            side * (1.2 + 0.82 * r * Math.cos(angle)),
            mid + end * (1.93 + r * Math.sin(angle)),
            8.87,
          ),
        );
      }
      b.tube(scroll, 0.028, "granite", start, { shade: 0.83 }, 28, 8);
    }
  }
  for (const y of [base, top]) {
    const lip = surfaceGrid(48, 1, (u, v) => {
      const x = (0.5 - u) * 3.36;
      return P(x, y + 0.1 * Math.cos(4 * x) + 0.24 * (v - 0.5), 9.02);
    });
    b.add(lip, "granite", start, { shade: 0.95 });
    lip.dispose();
    b.box([3.38, 0.24, 0.94], P(0, y, 8.52), "granite", start);
  }
  b.box([1.88, top - base, 0.47], P(0, mid, 8.23), "granite", start, { shade: 0.84 });
  b.plane(1.84, 4.55, P(0, mid, 8.475), "tex:tiandi", T.hallDetail + 0.003, {
    lift: 0.2,
    shade: 0.89,
  });
}

/** Where the Blender-made figures (public/models/*.glb) go; filled while the hall and tomb are built, placed by statues.ts. */
export type Placement = { url: string; p: Point; start: number };
export const placements: Placement[] = [];

/** Pedestal with recessed relief panels; the figure and its throne are a GLB (tools/statues/seated_hf.py). */
function statue(b: HeritageBuilder, P: (x: number, y: number, z: number) => Point, start: number) {
  const m = "marble";
  b.box([3.9, 0.26, 3.3], P(0, 0.13, 0), m, start + 0.001, { shade: 0.94 });
  b.box([3.6, 1.8, 3.0], P(0, 0.9, 0), m, start, { shade: 0.98 });
  b.box([3.9, 0.2, 3.3], P(0, 1.9, 0), m, start + 0.003);
  const panel = (w: number, pp: (u: number, y: number, v: number) => Point, ry: number) => {
    for (const [bw, bh, x, y] of [
      [w + 0.24, 0.12, 0, 1.6],
      [w + 0.24, 0.12, 0, 0.3],
      [0.12, 1.42, -w / 2 - 0.06, 0.95],
      [0.12, 1.42, w / 2 + 0.06, 0.95],
    ] as number[][])
      b.box([bw, bh, 0.1], pp(x, y, 0), m, start + 0.002, { r: [0, ry, 0], shade: 1.02 });
  };
  panel(3.2, (u, y, v) => P(u, y, 1.52 + v), 0);
  for (const sg of [-1, 1]) panel(2.6, (u, y, v) => P(sg * (1.82 + v), y, u), (sg * Math.PI) / 2);
  b.plane(3.2, 1.3, P(0, 0.95, 1.505), "tex:reliefFront", start + 0.002);
  for (const sg of [-1, 1])
    b.plane(
      2.6,
      1.3,
      P(sg * 1.805, 0.95, 0),
      sg > 0 ? "tex:reliefEast" : "tex:reliefWest",
      start + 0.002,
      { r: [0, (sg * Math.PI) / 2, 0] },
    );
  // The throne comes with the figure in seated.glb.
  placements.push({ url: "seated.glb", p: P(0, 2.0, -0.25), start: start + 0.006 });
}

/** Tomb chamber: round, 18 m across and 11 m high inside, domed, with a marble pit and recumbent statue. */
export function tomb(b: HeritageBuilder) {
  const cy = LM.tomb.y,
    cz = zOf(LM.tomb.s),
    czh = zOf(LM.hall.s),
    t = T.tomb,
    ch = 0.6;
  const W = (x: number, yy: number, z: number): Point => [x, cy + yy, cz + z];
  const pz = czh - 13.3;
  for (const a of [Math.PI / 2, -Math.PI / 2]) {
    const P = frame(0, pz, a, cy);
    for (let j = 0; j < 8; j++)
      courseRun(b, P, a, -2.9, 2.9, 1.9, 1.0, j * ch, ch, j, 1.5, t + j * 0.006);
  }
  slab(b, [5.4, 0.7, 6.2], [0, cy + 5.15, pz], "granite", t + 0.05, { shade: 0.9 });
  slab(b, [2.8, 0.1, 6.2], [0, cy + 0.05, pz], "marble", t + 0.05, { shade: 0.95 });
  const segs = 48,
    dPsi = TAU / segs;
  const block = b.geo("tombBlock", () =>
    sector(9.0, 10.4, -dPsi / 2 + 0.004, dPsi / 2 - 0.004, ch - 0.014, 4),
  );
  for (let j = 0; j < 11; j++)
    for (let i = 0; i < segs; i++) {
      const psi = i * dPsi + ((j % 2) * dPsi) / 2,
        d = Math.abs(Math.atan2(Math.sin(psi), Math.cos(psi)));
      if (j < 8 && d < 0.2) continue;
      b.add(block, "granite", t + j * 0.008 + i * 0.00005, {
        p: W(0, j * ch, 0),
        r: [0, psi, 0],
        shade: 0.94 + ((i * 7 + j * 3) % 5) * 0.015,
        duration: 0.008,
        lift: 0.3,
      });
    }
  const td = t + 11 * 0.008 + 0.004;
  for (let k = 0; k < 7; k++) {
    const pts: THREE.Vector2[] = [],
      p0 = ((k / 7) * Math.PI) / 2,
      p1 = (((k + 1) / 7) * Math.PI) / 2;
    for (let i = 0; i <= 4; i++) {
      const p = p0 + ((p1 - p0) * i) / 4;
      pts.push(new THREE.Vector2(10.4 * Math.cos(p), 6.6 + 5.8 * Math.sin(p)));
    }
    for (let i = 4; i >= 0; i--) {
      const p = p0 + ((p1 - p0) * i) / 4;
      pts.push(new THREE.Vector2(9.15 * Math.cos(p), 6.6 + 4.45 * Math.sin(p)));
    }
    pts.push(pts[0].clone());
    const g = new THREE.LatheGeometry(pts, 48);
    b.add(g, "granite", td + k * 0.006, {
      p: W(0, 0, 0),
      shade: 0.97 - k * 0.01,
      duration: 0.01,
      lift: 0.3,
    });
    g.dispose();
  }
  const ti = td + 0.05;
  const dome = new THREE.SphereGeometry(1, 48, 14, 0, TAU, 0, Math.PI / 2);
  dome.scale(9.0, 4.4, 9.0);
  dome.translate(0, 6.6, 0);
  flip(dome);
  const dp = dome.getAttribute("position"),
    duv = dome.getAttribute("uv");
  for (let i = 0; i < dp.count; i++) duv.setXY(i, dp.getX(i) / 18 + 0.5, -dp.getZ(i) / 18 + 0.5);
  b.add(dome, "tex:dome", ti, { p: W(0, 0, 0), lift: 0.2 });
  dome.dispose();
  const lining = flip(new THREE.CylinderGeometry(8.96, 8.96, 6.6, 48, 1, true, 0.21, TAU - 0.42));
  // 妃色人造石: the inner wall is a rose-tinted artificial stone.
  b.add(lining, "marble", ti, { p: W(0, 3.3, 0), shade: 0.96, tint: [1, 0.88, 0.84] });
  lining.dispose();
  const floor = new THREE.RingGeometry(2.15, 8.96, 64, 1);
  floor.rotateX(-Math.PI / 2);
  b.add(floor, "marble", ti, { p: W(0, 0.03, 0), shade: 0.97 });
  floor.dispose();
  const pit = flip(new THREE.CylinderGeometry(2.15, 2.15, 1.8, 40, 1, true));
  b.add(pit, "granite", ti, { p: W(0, -0.9, 0), tint: [1, 0.93, 0.82] });
  pit.dispose();
  const pf = new THREE.CircleGeometry(2.15, 40);
  pf.rotateX(-Math.PI / 2);
  b.add(pf, "tex:pitfloor", ti, { p: W(0, -1.8, 0) });
  pf.dispose();
  const par = new THREE.LatheGeometry(
    [
      [2.15, 0],
      [2.5, 0],
      [2.5, 0.72],
      [2.6, 0.78],
      [2.6, 0.92],
      [2.1, 0.92],
      [2.1, 0.78],
      [2.15, 0.72],
      [2.15, 0],
    ].map(([r, h]) => new THREE.Vector2(r, h)),
    72,
  );
  b.add(par, "marble", ti + 0.004, { p: W(0, 0, 0) });
  par.dispose();
  const m = "marble",
    st = ti + 0.01;
  slab(b, [1.5, 0.5, 3.1], W(0, -1.55, 0), m, st, { shade: 0.95 });
  b.box([1.3, 0.75, 2.9], W(0, -0.95, 0), m, st);
  b.box([1.45, 0.14, 3.05], W(0, -0.52, 0), m, st, { shade: 1.02 });
  placements.push({ url: "recumbent.glb", p: W(0, -0.45, -0.1), start: st + 0.002 });
  for (const sg of [-1, 1])
    b.box([0.18, 4.6, 0.9], W(sg * 1.5, 2.3, 9.2), "bronze", ti + 0.012, { shade: 0.7 });
  b.box([3.2, 0.3, 0.9], W(0, 4.75, 9.2), "bronze", ti + 0.012, { shade: 0.7 });
  // Threshold: the round floor stops short of the doorway, so pave the gap to the passage.
  b.box([3.6, 0.06, 2.4], W(0, 0.0, 9.5), "marble", ti, { shade: 0.97 });
  // Second door: single bronze leaf inscribed 孫中山先生之墓, open into the chamber.
  b.box([2.8, 4.6, 0.1], W(1.34, 2.3, 9.05 - 1.4), "bronze", ti + 0.013, {
    r: [0, Math.PI / 2, 0],
    shade: 0.75,
  });
  for (const sg of [-1, 1])
    b.plane(2.78, 4.56, W(1.34 + sg * 0.052, 2.3, 9.05 - 1.4), "tex:tombLeaf", ti + 0.014, {
      r: [0, (sg * Math.PI) / 2, 0],
    });
}

/** Mausoleum gate: 27 m wide, 8.8 m deep, 16.5 m high; single-eave hip-gable roof, three arches each side. */
export function gate(b: HeritageBuilder) {
  const cy = LM.gate.y,
    cz = zOf(LM.gate.s),
    t = T.gate,
    step = 0.003;
  const F = (a: number) => frame(0, cz, a, cy);
  const ops: Opening[] = [
    { x: 0, r: 2.0, spring: 8 },
    { x: -7.2, r: 1.6, spring: 7 },
    { x: 7.2, r: 1.6, spring: 7 },
  ];
  for (const a of [0, Math.PI])
    arcade(b, F(a), a, { halfW: 13.5, thick: 2.2, v: 3.3, n: 17, openings: ops, start: t, step });
  for (const a of [Math.PI / 2, -Math.PI / 2])
    arcade(b, F(a), a, { halfW: 2.2, thick: 2.4, v: 12.3, n: 17, start: t, step });
  for (const sg of [-1, 1])
    arcade(b, F(Math.PI / 2), Math.PI / 2, {
      halfW: 2.2,
      thick: 1.6,
      v: sg * 4.4,
      n: 17,
      start: t,
      step,
    });
  for (const [x, r, hs] of [
    [0, 2.0, 4.8],
    [-7.2, 1.6, 4.2],
    [7.2, 1.6, 4.2],
  ]) {
    const v = flip(new THREE.CylinderGeometry(r, r, 4.4, 20, 1, true, Math.PI / 2, Math.PI));
    v.rotateX(Math.PI / 2);
    b.add(v, "granite", t + 0.04, { p: [x, cy + hs, cz], shade: 0.78 });
    v.dispose();
  }
  b.box([26.8, 0.5, 4.4], [0, cy + 9.95, cz], "granite", t + 0.05, { shade: 0.8 });
  for (const a of [0, Math.PI]) {
    const P = F(a);
    for (const o of ops) {
      archSurround(b, P, a, {
        x: o.x,
        ySpring: o.spring * 0.6,
        r: o.r,
        v: 4.4,
        w: 0.62,
        depth: 0.3,
        start: t + 0.052,
        scrolls: true,
      });
      archSurround(b, P, a, {
        x: o.x,
        ySpring: o.spring * 0.6,
        r: o.r + 0.62,
        v: 4.4,
        w: 0.24,
        depth: 0.14,
        start: t + 0.054,
      });
    }
    for (const sg of [-1, 1]) {
      const uc = sg * 8.7,
        u0 = sg < 0 ? -13.3 : 4.1,
        u1 = sg < 0 ? -4.1 : 13.3;
      b.box([9.2, 0.6, 0.2], P(uc, 7.8, 4.5), "granite", t + 0.054, { r: [0, a, 0], shade: 0.93 });
      b.add(
        b.geo("gateBand", () => {
          const g = new THREE.PlaneGeometry(9.0, 0.5);
          const uv = g.getAttribute("uv");
          for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 9) / 2.2, uv.getY(i));
          return g;
        }),
        "tex:carve",
        t + 0.055,
        { p: P(uc, 7.8, 4.615), r: [0, a, 0], shade: 0.95 },
      );
      bracketRow(b, { P, a, u0, u1, v: 4.4, y: 8.25, spacing: 1.7, k: 1.1, start: t + 0.055 });
    }
  }
  for (const a of [Math.PI / 2, -Math.PI / 2])
    bracketRow(b, {
      P: F(a),
      a,
      u0: -4.1,
      u1: 4.1,
      v: 13.5,
      y: 8.25,
      spacing: 1.6,
      k: 0.95,
      start: t + 0.055,
    });
  const P0 = F(0);
  for (const o of ops)
    latticeDoor(b, P0, 0, o.x, o.r, o.spring * 0.6, 3.9, t + 0.09, "tex:lattice", 2.6);
  b.box([8.2, 2.5, 0.5], P0(0, 8.4, 4.65), "granite", t + 0.09, { shade: 0.97 });
  for (const [bw, bh, x, y] of [
    [6.9, 0.14, 0, 9.58],
    [6.9, 0.14, 0, 7.22],
    [0.14, 2.4, -3.38, 8.4],
    [0.14, 2.4, 3.38, 8.4],
  ] as number[][])
    b.box([bw, bh, 0.12], P0(x, y, 4.93), "granite", t + 0.091, { shade: 1.05 });
  b.box([6.6, 2.3, 0.04], P0(0, 8.4, 4.9), "stone", t + 0.091, { shade: 0.8 });
  b.plane(6.2, (6.2 * 800) / 2048, P0(0, 8.4, 4.925), "tex:tianxia", t + 0.093, { lift: 0.2 });
  hipRoof(b, {
    cz,
    y: roofYFor(cy + 10.2, 4.4, 6.3, 0.8, 4.6),
    D: 6.3,
    L: 9.1,
    inner: 0.8,
    height: 4.6,
    gable: 2.8,
    k: 1.2,
    start: t + 0.06,
    span: 0.055,
  });
}

/** Stele pavilion: 12.2 m square, about 17 m high, double-eave hip-gable roof. */
export function pavilion(b: HeritageBuilder) {
  const cy = LM.pavilion.y + 0.5,
    cz = zOf(LM.pavilion.s),
    t = T.pavilion,
    step = 0.0032;
  const F = (a: number) => frame(0, cz, a, cy);
  slab(b, [13.6, 0.5, 13.6], [0, cy - 0.25, cz], "granite", t - 0.004, { shade: 0.94 });
  // A step all round, up to the 0.5 m platform.
  slab(b, [14.4, 0.25, 14.4], [0, cy - 0.375, cz], "granite", t - 0.004, { shade: 0.9 });
  for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
    const P = F(a),
      side = Math.abs(Math.sin(a)) > 0.5,
      r = 2.84,
      spring = 4.8;
    arcade(b, P, a, {
      halfW: side ? 4.3 : 6.1,
      thick: 1.8,
      v: 5.2,
      n: 15,
      openings: [{ x: 0, r, spring: 8, pad: 0.62 }],
      start: t,
      step,
      bw: 3.5,
    });
    // The inner faces sit in the shade of the deep, windowless roof space.
    const inside = new THREE.Shape();
    inside.moveTo(-4.3, 0);
    inside.lineTo(-r, 0);
    inside.lineTo(-r, spring);
    inside.absarc(0, spring, r, Math.PI, 0, true);
    inside.lineTo(r, 0);
    inside.lineTo(4.3, 0);
    inside.lineTo(4.3, 8.95);
    inside.lineTo(-4.3, 8.95);
    inside.closePath();
    const lining = slab2D(inside, 0.05, 40);
    b.add(lining, "stone", t + 0.049, { p: P(0, 0, 4.28), r: [0, a, 0], shade: 0.34 });
    lining.dispose();
    const rim = new THREE.Shape();
    rim.absarc(0, 0, r + 0.57, 0, Math.PI, false);
    rim.absarc(0, 0, r, Math.PI, 0, true);
    rim.closePath();
    const band = slab2D(rim, 0.14, 48);
    b.add(band, "granite", t + 0.051, { p: P(0, spring, 6.17), r: [0, a, 0] });
    band.dispose();
    for (let i = 0; i < 12; i++) {
      const angle = ((i + 0.5) * Math.PI) / 12,
        points: Point[] = [];
      for (let k = 0; k <= 30; k++) {
        const u = k / 30,
          phi = u * TAU * 1.19,
          rad = 0.23 * (1 - 0.88 * u);
        const theta = angle + (rad * Math.cos(phi)) / (r + 0.28),
          rr = r + 0.28 + rad * Math.sin(phi);
        points.push(P(rr * Math.cos(theta), spring + rr * Math.sin(theta), 6.25));
      }
      b.tube(points, 0.034, "granite", t + 0.054, { shade: 0.88 }, 24, 6);
    }
    b.box([12.35, 0.18, 0.24], P(0, 8.57, 6.13), "granite", t + 0.05, { r: [0, a, 0] });
  }
  slab(b, [8.6, 0.4, 8.6], [0, cy + 12.75, cz], "granite", t + 0.092, { shade: 0.62 });
  const north = F(Math.PI);
  for (const x of [-2.6, -1.3, 0, 1.3, 2.6])
    b.box([0.24, 1.2, 0.24], north(x, 0.6, 5.3), "stone", t + 0.05);
  for (const y of [0.32, 1.06]) b.box([5.4, 0.16, 0.19], north(0, y, 5.3), "stone", t + 0.052);
  hipRoof(b, {
    cz,
    y: roofYFor(cy + 9.0, 6.1, 7.6, 4.9, 1.7),
    D: 7.6,
    inner: 4.9,
    height: 1.7,
    ridge: false,
    k: 1.0,
    kick: 0.55,
    start: t + 0.055,
    span: 0.03,
  });
  for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
    const side = Math.abs(Math.sin(a)) > 0.5;
    arcade(b, F(a), a, {
      halfW: side ? 3.7 : 4.9,
      thick: 1.2,
      v: 4.3,
      y0: 9.0,
      n: 7,
      start: t + 0.07,
      step: 0.003,
    });
    bracketRow(b, {
      P: F(a),
      a,
      u0: -4.6,
      u1: 4.6,
      v: 4.9,
      y: 12.15,
      spacing: 1.32,
      k: 0.95,
      start: t + 0.09,
    });
  }
  hipRoof(b, {
    cz,
    y: roofYFor(cy + 13.2, 4.9, 6.9, 0.7, 3.6),
    D: 6.9,
    inner: 0.7,
    height: 3.6,
    gable: 3.5,
    kick: 0.72,
    k: 1.05,
    start: t + 0.1,
    span: 0.05,
  });
  // The stele: stepped base, carved mountains, shaft with gilded inscription, cloud-and-emblem head.
  const ts = T.stele,
    P = F(0);
  slab(b, [5.7, 0.32, 3.3], P(0, 0.16, 0), "lightGranite", ts, { shade: 0.95 });
  slab(b, [5.52, 0.57, 3.12], P(0, 0.595, 0), "lightGranite", ts + 0.001, { shade: 0.95 });
  const foot = 0.86,
    shoulder = 2.14,
    halfShaft = 1.95;
  const blend = (low: number, high: number, y: number) => THREE.MathUtils.smoothstep(y, low, high);
  const halfWidth = (y: number) => halfShaft + 0.78 * (1 - blend(foot, shoulder, y));
  const peakHeight = (x: number) => {
    let height = 0;
    for (let k = -2; k <= 2; k++) {
      const amplitude = (k === 0 ? 1.19 : Math.abs(k) === 2 ? 1.12 : 0.84) * 0.7;
      const distance = Math.min(1, Math.abs(x - k * 0.96) / 0.84);
      height = Math.max(height, amplitude * (1 + Math.cos(Math.PI * distance)) * 0.5);
    }
    return height;
  };
  const depthAt = (x: number, y: number) => {
    const below = foot + 0.06 + peakHeight(x) - y;
    return (
      0.81 +
      (0.16 * (1 - blend(foot, shoulder, y)) + 0.24) * blend(-0.01, 0.05, below) +
      0.18 * blend(0.19, 0.25, below) +
      0.11 * blend(0.43, 0.49, below) -
      0.045 * Math.exp(-(((below - 0.218) / 0.02) ** 2)) -
      0.045 * Math.exp(-(((below - 0.458) / 0.02) ** 2)) -
      0.04 * Math.exp(-(((below - 0.04) / 0.016) ** 2))
    );
  };
  // Grid rows follow the carved contours (constant distance below each peak line), so every ridge is a clean smooth row
  // instead of a staircase cut across a regular grid.
  const rowY = (x: number, w: number) => {
    const base = foot + 0.06 + peakHeight(x),
      yA = Math.max(foot, Math.min(shoulder, base - 0.55)),
      yB = Math.max(foot, Math.min(shoulder, base + 0.06));
    return w < 0.1
      ? foot + (yA - foot) * (w / 0.1)
      : w < 0.9
        ? yA + (yB - yA) * ((w - 0.1) / 0.8)
        : yB + (shoulder - yB) * ((w - 0.9) / 0.1);
  };
  const stelePoint = (face: number, u: number, w: number) => {
    let y = foot,
      x = face * (1 - 2 * u) * halfShaft;
    for (let n = 0; n < 4; n++) {
      x = face * (1 - 2 * u) * halfWidth(y);
      y = rowY(x, w);
    }
    return { x, y };
  };
  for (const face of [-1, 1]) {
    const front = surfaceGrid(
      200,
      120,
      (u, w) => {
        const { x, y } = stelePoint(face, u, w);
        return P(x, y, face * depthAt(x, y));
      },
      (u, w) => {
        const { x, y } = stelePoint(face, u, w);
        return [x / 3, y / 3];
      },
    );
    b.add(front, "lightGranite", ts + 0.004, { shade: 0.97, lift: 0.25 });
    front.dispose();
    const side = surfaceGrid(8, 120, (u, w) => {
      const { x, y } = stelePoint(face, 0, w);
      return P(x, y, face * (2 * u - 1) * depthAt(x, y));
    });
    b.add(side, "lightGranite", ts + 0.004, { shade: 0.97, lift: 0.25 });
    side.dispose();
  }
  slab(b, [5.6, 0.105, 3.16], P(0, 0.86, 0), "lightGranite", ts + 0.003, { shade: 0.95 });
  const bottom = 0.8,
    top = 9,
    width = halfShaft * 2;
  const outline = new THREE.Shape();
  outline.moveTo(-halfShaft, bottom);
  outline.lineTo(halfShaft, bottom);
  outline.lineTo(halfShaft, 8.64);
  outline.quadraticCurveTo(halfShaft, top, 1.6, top);
  outline.lineTo(-1.6, top);
  outline.quadraticCurveTo(-halfShaft, top, -halfShaft, 8.64);
  outline.closePath();
  const block = slab2D(outline, 1.65, 24);
  b.add(block, "lightGranite", ts + 0.006, { p: P(0, 0, 0), duration: 0.03, lift: 0.85 });
  block.dispose();
  const front = new THREE.ShapeGeometry(outline, 24);
  const points = front.getAttribute("position"),
    uv = front.getAttribute("uv");
  for (let i = 0; i < points.count; i++)
    uv.setXY(i, points.getX(i) / width + 0.5, (points.getY(i) - bottom) / (top - bottom));
  b.add(front, "tex:stele", ts + 0.006, {
    p: P(0, 0, 0.827),
    duration: 0.03,
    lift: 0.85,
    shade: 0.97,
  });
  front.dispose();
}

/** Archway: 17.3 m wide, 11 m high, three bays and four columns rising through the roofs. */
export function pailou(b: HeritageBuilder) {
  const cy = LM.boai.y,
    cz = zOf(LM.boai.s),
    t = T.boai;
  const P = (x: number, yy: number, z: number): Point => [x, cy + yy, cz + z];
  const cols = [-7.26, -2.83, 2.83, 7.26];
  const ring = b.geo("pailouRing", () => {
    const g = new THREE.TorusGeometry(0.46, 0.05, 6, 22);
    g.rotateX(Math.PI / 2);
    return g;
  });
  cols.forEach((x, i) => {
    const s0 = t + i * 0.002;
    slab(b, [1.5, 0.35, 2.7], P(x, 0.175, 0), "granite", s0, { shade: 0.95 });
    for (const sg of [-1, 1]) {
      b.box([0.55, 1.15, 0.95], P(x, 0.925, sg * 0.92), "granite", s0 + 0.004, { shade: 0.97 });
      b.cylinder(
        0.56,
        0.56,
        0.42,
        P(x, 1.95, sg * 0.9),
        "granite",
        s0 + 0.006,
        { r: [0, 0, Math.PI / 2] },
        18,
      );
      b.sphere(P(x, 2.5, sg * 0.8), [0.22, 0.2, 0.3], "granite", s0 + 0.007);
    }
    b.box([0.87, 7.65, 0.87], P(x, 4.175, 0), "granite", s0 + 0.008, {
      duration: 0.02,
      lift: 1.2,
      shade: 1.02,
    });
    const f = t + 0.045 + i * 0.002;
    b.box([1.05, 0.35, 1.05], P(x, 8.17, 0), "granite", f, { shade: 0.95 });
    b.box([0.95, 0.3, 0.95], P(x, 8.5, 0), "granite", f, { shade: 0.88 });
    b.cylinder(0.56, 0.56, 0.2, P(x, 8.75, 0), "granite", f + 0.001, {}, 18);
    b.cylinder(0.44, 0.44, 0.95, P(x, 9.3, 0), "granite", f + 0.002, { shade: 0.95 }, 18);
    for (const h of [8.95, 9.65]) b.add(ring, "granite", f + 0.003, { p: P(x, h, 0), shade: 0.9 });
    b.cylinder(0.52, 0.52, 0.15, P(x, 9.85, 0), "granite", f + 0.003, {}, 18);
    b.cylinder(0.48, 0.48, 0.3, P(x, 10.05, 0), "granite", f + 0.004, {}, 18);
    b.sphere(P(x, 10.2, 0), [0.48, 0.42, 0.48], "granite", f + 0.005);
    b.sphere(P(x, 10.68, 0), [0.12, 0.12, 0.12], "granite", f + 0.006);
  });
  const queti = b.geo("queti", () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(1.0, 0);
    s.quadraticCurveTo(0.35, -0.08, 0, -0.55);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, -0.17);
    return g;
  });
  const tb = t + 0.02;
  const carve = (w: number, h: number, x: number, y: number, z: number, t2: number) => {
    const g = b.geo(`carve:${w}/${h}`, () => {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / (h * 4), uv.getY(i));
      return g;
    });
    for (const sg of [-1, 1])
      b.add(g, "tex:carve", t2, {
        p: P(x, y, sg * z),
        r: [0, sg > 0 ? 0 : Math.PI, 0],
        shade: 0.95,
      });
  };
  carve(4.5, 0.55, 0, 5.0, 0.356, tb + 0.004);
  carve(4.5, 0.32, 0, 6.82, 0.306, tb + 0.007);
  for (const sg of [-1, 1]) {
    carve(3.3, 0.48, sg * 5.045, 4.45, 0.331, tb + 0.004);
    carve(3.3, 0.3, sg * 5.045, 5.8, 0.281, tb + 0.007);
  }
  const scroll = (x: number, y: number, dir: number, z: number) => {
    const pts: Point[] = [];
    for (let i = 0; i <= 18; i++) {
      const u = i / 18,
        a = u * Math.PI * 2.6,
        rr = 0.2 * (1 - 0.85 * u);
      pts.push(P(x + dir * (0.0 + Math.cos(a) * rr), y + Math.sin(a) * rr, z));
    }
    b.tube(pts, 0.022, "granite", tb + 0.006, { shade: 0.85 }, 18, 4);
  };
  for (const sg of [-1, 1])
    for (const f of [-1, 1]) {
      scroll(sg * 1.95, 4.38, sg, f * 0.19);
      scroll(sg * 1.62, 4.5, -sg, f * 0.19);
      scroll(sg * 3.7, 4.0, sg, f * 0.17);
      scroll(sg * 6.4, 4.0, -sg, f * 0.17);
    }
  b.box([4.79, 0.75, 0.7], P(0, 5.0, 0), "granite", tb);
  for (const sg of [-1, 1])
    b.add(queti, "granite", tb + 0.002, {
      p: P(sg * 2.395, 4.62, 0),
      r: [0, sg > 0 ? Math.PI : 0, 0],
      shade: 0.93,
    });
  b.box([2.0, 1.15, 0.42], P(0, 5.98, 0), "granite", tb + 0.004, { shade: 0.93 });
  b.plane(1.66, (1.66 * 980) / 2048, P(0, 5.98, 0.22), "tex:boai", tb + 0.03, { lift: 0.2 });
  for (const sg of [-1, 1]) {
    b.box([1.05, 1.15, 0.3], P(sg * 1.75, 5.98, 0), "granite", tb + 0.004, { shade: 0.9 });
    b.box([0.8, 0.85, 0.36], P(sg * 1.75, 5.98, 0), "granite", tb + 0.005, { shade: 0.98 });
  }
  b.box([4.79, 0.45, 0.6], P(0, 6.82, 0), "granite", tb + 0.006);
  for (const sg of [-1, 1]) {
    const xc = sg * 5.045;
    b.box([3.56, 0.65, 0.65], P(xc, 4.45, 0), "granite", tb);
    for (const xe of [3.265, 6.825]) {
      const ax = sg * xe,
        left = Math.min(sg * 3.265, sg * 6.825);
      b.add(queti, "granite", tb + 0.002, {
        p: P(ax, 4.12, 0),
        s: [0.8, 0.8, 1],
        r: [0, ax === left ? 0 : Math.PI, 0],
        shade: 0.93,
      });
    }
    b.box([3.56, 0.83, 0.3], P(xc, 5.19, 0), "granite", tb + 0.004, { shade: 0.92 });
    for (const d of [-0.6, 0.6])
      b.box([0.2, 0.83, 0.34], P(xc + d, 5.19, 0), "granite", tb + 0.005, { shade: 0.98 });
    b.box([3.56, 0.4, 0.55], P(xc, 5.8, 0), "granite", tb + 0.006);
    hipRoof(b, {
      cx: xc,
      cz,
      y: roofYFor(cy + 6.0, 0.2, 0.6, 0.1, 0.3),
      D: 0.6,
      L: 1.18,
      inner: 0.1,
      height: 0.3,
      k: 0.5,
      kick: 0.12,
      start: t + 0.035,
      span: 0.025,
    });
  }
  hipRoof(b, {
    cx: 0,
    cz,
    y: roofYFor(cy + 7.05, 0.2, 0.62, 0.1, 0.32),
    D: 0.62,
    L: 1.77,
    inner: 0.1,
    height: 0.32,
    k: 0.55,
    kick: 0.12,
    start: t + 0.035,
    span: 0.025,
  });
}
