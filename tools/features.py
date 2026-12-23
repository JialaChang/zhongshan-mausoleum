"""Bake the 1931 Ming city wall of Nanjing and the 中山大道 into scene coordinates for the page.

Inputs (cached in refs/dem/, fetched on first run): OpenStreetMap city wall ways, gate positions and the roads
of the 1929 state-funeral route (Overpass).
Output: public/terrain/features.json
  wall:  closed centre line [[x, dz], ...] (x east of the axis, dz south of the hall, metres)
  gates: [{name, s}] distance along the wall (from its first vertex) at which each gate stands
  roads: [{name, w, year, pts}] centre lines with width and opening year

The wall still stands for most of its length; the stretches pulled down after 1949 (south of 水西門 to 中華門,
and 東水關 by 通濟門 to 光華門) are filled in from the moat and the gate sites (estimated).

Run: python3 tools/features.py   (numpy, scipy, scikit-image; uses terrain.py)
"""

import json
import sys

import numpy as np
import scipy.ndimage as nd
from PIL import Image, ImageDraw
from skimage.measure import approximate_polygon, find_contours

from terrain import CACHE, OUT, OVERPASS, axis_frame, fetch, join

BBOX = "31.947,118.71,32.182,118.987"
CITY = (31.99, 32.13, 118.72, 118.84)  # lat, lon range of the Ming capital wall

# Demolished stretches, inside the moat (外秦淮河) and through the gate sites; estimated.
FILLS = [
    # 水西門 south to the south-west corner, then east to 中華門.
    [(32.0280, 118.7643), (32.0250, 118.7638), (32.0215, 118.7633), (32.0185, 118.7630), (32.0168, 118.7640), (32.0162, 118.7668), (32.0160, 118.7700),
     (32.0157, 118.7735), (32.0151, 118.7762)],
    # A break under 九華山, between 台城 and 太平門.
    [(32.06217, 118.80460), (32.06006, 118.80757)],
    # 東水關 east past 通濟門 to 光華門 and the foot of the east wall.
    [(32.0251, 118.7932), (32.0256, 118.7960), (32.0262, 118.7990), (32.0252, 118.8040), (32.0243, 118.8090),
     (32.0238, 118.8127)],
]
# The two gates on the funeral route, both widened to three arches for it in 1928–29.
GATES = {"挹江門": (32.08871, 118.74161), "中山門": (32.04085, 118.82211)}
# 中山北路 → 中山路 → 中山東路 → 中山門 → 陵園大道, opened for the funeral of 1 June 1929. Widths are estimates:
# the city roads were laid out 40 m between building lines with the carriageway in the middle.
ROADS = {"中山北路": 24, "中山路": 24, "中山东路": 24, "中山门大街": 16, "陵园路": 12}
ROAD_NAMES = {"中山北路": "中山北路", "中山路": "中山路", "中山东路": "中山東路", "中山门大街": "陵園大道", "陵园路": "陵園大道"}
ROAD_YEAR = 1929.0
PLAZA_DZ = 470.9  # the south tip of the half-moon plaza (site.ts: LM.hall.s)
PX = 5.0  # wall raster, metres per pixel


def overpass(name, query):
    path = CACHE / name
    fetch(OVERPASS, path, f"[out:json][timeout:180];({query});out geom;")
    return json.loads(path.read_text())["elements"]


def line(el):
    return [(p["lat"], p["lon"]) for p in el["geometry"]]


def wall(scene):
    els = overpass(
        "walls.json",
        f"way[barrier=city_wall]({BBOX});way[historic=citywalls]({BBOX});",
    )
    # Only the capital's wall; outlying fragments (the outer earthwork, other towns) are left out.
    inside = lambda ln: all(CITY[0] < la < CITY[1] and CITY[2] < lo < CITY[3] for la, lo in ln)
    lines = [ln for ln in (line(e) for e in els if e["type"] == "way") if inside(ln)] + FILLS
    lines = [np.array(scene(*np.array(ln).T)).T for ln in lines]
    # Short breaks cut for modern roads close with a straight join: pair loose ends less than 250 m apart.
    pts = np.concatenate(lines)
    owner = np.concatenate([[i] * len(ln) for i, ln in enumerate(lines)])
    ends = []
    for i, ln in enumerate(lines):
        for e in (ln[0], ln[-1]):
            d = np.hypot(*(pts - e).T)
            if not np.any((d < 25) & (owner != i)):
                ends.append(e)
    joins = [np.array([a, b]) for i, a in enumerate(ends) for b in ends[i + 1 :] if np.hypot(*(b - a)) < 250]
    lines += joins
    # Raster the lines as a band, fill the city inside, and trace the band's centre as one ring.
    lo = pts.min(0) - 200
    size = np.ceil((pts.max(0) + 200 - lo) / PX).astype(int)
    img = Image.new("L", tuple(int(v) for v in size), 0)
    d = ImageDraw.Draw(img)
    for ln in lines:
        d.line([tuple((p - lo) / PX) for p in ln], fill=255, width=7)
    city = nd.binary_fill_holes(np.asarray(img) > 0)
    city = nd.binary_erosion(city, iterations=3)
    city = nd.binary_opening(city, structure=np.ones((3, 3)), iterations=6)
    lab, n = nd.label(city)
    city = lab == 1 + np.argmax(nd.sum(city, lab, range(1, n + 1)))
    ring = max(find_contours(city.astype(float), 0.5), key=len)
    ring = approximate_polygon(ring, 1.2)[:-1]
    xy = ring[:, ::-1] * PX + lo
    print(f"wall: {len(lines) - len(FILLS) - len(joins)} ways, {len(joins)} joins, "
          f"{len(xy)} vertices, {np.hypot(*np.diff(np.vstack([xy, xy[:1]]), axis=0).T).sum() / 1000:.1f} km")
    return xy


def gates(scene, ring, roads):
    """Each gate stands where the funeral road passes through the wall: the mean of the crossings (one per
    carriageway) near the gate's mapped position, as a distance along the ring."""
    closed = np.vstack([ring, ring[:1]])
    acc = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(closed, axis=0).T))])
    out = []
    for name, ll in GATES.items():
        g = np.array(scene(*ll))
        hits = []
        for r in roads:
            pts = np.array(r["pts"])
            for p, q in zip(pts, pts[1:]):
                for k, (a, c) in enumerate(zip(closed, closed[1:])):
                    m = np.array([q - p, a - c]).T
                    if abs(np.linalg.det(m)) < 1e-9:
                        continue
                    t, u = np.linalg.solve(m, a - p)
                    if 0 <= t <= 1 and 0 <= u <= 1 and np.hypot(*(p + t * (q - p) - g)) < 120:
                        hits.append(acc[k] + u * (acc[k + 1] - acc[k]))
        if not hits:
            # The mapped road may stop either side of the gate passage: take the nearest point of the wall.
            d = [np.hypot(*(a + np.clip(np.dot(g - a, c - a) / np.dot(c - a, c - a), 0, 1) * (c - a) - g))
                 for a, c in zip(closed, closed[1:])]
            k = int(np.argmin(d))
            a, c = closed[k], closed[k + 1]
            hits = [acc[k] + np.clip(np.dot(g - a, c - a) / np.dot(c - a, c - a), 0, 1) * (acc[k + 1] - acc[k])]
        gs = float(np.mean(hits))
        out.append({"name": name, "s": round(gs, 1)})
        print(f"gate {name}: {len(hits)} road crossings")
        # Modern junctions crowd the gate; within 150 m the carriageways are led straight through its arches.
        k = int(np.searchsorted(acc, gs)) - 1
        t = (closed[k + 1] - closed[k]) / (acc[k + 1] - acc[k])
        at, normal = closed[k] + t * (gs - acc[k]), np.array([t[1], -t[0]])
        roads[:] = [r2 for r in roads for r2 in through(r, at, normal)]
        roads.append({"name": roads[-1]["name"], "w": 16, "year": ROAD_YEAR,
                      "pts": np.round([at - normal * 45, at + normal * 45], 1).tolist()})
    return out


def through(road, at, normal, reach=150):
    """Split a road around a gate at `at`, leading each cut end to the gate passage on its side."""
    pts = np.array(road["pts"])
    keep = np.hypot(*(pts - at).T) > reach
    if keep.all():
        return [road]
    out = []
    for run in np.split(np.arange(len(pts)), np.flatnonzero(np.diff(keep.astype(int))) + 1):
        if not keep[run[0]]:
            continue
        seg = [pts[i] for i in run]
        side = lambda p: np.sign(np.dot(p - at, normal)) or 1.0
        if run[0] > 0:
            seg.insert(0, at + normal * side(seg[0]) * 40)
        if run[-1] < len(pts) - 1:
            seg.append(at + normal * side(seg[-1]) * 40)
        out.append({**road, "pts": np.round(seg, 1).tolist()})
    return out


def approach(xy):
    """The modern road passes the site; the 1929 avenue ended at the tip of the half-moon plaza, which the
    scene places PLAZA_DZ south of the hall. Cut the road where it nears the site and curve it in from the south."""
    if np.hypot(*xy[0]) < np.hypot(*xy[-1]):
        xy = xy[::-1]
    xy = xy[xy[:, 1] > PLAZA_DZ + 150]
    p0, q = xy[-1], np.array([0.0, PLAZA_DZ + 2])
    t0 = (xy[-1] - xy[-2]) / np.hypot(*(xy[-1] - xy[-2]))
    L = np.hypot(*(q - p0)) / 3
    c = [p0, p0 + t0 * L, q + np.array([0.0, L]), q]
    u = np.linspace(0, 1, 24)[1:, None]
    curve = (1 - u) ** 3 * c[0] + 3 * (1 - u) ** 2 * u * c[1] + 3 * (1 - u) * u**2 * c[2] + u**3 * c[3]
    return np.vstack([xy, curve])


def road(name, xy, oneway):
    w = ROADS[name] * (0.55 if oneway else 1)
    xy = approximate_polygon(xy, 1.0)
    return {"name": ROAD_NAMES[name], "w": w, "year": ROAD_YEAR, "pts": np.round(xy, 1).tolist()}


def roads(scene):
    names = "|".join(ROADS)
    els = overpass("roads.json", f'way[highway][name~"^({names})$"]({BBOX});')
    out, avenue, outer = [], [], []
    for e in els:
        t = e.get("tags", {})
        if (
            e["type"] != "way"
            or t.get("highway") in ("construction", "footway", "steps", "path", "cycleway")
            or t["highway"].endswith("_link")
            or t.get("tunnel")
        ):
            continue
        xy = np.array(scene(*np.array(line(e)).T)).T
        name = t["name"]
        # The 1929 陵園大道 was one carriageway: keep the eastbound one of 中山門大街 (the westbound swings
        # far north outside the gate) and later cut it at the turn to the mausoleum.
        if name == "中山门大街":
            if xy[-1, 0] > xy[0, 0]:
                outer.append(line(e))
            continue
        if name == "陵园路":
            if t["highway"] != "service":
                avenue.append(line(e))
            continue
        out.append(road(name, xy, t.get("oneway") == "yes"))
    # 陵園路 comes in pieces; joined, it runs on from 中山門大街 to the site.
    (ln,) = join(avenue)
    lingyuan = approach(np.array(scene(*np.array(ln).T)).T)
    out.append(road("陵园路", lingyuan, False))
    # 中山門大街 from the gate to the fork, ending where 陵園路 begins.
    pieces = [np.array(scene(*np.array(ln).T)).T for ln in join(outer)]
    xy = min(pieces, key=lambda p: p[:, 0].min())  # the piece that starts at the gate
    k = int(np.argmin(np.hypot(*(xy - lingyuan[0]).T)))
    out.append(road("中山门大街", np.vstack([xy[:k], lingyuan[:1]]), False))
    print(f"roads: {len(out)} ways, {sum(len(r['pts']) for r in out)} vertices")
    return out


def main():
    _, scene = axis_frame()
    xy = np.round(wall(scene), 1)
    rs = roads(scene)
    data = {"wall": xy.tolist(), "gates": gates(scene, xy, rs), "roads": rs}
    (OUT / "features.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    sys.exit(main())
