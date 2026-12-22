import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HeritageBuilder } from "./builder";
import { placements } from "./buildings";

/**
 * Loads the geometry of the Blender-made figures (tools/statues/seated_hf.py, recumbent_hf.py), once per file.
 * NOTE: the GLBs are exported without materials; only the geometry is used, drawn with the shared marble surface.
 */
export async function loadStatues(
  onFile: (loaded: number, total: number) => void = () => {},
): Promise<Record<string, THREE.BufferGeometry>> {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "./";
  const loader = new GLTFLoader(),
    out: Record<string, THREE.BufferGeometry> = {};
  const urls = [...new Set(placements.map((p) => p.url))];
  onFile(0, urls.length);
  for (const url of urls) {
    const gltf = await loader.loadAsync(`${base}models/${url}`);
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !out[url]) out[url] = (o as THREE.Mesh).geometry;
    });
    onFile(Object.keys(out).length, urls.length);
  }
  return out;
}
/** Add the figures through a second builder that shares the construction clock, so they appear at their scheduled time. */
export function placeStatues(b: HeritageBuilder, geos: Record<string, THREE.BufferGeometry>) {
  for (const pl of placements)
    if (geos[pl.url])
      b.add(geos[pl.url], "marble", pl.start, { p: pl.p, duration: 0.02, lift: 0.5, shade: 0.88 });
}
