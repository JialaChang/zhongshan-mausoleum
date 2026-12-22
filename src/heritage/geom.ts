import * as THREE from "three";
import type { Point } from "./builder";

export const TAU = Math.PI * 2;
export const variation = (n: number) => {
  const v = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return v - Math.floor(v);
};
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

export function surfaceGrid(
  nx: number,
  ny: number,
  point: (u: number, v: number) => Point,
  uvMap?: (u: number, v: number) => [number, number],
) {
  const p: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const u = i / nx,
        v = j / ny;
      p.push(...point(u, v));
      uv.push(...(uvMap ? uvMap(u, v) : [u, v]));
    }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i,
        b = a + 1,
        c = a + nx + 1,
        d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Rotate a local (x, y, z) point about the vertical axis. Local +z is the face's outward direction. */
export const facePoint = (x: number, y: number, z: number, angle: number): Point => [
  x * Math.cos(angle) + z * Math.sin(angle),
  y,
  z * Math.cos(angle) - x * Math.sin(angle),
];

/** A local frame: u runs along a facade, v points out of it, y is height above cy. */
export type Frame = (u: number, y: number, v: number) => Point;
export const frame =
  (cx: number, cz: number, a: number, cy = 0): Frame =>
  (u, y, v) => {
    const p = facePoint(u, y, v, a);
    return [p[0] + cx, p[1] + cy, p[2] + cz];
  };

/** Reverse triangle winding (so the surface faces the other way). */
export function flip(g: THREE.BufferGeometry) {
  if (g.index) {
    const idx = g.index;
    for (let n = 0; n < idx.count; n += 3) {
      const t = idx.getX(n + 1);
      idx.setX(n + 1, idx.getX(n + 2));
      idx.setX(n + 2, t);
    }
  } else {
    const pos = g.getAttribute("position"),
      uv = g.getAttribute("uv");
    for (let n = 0; n < pos.count; n += 3) {
      for (const attr of [pos, uv]) {
        if (!attr) continue;
        const s = attr.itemSize,
          a = attr.array as Float32Array,
          i1 = (n + 1) * s,
          i2 = (n + 2) * s;
        for (let k = 0; k < s; k++) {
          const t = a[i1 + k];
          a[i1 + k] = a[i2 + k];
          a[i2 + k] = t;
        }
      }
    }
  }
  g.computeVertexNormals();
  return g;
}

/** Sharp-edged box whose UVs follow world size, so grain does not stretch on large slabs. */
export function worldBox(w: number, h: number, d: number, tile = 3) {
  const g = new THREE.BoxGeometry(w, h, d);
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  const uv = g.getAttribute("uv");
  dims.forEach(([a, b], f) => {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * a) / tile, (uv.getY(k) * b) / tile);
    }
  });
  return g;
}

/** Annular sector of a round wall, extruded upward from y=0 to y=h. psi=0 points to +z. */
export function sector(r0: number, r1: number, psi0: number, psi1: number, h: number, seg = 5) {
  const s = new THREE.Shape();
  for (let i = 0; i <= seg; i++) {
    const p = psi0 + ((psi1 - psi0) * i) / seg;
    const x = r1 * Math.sin(p),
      y = -r1 * Math.cos(p);
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  for (let i = seg; i >= 0; i--) {
    const p = psi0 + ((psi1 - psi0) * i) / seg;
    s.lineTo(r0 * Math.sin(p), -r0 * Math.cos(p));
  }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Extrude a 2D outline drawn in the (u, y) facade plane to a slab of the given depth, centred on v=0. */
export function slab2D(shape: THREE.Shape, depth: number, curveSegments = 16) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
  g.translate(0, 0, -depth / 2);
  return g;
}
