import * as THREE from "three";

/* First-person walking: a standing figure that moves on the ground, turns its head, and is kept within bounds.
 * The scene owns the camera; each frame it calls update() and then apply(camera). Ground and walls come from
 * outside (`World`), so the walker knows nothing of the site. */

export const EYE = 1.6;
const WALK = 1.6,
  RUN = 4,
  /** The highest rise taken in one stride; anything taller is a wall. */
  STEP = 0.45,
  PITCH = (85 * Math.PI) / 180;

export type World = {
  /** Height of the ground under (x, z), searched downwards from `from` (feet height + a little). */
  ground(x: number, z: number, from: number): number;
  /** Push the feet at `p` out of walls (radius `r`); may move p.x and p.z. */
  collide?(p: THREE.Vector3, r: number): void;
  /** Keep the feet at `p` within the walkable area; may move p.x and p.z. */
  bound(p: THREE.Vector3): void;
};

export class Walker {
  /** Feet position. */
  readonly feet = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  readonly keys = new Set<string>();
  /** Joystick input, -1..1 each (x right, y forward); the on-screen stick writes into it. */
  stick = { x: 0, y: 0 };
  private fall = 0;
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly step = new THREE.Vector3();

  /** Stands at (x, z) on the highest ground below `from` (by default: high above). */
  place(x: number, z: number, yaw: number, world: World, pitch = 0, from = 1e4) {
    this.feet.set(x, 0, z);
    this.feet.y = world.ground(x, z, from);
    this.yaw = yaw;
    this.pitch = pitch;
    this.fall = 0;
  }
  look(dx: number, dy: number) {
    this.yaw -= dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -PITCH, PITCH);
  }
  /** Advance by dt seconds; returns whether the walker moved. */
  update(dt: number, world: World) {
    const k = this.keys;
    let f =
      (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    let r =
      (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) -
      (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    f += this.stick.y;
    r += this.stick.x;
    const len = Math.hypot(f, r);
    const before = this.feet.clone();
    if (len > 0.01) {
      const speed = (k.has("ShiftLeft") || k.has("ShiftRight") ? RUN : WALK) * Math.min(1, len);
      f /= Math.max(1, len);
      r /= Math.max(1, len);
      const sin = Math.sin(this.yaw),
        cos = Math.cos(this.yaw);
      // Facing -z at yaw 0.
      this.step.set(-sin * f + cos * r, 0, -cos * f - sin * r).multiplyScalar(speed * dt);
      const next = this.feet.clone().add(this.step);
      world.collide?.(next, 0.3);
      world.bound(next);
      const g = world.ground(next.x, next.z, this.feet.y + STEP);
      if (g - this.feet.y <= STEP) {
        this.feet.x = next.x;
        this.feet.z = next.z;
      }
    }
    // Settle on the ground: steps up are eased, drops fall.
    const g = world.ground(this.feet.x, this.feet.z, this.feet.y + STEP);
    if (g >= this.feet.y) {
      this.feet.y += (g - this.feet.y) * (1 - Math.exp(-dt * 14));
      if (g - this.feet.y < 0.005) this.feet.y = g;
      this.fall = 0;
    } else {
      this.fall += 9.8 * dt;
      this.feet.y = Math.max(g, this.feet.y - this.fall * dt);
    }
    return before.distanceToSquared(this.feet) > 1e-8;
  }
  apply(camera: THREE.PerspectiveCamera) {
    camera.position.set(this.feet.x, this.feet.y + EYE, this.feet.z);
    this.euler.set(this.pitch, this.yaw, 0);
    camera.quaternion.setFromEuler(this.euler);
  }
}
