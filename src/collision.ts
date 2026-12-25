import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";

/* What the walker stands on and bumps into: the mausoleum's own solid geometry, collected by HeritageBuilder
 * (`collect`) while the site is built, in one BVH that is never drawn. Every triangle keeps the build progress
 * at which it is finished, so parts not yet built neither carry nor stop the walker. */

/** Materials that neither carry nor stop the walker: foliage and water. */
export const SOFT = new Set(["forest", "hedge", "water"]);

export type CollisionSink = { pos: number[]; ready: number[] };

/** Only the walls stop the walker: rises up to this are stepped onto, and the capsule starts above them. */
const KNEE = 0.45,
  HEAD = 1.7;

export class Collision {
  private readonly bvh: MeshBVH;
  private readonly ready: Float32Array;
  private readonly index: THREE.BufferAttribute;
  private readonly ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  private readonly segment = new THREE.Line3();
  private readonly box = new THREE.Box3();
  private readonly onTri = new THREE.Vector3();
  private readonly onSeg = new THREE.Vector3();
  private readonly push = new THREE.Vector3();
  readonly triangles: number;

  constructor(sink: CollisionSink) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(sink.pos, 3));
    this.ready = Float32Array.from(sink.ready);
    this.triangles = this.ready.length;
    this.bvh = new MeshBVH(geo);
    this.index = geo.index!;
  }
  /** The original triangle of a BVH triangle (the BVH reorders the index, not the vertices). */
  private built(tri: number, now: number) {
    return this.ready[Math.floor(this.index.getX(tri * 3) / 3)] <= now;
  }
  /** Height of the highest finished, upward-facing surface below `from` at (x, z), or null. */
  ground(x: number, z: number, from: number, now: number) {
    this.ray.origin.set(x, from, z);
    let best: number | null = null;
    for (const hit of this.bvh.raycast(
      this.ray,
      THREE.DoubleSide,
      0,
      from > 1e3 ? Infinity : 100,
    )) {
      if (!hit.face || Math.abs(hit.face.normal.y) < 0.5) continue;
      if (!this.built(hit.faceIndex!, now)) continue;
      if (best === null || hit.point.y > best) best = hit.point.y;
    }
    return best;
  }
  /** Moves the feet at `p` out of finished walls, as a capsule of radius r from knee to head height. */
  collide(p: THREE.Vector3, r: number, now: number) {
    for (let pass = 0; pass < 2; pass++) {
      this.segment.start.set(p.x, p.y + KNEE + r, p.z);
      this.segment.end.set(p.x, p.y + HEAD - r, p.z);
      this.box.makeEmpty().expandByPoint(this.segment.start).expandByPoint(this.segment.end);
      this.box.expandByScalar(r);
      let moved = false;
      this.bvh.shapecast({
        intersectsBounds: (b) => b.intersectsBox(this.box),
        intersectsTriangle: (tri, i) => {
          if (!this.built(i, now)) return false;
          const d = tri.closestPointToSegment(this.segment, this.onTri, this.onSeg);
          if (d >= r) return false;
          this.push.subVectors(this.onSeg, this.onTri);
          this.push.y = 0;
          const l = this.push.length();
          if (l < 1e-5) return false; // a floor or ceiling: no sideways push
          this.push.multiplyScalar((r - d) / l);
          this.segment.start.add(this.push);
          this.segment.end.add(this.push);
          moved = true;
          return false;
        },
      });
      p.x = this.segment.start.x;
      p.z = this.segment.start.z;
      if (!moved) break;
    }
  }
}
