import { useEffect, useRef } from "react";
import * as THREE from "three";
import { installHeightFog } from "./heritage/haze";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createHeritageMaterials } from "./heritage/materials";
import { createTextMaterials } from "./heritage/text";
import { HeritageBuilder } from "./heritage/builder";
import { loadStatues, placeStatues } from "./heritage/statues";
import { axisY, encHW, groundY, seg, Z0, zoneHW } from "./heritage/site";
import { Walker, type World } from "./walk";
import { loadRegion } from "./heritage/region";
import type { DetailView } from "./places";
import { BUILD_STEPS, FIRST_SOLID, LM, zOf } from "./heritage/architecture";
import { Collision, type CollisionSink } from "./collision";
import { END, SHOT_KEYS, SUBJECTS, shotAt, type ShotKey } from "./heritage/timeline";

export type { DetailView };
export type Mode = "walk" | "orbit";
type Props = {
  progress: number;
  /** Walking at eye height, or the orbiting camera (with follow and the place flights). */
  mode?: Mode;
  /** The on-screen stick's value, read each frame while walking. */
  stick?: { x: number; y: number };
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

/** Where walking starts at each place of the mausoleum: across the axis x, along it s, and the s it faces
 * (yaw from there; `look` lifts the gaze). Places not listed here are seen from the orbiting camera. */
const WALK_AT: Partial<
  Record<
    DetailView,
    { x: number; s: number; face: [number, number]; look?: number; under?: number }
  >
> = {};
function walkPoints() {
  const f0 = seg("f0").s0,
    terrace = seg("hall-terrace").s0;
  Object.assign(WALK_AT, {
    overview: { x: 0, s: LM.boai.s - 22, face: [0, LM.boai.s], look: 0.08 },
    boai: { x: -4, s: LM.boai.s - 12, face: [0, LM.boai.s], look: 0.18 },
    gate: { x: 0, s: LM.gate.s - 16, face: [0, LM.gate.s], look: 0.14 },
    stele: { x: 0, s: LM.pavilion.s - 14, face: [0, LM.pavilion.s], look: 0.1 },
    stairs: { x: 0, s: f0 - 2, face: [0, LM.hall.s], look: 0.2 },
    hall: { x: 0, s: terrace + 1, face: [0, LM.hall.s], look: 0.16 },
    // Indoors the ground is searched from just above the floor (`under`), not from over the roof.
    hallInside: {
      x: 0,
      s: LM.hall.s - 8.6,
      face: [0, LM.hall.s + 5.2],
      look: 0.06,
      under: LM.hall.y + 1.8,
    },
    tomb: {
      x: 2.95,
      s: LM.tomb.s + 0.4,
      face: [0, LM.tomb.s + 0.2],
      look: -0.62,
      under: LM.hall.y + 2.4,
    },
  });
}
/** Yaw facing from (x, s) towards (fx, fs); the camera looks down -z at yaw 0, and s runs towards -z. */
const yawTo = (x: number, s: number, fx: number, fs: number) => Math.atan2(-(fx - x), fs - s);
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
  } as Record<DetailView, Preset>;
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
    // 1931–37: high over the south slope, the mausoleum on the left and 靈谷寺 on the right, turning slowly.
    park: { position: V(-260, 560, hz + 1250), target: V(480, 60, hz + 330) },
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
  // Over the park the camera circles its target, a quarter turn over the six years.
  const [p0, p1] = SUBJECTS.park;
  if (SHOT_KEYS[from] === "park" && p > p0) {
    const a = ((Math.min(p, p1) - p0) / (p1 - p0)) * 0.55;
    out.position.sub(out.target).applyAxisAngle(UP, a).add(out.target);
  }
}
const UP = new THREE.Vector3(0, 1, 0);

export default function MausoleumScene({
  progress,
  mode = "orbit",
  stick,
  view = "overview",
  follow = false,
  onReady,
  onUserCamera,
  onLoadProgress,
}: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(progress),
    viewRef = useRef(view),
    modeRef = useRef(mode),
    stickRef = useRef(stick),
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
    modeRef.current = mode;
  }, [mode]);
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
    // Distant hills fade into the haze at the horizon, the colour the sky dome takes there.
    const HAZE = 0xe9e5da;
    installHeightFog();
    scene.fog = new THREE.FogExp2(HAZE, 1.4e-4);
    // Sky: a dome that follows the camera, pale grey-blue overhead, warm haze at and below the horizon.
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(15000, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          zenith: { value: new THREE.Color(0x8fadc8) },
          haze: { value: new THREE.Color(HAZE) },
        },
        vertexShader: `varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            gl_Position.z = gl_Position.w;
          }`,
        fragmentShader: `uniform vec3 zenith; uniform vec3 haze; varying vec3 vDir;
          void main() {
            float h = max(vDir.y, 0.0);
            gl_FragColor = vec4(mix(haze, zenith, pow(smoothstep(0.0, 1.0, h), 0.55)), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -1;
    scene.add(sky);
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
    const clock = { value: progressRef.current * END };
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
    let slow = 0,
      lightened = false;
    let renderedFrames = 0,
      shadowUpdates = 0,
      settledAt = 0,
      fitCenter = V(1e9, 0, 0),
      fitHalf = 0;
    const canvas = renderer.domElement;
    const direction = new THREE.Vector3();
    // Walking: the ground is the site's own surface; within the bounds of the axis and the enclosure.
    walkPoints();
    const walker = new Walker();
    if (stickRef.current) walker.stick = stickRef.current;
    const sOf = (z: number) => Z0 - z;
    let solid: Collision | null = null;
    const world: World = {
      ground(x, z, from) {
        const g = groundY(x, sOf(z)),
          hit = solid?.ground(x, z, from, clock.value) ?? null;
        return hit === null ? g : Math.max(g, hit);
      },
      collide: (p, r) => solid?.collide(p, r, clock.value),
      bound(p) {
        const sv = THREE.MathUtils.clamp(sOf(p.z), -8, LM.tomb.s + 20),
          hw = Math.max(zoneHW(sv), encHW(sv), 8) + 4;
        p.z = Z0 - sv;
        p.x = THREE.MathUtils.clamp(p.x, -hw, hw);
      },
    };
    // A #walk=x,z,yaw[,look] link stands there, a #walk=<place> link at that place, once.
    let placedFrom = 1e4;
    let walkHash = /^#walk=([\w.,-]+)$/.exec(location.hash)?.[1] ?? null;
    const placeWalker = (v: DetailView) => {
      const link = walkHash;
      walkHash = null;
      if (link && /^[-\d.,]+$/.test(link)) {
        const [x, z, yaw = 0, look = 0] = link.split(",").map(Number);
        placedFrom = 1e4;
        walker.place(x, z, yaw, world, look);
        walker.apply(camera);
        return;
      }
      const at = WALK_AT[(link as DetailView) ?? v] ?? WALK_AT[v] ?? WALK_AT.overview!;
      placedFrom = at.under ?? 1e4;
      walker.place(at.x, Z0 - at.s, yawTo(at.x, at.s, ...at.face), world, at.look ?? 0, placedFrom);
      walker.apply(camera);
    };
    let walking = false,
      looked = false,
      descent: { t: number; fromPos: THREE.Vector3; fromQuat: THREE.Quaternion } | null = null;
    const eyeQuat = new THREE.Quaternion();
    let pointer: number | null = null,
      lastX = 0,
      lastY = 0,
      travel = 0;
    const press = (e: PointerEvent) => {
      if (!walking || pointer !== null || e.button !== 0 || document.pointerLockElement) return;
      pointer = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      travel = 0;
      canvas.setPointerCapture(pointer);
    };
    const turn = (e: PointerEvent) => {
      if (!walking) return;
      if (document.pointerLockElement === canvas) {
        walker.look(e.movementX * 0.0025, e.movementY * 0.0025);
        looked = true;
        return;
      }
      if (e.pointerId !== pointer) return;
      const dx = e.clientX - lastX,
        dy = e.clientY - lastY;
      travel += Math.abs(dx) + Math.abs(dy);
      walker.look(dx * 0.004, dy * 0.004);
      lastX = e.clientX;
      lastY = e.clientY;
      looked = true;
    };
    const release = (e: PointerEvent) => {
      if (pointer !== e.pointerId) return;
      pointer = null;
      // A click without a drag locks the pointer, for mouse look; Esc releases it.
      if (travel < 4 && e.pointerType === "mouse") void canvas.requestPointerLock?.();
    };
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const keyDown = (e: KeyboardEvent) => {
      if (!walking || typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      walker.keys.add(e.code);
      if (e.code.startsWith("Arrow")) e.preventDefault();
    };
    const keyUp = (e: KeyboardEvent) => walker.keys.delete(e.code);
    const blur = () => walker.keys.clear();
    canvas.addEventListener("pointerdown", press);
    canvas.addEventListener("pointermove", turn);
    canvas.addEventListener("pointerup", release);
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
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
    // Walking: shadows over the ground just ahead, refitted when the walker has gone some way.
    const ahead = new THREE.Vector3();
    const refitWalk = () => {
      camera.getWorldDirection(direction);
      direction.y = 0;
      direction.normalize();
      ahead.copy(walker.feet).addScaledVector(direction, 20);
      if (fitHalf !== 45 || fitCenter.distanceTo(ahead) > 6) {
        fitCenter.copy(ahead);
        fitHalf = 45;
        fitShadow(fitCenter, 45);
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
      clock.value = progressRef.current * END;
      if (walking !== (modeRef.current === "walk")) {
        walking = modeRef.current === "walk";
        controls.enabled = !walking;
        transition = false;
        walker.keys.clear();
        if (walking) {
          lastView = viewRef.current;
          // From the orbit the camera comes down to the walker's eyes over two seconds; into an interior it cuts.
          const fromPos = camera.position.clone(),
            fromQuat = camera.quaternion.clone(),
            linked = walkHash !== null;
          placeWalker(lastView);
          if (!reducedMotion && !linked && !P[lastView].inside) {
            descent = { t: 0, fromPos, fromQuat };
            camera.position.copy(fromPos);
            camera.quaternion.copy(fromQuat);
          }
        } else {
          if (document.pointerLockElement) document.exitPointerLock();
          descent = null;
          // Back to the orbit: fly out to the current place (or the overview, from an interior).
          if (P[viewRef.current].inside) lastView = "overview";
          else lastView = viewRef.current;
          controls.target
            .copy(camera.position)
            .add(camera.getWorldDirection(direction).multiplyScalar(20));
          transition = true;
          controls.minDistance = 1;
          controls.maxDistance = MAX_ORBIT;
          controls.maxPolarAngle = Math.PI * 0.86;
        }
        fitHalf = 0;
        needsFrame = true;
      }
      if (walking) {
        if (lastView !== viewRef.current) {
          lastView = viewRef.current;
          descent = null;
          placeWalker(lastView);
          needsFrame = true;
        }
        if (descent) {
          descent.t = Math.min(1, descent.t + dt / 2);
          const e = descent.t * descent.t * (3 - 2 * descent.t);
          walker.apply(camera);
          eyeQuat.copy(camera.quaternion);
          camera.position.lerpVectors(descent.fromPos, camera.position, e);
          camera.quaternion.slerpQuaternions(descent.fromQuat, eyeQuat, e);
          controls.target.copy(camera.position).add(camera.getWorldDirection(direction));
          settledAt = now;
          needsFrame = true;
          if (descent.t >= 1) descent = null;
        }
        const moved = !descent && walker.update(dt, world);
        if (moved || looked) {
          walker.apply(camera);
          controls.target.copy(camera.position).add(camera.getWorldDirection(direction));
          settledAt = now;
          needsFrame = true;
          looked = false;
        }
      } else if (lastView !== viewRef.current) {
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
      if (transition && !walking) {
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
      if (!walking && followRef.current && !P[lastView].inside) {
        if (!followLimits) {
          // The follow poses include low, steep angles that the default orbit limits would clamp.
          followLimits = true;
          controls.minDistance = 1;
          controls.maxDistance = 2000;
          controls.minPolarAngle = 0;
          controls.maxPolarAngle = Math.PI;
        }
        transition = false;
        followPose(track, progressRef.current * END, pose);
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
      if (walking) refitWalk();
      else if (cameraChanged || transition) settledAt = now;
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
        const near = walking
          ? 0.15
          : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.008, 0.3, 4);
        if (Math.abs(near - camera.near) > 0.01) {
          camera.near = near;
          camera.updateProjectionMatrix();
        }
        sky.position.copy(camera.position);
        renderer.render(scene, camera);
        renderedFrames++;
        needsFrame = false;
        lastProgress = progressRef.current;
      }
      frames++;
      elapsed += frameSeconds;
      if (elapsed > 0.6) {
        // Walking renders every frame it moves: if that stays slow, drop to a lighter setting once.
        const fps = frames / elapsed;
        slow = walking && renderedFrames / elapsed > 20 && fps < 40 ? slow + 1 : 0;
        if (slow >= 5 && !lightened) {
          lightened = true;
          renderer.setPixelRatio(1);
          key.shadow.mapSize.set(2048, 2048);
          key.shadow.map?.dispose();
          key.shadow.map = null;
          resize();
          renderer.shadowMap.needsUpdate = true;
        }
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
      const sink: CollisionSink = { pos: [], ready: [] };
      for (let i = 0; i < BUILD_STEPS.length; i++) {
        builder.collect = i >= FIRST_SOLID ? sink : null;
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
        statueBuilder.collect = sink;
        placeStatues(statueBuilder, geos);
        statueBuilder.finish(scene);
      } catch (e) {
        console.warn("statues failed", e);
      }
      parts.statues = 1;
      builder.collect = null;
      if (statueBuilder) statueBuilder.collect = null;
      solid = new Collision(sink);
      sink.pos = [];
      sink.ready = [];
      // A walker placed before the collision was ready stood on the bare site: lift it onto what is there.
      if (walking) {
        const f = walker.feet;
        f.y = world.ground(f.x, f.z, placedFrom);
        walker.apply(camera);
        needsFrame = true;
      }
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
      controls.dispose();
      canvas.removeEventListener("pointerdown", press);
      canvas.removeEventListener("pointermove", turn);
      canvas.removeEventListener("pointerup", release);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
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
