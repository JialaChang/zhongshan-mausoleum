import * as THREE from "three";
import { HeritageBuilder } from "./builder";
import { getRegion, type Features } from "./region";
import { groundY, LM, zOf } from "./site";
import { progressOfYear } from "./timeline";
import { smooth } from "./geom";

/* The Ming city wall of Nanjing and the 中山大道, the road opened through it for the state funeral of 1929.
 * Centre lines come from tools/features.py, in (x, dz): x east of the axis, dz south of the hall. */

type V2 = [number, number];
const hz = () => zOf(LM.hall.s);
const landY = (x: number, dz: number) => groundY(x, LM.hall.s - dz);

/** The wall stands about 14 m with battered faces; dimensions vary along it and are averaged here (estimated). */
const WALL_H = 14,
  FOOT = 7.5,
  TOP = 5.5,
  PARAPET = 0.8;
/** The three-arch gates on the funeral route (挹江門, 中山門), after 中山門 as rebuilt in 1928–29: arches 8, 10
 * and 8 m wide, rising to 9.5, 10.5 and 9.5 m, between 3 m piers; 15 m deep. The end piers are estimated. */
const GATE_LEN = 44,
  GATE_DEPTH = 15,
  GATE_PIER = 3,
  ARCHES: [number, number][] = [
    [8, 9.5],
    [10, 10.5],
    [8, 9.5],
  ];
/** Battlements are modelled only within this distance of a gate; elsewhere the wall is seen from afar. */
const MERLON_REACH = 300,
  MERLON_STEP = 3.2;

/** Points at most `step` apart along a polyline. */
export function densify(pts: V2[], step: number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1];
    const k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 0; j < k; j++) out.push([ax + ((bx - ax) * j) / k, az + ((bz - az) * j) / k]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Unit tangent at each point of a polyline. */
function tangents(pts: V2[]): V2[] {
  return pts.map((_, i) => {
    const [ax, az] = pts[Math.max(0, i - 1)],
      [bx, bz] = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    return [(bx - ax) / l, (bz - az) / l];
  });
}

/** An indexed mesh whose triangles are turned so that vertex `up` faces upwards. */
export function addMesh(
  b: HeritageBuilder,
  pos: number[],
  uv: number[],
  idx: number[],
  up: number,
  material: string,
  start: number,
  duration?: number,
) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (geo.getAttribute("normal").getY(up) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  b.add(geo, material, start, { lift: 0, duration });
  geo.dispose();
}

/** Arc-length lookup on a closed ring. */
function ringPath(ring: V2[]) {
  const closed = [...ring, ring[0]];
  const acc = [0];
  for (let i = 1; i < closed.length; i++)
    acc.push(
      acc[i - 1] + Math.hypot(closed[i][0] - closed[i - 1][0], closed[i][1] - closed[i - 1][1]),
    );
  const total = acc[acc.length - 1];
  const at = (s: number): V2 => {
    s = ((s % total) + total) % total;
    let i = 1;
    while (acc[i] < s) i++;
    const t = (s - acc[i - 1]) / (acc[i] - acc[i - 1] || 1);
    const [ax, az] = closed[i - 1],
      [bx, bz] = closed[i];
    return [ax + (bx - ax) * t, az + (bz - az) * t];
  };
  return { acc, total, at };
}

function cityWall(b: HeritageBuilder, f: Features) {
  const path = ringPath(f.wall),
    L = path.total;
  // Outward is to the right of travel on a counter-clockwise ring.
  let area = 0;
  f.wall.forEach(([x, z], i) => {
    const [nx, nz] = f.wall[(i + 1) % f.wall.length];
    area += x * nz - nx * z;
  });
  const out = area > 0 ? 1 : -1;
  const half = GATE_LEN / 2;
  /** Signed distance along the ring from the nearest gate, and that gate. */
  const nearest = (a: number) => {
    let d = Infinity,
      g = 0;
    for (const s of f.gates.map((gt) => gt.s)) {
      let e = (((a - s) % L) + L) % L;
      if (e > L / 2) e -= L;
      if (Math.abs(e) < Math.abs(d)) [d, g] = [e, s];
    }
    return { d, g };
  };
  // Across a gate the ring runs straight, from where it enters the gate to where it leaves, so the gate's
  // mass and the wall's top over it share one line.
  const span = new Map<number, { c: V2; t: V2 }>();
  for (const { s } of f.gates) {
    const [ax, az] = path.at(s - half),
      [bx, bz] = path.at(s + half),
      l = Math.hypot(bx - ax, bz - az);
    span.set(s, { c: [(ax + bx) / 2, (az + bz) / 2], t: [(bx - ax) / l, (bz - az) / l] });
  }
  const onGate = (a: number) => Math.abs(nearest(a).d) < half - 0.005;
  const at = (a: number): V2 => {
    const { d, g } = nearest(a);
    if (Math.abs(d) > half) return path.at(a);
    const { c, t } = span.get(g)!,
      u = (d / half) * (GATE_LEN / 2);
    return [c[0] + t[0] * u, c[1] + t[1] * u];
  };
  // The walk follows the ground, smoothed over about 120 m; near a gate it eases to the gate's level.
  const walk = (g: number) => {
    let acc = 0;
    for (let k = -3; k <= 3; k++) acc += landY(...path.at(g + k * 20));
    return acc / 7 + WALL_H + 1.5;
  };

  // Arc positions round the ring: every corner outside the gates, a pair at each gate face (the step from wall
  // to gate is sharp), and points between them at most 20 m apart. The last repeats the first.
  const marks = [
    ...path.acc.slice(0, -1).filter((a) => Math.abs(nearest(a).d) > half),
    ...f.gates.flatMap(({ s }) => [s - half, s - half + 0.01, s + half - 0.01, s + half]),
  ]
    .map((a) => ((a % L) + L) % L)
    .sort((a, c) => a - c);
  const ss: number[] = [marks[0]];
  [...marks.slice(1), marks[0] + L].forEach((a) => {
    const prev = ss[ss.length - 1],
      k = Math.max(1, Math.ceil((a - prev) / 20));
    for (let j = 1; j <= k; j++) ss.push(prev + ((a - prev) * j) / k);
  });
  const n = ss.length;
  const pts = ss.map(at),
    gate = ss.map(onGate);
  // Over a gate and at its faces the wall takes the gate's direction, so the wall's last section lies in the
  // gate's end face: a section turned with the ring would leave a wedge-shaped gap there.
  const tan: V2[] = pts.map((_, i) => {
    const { d, g } = nearest(ss[i]);
    if (Math.abs(d) <= half + 0.005) return span.get(g)!.t;
    const [ax, az] = pts[i > 0 ? i - 1 : n - 2],
      [bx, bz] = pts[i < n - 1 ? i + 1 : 1];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    return [(bx - ax) / l, (bz - az) / l];
  });
  const centre = pts.map(([x, z]) => landY(x, z));
  const top = ss.map((a) => {
    let acc = 0,
      k = 0;
    for (let j = 0; j < n - 1; j++) {
      let e = Math.abs(ss[j] - a) % L;
      if (e > L / 2) e = L - e;
      if (e <= 60) {
        acc += centre[j];
        k++;
      }
    }
    const t = acc / k + WALL_H;
    const { d, g } = nearest(a);
    return f.gates.length ? t + (walk(g) - t) * (1 - smooth(half, half + 80, Math.abs(d))) : t;
  });
  // Half widths at the foot and at the top: the wall's battered faces, or the gate's upright ones.
  const footHW = gate.map((g) => (g ? GATE_DEPTH / 2 : FOOT)),
    topHW = gate.map((g) => (g ? GATE_DEPTH / 2 : TOP));

  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const P = 9; // faces across the profile
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i],
      [tx, tz] = tan[i];
    const ox = tz * out,
      oz = -tx * out;
    const t = top[i],
      w = topHW[i],
      fw = footHW[i];
    // Over a gate only a band of the wall is drawn, from the top of the gate's mass below (no overlap, which
    // would flicker on the shared faces).
    const foot = gate[i]
      ? t - 1
      : Math.min(
          centre[i],
          landY(x + ox * fw, z + oz * fw),
          landY(x - ox * fw, z - oz * fw),
          t - WALL_H,
        ) - 3;
    // Across the wall from the city side to the outer face: the low inner parapet, the walk, the battlements.
    const pr: V2[] = [
      [-fw, foot],
      [-w, t],
      [-w, t + 1],
      [-w + PARAPET, t + 1],
      [-w + PARAPET, t],
      [w - PARAPET, t],
      [w - PARAPET, t + 1.9],
      [w, t + 1.9],
      [w, t],
      [fw, foot],
    ];
    for (let j = 0; j < P; j++)
      for (const [a, y] of [pr[j], pr[j + 1]]) {
        pos.push(x + ox * a, y, hz() + z + oz * a);
        uv.push(ss[i] / 8, (y + a) / 8);
      }
  }
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < P; j++) {
      const a = (i * P + j) * 2,
        c = ((i + 1) * P + j) * 2;
      idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  // Vertex 8 starts the walk (profile face 4) at the first point: it must face up.
  addMesh(b, pos, uv, idx, 8, "cityWall", -1);

  // Battlements on the outer parapet, over the gates and near them, all on one rhythm. Each sits on the mesh
  // itself: between two samples, position, outward offset, width and top all interpolate.
  if (f.gates.length) {
    let i = 0;
    for (let a = ss[0] + MERLON_STEP / 2; a < ss[n - 1]; a += MERLON_STEP) {
      while (ss[i + 1] < a) i++;
      if (Math.abs(nearest(a).d) > half + MERLON_REACH) continue;
      // None close to the corner at a gate face, where the parapet turns.
      if (Math.abs(Math.abs(nearest(a).d) - half) < 2) continue;
      const k = (a - ss[i]) / (ss[i + 1] - ss[i]),
        lerp = (p: number, q: number) => p + (q - p) * k;
      const tx = lerp(tan[i][0], tan[i + 1][0]),
        tz = lerp(tan[i][1], tan[i + 1][1]),
        o = lerp(topHW[i], topHW[i + 1]) - PARAPET / 2;
      merlon(
        b,
        lerp(pts[i][0], pts[i + 1][0]) + tz * out * o,
        lerp(top[i], top[i + 1]) + 1.9,
        lerp(pts[i][1], pts[i + 1][1]) - tx * out * o,
        tx,
        tz,
      );
    }
  }
  for (const { s } of f.gates) {
    const { c, t } = span.get(s)!;
    gateMass(b, c, t, walk(s) - 1);
  }
}

/** A merlon on a parapet at (x, y, z), turned along the tangent (tx, tz). */
function merlon(b: HeritageBuilder, x: number, y: number, z: number, tx: number, tz: number) {
  b.box([1.7, 1, PARAPET], [x, y + 0.5, hz() + z], "cityWall", -1, {
    r: [0, Math.atan2(-tz, tx), 0],
    lift: 0,
  });
}

/** The body of a three-arch gate, up to `top`, where the wall's top runs on over it; a cornice on both faces. */
function gateMass(b: HeritageBuilder, [x, z]: V2, [tx, tz]: V2, top: number) {
  const at = (u: number) => landY(x + tx * u, z + tz * u);
  const base = Math.min(at(0), at(GATE_LEN / 2), at(-GATE_LEN / 2)) - 2,
    H = top - base;
  // Elevation in the wall's plane: u along the wall, v up from the base.
  const shape = new THREE.Shape()
    .moveTo(-GATE_LEN / 2, 0)
    .lineTo(GATE_LEN / 2, 0)
    .lineTo(GATE_LEN / 2, H)
    .lineTo(-GATE_LEN / 2, H)
    .closePath();
  const open = ARCHES.reduce((a, [w]) => a + w, 0) + GATE_PIER * (ARCHES.length - 1);
  let u = -open / 2;
  for (const [w, h] of ARCHES) {
    const cu = u + w / 2,
      spring = at(cu) - base + h - w / 2;
    const hole = new THREE.Path()
      .moveTo(u, 0.3)
      .lineTo(u + w, 0.3)
      .lineTo(u + w, spring);
    hole.absarc(cu, spring, w / 2, 0, Math.PI, false);
    hole.closePath();
    shape.holes.push(hole);
    u += w + GATE_PIER;
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: GATE_DEPTH,
    bevelEnabled: false,
    curveSegments: 10,
  });
  geo.translate(0, 0, -GATE_DEPTH / 2);
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 8, uv.getY(i) / 8);
  const r: [number, number, number] = [0, Math.atan2(-tz, tx), 0];
  b.add(geo, "cityWall", -1, { p: [x, base, hz() + z], r, lift: 0 });
  geo.dispose();
  // The cornice runs the gate's length on each face, just under the band of wall above.
  for (const side of [-1, 1]) {
    const o = side * (GATE_DEPTH / 2 + 0.3);
    b.box([GATE_LEN + 1.2, 0.7, 0.6], [x + tz * o, top - 0.5, hz() + z - tx * o], "cityWall", -1, {
      r,
      lift: 0,
    });
  }
}

/** Cross-sections, as (offset from the centre line, height above ground) across each surface. Every one meets
 * its neighbour at road level and the outermost slopes down into the ground, so no edge shows a gap. */
type Strip = { mat: string; cross: [number, number][] };
const ROAD = 0.4;
/** A raised band from o0 to o1, with sloping kerbs. */
const band = (o0: number, o1: number, h: number): [number, number][] => [
  [o0, ROAD],
  [o0 + 0.2, h],
  [o1 - 0.2, h],
  [o1, ROAD],
];
function section(w: number): Strip[] {
  if (w < 18)
    return [
      {
        mat: "road",
        cross: [
          [-w / 2 - 0.8, -0.1],
          [-w / 2, ROAD],
          [w / 2, ROAD],
          [w / 2 + 0.8, -0.1],
        ],
      },
    ];
  // The other city roads of 1929–37: a carriageway between 4 m pavements (estimated).
  const c = w / 2 - 4;
  if (w < 40)
    return [
      {
        mat: "road",
        cross: [
          [-c, ROAD],
          [c, ROAD],
        ],
      },
      {
        mat: "paving",
        cross: [
          [-w / 2 - 0.8, -0.1],
          [-w / 2, 0.55],
          [-c - 0.2, 0.55],
          [-c, ROAD],
        ],
      },
      {
        mat: "paving",
        cross: [
          [c, ROAD],
          [c + 0.2, 0.55],
          [w / 2, 0.55],
          [w / 2 + 0.8, -0.1],
        ],
      },
    ];
  // The 1929 city avenue, 40 m: a 10 m carriageway, planted 4 m islands, 6 m side lanes and 5 m pavements.
  // The road surfaces stop at the islands' kerbs: drawn under them, the road's depth offset would hide them.
  return [
    {
      mat: "road",
      cross: [
        [-15, ROAD],
        [-9, ROAD],
      ],
    },
    {
      mat: "road",
      cross: [
        [-5, ROAD],
        [5, ROAD],
      ],
    },
    {
      mat: "road",
      cross: [
        [9, ROAD],
        [15, ROAD],
      ],
    },
    { mat: "lawn", cross: band(-9, -5, 0.65) },
    { mat: "lawn", cross: band(5, 9, 0.65) },
    {
      mat: "paving",
      cross: [
        [-20.8, -0.1],
        [-20, 0.55],
        [-15.2, 0.55],
        [-15, ROAD],
      ],
    },
    {
      mat: "paving",
      cross: [
        [15, ROAD],
        [15.2, 0.55],
        [20, 0.55],
        [20.8, -0.1],
      ],
    },
  ];
}

/** The city roads, draped on the ground. The 1929 中山大道, built for the state funeral, is laid on the timeline in
 * the year before it opened; the rest stand from the start. */
function roads(b: HeritageBuilder, f: Features) {
  for (const r of f.roads) {
    const pts = densify(r.pts, 8),
      tan = tangents(pts);
    const start = r.year < 1930 ? progressOfYear(r.year - 0.6) : -1;
    for (const { mat, cross } of section(r.w)) {
      const pos: number[] = [],
        uv: number[] = [],
        idx: number[] = [],
        n = cross.length;
      let along = 0;
      pts.forEach(([x, z], i) => {
        if (i) along += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
        const [tx, tz] = tan[i];
        for (const [o, dy] of cross) {
          const ex = x + tz * o,
            ez = z - tx * o;
          pos.push(ex, landY(ex, ez) + dy, hz() + ez);
          uv.push(o / 40, along / 40);
        }
        if (i) {
          const a = (i - 1) * n;
          for (let j = 0; j < n - 1; j++)
            idx.push(a + j, a + j + 1, a + j + n, a + j + 1, a + j + n + 1, a + j + n);
        }
      });
      addMesh(
        b,
        pos,
        uv,
        idx,
        0,
        mat,
        start,
        start < 0 ? undefined : progressOfYear(r.year) - start,
      );
    }
  }
}

export function city(b: HeritageBuilder) {
  const f = getRegion()?.features;
  if (!f) return;
  cityWall(b, f);
  roads(b, f);
}
