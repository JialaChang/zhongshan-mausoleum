import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createHeritageMaterials } from "./heritage/materials";
import { createTextMaterials } from "./heritage/text";
import { HeritageBuilder } from "./heritage/builder";
import { loadStatues, placeStatues } from "./heritage/statues";
import { axisY, groundY, seg } from "./heritage/site";
import { getRegion, loadRegion } from "./heritage/region";
import type { DetailView } from "./places";
import { BUILD_STEPS, LM, zOf } from "./heritage/architecture";
import { SHOT_KEYS, shotAt, toBuild, type ShotKey } from "./heritage/timeline";

export type { DetailView };
type Props = {
  progress: number;
  view?: DetailView;
  /** While true the camera follows the construction; the first user drag or scroll hands control back. */
  follow?: boolean;
  onReady?: () => void;
  onUserCamera?: () => void;
  /** Real loading fraction, 0..1: textures, geometry build and statue files. */
  onLoadProgress?: (fraction: number) => void;
};
type Preset = {
  position: THREE.Vector3;
  target: THREE.Vector3;
  inside?: boolean;
  minD?: number;
  maxD?: number;
};
const eye = (position: THREE.Vector3, target: THREE.Vector3): Preset => ({
  position,
  target,
  inside: true,
});
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Far enough to take in Zijin Mountain and the city wall from above. */
const MAX_ORBIT = 2400;
function presets(): Record<DetailView, Preset> {
  const hz = zOf(LM.hall.s),
    hy = LM.hall.y,
    tz = zOf(LM.tomb.s);
  const ov = V(0, 20, zOf(238));
  const stairs = seg("f0").s0 - 1;
  return {
    overview: { target: ov, position: ov.clone().add(V(-170, 265, 330)) },
    // The south slope of Zijin Mountain from over the plain: 明孝陵 to the west, 靈谷寺 to the east.
    park: { target: V(-150, 20, hz + 640), position: V(-300, 1050, hz + 2950), maxD: 3400 },
    // From the hall terrace south-west over 明孝陵 and the wall to the city, 5–9 km off.
    cityview: {
      target: V(-390, 77, hz + 128),
      position: V(0, 82, hz + 36),
      minD: 100,
      maxD: 900,
    },
    boai: {
      target: V(0, LM.boai.y + 6, zOf(LM.boai.s)),
      position: V(-13, LM.boai.y + 3.5, zOf(LM.boai.s) + 27),
    },
    gate: {
      target: V(0, LM.gate.y + 9, zOf(LM.gate.s)),
      position: V(-46, LM.gate.y + 16, zOf(LM.gate.s) + 50),
    },
    stele: {
      position: V(0, LM.pavilion.y + 1.95, zOf(LM.pavilion.s) + 18.0),
      target: V(0, LM.pavilion.y + 5.0, zOf(LM.pavilion.s) + 0.5),
      minD: 4,
      maxD: 38,
    },
    stairs: {
      position: V(0, axisY(stairs) + 1.75, zOf(stairs)),
      target: V(0, hy + 12, hz),
      minD: 10,
    },
    hall: { target: V(0, hy + 11, hz + 11), position: V(0, hy + 4, hz + 58), minD: 4 },
    hallInside: eye(V(0, hy + 2.8, hz + 8.6), V(0, hy + 3.55, hz - 5.2)),
    tomb: eye(V(3.2, hy + 3.4, tz - 0.6), V(0, hy - 0.8, tz - 0.3)),
    // Filled in by regionPresets() once the region has loaded; the menu is disabled until then.
    ...Object.fromEntries(
      (
        [
          "yinyuetai",
          "guanghuating",
          "meilinggong",
          "shendao",
          "sifangcheng",
          "minglou",
          "linggu",
          "zhongshanmen",
          "yijiangmen",
        ] as const
      ).map((k) => [k, { target: ov, position: ov.clone().add(V(-170, 265, 330)) }]),
    ),
  } as Record<DetailView, Preset>;
}

/** Views of the sites round Zijin Mountain and of the two gates, framed from the baked features once the region
 * has loaded. Each looks at its subject from the south-east, raised. */
function regionPresets(): Partial<Record<DetailView, Preset>> {
  const f = getRegion()?.features;
  if (!f?.sites) return {};
  const hz = zOf(LM.hall.s),
    land = (x: number, dz: number) => groundY(x, LM.hall.s - dz);
  const look = (x: number, dz: number, lift: number, [ox, oy, oz]: [number, number, number]) => {
    const target = V(x, land(x, dz) + lift, hz + dz);
    return { target, position: target.clone().add(V(ox, oy, oz)) };
  };
  const S = f.sites,
    out: Partial<Record<DetailView, Preset>> = {};
  const at = (key: string, lift: number, off: [number, number, number]) =>
    S[key] && look(S[key].x, S[key].dz, lift, off);
  if (S.yinyuetai) {
    // From over the lawn's rim, looking south at the stage and its screen wall.
    const s = S.yinyuetai,
      cx = s.x - Math.sin(s.a) * (s.d / 2),
      cz = s.dz + Math.cos(s.a) * (s.d / 2);
    out.yinyuetai = look(cx, cz, 4, [-12, 32, -78]);
  }
  out.guanghuating = at("guanghuating", 6, [26, 14, 34]);
  out.meilinggong = at("meilinggong", 8, [44, 26, 58]);
  out.sifangcheng = at("sifangcheng", 6, [40, 24, 52]);
  out.minglou = at("minglou", 14, [34, 34, 112]);
  if (S.wuliangdian && S.lingguta) {
    const a = S.wuliangdian,
      b = S.lingguta;
    out.linggu = look((a.x + b.x) / 2, (a.dz + b.dz) / 2, 16, [150, 105, 290]);
  }
  // Along 石象路, from its middle towards 四方城, at eye height above the beasts.
  const loop = f.paths.shendao?.[1];
  if (loop) {
    const half = loop.slice(0, Math.ceil(loop.length / 2)),
      [ax, az] = half[Math.floor(half.length * 0.55)],
      [bx, bz] = half[0];
    out.shendao = {
      position: V(ax, land(ax, az) + 6, hz + az),
      target: V(bx, land(bx, bz) + 3, hz + bz),
    };
  }
  // The gates: the passage road through each runs 45 m either side of it. Look from outside the city.
  const ring = f.wall,
    mid = ring.reduce((m, [x, z]) => [m[0] + x / ring.length, m[1] + z / ring.length], [0, 0]);
  const passages = f.roads
    .filter((r) => r.pts.length === 2 && r.w === 28)
    .sort((p, q) => p.pts[0][0] - q.pts[0][0]);
  passages.forEach((r, i) => {
    const [[ax, az], [bx, bz]] = r.pts,
      cx = (ax + bx) / 2,
      cz = (az + bz) / 2;
    const [ox, oz] =
      Math.hypot(ax - mid[0], az - mid[1]) > Math.hypot(bx - mid[0], bz - mid[1])
        ? [ax - cx, az - cz]
        : [bx - cx, bz - cz];
    const l = Math.hypot(ox, oz);
    const ux = ox / l,
      uz = oz / l;
    // Out from the face and to one side, so the arches read in depth.
    out[i === 0 ? "yijiangmen" : "zhongshanmen"] = look(cx, cz, 7, [
      ux * 85 - uz * 45,
      16,
      uz * 85 + ux * 45,
    ]);
  });
  return out;
}

type Shot = { position: THREE.Vector3; target: THREE.Vector3 };
/** Follow-camera poses, one per subject; interior views are left out so the lamps never switch on mid-build. */
function shots(P: Record<DetailView, Preset>): Shot[] {
  const hz = zOf(LM.hall.s),
    hy = LM.hall.y,
    pz = zOf(LM.pavilion.s),
    bz = zOf(LM.boai.s);
  const poses: Record<ShotKey, Shot> = {
    base: { position: V(-52, hy + 30, hz + 78), target: V(0, hy + 2, hz) },
    hall: P.hall,
    // Raised three-quarter view up the lower flights, so the steps being laid fill the frame.
    stairs: { position: V(-40, 62, zOf(238)), target: V(0, 34, zOf(322)) },
    gate: P.gate,
    pavilion: {
      position: V(-24, LM.pavilion.y + 10, pz + 40),
      target: V(0, LM.pavilion.y + 7, pz),
    },
    boai: { position: V(-16, LM.boai.y + 7, bz + 40), target: V(0, LM.boai.y + 7, bz) },
    overview: P.overview,
    park: P.park,
  };
  return SHOT_KEYS.map((k) => poses[k]);
}
function followPose(
  list: Shot[],
  p: number,
  out: { position: THREE.Vector3; target: THREE.Vector3 },
) {
  const { from, to, t } = shotAt(p);
  out.position.lerpVectors(list[from].position, list[to].position, t);
  out.target.lerpVectors(list[from].target, list[to].target, t);
}

export default function MausoleumScene({
  progress,
  view = "overview",
  follow = false,
  onReady,
  onUserCamera,
  onLoadProgress,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(progress),
    viewRef = useRef(view),
    readyRef = useRef(onReady),
    followRef = useRef(follow),
    userCameraRef = useRef(onUserCamera),
    loadRef = useRef(onLoadProgress);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  useEffect(() => {
    readyRef.current = onReady;
  }, [onReady]);
  useEffect(() => {
    followRef.current = follow;
  }, [follow]);
  useEffect(() => {
    userCameraRef.current = onUserCamera;
    loadRef.current = onLoadProgress;
  }, [onUserCamera, onLoadProgress]);
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const P = presets();
    const scene = new THREE.Scene();
    // The far plane reaches the fogged horizon of the regional terrain (about 12 km out).
    const camera = new THREE.PerspectiveCamera(34, 1, 0.3, 16000);
    camera.position.copy(P.overview.position);
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio, window.innerWidth < 700 ? 1.5 : 2));
    renderer.setClearColor(0xf4f1e9, 0);
    // Distant hills fade into the page colour; three.js applies fog after tone mapping, so it matches exactly.
    scene.fog = new THREE.FogExp2(0xf4f1e9, 1.65e-4);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // Camera orbiting does not change a directional light's shadow map; it is refreshed only when needed.
    renderer.shadowMap.autoUpdate = false;
    mount.appendChild(renderer.domElement);
    const room = new RoomEnvironment(),
      pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(room, 0.04);
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.35;
    room.dispose();
    pmrem.dispose();
    scene.add(new THREE.HemisphereLight(0xf6f5ef, 0x6a6a62, 0.8));
    const sunDir = V(-0.45, 0.78, 0.44).normalize();
    const key = new THREE.DirectionalLight(0xfff8f0, 2.5);
    key.castShadow = true;
    key.shadow.mapSize.set(4096, 4096);
    key.shadow.normalBias = 0.06;
    key.shadow.bias = -0.0002;
    scene.add(key, key.target);
    const fill = new THREE.DirectionalLight(0xe5eced, 0.5);
    fill.position.set(60, 40, 60);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xfff4de, 0.55);
    rim.position.set(-30, 70, -90);
    scene.add(rim);
    // Interior lights: switched on only when the camera is inside, so they never brighten the exterior.
    const hz = zOf(LM.hall.s),
      tz = zOf(LM.tomb.s),
      hy = LM.hall.y;
    const hallLamp = new THREE.PointLight(0xfff0d8, 0, 30, 1.6);
    hallLamp.position.set(0, hy + 9, hz + 1);
    const statueLamp = new THREE.PointLight(0xfff6ea, 0, 18, 1.6);
    statueLamp.position.set(-5.2, hy + 11.5, hz - 2.4);
    const tombLamp = new THREE.PointLight(0xfff3e2, 0, 20, 1.6);
    tombLamp.position.set(0, hy + 9, tz + 2);
    scene.add(hallLamp, statueLamp, tombLamp);
    const fitShadow = (center: THREE.Vector3, half: number) => {
      key.target.position.copy(center);
      key.position.copy(center).addScaledVector(sunDir, 600);
      const c = key.shadow.camera;
      c.left = -half;
      c.right = half;
      c.top = half;
      c.bottom = -half;
      c.near = 200;
      c.far = 1000;
      c.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    };
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(P.overview.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.enablePan = true;
    controls.minDistance = 8;
    controls.maxDistance = MAX_ORBIT;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI * 0.52;
    const applyLimits = (p: Preset) => {
      controls.enabled = !p.inside;
      controls.minDistance = p.minD ?? 8;
      controls.maxDistance = p.maxD ?? MAX_ORBIT;
      controls.minPolarAngle = 0.12;
      const offset = p.position.clone().sub(p.target);
      controls.maxPolarAngle = Math.max(Math.PI * 0.52, offset.angleTo(camera.up) + 0.02);
    };
    const clock = { value: toBuild(progressRef.current) };
    const track = shots(P);
    const pose = { position: new THREE.Vector3(), target: new THREE.Vector3() };
    let materialKit: ReturnType<typeof createHeritageMaterials> | null = null,
      textKit: ReturnType<typeof createTextMaterials> | null = null,
      builder: HeritageBuilder | null = null,
      statueBuilder: HeritageBuilder | null = null,
      cancelled = false;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const camHash = /^#cam=([-\d.,]+)$/.exec(location.hash);
    if (camHash) {
      const n = camHash[1].split(",").map(Number);
      camera.position.set(n[0], n[1], n[2]);
      controls.target.set(n[3], n[4], n[5]);
      controls.minDistance = 1;
      controls.maxDistance = 2000;
      controls.maxPolarAngle = Math.PI * 0.95;
    }
    let lastView: DetailView = "overview",
      transition = false,
      raf = 0,
      lastNow = performance.now(),
      frames = 0,
      elapsed = 0;
    let needsFrame = true,
      lastProgress = -2,
      lastShadowProgress = -2,
      lastShadowTime = -Infinity,
      followLimits = false;
    let renderedFrames = 0,
      shadowUpdates = 0,
      settledAt = 0,
      fitCenter = V(1e9, 0, 0),
      fitHalf = 0;
    const canvas = renderer.domElement;
    const direction = new THREE.Vector3();
    const rotation = new THREE.Euler(0, 0, 0, "YXZ");
    let pointer: number | null = null,
      lastX = 0,
      lastY = 0;
    const press = (e: PointerEvent) => {
      if (!P[lastView].inside || pointer !== null || e.button !== 0) return;
      pointer = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture(pointer);
    };
    const turn = (e: PointerEvent) => {
      if (e.pointerId !== pointer || !P[lastView].inside) return;
      rotation.setFromQuaternion(camera.quaternion);
      rotation.y -= (e.clientX - lastX) * 0.004;
      rotation.x = THREE.MathUtils.clamp(rotation.x - (e.clientY - lastY) * 0.004, -1.53, 1.53);
      camera.quaternion.setFromEuler(rotation);
      lastX = e.clientX;
      lastY = e.clientY;
      controls.target.copy(camera.position).add(camera.getWorldDirection(direction));
      settledAt = performance.now();
      needsFrame = true;
    };
    const release = (e: PointerEvent) => {
      if (pointer === e.pointerId) pointer = null;
    };
    const advance = (step: number) => {
      if (!P[lastView].inside) return;
      camera.getWorldDirection(direction);
      direction.y = 0;
      direction.normalize();
      camera.position.addScaledVector(direction, step);
      const p = camera.position;
      if (lastView === "hallInside") {
        p.x = THREE.MathUtils.clamp(p.x, -7.6, 7.6);
        p.z = THREE.MathUtils.clamp(p.z, hz - 8.8, hz + 9);
      } else {
        const radius = Math.hypot(p.x, p.z - tz);
        if (radius > 8.3) {
          p.x *= 8.3 / radius;
          p.z = tz + ((p.z - tz) * 8.3) / radius;
        }
      }
      controls.target.copy(p).add(camera.getWorldDirection(direction));
      settledAt = performance.now();
      needsFrame = true;
    };
    const walk = (e: WheelEvent) => {
      if (!P[lastView].inside) return;
      e.preventDefault();
      advance(THREE.MathUtils.clamp(-e.deltaY * 0.003, -0.55, 0.55));
    };
    canvas.addEventListener("pointerdown", press);
    canvas.addEventListener("pointermove", turn);
    canvas.addEventListener("lostpointercapture", release);
    canvas.addEventListener("wheel", walk, { passive: false });
    const interrupt = () => {
      transition = false;
      if (followRef.current) {
        followRef.current = false;
        userCameraRef.current?.();
      }
      followLimits = false;
      applyLimits(P[lastView]);
    };
    controls.addEventListener("start", interrupt);
    const refit = () => {
      // Fit the shadow frustum to what is in view: tight for close-ups, wide for the whole site.
      const dist = camera.position.distanceTo(controls.target);
      const half = THREE.MathUtils.clamp(dist * 0.85, 30, 330);
      if (
        fitCenter.distanceTo(controls.target) > half * 0.15 ||
        Math.abs(half - fitHalf) / half > 0.2
      ) {
        fitCenter.copy(controls.target);
        fitHalf = half;
        fitShadow(fitCenter, half);
        needsFrame = true;
      }
    };
    const resize = () => {
      const w = Math.max(1, mount.clientWidth),
        h = Math.max(1, mount.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = camera.aspect < 0.58 ? 44 : 34;
      camera.updateProjectionMatrix();
      needsFrame = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    resize();
    refit();
    const inHall = (p: THREE.Vector3) =>
      Math.abs(p.x) < 8.4 && Math.abs(p.z - hz) < 9.4 && p.y > hy - 1 && p.y < hy + 17.6;
    const inTomb = (p: THREE.Vector3) =>
      Math.hypot(p.x, p.z - tz) < 9 && p.y > hy - 2 && p.y < hy + 11;
    const render = (now: number) => {
      const frameSeconds = (now - lastNow) / 1000;
      const dt = Math.min(frameSeconds, 0.1);
      lastNow = now;
      clock.value = toBuild(progressRef.current);
      if (lastView !== viewRef.current) {
        const from = P[lastView];
        lastView = viewRef.current;
        const to = P[lastView];
        if (to.inside || from.inside) {
          // Cut straight to (or out of) an interior: a flight would pass through hillside and walls.
          controls.enableDamping = false;
          controls.update();
          controls.enableDamping = true;
          pointer = null;
          camera.position.copy(to.position);
          controls.target.copy(to.target);
          camera.lookAt(to.target);
          transition = false;
          applyLimits(to);
          refit();
          needsFrame = true;
        } else {
          transition = true;
          controls.minDistance = 1;
          controls.maxDistance = MAX_ORBIT;
          controls.maxPolarAngle = Math.PI * 0.86;
        }
      }
      if (transition) {
        const preset = P[lastView],
          amount = reducedMotion ? 1 : 1 - Math.exp(-dt * 3.2);
        camera.position.lerp(preset.position, amount);
        controls.target.lerp(preset.target, amount);
        if (camera.position.distanceTo(preset.position) < 0.03) {
          transition = false;
          applyLimits(preset);
        }
      }
      let followed = false;
      if (followRef.current && !P[lastView].inside) {
        if (!followLimits) {
          // The follow poses include low, steep angles that the default orbit limits would clamp.
          followLimits = true;
          controls.minDistance = 1;
          controls.maxDistance = 2000;
          controls.minPolarAngle = 0;
          controls.maxPolarAngle = Math.PI;
        }
        transition = false;
        followPose(track, progressRef.current, pose);
        followed =
          pose.position.distanceToSquared(camera.position) > 1e-6 ||
          pose.target.distanceToSquared(controls.target) > 1e-6;
        camera.position.copy(pose.position);
        controls.target.copy(pose.target);
      } else if (followLimits) {
        followLimits = false;
        const offset = camera.position.clone().sub(controls.target);
        controls.minDistance = 8;
        controls.maxDistance = MAX_ORBIT;
        controls.minPolarAngle = 0.12;
        controls.maxPolarAngle = Math.max(Math.PI * 0.52, offset.angleTo(camera.up) + 0.02);
      }
      const cameraChanged = (controls.enabled && controls.update()) || followed;
      if (cameraChanged || transition) settledAt = now;
      else if (now - settledAt > 180 && now - settledAt < 400) refit();
      const hIn = inHall(camera.position),
        tIn = inTomb(camera.position);
      const hI = hIn ? 46 : 0,
        tI = tIn ? 28 : 0;
      if (hallLamp.intensity !== hI) {
        hallLamp.intensity = hI;
        statueLamp.intensity = hIn ? 34 : 0;
        needsFrame = true;
      }
      if (tombLamp.intensity !== tI) {
        tombLamp.intensity = tI;
        needsFrame = true;
      }
      const progressChanged = lastProgress !== progressRef.current;
      // Limit construction shadow work to 30 Hz. Final/rewound poses flush
      // immediately, and a paused intermediate pose flushes on the next tick.
      const shadowChanged =
        lastShadowProgress !== progressRef.current &&
        (now - lastShadowTime >= 1000 / 30 ||
          progressRef.current === 0 ||
          progressRef.current === 1);
      if (
        !document.hidden &&
        (needsFrame ||
          cameraChanged ||
          transition ||
          progressChanged ||
          shadowChanged ||
          renderer.shadowMap.needsUpdate)
      ) {
        if (shadowChanged) {
          renderer.shadowMap.needsUpdate = true;
          lastShadowProgress = progressRef.current;
          lastShadowTime = now;
          shadowUpdates++;
        }
        // Keep depth precision for close detail while the far plane sits kilometres away.
        const near = THREE.MathUtils.clamp(
          camera.position.distanceTo(controls.target) * 0.008,
          0.3,
          4,
        );
        if (Math.abs(near - camera.near) > 0.01) {
          camera.near = near;
          camera.updateProjectionMatrix();
        }
        renderer.render(scene, camera);
        renderedFrames++;
        needsFrame = false;
        lastProgress = progressRef.current;
      }
      frames++;
      elapsed += frameSeconds;
      if (elapsed > 0.6) {
        mount.dataset.renderStats = JSON.stringify({
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          pieces: builder?.pieces ?? 0,
          fps: Math.round(frames / elapsed),
          renderFps: Math.round(renderedFrames / elapsed),
          shadowUpdatesPerSecond: Math.round(shadowUpdates / elapsed),
          idle: renderedFrames === 0,
          dpr: renderer.getPixelRatio(),
          shadowLights: 1,
          postPasses: 0,
        });
        frames = 0;
        elapsed = 0;
        renderedFrames = 0;
        shadowUpdates = 0;
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    // Real progress: weighted share of textures, geometry steps and statue files.
    const parts = { textures: 0, build: 0, statues: 0 };
    let reported = 0;
    const report = () => {
      const f = parts.textures * 0.2 + parts.build * 0.5 + parts.statues * 0.3;
      if (f <= reported) return;
      reported = f;
      loadRef.current?.(Math.min(1, f));
    };
    const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
    const boot = async () => {
      // Let the loading screen paint before the long synchronous work starts.
      await nextFrame();
      await nextFrame();
      if (cancelled) return;
      await loadRegion(import.meta.env.BASE_URL);
      if (cancelled) return;
      Object.assign(P, regionPresets());
      materialKit = createHeritageMaterials(renderer);
      let imagesDone = () => {};
      const imagesLoaded = new Promise<void>((r) => (imagesDone = r));
      textKit = createTextMaterials(
        renderer,
        () => {
          needsFrame = true;
        },
        (loaded, total) => {
          parts.textures = total ? loaded / total : 1;
          report();
          if (loaded >= total) imagesDone();
        },
      );
      const materials = { ...materialKit.materials, ...textKit.materials };
      builder = new HeritageBuilder(materials, clock);
      for (let i = 0; i < BUILD_STEPS.length; i++) {
        BUILD_STEPS[i](builder);
        parts.build = (i + 1) / BUILD_STEPS.length;
        report();
        await nextFrame();
        if (cancelled) return;
      }
      builder.finish(scene);
      renderer.compile(scene, camera);
      try {
        // Statue placements are registered while the hall and tomb are built, so this must come after.
        const geos = await loadStatues((loaded, total) => {
          parts.statues = total ? loaded / total : 1;
          report();
        });
        if (cancelled) return;
        statueBuilder = new HeritageBuilder(materials, clock);
        placeStatues(statueBuilder, geos);
        statueBuilder.finish(scene);
      } catch (e) {
        console.warn("statues failed", e);
      }
      parts.statues = 1;
      await imagesLoaded;
      if (cancelled) return;
      parts.textures = 1;
      parts.build = 1;
      report();
      needsFrame = true;
      renderer.shadowMap.needsUpdate = true;
      lastShadowProgress = -2;
      readyRef.current?.();
    };
    void boot();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener("start", interrupt);
      renderer.domElement.removeEventListener("wheel", walk);
      controls.dispose();
      canvas.removeEventListener("pointerdown", press);
      canvas.removeEventListener("pointermove", turn);
      canvas.removeEventListener("lostpointercapture", release);
      cancelled = true;
      statueBuilder?.dispose();
      builder?.dispose();
      materialKit?.dispose();
      textKit?.dispose();
      environment.dispose();
      key.shadow.map?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  return <div ref={mountRef} className="three-scene" aria-label="可旋轉的三維中山陵施工動畫" />;
}
