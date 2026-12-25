import * as THREE from "three";
import { HeritageBuilder, type Point } from "./builder";
import { getRegion, type Features } from "./region";
import { groundY, LM, zOf } from "./site";
import { flip, surfaceGrid, TAU, variation } from "./geom";
import { addMesh, densify } from "./city";
import { progressOfYear } from "./timeline";

/* The buildings round Zijin Mountain's south slope: 明孝陵 (Ming, ruined since the 1850s), and the park the
 * mausoleum grew in 1931–37 (陵園建設): pavilions, the 音樂台, the memorial cemetery at 靈谷寺, 美齡宮 and the
 * observatory. They are seen from a distance, so each is a massing model: plinth, walls or columns, and a curved
 * roof. Positions come from OSM (tools/features.py); sizes from the sources in CREDITS.md, or estimated. The Ming
 * buildings stand from the start; the park's rise in the years they were built, after the mausoleum. */

type V2 = [number, number];
type Site = Features["sites"][string];
const hz = () => zOf(LM.hall.s);
const landY = (x: number, dz: number) => groundY(x, LM.hall.s - dz);

/** A building's frame: u along its front, v out of the front (south when a = 0), y above its floor. */
type Place = { x: number; dz: number; a: number; y: number; drop: number };
/** Sits a footprint on the ground: on its highest corner, or (`low`) on its centre, cut into the slope. */
function place(x: number, dz: number, a: number, w: number, d: number, low = false): Place {
  const c = Math.cos(a),
    s = Math.sin(a),
    ys: number[] = [];
  for (const [u, v] of [
    [0, 0],
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [-w / 2, d / 2],
    [w / 2, d / 2],
  ])
    ys.push(landY(x + u * c - v * s, dz + u * s + v * c));
  const y = low ? ys[0] : Math.max(...ys);
  return { x, dz, a, y, drop: y - Math.min(...ys) + 1.5 };
}
/** OSM footprints give the long side's angle; a front is taken as the side nearest to facing south. */
const facing = (a: number) => a - Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
const at = (p: Place, u: number, y: number, v: number): Point => {
  const c = Math.cos(p.a),
    s = Math.sin(p.a);
  return [p.x + u * c - v * s, p.y + y, hz() + p.dz + u * s + v * c];
};

/** Build window, in build progress; parts of a building rise one after another within it. */
type When = { t0: number; t1: number };
const ALWAYS: When = { t0: -1, t1: -1 };
/** Built from year y0 to y1 (decimal years). */
const when = (y0: number, y1: number): When => ({ t0: progressOfYear(y0), t1: progressOfYear(y1) });
/** Places parts in one building's frame, and times them within its window. */
class Kit {
  constructor(
    readonly b: HeritageBuilder,
    readonly p: Place,
    readonly w: When,
    readonly n = 4,
  ) {}
  start(k: number) {
    return this.w.t0 < 0
      ? -1
      : this.w.t0 + ((this.w.t1 - this.w.t0) * Math.min(k, this.n - 1)) / this.n;
  }
  get dur() {
    return this.w.t0 < 0 ? undefined : (this.w.t1 - this.w.t0) / this.n;
  }
  at(u: number, y: number, v: number) {
    return at(this.p, u, y, v);
  }
  get r(): Point {
    return [0, -this.p.a, 0];
  }
  box(size: Point, [u, y, v]: Point, mat: string, k: number, shade = 1, turn = 0) {
    this.b.box(size, this.at(u, y, v), mat, this.start(k), {
      r: [0, -this.p.a + turn, 0],
      duration: this.dur,
      lift: 0.3,
      shade,
    });
  }
  cyl(r: number, h: number, [u, y, v]: Point, mat: string, k: number, seg = 8, r1 = r, shade = 1) {
    this.b.cylinder(
      r1,
      r,
      h,
      this.at(u, y + h / 2, v),
      mat,
      this.start(k),
      {
        r: [0, -this.p.a, 0],
        duration: this.dur,
        lift: 0.3,
        shade,
      },
      seg,
    );
  }
  add(geo: THREE.BufferGeometry, mat: string, k: number, shade = 1) {
    this.b.add(geo, mat, this.start(k), { duration: this.dur, lift: 0.3, shade });
  }
  /** Foundation under a footprint, reaching down the slope. */
  plinth(w: number, d: number, h: number, mat = "granite", k = 0) {
    const dd = h + this.p.drop;
    this.box([w, dd, d], [0, h - dd / 2, 0], mat, k, 0.92);
  }
}

type RoofSpec = {
  w: number;
  d: number;
  y: number;
  h: number;
  mat: string;
  /** A regular polygon of this many sides (w across the corners) instead of a rectangle. */
  sides?: number;
  /** Stop this fraction of the way up: the lower skirt of a double eave. */
  top?: number;
  kick?: number;
  /** Where, from eave (0) to ridge (1), the hips of a rectangle stop and the gables rise (歇山); 1 for a
   * plain hip (廡殿). */
  gable?: number;
  u?: number;
  v?: number;
};
/** A curved roof with lifted corners: hip-gable or hipped on a rectangle, pyramidal on a polygon. */
function roof(k: Kit, o: RoofSpec, part: number) {
  const X = o.w / 2,
    Z = o.d / 2,
    top = o.top ?? 1,
    kick = o.kick ?? Math.min(X, Z) * 0.09,
    cu = o.u ?? 0,
    cv = o.v ?? 0;
  let corners: V2[];
  const g = o.sides ? 1 : (o.gable ?? 0.55),
    ridge = o.sides ? 0 : Math.max(0, X - Z * g);
  if (o.sides) {
    corners = [];
    for (let i = 0; i < o.sides; i++) {
      const t = (i * TAU) / o.sides;
      corners.push([X * Math.sin(t), X * Math.cos(t)]);
    }
  } else {
    corners = [
      [-X, Z],
      [X, Z],
      [X, -Z],
      [-X, -Z],
    ];
  }
  const per = 6,
    outline: { p: V2; c: number }[] = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    for (let j = 0; j < per; j++) {
      const f = j / per;
      outline.push({
        p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f],
        c: Math.pow(Math.abs(2 * f - 1), 6),
      });
    }
  });
  outline.push(outline[0]);
  const nx = outline.length - 1,
    ny = 6;
  // A row of the grid falls where the gables begin, so their foot is a sharp line.
  const tOf = (fv: number) =>
    top < 1 || g >= 1 ? fv * top : fv < 0.5 ? 2 * fv * g : g + (2 * fv - 1) * (1 - g);
  const point = (fu: number, fv: number): Point => {
    const { p, c } = outline[Math.round(fu * nx)];
    const t = tOf(fv);
    const y = o.y + o.h * Math.pow(t, 1.6) + kick * c * Math.pow(1 - t, 3);
    if (o.sides) return k.at(cu + p[0] * (1 - t), y, cv + p[1] * (1 - t));
    // The eave outline shrinks inwards; above the gables' foot its ends stay put and the sides close in.
    const e = X - Z * Math.min(t, g);
    return k.at(cu + Math.max(-e, Math.min(e, p[0])), y, cv + p[1] * (1 - t));
  };
  const geo = surfaceGrid(nx, ny, point, (fu, fv) => [fu * nx * 0.5, fv * 2]);
  if (geo.getAttribute("normal").getY(Math.floor(ny / 2) * (nx + 1) + 2) < 0) flip(geo);
  k.add(geo, o.mat, part);
  const under = flip(geo.clone());
  under.translate(0, -0.08, 0);
  k.add(under, o.mat, part, 0.45);
  geo.dispose();
  under.dispose();
  if (top < 1) return;
  const yr = o.y + o.h;
  if (ridge > 0) k.box([2 * ridge + 0.8, 0.5, 0.5], [cu, yr + 0.1, cv], o.mat, part, 0.8);
  else k.cyl(0.25, 1.2, [cu, yr - 0.1, cv], o.mat, part, 8, 0.12, 0.8);
}

type HallSpec = {
  w: number;
  d: number;
  h: number;
  wall: string;
  tile: string;
  plinth?: number;
  roofH?: number;
  over?: number;
  /** A colonnade in front of and behind the walls, in this material. */
  columns?: string;
  /** Rows of windows on the long faces, one per storey. */
  storeys?: number;
  double?: boolean;
  u?: number;
  v?: number;
};
/** A hall: plinth, walls (behind columns), a dark band under the eaves, and a single or double roof. */
function hall(k: Kit, o: HallSpec) {
  const pl = o.plinth ?? 1,
    over = o.over ?? Math.min(2.4, 0.6 + o.d * 0.1),
    rh = o.roofH ?? o.d * 0.3,
    u = o.u ?? 0,
    v = o.v ?? 0;
  if (u === 0 && v === 0) k.plinth(o.w + 2, o.d + 2, pl);
  else k.box([o.w + 2, pl + k.p.drop, o.d + 2], [u, (pl - k.p.drop) / 2, v], "granite", 0, 0.92);
  const inset = o.columns ? 1.5 : 0;
  k.box([o.w - inset * 2, o.h, o.d - inset * 2], [u, pl + o.h / 2, v], o.wall, 1);
  if (o.storeys) {
    const n = Math.floor((o.w - inset * 2 - 2) / 3.6),
      sh = o.h / o.storeys;
    for (let f = 0; f < o.storeys; f++)
      for (let i = 0; i < n; i++)
        for (const side of [-1, 1])
          k.box(
            [1.5, Math.min(2.2, sh * 0.5), 0.2],
            [u + (i - (n - 1) / 2) * 3.6, pl + sh * (f + 0.45), v + side * (o.d / 2 - inset)],
            "recess",
            1,
            0.8,
          );
  }
  if (o.columns) {
    const n = Math.max(2, Math.round(o.w / 4)),
      r = Math.min(0.45, o.w / 40);
    for (const side of [-1, 1])
      for (let i = 0; i <= n; i++)
        k.cyl(
          r,
          o.h,
          [u - o.w / 2 + 0.5 + ((o.w - 1) * i) / n, pl, v + side * (o.d / 2 - 0.5)],
          o.columns,
          1,
        );
  }
  k.box(
    [o.w + 0.2, Math.min(1.2, o.h * 0.15), o.d + 0.2],
    [u, pl + o.h - Math.min(0.6, o.h * 0.075), v],
    "wood",
    2,
    0.7,
  );
  const y = pl + o.h;
  if (!o.double) {
    roof(k, { w: o.w + 2 * over, d: o.d + 2 * over, y, h: rh, mat: o.tile, u, v }, 3);
    return;
  }
  roof(
    k,
    { w: o.w + 2 * over, d: o.d + 2 * over, y, h: rh * 0.9, mat: o.tile, top: 0.42, u, v },
    2,
  );
  const w2 = o.w - 0.25 * o.d,
    d2 = o.d * 0.75,
    h2 = Math.max(2.4, o.h * 0.4);
  k.box([w2, h2 + 0.6, d2], [u, y + h2 / 2 + 0.2, v], o.wall, 3);
  roof(
    k,
    { w: w2 + 2 * over, d: d2 + 2 * over, y: y + h2 + 0.4, h: rh * 0.85, mat: o.tile, u, v },
    3,
  );
}

/** A square or octagonal pavilion of columns under a pyramidal roof, one or two eaves. */
function pavilion(
  k: Kit,
  o: {
    w: number;
    h: number;
    sides: number;
    col: string;
    tile: string;
    plinth?: number;
    double?: boolean;
  },
) {
  const pl = o.plinth ?? 1,
    R = o.sides === 4 ? (o.w / 2) * Math.SQRT2 : o.w / 2 / Math.cos(Math.PI / o.sides);
  // A prism of the plan's shape: square plans are boxes, so their sides line up with the roof's.
  const prism = (r: number, h: number, y: number, mat: string, part: number, shade = 1) =>
    o.sides === 4
      ? k.box([r * Math.SQRT2, h, r * Math.SQRT2], [0, y + h / 2, 0], mat, part, shade)
      : k.cyl(r, h, [0, y, 0], mat, part, o.sides, r, shade);
  prism(R + 1.4, pl + k.p.drop, -k.p.drop, "granite", 0, 0.92);
  const ch = o.h * (o.double ? 0.42 : 0.55),
    rc = R - 0.5;
  for (let i = 0; i < o.sides; i++) {
    const t = (i * TAU) / o.sides + (o.sides === 4 ? Math.PI / 4 : 0);
    k.cyl(Math.min(0.4, o.w / 18), ch, [rc * Math.sin(t), pl, rc * Math.cos(t)], o.col, 1, 8);
  }
  const turn = o.sides === 4 ? Math.PI / 4 : 0;
  const ring = (r: number) => ({ sides: o.sides, w: 2 * r });
  // The roof's polygon is turned to match the columns: a square's corners stand on the diagonals.
  const rotated = (spec: RoofSpec, part: number) => {
    const keep = k.p.a;
    k.p.a = keep - turn;
    roof(k, spec, part);
    k.p.a = keep;
  };
  prism(R, 0.6, pl + ch, "wood", 2, 0.7);
  const over = 1.2 + o.w * 0.08,
    rest = o.h - ch - 0.6;
  if (!o.double) {
    rotated({ ...ring(R + over), d: 0, y: pl + ch + 0.6, h: rest, mat: o.tile }, 3);
    return;
  }
  rotated({ ...ring(R + over), d: 0, y: pl + ch + 0.6, h: rest * 0.45, mat: o.tile, top: 0.45 }, 2);
  const r2 = R * 0.7;
  prism(r2, rest * 0.3, pl + ch + 0.6, o.col, 3);
  rotated(
    { ...ring(r2 + over * 0.8), d: 0, y: pl + ch + 0.6 + rest * 0.3, h: rest * 0.7, mat: o.tile },
    3,
  );
}

/** A block of masonry pierced by round-headed arches through its depth (a gate, a 方城). Arches are
 * [width, crown height]; piers between them are equal. Roofless ruins get a ragged top. */
function arched(
  k: Kit,
  o: {
    len: number;
    h: number;
    depth: number;
    arches: V2[];
    mat: string;
    ruin?: boolean;
    u?: number;
    v?: number;
    turn?: number;
  },
  part: number,
) {
  const base = -k.p.drop;
  const shape = new THREE.Shape()
    .moveTo(-o.len / 2, base)
    .lineTo(o.len / 2, base)
    .lineTo(o.len / 2, o.h)
    .lineTo(-o.len / 2, o.h)
    .closePath();
  const open = o.arches.reduce((a, [w]) => a + w, 0),
    pier = (o.len - open) / (o.arches.length + 1);
  let u = -o.len / 2 + pier;
  for (const [w, crown] of o.arches) {
    const spring = crown - w / 2;
    const hole = new THREE.Path()
      .moveTo(u, 0.02)
      .lineTo(u + w, 0.02)
      .lineTo(u + w, spring);
    hole.absarc(u + w / 2, spring, w / 2, 0, Math.PI, false);
    hole.closePath();
    shape.holes.push(hole);
    u += w + pier;
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: o.depth,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.translate(0, 0, -o.depth / 2);
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 6, uv.getY(i) / 6);
  geo.rotateY(o.turn ?? 0);
  geo.translate(o.u ?? 0, 0, o.v ?? 0);
  geo.rotateY(-k.p.a);
  geo.translate(k.p.x, k.p.y, hz() + k.p.dz);
  k.add(geo, o.mat, part);
  geo.dispose();
  if (!o.ruin) return;
  // Broken wall-heads where the roof fell: uneven runs of brick, some gone.
  const c = Math.cos(o.turn ?? 0),
    s = Math.sin(o.turn ?? 0);
  for (const side of [-1, 1]) {
    let uu = -o.len / 2,
      n = 0;
    while (uu < o.len / 2 - 0.5) {
      const seed = o.len * 7.3 + side * 3.1 + n++ * 1.7,
        wd = Math.min(o.len / 2 - uu, 1.2 + variation(seed) * 2.6),
        hh = 0.15 + Math.pow(variation(seed * 2.9), 2) * 1.1;
      if (variation(seed * 5.3) > 0.25) {
        const vv = side * (o.depth / 2 - 0.5),
          um = uu + wd / 2;
        k.box(
          [wd, hh, 1],
          [(o.u ?? 0) + um * c + vv * s, o.h + hh / 2, (o.v ?? 0) - um * s + vv * c],
          o.mat,
          part,
          0.95,
          o.turn ?? 0,
        );
      }
      uu += wd;
    }
  }
}

/** Arc-length lookup on an open polyline. */
function pathOf(pts: V2[]) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++)
    acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = acc[acc.length - 1];
  const at = (s: number) => {
    s = Math.max(0, Math.min(len, s));
    let i = 1;
    while (i < acc.length - 1 && acc[i] < s) i++;
    const [ax, az] = pts[i - 1],
      [bx, bz] = pts[i],
      l = acc[i] - acc[i - 1] || 1,
      t = (s - acc[i - 1]) / l;
    return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, tx: (bx - ax) / l, tz: (bz - az) / l };
  };
  return { len, at };
}

/* ---------------------------------------------------------------- 明孝陵 (1381–1413; ruined in 1853) */

/** The spirit way: 12 pairs of beasts along 石象路, then a pair of 望柱 and 4 pairs each of generals and
 * ministers along 翁仲路. Each beast stands lengthwise to the road, one pair standing and one kneeling. */
const BEASTS: [string, number, number, number][] = [
  // kind, length, height, width (estimated from photographs)
  ["獅", 2.4, 2.1, 1.1],
  ["獬豸", 2.4, 2.0, 1.0],
  ["駱駝", 3.0, 2.9, 1.2],
  ["象", 3.6, 3.4, 1.8],
  ["麒麟", 2.6, 2.3, 1.1],
  ["馬", 2.6, 2.2, 0.9],
];
function spiritWay(b: HeritageBuilder, f: Features) {
  const [weng, loop] = f.paths.shendao ?? [];
  if (!weng || !loop) return;
  // 石象路 is mapped as a loop of two walks: its first half runs from 四方城 to the bend.
  const half = loop.slice(0, Math.ceil(loop.length / 2));
  const xiang = pathOf(half),
    wengPath = pathOf(weng);
  const statue = (
    pa: ReturnType<typeof pathOf>,
    s: number,
    side: number,
    draw: (k: Kit) => void,
  ) => {
    const { x, z, tx, tz } = pa.at(s);
    const off = 5.5 * side;
    const px = x + tz * off,
      pz = z - tx * off;
    const p = place(px, pz, Math.atan2(tz, tx), 3, 2);
    draw(new Kit(b, p, ALWAYS, 1));
  };
  const step = (xiang.len - 40) / 24;
  BEASTS.forEach(([, L, H, W], i) =>
    [0, 1].forEach((pair) => {
      const kneel = pair === 0,
        s = 20 + (i * 2 + pair) * 2 * step;
      for (const side of [-1, 1])
        statue(xiang, s, side, (k) => {
          k.box(
            [L + 0.5, 0.35 + k.p.drop, W + 0.5],
            [0, (0.35 - k.p.drop) / 2, 0],
            "stone",
            0,
            0.9,
          );
          const h = kneel ? H * 0.62 : H;
          if (!kneel)
            for (const e of [-1, 1])
              k.box([0.6, h * 0.42, W * 0.9], [e * (L / 2 - 0.4), 0.35 + h * 0.21, 0], "stone", 0);
          const body = kneel ? h * 0.7 : h * 0.4;
          k.box([L, body, W], [0, 0.35 + (kneel ? 0 : h * 0.42) + body / 2, 0], "stone", 0);
          k.box([0.8, h * 0.32, W * 0.8], [L / 2 - 0.3, 0.35 + h * 0.84, 0], "stone", 0, 1.03);
        });
    }),
  );
  // 翁仲路: the columns, then generals and ministers facing across the way.
  for (const side of [-1, 1])
    statue(wengPath, 6, side, (k) => {
      k.box([1.4, 0.5 + k.p.drop, 1.4], [0, (0.5 - k.p.drop) / 2, 0], "stone", 0, 0.9);
      k.cyl(0.45, 6.2, [0, 0.5, 0], "stone", 0, 6);
      k.cyl(0.35, 0.9, [0, 6.7, 0], "stone", 0, 8, 0.15);
    });
  for (let i = 0; i < 8; i++)
    for (const side of [-1, 1])
      statue(wengPath, 26 + i * 22, side, (k) => {
        k.box([1.3, 0.4 + k.p.drop, 1.1], [0, (0.4 - k.p.drop) / 2, 0], "stone", 0, 0.9);
        k.box([1.0, 2.5, 0.8], [0, 1.65, 0], "stone", 0);
        k.box([0.55, 0.7, 0.55], [0, 3.25, 0], "stone", 0, 1.04);
        if (i < 4) k.box([1.15, 0.3, 0.9], [0, 2.75, 0], "stone", 0, 0.94); // a general's shoulder armour
      });
}

/** The 寶城: the wall round the mound of 獨龍阜, about 4 m high, following the ground. */
function baocheng(b: HeritageBuilder, f: Features) {
  const ring = f.paths.baocheng?.[0];
  if (!ring) return;
  const pts = densify(ring, 6),
    pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  let along = 0;
  pts.forEach(([x, z], i) => {
    const [nx, nz] = pts[Math.min(i + 1, pts.length - 1)],
      [px, pz] = pts[Math.max(i - 1, 0)];
    const l = Math.hypot(nx - px, nz - pz) || 1,
      ox = (nz - pz) / l,
      oz = -(nx - px) / l;
    if (i) along += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    const g = landY(x, z);
    for (const [o, y] of [
      [-1.4, g - 2],
      [-1.1, g + 4],
      [1.1, g + 4],
      [1.4, g - 2],
    ]) {
      pos.push(x + ox * o, y, hz() + z + oz * o);
      uv.push(along / 6, (y + o) / 6);
    }
    if (i) {
      const a = (i - 1) * 4;
      for (let j = 0; j < 3; j++)
        idx.push(a + j, a + j + 1, a + j + 4, a + j + 1, a + j + 5, a + j + 4);
    }
  });
  addMesh(b, pos, uv, idx, 5, "redWall", -1);
}

function xiaoling(b: HeritageBuilder, f: Features) {
  const S = f.sites;
  const kit = (s: Site, w: number, d: number, n = 4, when = ALWAYS, a = facing(s.a)) =>
    new Kit(b, place(s.x, s.dz, a, w, d), when, n);

  // 下馬坊 (1588): a two-pillar stone archway, 7.9 m high; it stands on the road east of the spirit way.
  if (S.xiamafang) {
    const k = kit(S.xiamafang, 6, 2, 1);
    for (const e of [-1, 1]) {
      k.box([1.2, 0.6 + k.p.drop, 1.2], [e * 2.6, (0.6 - k.p.drop) / 2, 0], "stone", 0, 0.9);
      k.box([0.7, 7.3, 0.7], [e * 2.6, 0.6 + 3.65, 0], "stone", 0);
    }
    k.box([6.6, 0.9, 0.6], [0, 6.2, 0], "stone", 0);
    k.box([4.2, 1.1, 0.35], [0, 5.2, 0], "stone", 0, 1.05);
    k.box([6.9, 0.5, 0.8], [0, 7.1, 0], "stone", 0, 0.9);
  }
  // 大金門: the first gate, three arches; its roof of yellow tiles has gone and the red walls stand.
  if (S.dajinmen) {
    const k = kit(S.dajinmen, 26, 8.5);
    k.plinth(27, 9.5, 0.4, "stone");
    arched(
      k,
      {
        len: 26,
        h: 9.5,
        depth: 8.5,
        arches: [
          [4.2, 5.6],
          [5.2, 6.8],
          [4.2, 5.6],
        ],
        mat: "redWall",
        ruin: true,
      },
      1,
    );
  }
  // 四方城: the square stele pavilion, open to the sky, an arch in each side; inside, 神功聖德碑 (1413) on its
  // tortoise, 8.8 m in all.
  if (S.sifangcheng) {
    const k = kit(S.sifangcheng, 27, 27);
    k.plinth(28.5, 28.5, 0.4, "stone");
    for (const t of [0, 1, 2, 3]) {
      const a = (t * Math.PI) / 2;
      arched(
        k,
        {
          len: 26.9,
          h: 15,
          depth: 3.6,
          arches: [[5, 7.6]],
          mat: "redWall",
          ruin: true,
          u: 11.65 * Math.sin(a),
          v: 11.65 * Math.cos(a),
          turn: a,
        },
        1,
      );
    }
    k.box([4.2, 1.6, 6.5], [0, 1.2, 0], "stone", 2, 0.9);
    k.box([3.3, 0.9, 2.2], [0, 1.95, 3.6], "stone", 2, 0.95);
    k.box([2.3, 6.4, 0.9], [0, 2 + 3.2, 0], "stone", 3, 1.05);
    k.box([2.6, 1.0, 1.1], [0, 2 + 6.9, 0], "stone", 3);
  }
  // The inner precinct (rebuilt small under the Qing, 1873): 文武方門, the stele hall with 治隆唐宋 (1699),
  // the hall on the Ming platform, and 內紅門. Sizes after the OSM footprints; heights estimated.
  if (S.wenwufangmen) {
    const k = kit(S.wenwufangmen, 25, 4);
    k.plinth(26, 5, 0.6);
    arched(
      k,
      {
        len: 25,
        h: 6.4,
        depth: 3.2,
        arches: [
          [2.2, 3.6],
          [2.2, 3.6],
          [2.8, 4.2],
          [2.2, 3.6],
          [2.2, 3.6],
        ],
        mat: "redWall",
      },
      1,
    );
    roof(k, { w: 26.6, d: 5.4, y: 6.4, h: 1.7, mat: "yellowTile" }, 3);
  }
  if (S.steleHall)
    hall(kit(S.steleHall, 15, 6), { w: 15, d: 6, h: 5.5, wall: "redWall", tile: "yellowTile" });
  if (S.xiangdian) {
    const s = S.xiangdian,
      k = kit(s, 60, 30);
    // The Ming hall's three-tier platform remains, 57 by 27 m (estimated); the Qing hall is three bays.
    for (let i = 0; i < 3; i++)
      k.box(
        [57 - i * 3, 1 + (i ? 0 : k.p.drop), 27 - i * 3],
        [0, i + (i ? 0.5 : (1 - k.p.drop) / 2), 0],
        "marble",
        0,
        0.92 - i * 0.02,
      );
    const kk = new Kit(b, { ...k.p, y: k.p.y + 3 }, ALWAYS);
    hall(kk, {
      w: 18,
      d: 7,
      h: 6,
      wall: "redWall",
      tile: "yellowTile",
      columns: "redWall",
      plinth: 0.4,
    });
  }
  if (S.neihongmen) {
    const k = kit(S.neihongmen, 16, 3);
    k.plinth(17, 4, 0.5);
    arched(
      k,
      {
        len: 16,
        h: 6.2,
        depth: 3,
        arches: [
          [2.6, 4],
          [3, 4.6],
          [2.6, 4],
        ],
        mat: "redWall",
      },
      1,
    );
    roof(k, { w: 17.6, d: 5, y: 6.2, h: 1.6, mat: "yellowTile" }, 3);
  }
  // 方城 and 明樓: the stone bastion, 75 by 31 m and 16 m high, with a tunnel up through it; on it the tower's
  // red walls, 39 by 18 m, roofless since 1853 (dimensions estimated).
  if (S.minglou) {
    const k = kit(S.minglou, 75, 31);
    arched(k, { len: 75, h: 16, depth: 31, arches: [[5.5, 8.5]], mat: "stone" }, 0);
    // A moulded plinth (須彌座) of paler stone along the foot of the faces.
    for (const sd of [-1, 1]) {
      k.box([76, 1.8, 0.6], [0, 0.9, sd * 15.8], "lightGranite", 0, 0.95);
      k.box([0.6, 1.8, 32], [sd * 37.8, 0.9, 0], "lightGranite", 0, 0.95);
    }
    k.box([76, 0.8, 32], [0, 16.4, 0], "stone", 1, 0.9);
    // The parapet round the top, crenellated on the faces (its middle left open behind the 明樓's door).
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 24; i++) {
        const u = -36 + (72 * (i + 0.5)) / 24;
        if (sd < 0 && Math.abs(u) < 5) continue;
        k.box([2, 1.4, 0.6], [u, 17.5, sd * 15.6], "stone", 1, 0.92);
      }
      for (let i = 0; i < 10; i++)
        k.box([0.6, 1.4, 2], [sd * 37.6, 17.5, -14 + (28 * (i + 0.5)) / 10], "stone", 1, 0.92);
    }
    const kk = new Kit(b, { ...k.p, y: k.p.y + 16.8, drop: 0 }, ALWAYS);
    arched(
      kk,
      {
        len: 39,
        h: 10,
        depth: 1.8,
        arches: [
          [4, 6.5],
          [4.6, 7.2],
          [4, 6.5],
        ],
        mat: "redWall",
        ruin: true,
        v: 8.1,
      },
      2,
    );
    arched(kk, { len: 39, h: 10, depth: 1.8, arches: [], mat: "redWall", ruin: true, v: -8.1 }, 2);
    for (const e of [-1, 1])
      arched(
        kk,
        {
          len: 14.4,
          h: 10,
          depth: 1.8,
          arches: [[3.6, 6]],
          mat: "redWall",
          ruin: true,
          u: e * 18.6,
          turn: Math.PI / 2,
        },
        2,
      );
  }
  spiritWay(b, f);
  baocheng(b, f);
}

/* -------------------------------------------------------- 靈谷寺 and the memorial cemetery (1931–35) */

function linggu(b: HeritageBuilder, f: Features) {
  const S = f.sites;
  // 無梁殿 (1381): the vaulted brick hall, 53.8 by 37.9 m and 22 m high, with a 月台 in front. Its south face has
  // three arched doors and a window either side; brick brackets under both eaves of a double hip-gable roof of
  // grey tiles, and three white stupas on the ridge. In 1931 it became the cemetery's memorial hall (正氣堂).
  if (S.wuliangdian) {
    const s = S.wuliangdian,
      k = new Kit(b, place(s.x, s.dz, facing(s.a), 54, 38), ALWAYS);
    k.plinth(58, 40, 1.5);
    k.box([34, 1.5 + k.p.drop, 12], [0, (1.5 - k.p.drop) / 2, 25], "granite", 0, 0.9);
    const kk = new Kit(b, { ...k.p, y: k.p.y + 1.5, drop: 0 }, ALWAYS);
    arched(
      kk,
      {
        len: 53.8,
        h: 13,
        depth: 36,
        arches: [
          [3.2, 5.2],
          [4.8, 7.6],
          [5.6, 8.8],
          [4.8, 7.6],
          [3.2, 5.2],
        ],
        mat: "cityWall",
      },
      1,
    );
    /** A band of brick brackets round a w × d block at height y. */
    const brackets = (w: number, d: number, y: number, part: number) => {
      for (const [len, other, along] of [
        [w, d, true],
        [d, w, false],
      ] as [number, number, boolean][]) {
        const n = Math.floor(len / 1.8);
        for (let i = 0; i <= n; i++)
          for (const sd of [-1, 1]) {
            const t = -len / 2 + (len * i) / n;
            kk.box(
              [0.7, 0.55, 0.7],
              along ? [t, y, sd * (other / 2 + 0.3)] : [sd * (other / 2 + 0.3), y, t],
              "stone",
              part,
              0.85,
            );
          }
      }
    };
    brackets(53.8, 36, 12.7, 2);
    roof(kk, { w: 58, d: 40, y: 13, h: 3, mat: "greyTile", top: 0.42 }, 2);
    kk.box([46, 3.4, 26], [0, 14.4, 0], "cityWall", 3);
    brackets(46, 26, 15.8, 3);
    roof(kk, { w: 51, d: 31, y: 16.2, h: 5.8, mat: "greyTile" }, 3);
    // Three white stupas on the ridge.
    for (const [u, sc] of [
      [-13, 0.8],
      [0, 1],
      [13, 0.8],
    ]) {
      const y0 = 16.2 + 5.8 + 0.2;
      kk.cyl(0.9 * sc, 0.8 * sc, [u, y0, 0], "marble", 3, 8);
      b.sphere(
        kk.at(u, y0 + 1.3 * sc, 0),
        [0.75 * sc, 0.85 * sc, 0.75 * sc],
        "marble",
        kk.start(3),
        {
          duration: kk.dur,
          lift: 0.3,
        },
      );
      kk.cyl(0.32 * sc, 2.4 * sc, [u, y0 + 1.9 * sc, 0], "marble", 3, 8, 0.06);
    }
  }
  // The temple itself, moved east of the cemetery in 1929–31: a gate, a 天王殿 and a double-roofed main hall
  // on one axis, with side wings, inside a yellow wall as Jiangnan temples have (layout estimated).
  if (S.linggusi) {
    const s = S.linggusi,
      a = facing(s.a),
      c = Math.cos(a),
      sn = Math.sin(a),
      w = when(1929.3, 1931);
    const kitAt = (u: number, v: number, wd: number, dp: number) =>
      new Kit(b, place(s.x + u * c - v * sn, s.dz + u * sn + v * c, a, wd, dp), w);
    for (const [v, wd, dp, h, dbl] of [
      [33, 12, 8, 5, false],
      [14, 18, 10, 6, false],
      [-10, 24, 15, 7.5, true],
    ] as [number, number, number, number, boolean][])
      hall(kitAt(0, v, wd, dp), {
        w: wd,
        d: dp,
        h,
        wall: "ochre",
        tile: "greyTile",
        columns: "redWall",
        double: dbl,
        plinth: dbl ? 1.6 : 1,
      });
    for (const u of [-19, 19])
      hall(kitAt(u, 2, 8, 26), { w: 8, d: 26, h: 4.5, wall: "ochre", tile: "greyTile" });
    // The enclosing wall: yellow, with a grey coping, broken by the gate.
    const wall = (u: number, v: number, len: number, along: boolean) => {
      const k = kitAt(u, v, along ? len : 1, along ? 1 : len);
      const dd = 3.2 + k.p.drop;
      k.box(along ? [len, dd, 0.8] : [0.8, dd, len], [0, 3.2 - dd / 2, 0], "ochre", 0);
      k.box(along ? [len + 0.4, 0.4, 1.4] : [1.4, 0.4, len + 0.4], [0, 3.4, 0], "greyTile", 0, 0.8);
    };
    wall(-15.5, 37, 19, true);
    wall(15.5, 37, 19, true);
    wall(0, -25, 50, true);
    wall(-25, 6, 62, false);
    wall(25, 6, 62, false);
  }
  // 紅山門, the cemetery's gate: three arches and a roof (rebuilt 1932; size estimated).
  if (S.hongshanmen) {
    const s = S.hongshanmen,
      k = new Kit(b, place(s.x, s.dz, 0, 24, 9), when(1932, 1932.9));
    k.plinth(25, 10, 0.8);
    const kk = new Kit(b, { ...k.p, y: k.p.y + 0.8, drop: 0 }, when(1932, 1932.9));
    arched(
      kk,
      {
        len: 24,
        h: 7.5,
        depth: 9,
        arches: [
          [3.6, 5.6],
          [4.4, 6.6],
          [3.6, 5.6],
        ],
        mat: "redWall",
      },
      1,
    );
    // A white stone 須彌座 along its foot, a painted frieze and a band of brackets under the eaves.
    for (const sd of [-1, 1])
      kk.box([24.4, 1.1, 0.5], [0, 0.55, sd * 4.6], "lightGranite", 1, 0.95);
    kk.box([24.3, 0.9, 9.3], [0, 7.05, 0], "blueTile", 2, 0.9);
    for (let i = 0; i < 13; i++)
      for (const sd of [-1, 1])
        kk.box([0.6, 0.5, 0.6], [-11.4 + 1.9 * i, 7.75, sd * 4.85], "greenTile", 2, 0.8);
    roof(kk, { w: 27, d: 12, y: 8, h: 3.4, mat: "greenTile", gable: 0.45 }, 3);
  }
  // 松風閣 (1931–33, 茂飛), the memorial hall up the axis: 41.7 by 19.7 m, two storeys and 10 m high, a verandah
  // all round and a double roof of blue glazed tiles.
  if (S.songfengge) {
    const s = S.songfengge;
    hall(new Kit(b, place(s.x, s.dz, facing(s.a), 41.7, 19.7), when(1932.3, 1934)), {
      w: 41.7,
      d: 19.7,
      h: 10,
      wall: "plaster",
      tile: "blueTile",
      columns: "redWall",
      plinth: 1.6,
      storeys: 2,
      double: true,
    });
  }
  // 靈谷塔 (1931–33, 茂飛 and 董大酉): nine storeys on an octagon, about 60 m. Each storey is a cream wall
  // with pale blue panels and a round-headed window on every face, a green-tiled eave edged in blue, and a
  // balcony with a white balustrade round the storey above; a steep roof and a tall finial on top.
  if (S.lingguta) {
    const s = S.lingguta,
      k = new Kit(b, place(s.x, s.dz, 0, 18, 18), when(1931.5, 1933.5), 12);
    const C = Math.cos(Math.PI / 8),
      half = Math.sin(Math.PI / 8);
    /** One box on each of the eight faces, `d` out from the axis, `len` along the face. */
    const ring8 = (d: number, size: Point, y: number, mat: string, part: number, shade = 1) => {
      for (let f = 0; f < 8; f++) {
        const phi = Math.PI / 8 + (f * Math.PI) / 4;
        k.box(size, [d * Math.sin(phi), y, d * Math.cos(phi)], mat, part, shade, phi);
      }
    };
    k.cyl(10.5, 1.6 + k.p.drop, [0, -k.p.drop, 0], "granite", 0, 8, 10.5, 0.9);
    ring8(10.5 * C + 0.1, [2 * 10.5 * half, 0.9, 0.2], 1.6 + 0.45, "lightGranite", 0, 0.95);
    let y = 1.6;
    for (let i = 0; i < 9; i++) {
      const r = 7 - i * 0.36,
        h = i ? 5 : 6.8,
        part = i + 1;
      const faceD = r * C,
        faceL = 2 * r * half;
      k.cyl(r, h, [0, y, 0], "plaster", part, 8, r, 0.98);
      // Panels and windows, on every face.
      ring8(faceD + 0.03, [faceL * 0.62, h * 0.5, 0.1], y + h * 0.46, "paleBlue", part);
      ring8(
        faceD + 0.08,
        [Math.min(1.5, faceL * 0.3), h * 0.34, 0.1],
        y + h * 0.42,
        "recess",
        part,
        0.8,
      );
      // Eave: a blue-edged skirt of green tiles from just under the storey's top up to the balcony above.
      const er = r + 2.1;
      k.cyl(er, 0.22, [0, y + h - 1.05, 0], "blueTile", part, 8, er, 0.9);
      roof(
        k,
        {
          sides: 8,
          w: 2 * er,
          d: 0,
          y: y + h - 0.85,
          h: i < 8 ? 1.25 : 6.5,
          mat: "greenTile",
          top: i < 8 ? 0.62 : 1,
          kick: 0.5,
        },
        part + 1,
      );
      y += h + 0.35;
      if (i === 8) break;
      // The balcony of the storey above: a floor ring and a white balustrade on the octagon's faces.
      const br = r - 0.36 + 1.5,
        bd = br * C,
        bl = 2 * br * half;
      k.cyl(br, 0.3, [0, y - 0.3, 0], "lightGranite", part + 1, 8, br, 0.95);
      ring8(bd, [bl, 0.14, 0.18], y + 0.95, "lightGranite", part + 1);
      ring8(bd, [bl, 0.12, 0.16], y + 0.2, "lightGranite", part + 1, 0.9);
      for (let f = 0; f < 8; f++) {
        const phi = Math.PI / 8 + (f * Math.PI) / 4;
        for (const t of [-0.33, 0, 0.33]) {
          const u = bd * Math.sin(phi) + t * bl * Math.cos(phi),
            v = bd * Math.cos(phi) - t * bl * Math.sin(phi);
          k.box([0.14, 0.8, 0.14], [u, y + 0.55, v], "lightGranite", part + 1);
        }
      }
    }
    // Finial: a bronze spire with rings.
    const top = y + 6.2;
    k.cyl(0.32, 6.5, [0, top - 0.6, 0], "bronze", 11, 8, 0.06);
    for (const [dy, rr] of [
      [0.6, 0.55],
      [1.4, 0.45],
      [2.1, 0.38],
    ])
      k.cyl(rr, 0.2, [0, top + dy, 0], "bronze", 11, 8, rr);
  }
}

/* ---------------------------------------------------------------- the 中山陵 park, 1932–37 */

function mausoleumPark(b: HeritageBuilder, f: Features) {
  const S = f.sites;
  // 音樂台 (1932–33, 楊廷寶): a lawn of about 57 m radius sloping down to an arc-shaped stage (22 by 13.3 m), cut
  // by three curved paths and five radial flights; behind the stage a screen wall (照壁) about 16.7 m wide and
  // 11.3 m high, slightly concave to throw the sound forward, on a 須彌座 with a band of clouds along its top;
  // a crescent lotus pool before the stage; and a wisteria pergola about 6 m wide round the lawn's rim.
  if (S.yinyuetai) {
    const s = S.yinyuetai,
      w = when(1932.5, 1933.6);
    const cx = s.x - Math.sin(s.a) * (s.d / 2),
      cz = s.dz + Math.cos(s.a) * (s.d / 2);
    const p = place(cx, cz, s.a, 22, 14, true),
      k = new Kit(b, p, w, 4);
    const R = 56.7,
      arc = (r: number, t: number): V2 => {
        const [x, , zz] = at(p, r * Math.sin(t), 0, -r * Math.cos(t));
        return [x, zz - hz()];
      };
    // The lawn: a fan opening north, draped on the ground.
    const fan = surfaceGrid(18, 9, (fu, fv) => {
      const t = -Math.PI / 2 + Math.PI * fu,
        r = 9 + (R - 9) * fv,
        [x, dz] = arc(r, t);
      return [x, landY(x, dz) + 0.35, hz() + dz];
    });
    if (fan.getAttribute("normal").getY(20) < 0) flip(fan);
    k.add(fan, "lawn", 0);
    fan.dispose();
    for (const r of [22, 36, 50]) {
      const pts: V2[] = [];
      for (let j = 0; j <= 30; j++) pts.push(arc(r, -Math.PI / 2 + (Math.PI * j) / 30));
      ribbon(b, pts, 2, "paving", w.t0, 0.45);
    }
    for (const t of [-1.05, -0.52, 0, 0.52, 1.05]) {
      const pts: V2[] = [];
      for (let j = 0; j <= 12; j++) pts.push(arc(12 + ((R - 12) * j) / 12, t));
      ribbon(b, pts, 2, "paving", w.t0, 0.47);
    }
    // Stage and its arc-fronted apron.
    k.plinth(22, 13.3, 1.6, "granite", 1);
    for (let j = 0; j < 9; j++) {
      const t = -1.1 + (2.2 * (j + 0.5)) / 9;
      k.box(
        [3.1, 0.6, 1.6],
        [9.4 * Math.sin(t), 0.3, -9.4 * Math.cos(t) + 4],
        "lightGranite",
        1,
        0.95,
        t,
      );
    }
    // The screen wall: segments on a shallow arc, highest in the middle, on a moulded base.
    const Rw = 22,
      heights = [9.4, 10.2, 10.9, 11.3, 10.9, 10.2, 9.4],
      seg = 16.7 / heights.length,
      v0 = 5.8;
    heights.forEach((h, j) => {
      const th = ((j - 3) * seg) / Rw,
        u = Rw * Math.sin(th),
        v = v0 - Rw * (1 - Math.cos(th));
      k.box([seg + 0.25, 1.4, 2.6], [u, 1.6 + 0.7, v + 0.2], "lightGranite", 2, 0.92, th);
      k.box([seg + 0.05, h - 1.4, 1.5], [u, 1.6 + 1.4 + (h - 2.4) / 2, v], "granite", 2, 1, th);
      // The band of clouds: a deeper cap with a row of carved knobs.
      k.box([seg + 0.15, 1.0, 1.9], [u, 1.6 + h - 0.5, v], "lightGranite", 3, 0.96, th);
      for (const f of [-0.3, 0, 0.3])
        k.box(
          [0.5, 0.55, 0.3],
          [u + f * seg * Math.cos(th), 1.6 + h - 0.45, v - 1.0 - f * seg * Math.sin(th)],
          "lightGranite",
          3,
          0.85,
          th,
        );
    });
    // Three dragon heads projecting under the clouds, and pylons at the ends.
    for (const j of [-2, 0, 2]) {
      const th = (j * seg) / Rw;
      k.box(
        [0.8, 0.8, 1.4],
        [Rw * Math.sin(th), 1.6 + heights[3 + j] - 1.6, v0 - Rw * (1 - Math.cos(th)) - 1.2],
        "granite",
        3,
        0.8,
        th,
      );
    }
    for (const sd of [-1, 1]) {
      const th = (sd * 3.6 * seg) / Rw;
      k.box(
        [1.4, 9, 2.4],
        [Rw * Math.sin(th), 1.6 + 4.5, v0 - Rw * (1 - Math.cos(th))],
        "lightGranite",
        2,
        0.95,
        th,
      );
    }
    // The crescent lotus pool.
    const pool: V2[] = [];
    for (let j = 0; j <= 20; j++) pool.push(arc(12.7, -1.15 + (2.3 * j) / 20));
    ribbon(b, pool, 3, "water", w.t0 + 0.004, 0.42);
    // The pergola: two rings of columns 6 m apart with cross beams, round the rim.
    for (let j = 0; j <= 36; j++) {
      const t = -Math.PI / 2 + (Math.PI * j) / 36;
      for (const r of [R + 1, R + 7]) {
        const [x, dz] = arc(r, t);
        b.cylinder(
          0.22,
          0.22,
          3.4,
          [x, landY(x, dz) + 1.7, hz() + dz],
          "lightGranite",
          k.start(3),
          { duration: k.dur, lift: 0.3 },
          6,
        );
      }
      const [x, dz] = arc(R + 4, t);
      b.box([0.35, 0.3, 7.4], [x, landY(x, dz) + 3.5, hz() + dz], "lightGranite", k.start(3), {
        r: [0, -s.a - t, 0],
        duration: k.dur,
        lift: 0.3,
        shade: 0.9,
      });
    }
    for (const r of [R + 1, R + 7]) {
      for (let j = 0; j < 36; j++) {
        const t = -Math.PI / 2 + (Math.PI * (j + 0.5)) / 36,
          [x, dz] = arc(r, t);
        b.box(
          [0.25, 0.3, (Math.PI * r) / 36 + 0.2],
          [x, landY(x, dz) + 3.75, hz() + dz],
          "wood",
          k.start(3),
          {
            r: [0, -s.a - t + Math.PI / 2, 0],
            duration: k.dur,
            lift: 0.3,
            shade: 0.8,
          },
        );
      }
    }
  }
  // 光華亭 (1931–34, 劉敦楨): an octagonal pavilion all of granite, its roof too, 12.2 m high on terraces of 22 m
  // and 12.6 m.
  if (S.guanghuating) {
    const s = S.guanghuating,
      k = new Kit(b, place(s.x, s.dz, 0, 22, 22), when(1931.8, 1934));
    k.plinth(22, 22, 1.2, "granite", 0);
    const kk = new Kit(b, { ...k.p, y: k.p.y + 1.2, drop: 0 }, when(1931.8, 1934));
    pavilion(kk, {
      w: 12.6,
      h: 11,
      sides: 8,
      col: "lightGranite",
      tile: "lightGranite",
      plinth: 1,
      double: true,
    });
  }
  // 仰止亭 (1932, 劉敦楨): square, 5 m, 6.7 m high, one eave of blue tiles.
  if (S.yangzhiting) {
    const s = S.yangzhiting;
    pavilion(new Kit(b, place(s.x, s.dz, 0, 8, 8), when(1932, 1932.8)), {
      w: 5,
      h: 6.7,
      sides: 4,
      col: "redWall",
      tile: "blueTile",
      plinth: 0.8,
    });
  }
  // 行健亭 (1933, 趙深): square, 9.3 m, 12 m high, two eaves.
  if (S.xingjianting) {
    const s = S.xingjianting;
    pavilion(new Kit(b, place(s.x, s.dz, 0, 12, 12), when(1933, 1933.9)), {
      w: 9.3,
      h: 12,
      sides: 4,
      col: "redWall",
      tile: "blueTile",
      plinth: 1,
      double: true,
    });
  }
  // 流徽榭 (1932, 顧文鈺): a waterside hall, about 13 by 9 m, open on blue columns under a white rolled roof, on
  // the west shore of 流徽湖. The lake (dammed in 1932) is not in the elevation data, so it is left out.
  const lake = f.paths.liuhuihu?.[0];
  if (lake) {
    let west = lake[0];
    for (const p of lake) if (p[0] < west[0]) west = p;
    const k = new Kit(b, place(west[0] + 4, west[1], 0, 13, 9), when(1932.5, 1933.5));
    hall(k, {
      w: 13,
      d: 9,
      h: 4,
      wall: "recess",
      tile: "lightGranite",
      columns: "blueTile",
      plinth: 0.8,
      roofH: 2.4,
    });
  }
  // 藏經樓 (1934–36, 盧奉璋): the sutra library between the mausoleum and 靈谷寺, 21.2 m wide and 31.8 m deep,
  // three storeys and 20.8 m high under a double hip-gable roof of green tiles.
  if (S.cangjinglou) {
    const s = S.cangjinglou;
    // Deeper than wide: the hall is laid along the axis, so its ridge runs north–south.
    hall(new Kit(b, place(s.x, s.dz, Math.PI / 2, 31.8, 21.2), when(1935, 1936.6)), {
      w: 31.8,
      d: 21.2,
      h: 11,
      storeys: 3,
      wall: "plaster",
      tile: "greenTile",
      columns: "redWall",
      plinth: 1.8,
      double: true,
    });
  }
  // 美齡宮, the chairman's residence (1931–34, 趙志遊): three storeys of yellow brick under a double hip-gable
  // roof of green glazed tiles, and a porch on the south front: red columns, painted beams, its own green roof.
  if (S.meilinggong) {
    const s = S.meilinggong,
      k = new Kit(b, place(s.x, s.dz, facing(s.a), 34, 30), when(1931.8, 1934.5));
    hall(k, {
      w: 34,
      d: 22,
      h: 12,
      wall: "ochre",
      tile: "greenTile",
      plinth: 2.2,
      roofH: 7.5,
      storeys: 3,
      double: true,
    });
    const pv = 11 + 3.2,
      pl = 2.2;
    // White string courses between the floors, and the balustrade round the terrace it stands on.
    for (const f of [1, 2]) k.box([34.3, 0.35, 22.3], [0, pl + 4 * f, 0], "plaster", 1);
    for (const side of [-1, 1]) {
      k.box([36, 0.9, 0.3], [0, pl + 0.45, side * 11.85], "lightGranite", 1);
      k.box([0.3, 0.9, 23.7], [side * 17.85, pl + 0.45, 0], "lightGranite", 1);
    }
    k.box([14, pl + k.p.drop, 7], [0, (pl - k.p.drop) / 2, pv], "granite", 1, 0.9);
    for (const u of [-5.6, -1.9, 1.9, 5.6])
      for (const v of [pv - 2.6, pv + 2.6]) k.cyl(0.35, 4.6, [u, pl, v], "redWall", 2);
    // Painted beams: a blue-green band under the porch roof.
    k.box([13, 0.9, 6.2], [0, pl + 5, pv], "blueTile", 2, 0.9);
    roof(k, { w: 15.5, d: 8, y: pl + 5.4, h: 2.2, mat: "greenTile", v: pv }, 3);
  }
  // 紫金山天文台 (1931–34), on 天堡峰: granite buildings under three silvery domes on towers, reached up a
  // long flight of steps through a stone 牌坊 (layout estimated).
  if (S.observatory) {
    const s = S.observatory,
      w = when(1931.5, 1934.5);
    const k = new Kit(b, place(s.x, s.dz, facing(s.a), 30, 14), w);
    hall(k, {
      w: 30,
      d: 14,
      h: 8,
      wall: "granite",
      tile: "greenTile",
      plinth: 1.2,
      roofH: 3,
      storeys: 2,
    });
    for (const [u, v, r] of [
      [-26, 4, 4.5],
      [24, -2, 5.5],
      [0, -24, 4],
    ]) {
      const kk = new Kit(
        b,
        place(at(k.p, u, 0, v)[0], at(k.p, u, 0, v)[2] - hz(), 0, 2 * r + 2, 2 * r + 2),
        w,
      );
      kk.cyl(r + 0.8, 1.2 + kk.p.drop, [0, -kk.p.drop, 0], "granite", 1, 16);
      kk.cyl(r, 8, [0, 1.2, 0], "granite", 2, 16);
      kk.cyl(r + 0.4, 0.6, [0, 9.2, 0], "lightGranite", 2, 16);
      b.sphere(kk.at(0, 9.8, 0), [r, r * 0.9, r], "plaster", kk.start(3), {
        duration: kk.dur,
        lift: 0.3,
      });
      // The shutter slit.
      kk.box([1.1, r * 0.85, 0.3], [0, 9.8 + r * 0.42, -r * 0.55], "recess", 3, 0.8);
    }
    // The 牌坊 below the main building, and the steps up to it.
    const kg = new Kit(
      b,
      place(at(k.p, 0, 0, 30)[0], at(k.p, 0, 0, 30)[2] - hz(), k.p.a, 14, 3),
      w,
    );
    const kgb = new Kit(b, { ...kg.p, drop: 0 }, w);
    arched(
      kgb,
      {
        len: 14,
        h: 7,
        depth: 1.6,
        arches: [
          [2.4, 4.2],
          [3.2, 5.4],
          [2.4, 4.2],
        ],
        mat: "lightGranite",
      },
      1,
    );
    roof(kgb, { w: 15.5, d: 3, y: 7, h: 1.4, mat: "blueTile" }, 3);
    for (let i = 0; i < 8; i++) {
      const v0 = 9 + i * 2.4;
      k.box([6, 0.5 + k.p.drop, 2.4], [0, -i * 0.4 - k.p.drop / 2, v0], "granite", 0, 0.9);
    }
  }
}

/** A flat band draped on the ground along a polyline. */
function ribbon(
  b: HeritageBuilder,
  pts: V2[],
  width: number,
  mat: string,
  start: number,
  dy: number,
) {
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  pts.forEach(([x, z], i) => {
    const [nx, nz] = pts[Math.min(i + 1, pts.length - 1)],
      [px, pz] = pts[Math.max(i - 1, 0)];
    const l = Math.hypot(nx - px, nz - pz) || 1;
    for (const side of [-1, 1]) {
      const ex = x + ((nz - pz) / l) * side * (width / 2),
        ez = z - ((nx - px) / l) * side * (width / 2);
      pos.push(ex, landY(ex, ez) + dy, hz() + ez);
      uv.push((side * width) / 8, i / 2);
    }
    if (i) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  addMesh(b, pos, uv, idx, 0, mat, start, start < 0 ? undefined : 0.01);
}

export function park(b: HeritageBuilder) {
  const f = getRegion()?.features;
  if (!f?.sites) return;
  xiaoling(b, f);
  linggu(b, f);
  mausoleumPark(b, f);
}
