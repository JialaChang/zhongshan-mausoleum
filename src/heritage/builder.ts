import * as THREE from "three";
import { SOFT, type CollisionSink } from "../collision";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Point = [number, number, number];
export type Transform = {
  p?: Point;
  r?: Point;
  s?: Point;
  shade?: number;
  tint?: Point;
  duration?: number;
  lift?: number;
  /** Multiply the geometry's own vertex colours instead of replacing them. */
  keepColor?: boolean;
};

// Surfaces whose UVs are laid out in world units or carry painted images keep their UVs.
const NO_JITTER = new Set([
  "lawn",
  "forest",
  "paving",
  "asphalt",
  "hedge",
  "land",
  "water",
  "road",
]);
const NO_CAST = new Set([
  "lawn",
  "forest",
  "paving",
  "asphalt",
  "land",
  "water",
  "road",
  "cityWall",
]);

/** Batch by material, with construction timing baked into each vertex.
 * Each real block/beam/tile moves on the GPU; shadows use the same motion.
 * Construction changes no opacity, so walls remain solid and occlude framing.
 */
export class HeritageBuilder {
  private batches = new Map<string, THREE.BufferGeometry[]>();
  private cache = new Map<string, THREE.BufferGeometry>();
  private transform = new THREE.Object3D();
  readonly meshes: THREE.Mesh[] = [];
  private depths: THREE.MeshDepthMaterial[] = [];
  pieces = 0;
  private rescale: { origin: number; k: number } | null = null;
  /** While set, solid pieces are also copied here (world positions, and per triangle the progress at which it
   * is finished), for the walker's collision. */
  collect: CollisionSink | null = null;
  private instanced: {
    geo: THREE.BufferGeometry;
    material: string;
    matrices: THREE.Matrix4[];
    colors: THREE.Color[];
    cast: boolean;
  }[] = [];
  constructor(
    readonly materials: Record<string, THREE.MeshStandardMaterial>,
    readonly progress: { value: number } = { value: 0 },
  ) {}

  /** Run `build` with every start offset from `origin` and every duration scaled by `k`, so a building's internal schedule can be shortened as a whole. */
  scaled(origin: number, k: number, build: (b: this) => void) {
    this.rescale = { origin, k };
    build(this);
    this.rescale = null;
  }

  add(geometry: THREE.BufferGeometry, material: string, start: number, options: Transform = {}) {
    if (!this.materials[material]) throw new Error("unknown material " + material);
    this.transform.position.set(...(options.p ?? [0, 0, 0]));
    this.transform.rotation.set(...(options.r ?? [0, 0, 0]));
    this.transform.scale.set(...(options.s ?? [1, 1, 1]));
    this.transform.updateMatrix();
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.applyMatrix4(this.transform.matrix);
    const n = g.getAttribute("position").count;
    const schedule = new Float32Array(n * 3),
      color = new Float32Array(n * 3);
    const shade = options.shade ?? 1,
      tint = options.tint ?? [1, 1, 1];
    const own = options.keepColor ? g.getAttribute("color") : null;
    const uv = g.getAttribute("uv");
    if (uv && !NO_JITTER.has(material) && !material.startsWith("tex:")) {
      const offset = (Math.sin(this.pieces * 127.1) * 43758.5453) % 1;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) + offset, uv.getY(i) + offset * 0.731);
    }
    const normal = g.getAttribute("normal");
    const r = this.rescale;
    const st = r ? r.origin + (start - r.origin) * r.k : start,
      du = (options.duration ?? 0.013) * (r ? r.k : 1),
      li = options.lift ?? 0.45;
    for (let i = 0; i < n; i++) {
      schedule[i * 3] = st;
      schedule[i * 3 + 1] = du;
      schedule[i * 3 + 2] = li;
      const underside = normal
        ? THREE.MathUtils.lerp(0.76, 1, THREE.MathUtils.smoothstep(normal.getY(i), -0.8, 0.2))
        : 1;
      const k = shade * underside;
      color[i * 3] = tint[0] * k * (own ? own.getX(i) : 1);
      color[i * 3 + 1] = tint[1] * k * (own ? own.getY(i) : 1);
      color[i * 3 + 2] = tint[2] * k * (own ? own.getZ(i) : 1);
    }
    g.setAttribute("aBuild", new THREE.BufferAttribute(schedule, 3));
    if (this.collect && !SOFT.has(material)) {
      const pos = g.getAttribute("position");
      for (let i = 0; i < n; i++) this.collect.pos.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      for (let i = 0; i < n / 3; i++) this.collect.ready.push(st + du);
    }
    g.setAttribute("color", new THREE.BufferAttribute(color, 3));
    if (!g.getAttribute("uv"))
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    for (const name of Object.keys(g.attributes))
      if (!["position", "normal", "uv", "aBuild", "color"].includes(name)) g.deleteAttribute(name);
    if (!this.batches.has(material)) this.batches.set(material, []);
    this.batches.get(material)!.push(g);
    this.pieces++;
  }
  /** Many copies of one geometry drawn as one InstancedMesh: the city's houses, too many to merge, and the trees.
   * Without a `schedule` they stand from the start; with one (start, duration, lift per copy) each rises at its
   * own time. The geometry's own vertex colours, if any, are kept and tinted per copy. It is taken over. */
  instances(
    geo: THREE.BufferGeometry,
    material: string,
    matrices: THREE.Matrix4[],
    colors: THREE.Color[],
    o: { schedule?: number[]; cast?: boolean } = {},
  ) {
    if (!this.materials[material]) throw new Error("unknown material " + material);
    const n = geo.getAttribute("position").count;
    if (o.schedule) {
      geo.setAttribute(
        "aBuild",
        new THREE.InstancedBufferAttribute(new Float32Array(o.schedule), 3),
      );
    } else {
      const schedule = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) [schedule[i * 3], schedule[i * 3 + 1]] = [-1, 0.013];
      geo.setAttribute("aBuild", new THREE.BufferAttribute(schedule, 3));
    }
    if (!geo.getAttribute("color"))
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    this.instanced.push({ geo, material, matrices, colors, cast: !!o.cast });
  }
  geo(key: string, fn: () => THREE.BufferGeometry) {
    if (!this.cache.has(key)) this.cache.set(key, fn());
    return this.cache.get(key)!;
  }
  box(size: Point, p: Point, material: string, start: number, options: Transform = {}) {
    const key = `box:${size.join(",")}`;
    const geometry = this.geo(key, () => {
      if (Math.min(...size) < 0.18) return new THREE.BoxGeometry(...size);
      const [w, h, d] = size,
        r = Math.min(...size) * 0.055;
      const outline = new THREE.Shape();
      outline.moveTo(-w / 2 + r, -h / 2 + r);
      outline.lineTo(w / 2 - r, -h / 2 + r);
      outline.lineTo(w / 2 - r, h / 2 - r);
      outline.lineTo(-w / 2 + r, h / 2 - r);
      outline.closePath();
      const g = new THREE.ExtrudeGeometry(outline, {
        depth: d - 2 * r,
        bevelEnabled: true,
        bevelThickness: r,
        bevelSize: r,
        bevelSegments: 1,
        steps: 1,
      });
      g.translate(0, 0, -d / 2 + r);
      return g;
    });
    this.add(geometry, material, start, { ...options, p });
  }
  sphere(p: Point, s: Point, material: string, start: number, options: Transform = {}) {
    const detail = Math.max(...s) > 0.3;
    this.add(
      this.geo(
        `sphere:${detail}`,
        () => new THREE.SphereGeometry(1, detail ? 16 : 10, detail ? 12 : 7),
      ),
      material,
      start,
      { ...options, p, s },
    );
  }
  /** Low-poly faceted blob for foliage. */
  blob(p: Point, s: Point, material: string, start: number, options: Transform = {}, detail = 0) {
    this.add(
      this.geo(`ico:${detail}`, () => new THREE.IcosahedronGeometry(1, detail)),
      material,
      start,
      { ...options, p, s },
    );
  }
  cylinder(
    top: number,
    bottom: number,
    height: number,
    p: Point,
    material: string,
    start: number,
    options: Transform = {},
    seg = 12,
  ) {
    this.add(
      this.geo(
        `cyl:${top}/${bottom}/${height}/${seg}`,
        () => new THREE.CylinderGeometry(top, bottom, height, seg),
      ),
      material,
      start,
      { ...options, p },
    );
  }
  plane(w: number, h: number, p: Point, material: string, start: number, options: Transform = {}) {
    this.add(
      this.geo(`plane:${w}/${h}`, () => new THREE.PlaneGeometry(w, h)),
      material,
      start,
      { ...options, p },
    );
  }
  tube(
    points: Point[],
    radius: number,
    material: string,
    start: number,
    options: Transform = {},
    segments = 18,
    radial = 5,
  ) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const geometry = new THREE.TubeGeometry(curve, segments, radius, radial, false);
    this.add(geometry, material, start, options);
    geometry.dispose();
  }
  finish(scene: THREE.Scene) {
    const inject = (m: THREE.Material) => {
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uBuildProgress = this.progress;
        shader.vertexShader =
          "attribute vec3 aBuild; uniform float uBuildProgress; varying float vConstruction;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
          float buildT=clamp((uBuildProgress-aBuild.x)/max(.0001,aBuild.y),0.0,1.0);
          vConstruction=buildT;
          float settle=sin(buildT*6.2831853)*pow(1.0-buildT,2.0)*0.035;
          // A negative lift means growth: a planted tree scales up from its foot, from -lift of its size, slowly at first.
          if(aBuild.z<0.0) transformed*=mix(-aBuild.z,1.0,pow(buildT,1.6));
          else transformed.y+=aBuild.z*(pow(1.0-buildT,3.0)-settle);`,
          );
        shader.fragmentShader =
          "varying float vConstruction;\n" +
          shader.fragmentShader.replace(
            "void main() {",
            "void main() { if(vConstruction<=0.0) discard;",
          );
      };
      m.customProgramCacheKey = () => "heritage-solid-assembly-v4";
    };
    for (const [name, geometries] of this.batches) {
      const combined = mergeGeometries(geometries, false)!;
      combined.computeBoundingSphere();
      geometries.forEach((g) => g.dispose());
      const material = this.materials[name];
      inject(material);
      const mesh = new THREE.Mesh(combined, material);
      mesh.name = `heritage-${name}`;
      mesh.receiveShadow = true;
      mesh.castShadow = !NO_CAST.has(name) && !name.startsWith("tex:");
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      inject(depth);
      mesh.customDepthMaterial = depth;
      this.depths.push(depth);
      this.meshes.push(mesh);
      scene.add(mesh);
    }
    for (const { geo, material, matrices, colors, cast } of this.instanced) {
      if (!matrices.length) continue;
      const m = this.materials[material];
      inject(m);
      const mesh = new THREE.InstancedMesh(geo, m, matrices.length);
      matrices.forEach((x, i) => {
        mesh.setMatrixAt(i, x);
        mesh.setColorAt(i, colors[i]);
      });
      mesh.computeBoundingSphere();
      mesh.name = `heritage-instanced-${material}`;
      mesh.receiveShadow = true;
      if (cast) {
        mesh.castShadow = true;
        // Cut-out foliage casts the shadow of its leaves, not of its cards.
        const depth = new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
          map: m.alphaTest > 0 ? m.map : null,
          alphaTest: m.alphaTest,
        });
        inject(depth);
        mesh.customDepthMaterial = depth;
        this.depths.push(depth);
      }
      this.meshes.push(mesh);
      scene.add(mesh);
    }
    this.instanced = [];
    this.cache.forEach((g) => g.dispose());
    this.cache.clear();
    this.batches.clear();
  }
  dispose() {
    this.meshes.forEach((m) => {
      m.geometry.dispose();
      m.removeFromParent();
    });
    this.depths.forEach((m) => m.dispose());
  }
}
