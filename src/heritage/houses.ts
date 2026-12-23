import * as THREE from "three";
import { HeritageBuilder } from "./builder";
import { getRegion, wet, type Features } from "./region";
import { groundY, LM, zOf } from "./site";
import { variation } from "./geom";

/* The city inside the Ming wall as it was in the 1930s, seen from Zijin Mountain or flown over: one-storey
 * houses with white walls under grey gable roofs, thickest in the old city to the south and thinning north to
 * fields and gardens. Each is two instances (walls, roof) of one shape; their density per 30 m cell comes from
 * tools/features.py. Massing only: no doors, courtyards or detail. */

const landY = (x: number, dz: number) => groundY(x, LM.hall.s - dz);
/** Houses per cell at full density. */
const PER_CELL = 4.2;
/** The old city's lanes run roughly with the compass; the scene's x axis is turned 3.1° from east. */
const GRID = 0.054;

/** A gable roof of unit size: ridge along x at height 1, eaves at z = ±0.5, base at y = 0. */
function gableRoof() {
  const p = [
    // two slopes
    [-0.5, 0, 0.5],
    [0.5, 0, 0.5],
    [0.5, 1, 0],
    [-0.5, 0, 0.5],
    [0.5, 1, 0],
    [-0.5, 1, 0],
    [0.5, 0, -0.5],
    [-0.5, 0, -0.5],
    [-0.5, 1, 0],
    [0.5, 0, -0.5],
    [-0.5, 1, 0],
    [0.5, 1, 0],
    // the gable ends
    [0.5, 0, 0.5],
    [0.5, 0, -0.5],
    [0.5, 1, 0],
    [-0.5, 0, -0.5],
    [-0.5, 0, 0.5],
    [-0.5, 1, 0],
  ].flat();
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((p.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

/** The nearest road's direction within reach, so houses face the street; null away from the roads. */
function streetAngle(f: Features, x: number, dz: number, reach: number) {
  let best = reach,
    a: number | null = null;
  for (const r of f.roads) {
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1],
        [bx, bz] = r.pts[i];
      if (Math.min(ax, bx) - reach > x || Math.max(ax, bx) + reach < x) continue;
      if (Math.min(az, bz) - reach > dz || Math.max(az, bz) + reach < dz) continue;
      const ex = bx - ax,
        ez = bz - az,
        t = Math.max(0, Math.min(1, ((x - ax) * ex + (dz - az) * ez) / (ex * ex + ez * ez || 1)));
      const d = Math.hypot(x - ax - ex * t, dz - az - ez * t) - r.w / 2;
      if (d < 3) return undefined; // on the road itself
      if (d < best) [best, a] = [d, Math.atan2(ez, ex)];
    }
  }
  return a;
}

export function houses(b: HeritageBuilder) {
  const f = getRegion()?.features;
  const k = f?.blocks;
  if (!f || !k) return;
  const cells = Uint8Array.from(atob(k.data), (c) => c.charCodeAt(0));
  const hz = zOf(LM.hall.s);
  const walls: THREE.Matrix4[] = [],
    roofs: THREE.Matrix4[] = [],
    wallTint: THREE.Color[] = [],
    roofTint: THREE.Color[] = [];
  const m = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0);
  let seed = 0;
  for (let j = 0; j < k.ny; j++)
    for (let i = 0; i < k.nx; i++) {
      const v = cells[j * k.nx + i];
      if (!v) continue;
      const want = (v / 255) * PER_CELL;
      for (let n = 0; n < Math.ceil(want); n++) {
        seed++;
        if (n + variation(seed * 1.3) > want) continue;
        const x = k.x0 + (i + variation(seed * 2.1)) * k.cell,
          dz = k.dz0 + (j + variation(seed * 3.7)) * k.cell;
        if (wet(x, dz)) continue;
        const g = landY(x, dz);
        // Not on the hills inside the wall (清涼山, 鼓樓崗, 北極閣): the slope stays under about 1 in 5.
        const sx = landY(x + 8, dz) - landY(x - 8, dz),
          sz = landY(x, dz + 8) - landY(x, dz - 8);
        if (Math.hypot(sx, sz) > 3.2) continue;
        const street = streetAngle(f, x, dz, 90);
        if (street === undefined) continue;
        const a =
          (street ?? GRID) +
          (variation(seed * 5.9) < 0.5 ? 0 : Math.PI / 2) * (street === null ? 1 : 0);
        const dense = v / 255;
        const w = 6 + variation(seed * 7.1) * 5,
          d = 8 + variation(seed * 8.3) * 6,
          two = dense > 0.6 && variation(seed * 9.7) > 0.8,
          h = (two ? 6.4 : 3.4) + variation(seed * 4.4) * 0.9,
          rh = 1.9 + variation(seed * 6.6) * 0.8;
        q.setFromAxisAngle(up, -a);
        // Walls reach a metre into the ground, so a slope never shows under them.
        m.compose(
          new THREE.Vector3(x, g - 1 + (h + 1) / 2, hz + dz),
          q,
          new THREE.Vector3(w, h + 1, d),
        );
        walls.push(m.clone());
        m.compose(new THREE.Vector3(x, g + h, hz + dz), q, new THREE.Vector3(w + 0.6, rh, d + 1));
        roofs.push(m.clone());
        const shade = 0.86 + variation(seed * 3.3) * 0.16;
        wallTint.push(new THREE.Color(shade, shade * 0.99, shade * 0.96));
        const r = 0.72 + variation(seed * 2.7) * 0.3;
        roofTint.push(new THREE.Color(r, r, r * 1.02));
      }
    }
  const box = new THREE.BoxGeometry(1, 1, 1);
  b.instances(box, "plaster", walls, wallTint);
  b.instances(gableRoof(), "greyTile", roofs, roofTint);
}
