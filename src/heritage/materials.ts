import * as THREE from "three";

export type SurfaceName =
  | "granite"
  | "lightGranite"
  | "stone"
  | "blueTile"
  | "lawn"
  | "forest"
  | "hedge"
  | "paving"
  | "asphalt"
  | "marble"
  | "blackMarble"
  | "bronze"
  | "recess"
  | "wood"
  | "land"
  | "water"
  | "cityWall"
  | "road"
  | "redWall"
  | "plaster"
  | "greenTile"
  | "yellowTile"
  | "greyTile"
  | "paleBlue"
  | "ochre"
  | "needles"
  | "leaves";

/** Procedural colour / micro-height / roughness per surface. Deterministic, so reloads do not reshuffle. */
export function createHeritageMaterials(renderer: THREE.WebGLRenderer) {
  const textures: THREE.Texture[] = [];
  const palette: Record<Exclude<SurfaceName, "needles" | "leaves">, string> = {
    granite: "#a29d94",
    lightGranite: "#c9c6c0",
    stone: "#85827c",
    blueTile: "#0f2056",
    lawn: "#5c7a3d",
    // The park's ground in 1931: grass and scrub among the rows of the new plantation.
    forest: "#6e7346",
    hedge: "#3a5b2b",
    paving: "#a3a099",
    asphalt: "#5b5954",
    marble: "#e3dfd3",
    blackMarble: "#1e1f21",
    bronze: "#6d5733",
    recess: "#2a2925",
    wood: "#4b3727",
    // The far terrain carries its colour per vertex; this only adds texture.
    land: "#f2f0e8",
    water: "#7d949a",
    // Ming city wall brick, weathered grey; the 1929 roads, macadam.
    cityWall: "#8e8a80",
    road: "#b9b19c",
    // Round Zijin Mountain: the red-washed walls of 明孝陵, stucco, and glazed or plain roof tiles (estimated).
    redWall: "#8a4636",
    plaster: "#cdc5b1",
    greenTile: "#2e5b45",
    yellowTile: "#b98a2e",
    greyTile: "#55534f",
    // 靈谷塔's wall panels between its white pilasters; 美齡宮's yellow render.
    paleBlue: "#8ea8ba",
    ochre: "#c49a4c",
  };
  const rough: Partial<Record<SurfaceName, number>> = {
    blueTile: 0.3,
    marble: 0.45,
    blackMarble: 0.16,
    bronze: 0.48,
    paving: 0.92,
    asphalt: 0.96,
    lawn: 1,
    forest: 1,
    hedge: 1,
    water: 0.3,
    cityWall: 0.95,
    road: 0.97,
    redWall: 0.93,
    greenTile: 0.45,
    yellowTile: 0.45,
    greyTile: 0.8,
    granite: 0.86,
    lightGranite: 0.84,
  };
  const output = {} as Record<SurfaceName, THREE.MeshStandardMaterial>;
  for (const [name, base] of Object.entries(palette) as [SurfaceName, string][]) {
    const canvas = document.createElement("canvas");
    const size = 512;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    let seed = 83 + name.length * 101 + name.charCodeAt(0) * 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);
    const green = name === "lawn" || name === "forest" || name === "hedge";
    const glaze = name === "blueTile" || name === "greenTile" || name === "yellowTile";
    for (let i = 0; i < 160; i++) {
      const x = rand() * size,
        y = rand() * size,
        r = size * (0.02 + rand() * 0.13);
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
      const c = green
        ? i % 2
          ? "rgba(20,35,10,.10)"
          : "rgba(170,190,90,.08)"
        : glaze
          ? i % 3
            ? "rgba(10,20,60,.06)"
            : "rgba(150,180,240,.05)"
          : i % 3
            ? "rgba(40,36,30,.04)"
            : "rgba(250,247,236,.05)";
      gradient.addColorStop(0, c);
      gradient.addColorStop(1, "rgba(100,80,50,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    if (name === "granite" || name === "lightGranite" || name === "stone") {
      for (let i = 0; i < 26000; i++) {
        ctx.fillStyle =
          rand() > 0.55
            ? `rgba(60,55,48,${0.05 + rand() * 0.16})`
            : `rgba(255,250,236,${0.05 + rand() * 0.14})`;
        const s = 0.5 + rand() * 1.4;
        ctx.fillRect(rand() * size, rand() * size, s, s);
      }
    }
    if (name === "marble" || name === "blackMarble") {
      for (let i = 0; i < 18; i++) {
        ctx.strokeStyle = name === "marble" ? "rgba(150,150,140,.13)" : "rgba(200,200,200,.08)";
        ctx.lineWidth = 0.6 + rand() * 1.6;
        ctx.beginPath();
        let x = rand() * size,
          y = rand() * size;
        ctx.moveTo(x, y);
        for (let k = 0; k < 14; k++) {
          x += (rand() - 0.3) * 50;
          y += (rand() - 0.5) * 40;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    if (green) {
      for (let i = 0; i < 30000; i++) {
        ctx.fillStyle =
          rand() > 0.5
            ? `rgba(18,32,8,${0.06 + rand() * 0.16})`
            : `rgba(190,210,110,${0.04 + rand() * 0.1})`;
        const s = 0.6 + rand() * 1.8;
        ctx.fillRect(rand() * size, rand() * size, s, s * 1.6);
      }
    } else {
      for (let i = 0; i < 9000; i++) {
        ctx.fillStyle =
          rand() > 0.45
            ? `rgba(252,248,238,${0.03 + rand() * 0.08})`
            : `rgba(31,26,18,${0.02 + rand() * 0.07})`;
        const s = 0.4 + rand() * 1.4;
        ctx.fillRect(rand() * size, rand() * size, s, s);
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    textures.push(texture);
    // Micro-height and roughness are independent of pigment: stains are not craters.
    const detail = document.createElement("canvas");
    detail.width = detail.height = 256;
    const dc = detail.getContext("2d")!,
      pixels = dc.createImageData(256, 256);
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;
        const v =
          128 +
          (rand() - 0.5) *
            (name === "granite" || name === "lightGranite" || name === "stone"
              ? 70
              : green
                ? 90
                : 26);
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v;
        pixels.data[i + 3] = 255;
      }
    dc.putImageData(pixels, 0, 0);
    const bump = new THREE.CanvasTexture(detail);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    bump.anisotropy = texture.anisotropy;
    textures.push(bump);
    output[name] = new THREE.MeshStandardMaterial({
      map: texture,
      bumpMap: bump,
      bumpScale: name === "granite" || name === "lightGranite" ? 0.02 : glaze ? 0.004 : 0.012,
      roughness: rough[name] ?? 0.9,
      metalness: name === "bronze" ? 0.62 : 0,
      vertexColors: true,
      envMapIntensity: glaze ? 1.0 : name === "marble" || name === "blackMarble" ? 1.2 : 1,
    });
  }
  // Foliage cards: sprays of needles or leaves on a clear ground, drawn here so no texture needs a licence.
  for (const name of ["needles", "leaves"] as const) {
    const size = 256,
      canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    let seed = name === "needles" ? 911 : 577;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const shade = () => {
      const l = 0.45 + rand() * 0.45;
      return `rgb(${Math.round(108 * l)},${Math.round(140 * l)},${Math.round(100 * l)})`;
    };
    // Sprays from the middle outwards, thinning at the rim, so each card reads as a tuft with a ragged edge.
    for (let i = 0; i < (name === "needles" ? 260 : 420); i++) {
      const a = rand() * Math.PI * 2,
        d = Math.sqrt(rand()) * size * 0.42,
        x = size / 2 + Math.cos(a) * d,
        y = size / 2 + Math.sin(a) * d * 0.9;
      ctx.fillStyle = ctx.strokeStyle = shade();
      if (name === "needles") {
        const g = a + (rand() - 0.5) * 1.2;
        ctx.lineWidth = 1.2 + rand();
        for (let k = 0; k < 7; k++) {
          const b = g + (k - 3) * 0.28,
            len = size * (0.05 + rand() * 0.05);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(b) * len, y + Math.sin(b) * len);
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.ellipse(
          x,
          y,
          size * (0.018 + rand() * 0.014),
          size * 0.012,
          rand() * Math.PI,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    textures.push(texture);
    output[name] = new THREE.MeshStandardMaterial({
      map: texture,
      alphaTest: 0.45,
      roughness: 0.95,
      vertexColors: true,
    });
  }
  // Roads lie on the terrain mesh, which only approximates the ground they were draped on.
  Object.assign(output.road, {
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  return {
    materials: output,
    dispose() {
      textures.forEach((t) => t.dispose());
      Object.values(output).forEach((m) => m.dispose());
    },
  };
}
