import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HeritageBuilder } from "./builder";
import { variation } from "./geom";
import { END } from "./timeline";

/* Trees as instanced templates. Each kind has a few variants, built once in units of the tree's height: a crown
 * of lumpy foliage clumps whose normals lean out from the crown's centre, so light falls softly across it
 * instead of picking out facets, and darker underneath; and a trunk. A Grove collects the trees one planting
 * makes and hands them to the builder as one instanced mesh per variant and part. */

/** 檜柏 (the tomb road's 1929 rows), 圓柏 / 龍柏 (dark cones by the steps), pine (馬尾松 / 黑松, the 1927–36
 * replanting of the mountain), broadleaf (楓香 and others), a clipped shrub, and a distant stand of trees, one
 * crown for several, for the hills. */
export type TreeKind =
  "juniper" | "cypress" | "cedar" | "pine" | "broad" | "shrub" | "far" | "sapling";
const VARIANTS = 3;

type Clump = { c: [number, number, number]; r: [number, number, number] };
type Template = {
  crown: THREE.BufferGeometry;
  /** Near trees: cut-out foliage cards round a dark solid core (`crown` is then the cards). */
  core: THREE.BufferGeometry | null;
  cards: boolean;
  trunk: THREE.BufferGeometry | null;
};

/** The crown's outline: its half-width at height y (0 at the ground, 1 at the top), and where it starts. */
const ENVELOPE: Record<
  TreeKind,
  { y0: number; y1: number; w: (t: number) => number; n: number; size: number }
> = {
  // t runs 0 at the crown's foot to 1 at its top.
  juniper: { y0: 0.1, y1: 1, w: (t) => 0.2 * Math.pow(1 - t, 0.8) + 0.03, n: 9, size: 0.11 },
  cypress: { y0: 0.04, y1: 1, w: (t) => 0.3 * Math.pow(1 - t, 0.9) + 0.02, n: 10, size: 0.12 },
  // 雪松: a broad cone in drooping tiers.
  cedar: {
    y0: 0.06,
    y1: 1,
    w: (t) => (0.42 * (1 - t) + 0.03) * (0.72 + 0.28 * Math.abs(Math.sin(t * Math.PI * 3.5))),
    n: 12,
    size: 0.11,
  },
  pine: {
    y0: 0.55,
    y1: 1,
    w: (t) => 0.3 * Math.sin(Math.PI * (0.25 + 0.75 * t)) + 0.04,
    n: 14,
    size: 0.085,
  },
  broad: {
    y0: 0.3,
    y1: 1,
    w: (t) => 0.36 * Math.sqrt(Math.sin(Math.PI * Math.min(1, 0.12 + t))),
    n: 18,
    size: 0.11,
  },
  shrub: { y0: 0, y1: 1, w: (t) => 0.55 * Math.sqrt(Math.max(0.05, 1 - t * t)), n: 8, size: 0.32 },
  // A young pine of the 1928–31 plantation: a fuzzy cone, two or three tufts, no stem to speak of.
  sapling: { y0: 0.05, y1: 1, w: (t) => 0.36 * (1 - t) + 0.06, n: 1, size: 0.3 },
  far: {
    y0: 0.05,
    y1: 1,
    w: (t) => 0.5 * Math.sqrt(Math.max(0.08, Math.sin(Math.PI * Math.min(1, 0.15 + t)))),
    n: 8,
    size: 0.24,
  },
};

/** Clumps and trunk for one variant, in units of height: small clumps spread over the outline (a golden-angle
 * spiral, jittered) round a core that fills it, so the crown reads dense and knobbly, not as a few balls. */
function shape(kind: TreeKind, v: number, low: boolean, cards = false) {
  const rnd = (i: number) => variation(v * 97.1 + i * 13.7);
  const e = ENVELOPE[kind],
    n = cards
      ? kind === "sapling"
        ? 3
        : e.n * (kind === "far" ? 2 : low ? 2 : 3)
      : low && kind !== "far"
        ? Math.ceil(e.n / 2)
        : e.n;
  const clumps: Clump[] = [];
  const at = (t: number) => e.y0 + (e.y1 - e.y0) * t;
  // Core: fills the outline so no light passes between the clumps.
  for (const t of kind === "sapling" ? [] : kind === "far" ? [0.45] : [0.3, 0.62]) {
    const w = e.w(t) * 0.82;
    clumps.push({ c: [0, at(t), 0], r: [w, (e.y1 - e.y0) * 0.3, w] });
  }
  for (let i = 0; i < n; i++) {
    const t = Math.min(0.97, (i + 0.5) / n + (rnd(i) - 0.5) * 0.08),
      a = i * 2.39996 + rnd(i + 50) * 0.6,
      w = e.w(t),
      k =
        (cards ? (low ? 1 : 0.85) : low && kind !== "far" ? 1.35 : 1) *
        e.size *
        (0.8 + rnd(i + 100) * 0.45);
    clumps.push({
      c: [Math.cos(a) * w * 0.88, at(t), Math.sin(a) * w * 0.88],
      r: [k, k * (kind === "pine" ? 0.55 : 0.85), k],
    });
  }
  const trunk =
    kind === "pine"
      ? { top: 0.7, r: 0.02 }
      : kind === "broad"
        ? { top: 0.4, r: 0.024 }
        : kind === "juniper" || kind === "cypress" || kind === "cedar"
          ? { top: 0.12, r: 0.03 }
          : null;
  return { clumps, trunk, cores: kind === "sapling" ? 0 : kind === "far" ? 1 : 2 };
}

/** A lumpy clump: an icosphere pushed in and out by a hash of each vertex's direction, so copies of a shared
 * corner move together and no cracks open. */
function clump(detail: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const h = variation(
      Math.round(x * 50) * 3.1 + Math.round(y * 50) * 7.7 + Math.round(z * 50) * 11.3 + seed,
    );
    const k = 0.86 + h * 0.28;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
}

/** Two-sided quads, three crossed per clump, lit with the crown's outward normal: the foliage of a near tree. */
function foliageCards(clumps: Clump[], v: number, lo: number, hi: number) {
  const centre = new THREE.Vector3(0, (lo + hi) / 2, 0),
    half = Math.max((hi - lo) / 2, 0.05);
  const pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    col: number[] = [];
  const q = new THREE.Quaternion(),
    e = new THREE.Euler(),
    p = new THREE.Vector3(),
    out = new THREE.Vector3();
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  clumps.forEach((k, i) => {
    const tone = 0.85 + variation(v * 7 + i * 3.3) * 0.3;
    for (let c = 0; c < 3; c++) {
      const r = (j: number) => variation(v * 53 + i * 7.1 + c * 2.3 + j);
      q.setFromEuler(e.set((r(1) - 0.5) * 2.4, r(2) * Math.PI * 2, (r(3) - 0.5) * 1.2));
      const sx = k.r[0] * 1.5,
        sy = k.r[1] * 1.5;
      const quad = corners.map(([a, b]) => {
        p.set(a * sx, b * sy, 0).applyQuaternion(q);
        p.x += k.c[0];
        p.y += k.c[1];
        p.z += k.c[2];
        out.copy(p).sub(centre);
        out.y *= 0.8 / half;
        out.normalize();
        // Darker inside the crown and underneath: depth without a light-transport model.
        const depth = Math.min(1, p.distanceTo(centre) / (half * 0.9)),
          up = THREE.MathUtils.clamp((p.y - lo) / (hi - lo), 0, 1);
        const shade = tone * (0.35 + 0.5 * depth) * (0.65 + 0.45 * up);
        return { p: p.toArray(), n: out.toArray(), uv: [(a + 1) / 2, (b + 1) / 2], c: shade };
      });
      for (const order of [
        [0, 1, 2, 0, 2, 3],
        [0, 2, 1, 0, 3, 2],
      ])
        for (const j of order) {
          pos.push(...quad[j].p);
          nor.push(...quad[j].n);
          uv.push(...quad[j].uv);
          col.push(quad[j].c, quad[j].c * 1.02, quad[j].c * 0.95);
        }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function template(kind: TreeKind, v: number, low: boolean): Template {
  const cards = kind !== "shrub";
  const { clumps: all, trunk, cores } = shape(kind, v, low, cards);
  // With cards, only the core is solid (and shrunk, so it shows through the gaps as shade, not as a ball).
  const clumps = cards
    ? all
        .slice(0, cores)
        .map((k) => ({ c: k.c, r: k.r.map((x) => x * (kind === "far" ? 0.9 : 0.8)) as Clump["r"] }))
    : all;
  const detail = cards || low ? 0 : 1;
  let lo = Infinity,
    hi = -Infinity;
  for (const k of clumps) {
    lo = Math.min(lo, k.c[1] - k.r[1]);
    hi = Math.max(hi, k.c[1] + k.r[1]);
  }
  const centre = new THREE.Vector3(0, (lo + hi) / 2, 0),
    half = Math.max((hi - lo) / 2, 0.05);
  const parts = clumps.map((k, i) => {
    const g = clump(detail, v * 31 + i * 5);
    g.scale(...k.r);
    g.translate(...k.c);
    const pos = g.getAttribute("position"),
      nor = g.getAttribute("normal"),
      col = new Float32Array(pos.count * 3);
    const n = new THREE.Vector3(),
      out = new THREE.Vector3();
    const tone = 0.92 + variation(v * 7 + i * 3.3) * 0.16;
    for (let j = 0; j < pos.count; j++) {
      out.set(pos.getX(j), pos.getY(j), pos.getZ(j)).sub(centre);
      out.y *= 0.8 / half;
      out.normalize();
      // The clump's own round normal (not its flat faces) mixed into the crown's: soft bumps, no facets.
      n.set(pos.getX(j) - k.c[0], pos.getY(j) - k.c[1], pos.getZ(j) - k.c[2]);
      n.set(n.x / k.r[0], n.y / k.r[1], n.z / k.r[2]).normalize();
      n.multiplyScalar(0.45).addScaledVector(out, 0.55).normalize();
      nor.setXYZ(j, n.x, n.y, n.z);
      const up = THREE.MathUtils.clamp((pos.getY(j) - lo) / (hi - lo), 0, 1);
      const c = (cards ? 0.4 : 1) * tone * (0.5 + 0.55 * up) * (0.8 + 0.2 * Math.max(0, n.y));
      col.set([c, c * 1.02, c * 0.96], j * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.deleteAttribute("uv");
    return g;
  });
  const solid = parts.length ? mergeGeometries(parts)! : null;
  parts.forEach((g) => g.dispose());
  let stem: THREE.BufferGeometry | null = null;
  if (trunk) {
    stem = new THREE.CylinderGeometry(trunk.r * 0.6, trunk.r, trunk.top, 6, 1, true);
    stem.translate(0, trunk.top / 2, 0);
    stem.deleteAttribute("uv");
    const c = new Float32Array(stem.getAttribute("position").count * 3).fill(1);
    stem.setAttribute("color", new THREE.BufferAttribute(c, 3));
  }
  if (!cards) return { crown: solid!, core: null, cards, trunk: stem };
  let flo = Infinity,
    fhi = -Infinity;
  for (const k of all) {
    flo = Math.min(flo, k.c[1] - k.r[1]);
    fhi = Math.max(fhi, k.c[1] + k.r[1]);
  }
  return { crown: foliageCards(all.slice(cores), v, flo, fhi), core: solid, cards, trunk: stem };
}

type Planted = { m: THREE.Matrix4; c: THREE.Color; st: number; du: number; lift: number };
type PlantOptions = {
  /** Crown width relative to the template. */
  width?: number;
  start?: number;
  duration?: number;
  shade?: number;
  tint?: [number, number, number];
  lean?: number;
  /** Planted young at `start` and growing to `h` by 1937 (the timeline's end), instead of rising into place;
   * a number is the fraction of `h` it has when planted (default 0.1). */
  grow?: boolean | number;
  /** Coarser clumps, for trees seen only from a distance. */
  low?: boolean;
};

export class Grove {
  private planted = new Map<string, Planted[]>();
  constructor(private readonly cast = true) {}
  /** A tree of `kind`, `h` tall, standing at (x, y, z); `seed` picks the variant, turn and colour. */
  add(
    kind: TreeKind,
    x: number,
    y: number,
    z: number,
    h: number,
    seed: number,
    o: PlantOptions = {},
  ) {
    const v = Math.floor(variation(seed * 1.37) * VARIANTS),
      key = `${kind}:${v}:${o.low ? 1 : 0}`;
    const w = (o.width ?? 1) * h,
      lean = o.lean ?? (kind === "pine" ? (variation(seed * 2.9) - 0.5) * 0.12 : 0);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(lean, variation(seed * 5.1) * Math.PI * 2, 0, "YXZ"),
      ),
      new THREE.Vector3(w, h, w),
    );
    const k = (o.shade ?? 1) * (0.88 + variation(seed * 8.3) * 0.24),
      t = o.tint ?? [1, 1, 1];
    const c = new THREE.Color(t[0] * k, t[1] * k, t[2] * k);
    if (!this.planted.has(key)) this.planted.set(key, []);
    this.planted.get(key)!.push({
      m,
      c,
      st: o.start ?? -1,
      // A growing tree grows from its planting to the end of the timeline, where it has height `h`.
      du: o.grow ? END - (o.start ?? 0) : (o.duration ?? 0.012),
      lift: (o.start ?? -1) < 0 ? 0 : o.grow ? -(o.grow === true ? 0.1 : o.grow) : 0.4,
    });
  }
  get count() {
    let n = 0;
    this.planted.forEach((p) => (n += p.length));
    return n;
  }
  finish(b: HeritageBuilder) {
    for (const [key, list] of this.planted) {
      const [kind, v, low] = key.split(":");
      const t = template(kind as TreeKind, Number(v), low === "1");
      const schedule = list.flatMap((p) => [p.st, p.du, p.lift]);
      const matrices = list.map((p) => p.m);
      const leafy = kind === "broad" ? "leaves" : "needles";
      if (t.core)
        b.instances(
          t.core,
          "hedge",
          matrices,
          list.map((p) => p.c),
          { schedule, cast: false },
        );
      b.instances(
        t.crown,
        t.cards ? leafy : kind === "juniper" ? "hedge" : "forest",
        matrices,
        list.map((p) => p.c),
        {
          schedule,
          cast: this.cast,
        },
      );
      if (t.trunk)
        b.instances(
          t.trunk,
          "wood",
          matrices,
          list.map(() => new THREE.Color(1, 1, 1)),
          {
            schedule,
            cast: this.cast,
          },
        );
    }
    this.planted.clear();
  }
}
