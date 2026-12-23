"""Bake the Zijin Mountain / Nanjing terrain around the mausoleum into heightmap PNGs for the page.

Inputs (cached in refs/dem/, fetched on first run):
- AWS Terrain Tiles, terrarium encoding, zoom 13 (~16 m): elevation.
- OpenStreetMap water polygons (Overpass): lakes and rivers.
Output: public/terrain/{core,far}.png, {core,far}-water.png and meta.json.

Each PNG is a grid in *world* coordinates (x east of the axis, z south of the hall), so the page only
interpolates. In {name}.png R,G hold the ground height as uint16 decimetres offset by +200 m and B the water
cover (0-255). In {name}-water.png R,G hold the water surface the same way (0 = no water).

Run: python3 tools/terrain.py   (Pillow, numpy, scipy)
"""

import json
import math
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import scipy.ndimage as nd
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "refs" / "dem"
OUT = ROOT / "public" / "terrain"

# Real positions from OpenStreetMap (building centroids).
HALL = (32.06438, 118.84829)
BOAI = (32.05877, 118.84865)
# The same landmarks in the scene (src/heritage/site.ts): hall height, and distance south of the hall along the axis.
HALL_Y = 71.32
GATE_DZ = 231.74
BOAI_DZ = 425.94

ZOOM = 13
TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
OVERPASS = "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
# 1931 base: rivers plus the lakes that already existed; modern reservoirs and new lakes are left out.
OLD_LAKES = {"玄武湖", "莫愁湖", "前湖", "琵琶湖", "月牙湖"}

GRIDS = {"core": (3200.0, 257), "far": (12000.0, 193)}  # half extent (m), samples per side


def tile_xy(lat, lon):
    n = 2**ZOOM
    x = (lon + 180) / 360 * n
    y = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def fetch(url, path, data=None):
    """Download once into the cache; busy Overpass servers are retried."""
    if path.exists():
        return
    part = path.with_suffix(".part")
    cmd = ["curl", "-sf", "-m", "300", "-A", "heritage-research/1.0", "-o", str(part), url]
    if data:
        cmd[1:1] = ["--data-urlencode", "data=" + data]
    for attempt in range(4):
        if subprocess.run(cmd).returncode == 0:
            part.rename(path)
            return
        time.sleep(30 * (attempt + 1))
    sys.exit(f"download failed: {url}")


def mosaic():
    (CACHE / "z13").mkdir(parents=True, exist_ok=True)
    cx, cy = (int(v) for v in tile_xy(*HALL))
    R = 4
    H = np.zeros(((2 * R + 1) * 256,) * 2)
    for i, x in enumerate(range(cx - R, cx + R + 1)):
        for j, y in enumerate(range(cy - R, cy + R + 1)):
            p = CACHE / "z13" / f"{x}_{y}.png"
            fetch(TILE_URL.format(z=ZOOM, x=x, y=y), p)
            a = np.asarray(Image.open(p).convert("RGB")).astype(float)
            H[j * 256 : (j + 1) * 256, i * 256 : (i + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    to_px = lambda lat, lon: tuple((v - (c - R)) * 256 for v, c in zip(tile_xy(lat, lon), (cx, cy)))
    return np.maximum(H, 0), to_px


def rings(el):
    """Outer and inner rings of a way or multipolygon, with member ways joined end to end."""
    if el["type"] == "way":
        return [[(p["lat"], p["lon"]) for p in el["geometry"]]], []
    out = {"outer": [], "inner": []}
    for m in el.get("members", []):
        if m.get("role") in out and m.get("geometry"):
            out[m["role"]].append([(p["lat"], p["lon"]) for p in m["geometry"]])
    return join(out["outer"]), join(out["inner"])


def join(parts):
    parts, done = [p[:] for p in parts], []
    while parts:
        ring = parts.pop()
        grew = True
        while ring[0] != ring[-1] and grew:
            grew = False
            for k, p in enumerate(parts):
                if p[0] == ring[-1]:
                    ring += p[1:]
                elif p[-1] == ring[-1]:
                    ring += p[::-1][1:]
                elif p[-1] == ring[0]:
                    ring = p + ring[1:]
                elif p[0] == ring[0]:
                    ring = p[::-1] + ring[1:]
                else:
                    continue
                parts.pop(k)
                grew = True
                break
        done.append(ring)
    return done


def water_mask(shape, to_px):
    path = CACHE / "water.json"
    q = (
        "[out:json][timeout:180];(way[natural=water](31.947,118.71,32.182,118.987);"
        "relation[natural=water](31.947,118.71,32.182,118.987););out geom;"
    )
    fetch(OVERPASS, path, q)
    img = Image.new("L", shape[::-1], 0)
    d = ImageDraw.Draw(img)
    for el in json.loads(path.read_text())["elements"]:
        t = el.get("tags", {})
        if not (t.get("water") == "river" or t.get("name") in OLD_LAKES):
            continue
        outer, inner = rings(el)
        for ring, v in [(r, 255) for r in outer] + [(r, 0) for r in inner]:
            if len(ring) > 2:
                d.polygon([to_px(*p) for p in ring], fill=v)
    return np.asarray(img) > 0


def axis_frame():
    """Maps between the scene's (x, dz) and real (lat, lon); the scene axis runs from 博愛坊 to the hall."""
    m_lat = 111_000.0
    m_lon = m_lat * math.cos(math.radians(HALL[0]))
    de, dn = (BOAI[1] - HALL[1]) * m_lon, (BOAI[0] - HALL[0]) * m_lat
    boai_real = math.hypot(de, dn)
    north = np.array([-de, -dn]) / boai_real  # unit vector up the axis
    east = np.array([north[1], -north[0]])
    k = (boai_real - GATE_DZ) / (BOAI_DZ - GATE_DZ)
    ease = 300.0

    def warp(d):
        """The scene shortens the tomb road between the gate and 博愛坊; stretch it back, easing out south of it."""
        d = np.asarray(d, float)
        a = np.where(d > GATE_DZ, GATE_DZ + k * (np.minimum(d, BOAI_DZ) - GATE_DZ), d)
        t = np.clip(d - BOAI_DZ, 0, ease)
        a = a + np.where(d > BOAI_DZ, k * t + (1 - k) * t * t / (2 * ease), 0)
        return a + np.where(d > BOAI_DZ + ease, d - BOAI_DZ - ease, 0)

    def real(x, dz):
        along = warp(dz)
        e = x * east[0] - along * north[0]
        n = x * east[1] - along * north[1]
        return HALL[0] + n / m_lat, HALL[1] + e / m_lon

    table = np.linspace(-20000, 20000, 40001)
    along_of = warp(table)

    def scene(lat, lon):
        """Inverse of real: (x, dz) in the scene of a real position."""
        e, n = (np.asarray(lon) - HALL[1]) * m_lon, (np.asarray(lat) - HALL[0]) * m_lat
        return e * east[0] + n * east[1], np.interp(-(e * north[0] + n * north[1]), along_of, table)

    print(f"axis bearing {math.degrees(math.atan2(north[0], north[1])):.2f} deg, road stretch {k:.2f}")
    return real, scene


def main():
    H, to_px = mosaic()
    water = water_mask(H.shape, to_px)
    real, _ = axis_frame()
    hall_px = to_px(*HALL)
    hall_asl = nd.map_coordinates(H, [[hall_px[1]], [hall_px[0]]], order=1)[0]
    offset = hall_asl - HALL_Y
    print(f"hall {hall_asl:.1f} m ASL; world y = ASL - {offset:.1f}")
    # Water surfaces: one level per connected body, from the median of its (flattened) DEM cells.
    lab, n = nd.label(water)
    # The far grid's 125 m cells draw a river narrower than a few cells (秦淮河, the moats) as square blots: it
    # keeps only the wide water (長江, the lakes). The mask's pixels are about 16 m.
    wide = nd.binary_opening(water, iterations=4)
    level = np.zeros(n + 1)
    level[1:] = nd.median(H, lab, range(1, n + 1))
    OUT.mkdir(parents=True, exist_ok=True)
    meta = {"offset": round(float(offset), 2)}
    for name, (half, size) in GRIDS.items():
        step = 2 * half / (size - 1)
        src = nd.gaussian_filter(H, step / 16 / 2.5) if step > 40 else H
        g = np.linspace(-half, half, size)
        X, Z = np.meshgrid(g, g)
        lat, lon = real(X, Z)
        px = np.array([to_px(a, b) for a, b in zip(lat.ravel(), lon.ravel())]).T
        h = nd.map_coordinates(src, [px[1], px[0]], order=1).reshape(size, size)
        # Water cover of each vertex's cell, from the OSM mask blurred to the grid spacing.
        mask = wide if name == "far" else water
        cover = nd.gaussian_filter(mask.astype(float), step / 16 / 2)
        c = nd.map_coordinates(cover, [px[1], px[0]], order=1).reshape(size, size)
        iy = np.clip(px[1].round().astype(int), 0, H.shape[0] - 1)
        ix = np.clip(px[0].round().astype(int), 0, H.shape[1] - 1)
        wl = nd.grey_dilation(lab * mask, size=9)[iy, ix].reshape(size, size)
        c = np.where(wl > 0, c, 0)
        surface = np.where(wl > 0, level[wl], 0)
        # The bed slopes with the water cover, so the shoreline (where land meets the surface) runs between grid points.
        h = np.where(c > 0, h * (1 - c) + (surface - 2.5) * c, h) - offset
        # The surface reaches one cell past the water so the terrain, not the grid, cuts the shore.
        surface = np.where(c > 0.02, surface - offset + 200, 0)
        surface = np.maximum(surface, nd.grey_dilation(surface, size=3) * (surface == 0))
        v = np.clip(np.round((h + 200) * 10), 0, 65535).astype(np.uint32)
        rgb = np.stack([v >> 8, v & 255, np.round(c * 255)], -1).astype(np.uint8)
        Image.fromarray(rgb, "RGB").save(OUT / f"{name}.png", optimize=True)
        w = np.round(surface * 10).astype(np.uint32)
        rgb = np.stack([w >> 8, w & 255, np.zeros_like(w)], -1).astype(np.uint8)
        Image.fromarray(rgb, "RGB").save(OUT / f"{name}-water.png", optimize=True)
        wet = c > 0.5
        print(name, size, f"{step:.1f} m", f"{h.min():.0f}..{h.max():.0f}", f"water {wet.mean():.1%}")
        meta[name] = {"half": half, "size": size}
    (OUT / "meta.json").write_text(json.dumps(meta) + "\n")


if __name__ == "__main__":
    sys.exit(main())
