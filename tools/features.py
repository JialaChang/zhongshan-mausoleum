"""Bake the 1931 Ming city wall of Nanjing and the 中山大道 into scene coordinates for the page.

Inputs (cached in refs/dem/, fetched on first run): OpenStreetMap city wall ways, gate positions and the roads
of the 1929 state-funeral route (Overpass).
Output: public/terrain/features.json
  wall:  closed centre line [[x, dz], ...] (x east of the axis, dz south of the hall, metres)
  gates: [{name, s}] distance along the wall (from its first vertex) at which each gate stands
  roads: [{name, w, year, pts}] centre lines with width and opening year
  sites: {key: {x, dz, a, w, d}} centre, the angle of the footprint's long side from scene +x, and its size
  blocks: {x0, dz0, cell, nx, ny, data} where the city's houses stand: one byte per cell (row-major from
         (x0, dz0)), the density 0..255; 0 off the built-up city
  paths: {key: [[[x, dz], ...], ...]} lines: the 明孝陵 spirit way, its 寶城 ring, the 音樂台 lawn, 流徽湖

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

import base64

from terrain import CACHE, OUT, OVERPASS, axis_frame, fetch, join, water_mask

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
# 中山北路 → 中山路 → 中山東路 → 中山門 → 陵園大道, opened for the funeral of 1 June 1929. The city roads were
# laid out 40 m wide (a 10 m carriageway, 4 m planted islands, 6 m side lanes, 5 m pavements: 現代快報, 2012);
# today they are split carriageways, merged here into one centre line. The 陵園大道 widths are estimates.
ROADS = {
    # OSM name: (width m, year opened, name then)
    "中山北路": (40, 1929.0, "中山北路"), "中山路": (40, 1929.0, "中山路"), "中山东路": (40, 1929.0, "中山東路"),
    "中山门大街": (16, 1929.0, "陵園大道"), "陵园路": (12, 1929.0, "陵園大道"),
    # The rest of the city's new roads to 1937, by the year the 首都計畫 records list them (widths estimated).
    "中山南路": (40, 1931.0, "中正路"), "黄埔路": (18, 1929.5, "黃埔路"), "热河路": (18, 1930.5, "熱河路"),
    "白下路": (22, 1931.8, "白下路"), "太平南路": (22, 1931.5, "太平路"), "山西路": (18, 1931.5, "山西路"),
    "中华路": (28, 1932.6, "中華路"), "汉中路": (30, 1932.5, "漢中路"), "建康路": (22, 1934.5, "建康路"),
    "中央路": (30, 1934.5, "中央路"), "云南路": (18, 1934.5, "雲南路"), "云南北路": (18, 1934.5, "雲南路"),
    "长江路": (24, 1936.0, "國府路"),
}
ROUTE = {"中山北路", "中山路", "中山东路", "中山门大街", "陵园路"}
# Where a modern road runs on past its 1930s length: 中正路 reached only from 新街口 to 白下路.
NORTH_OF = {"中山南路": 32.0255}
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
        roads.append({"name": roads[-1]["name"], "w": 28, "year": ROAD_YEAR,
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


def densify(xy, step):
    out = [xy[0]]
    for a, c in zip(xy, xy[1:]):
        k = max(1, int(np.ceil(np.hypot(*(c - a)) / step)))
        out += [a + (c - a) * j / k for j in range(1, k + 1)]
    return np.array(out)


def road(name, xy):
    w, year, then = ROADS[name]
    xy = approximate_polygon(xy, 1.0)
    return {"name": then, "w": w, "year": year, "pts": np.round(xy, 1).tolist()}


def roads(scene):
    names = "|".join(ROADS)
    els = overpass("roads-1937.json", f'way[highway][name~"^({names})$"]({BBOX});')
    out, avenue, outer, split = [], [], [], {}
    for e in els:
        t = e.get("tags", {})
        if (
            e["type"] != "way"
            or t.get("highway") in ("construction", "footway", "steps", "path", "cycleway")
            or t["highway"].endswith("_link")
            or t.get("tunnel")
        ):
            continue
        name = t["name"]
        ll = np.array(line(e))
        if name not in ROUTE:
            la, lo = ll.mean(0)
            if not (CITY[0] < la < CITY[1] and CITY[2] < lo < CITY[3]) or la < NORTH_OF.get(name, 0):
                continue
        xy = np.array(scene(*ll.T)).T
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
        if t.get("oneway") == "yes":
            split.setdefault(name, []).append(xy)
        else:
            out.append(road(name, xy))
    # Of each split pair keep the carriageway that runs one way along the road (for the route, from 挹江門 south
    # and east to 中山門), moved half way towards the other.
    for name, ways in split.items():
        if name in ROUTE:
            axis = np.array([1.0, 1.0])
        else:
            allp = np.vstack(ways)
            axis = np.linalg.svd(allp - allp.mean(0))[2][0]
        fwd = [densify(w, 5) for w in ways if (w[-1] - w[0]) @ axis > 0]
        back = [densify(w, 5) for w in ways if (w[-1] - w[0]) @ axis <= 0]
        if not fwd or not back:
            out += [road(name, w) for w in ways]
            continue
        for side, other in ((fwd, back), (back, fwd)):
            pool = np.vstack(other)
            for w in side:
                d = np.hypot(*(w[:, None] - pool[None]).transpose(2, 0, 1))
                k = d.argmin(1)
                near = (d[np.arange(len(w)), k] < 40)[:, None]
                if side is fwd:
                    out.append(road(name, w + np.where(near, (pool[k] - w) / 2, 0)))
                elif not near.any():
                    out.append(road(name, w[::-1]))  # a stretch mapped one way only
    # Close the short breaks the cuts and merges leave between pieces of one road.
    for r in out:
        ends = [q["pts"][-1] for q in out if q is not r and q["name"] == r["name"] and q["w"] == r["w"]]
        d = [np.hypot(*np.subtract(r["pts"][0], e)) for e in ends]
        if d and 1 < min(d) < 150:
            r["pts"].insert(0, ends[int(np.argmin(d))])
    out = [r for r in out if np.hypot(*np.diff(r["pts"], axis=0).T).sum() > 25]
    # 陵園路 comes in pieces; joined, it runs on from 中山門大街 to the site.
    (ln,) = join(avenue)
    lingyuan = approach(np.array(scene(*np.array(ln).T)).T)
    out.append(road("陵园路", lingyuan))
    # 中山門大街 from the gate to the fork, ending where 陵園路 begins.
    pieces = [np.array(scene(*np.array(ln).T)).T for ln in join(outer)]
    xy = min(pieces, key=lambda p: p[:, 0].min())  # the piece that starts at the gate
    k = int(np.argmin(np.hypot(*(xy - lingyuan[0]).T)))
    out.append(road("中山门大街", np.vstack([xy[:k], lingyuan[:1]])))
    print(f"roads: {len(out)} ways, {sum(len(r['pts']) for r in out)} vertices")
    return out


# Buildings round Zijin Mountain, by OSM way (footprint) or node (point); a (lat, lon) is an estimate where OSM
# has nothing: 光華亭 on the knoll east of 流徽湖, 藏經樓 west of 靈谷寺.
SITES = {
    "xiamafang": ("n", 8040236605), "dajinmen": ("w", 859643790), "sifangcheng": ("w", 743687352),
    "wenwufangmen": ("w", 743687351), "steleHall": ("w", 743687350), "xiangdian": ("w", 859643765),
    "neihongmen": ("w", 1434634313), "minglou": ("w", 380923042), "wuliangdian": ("w", 606870222),
    "songfengge": ("w", 606870223), "lingguta": ("w", 704448441), "hongshanmen": ("n", 5752825678),
    "linggusi": ("w", 1088448627), "yinyuetai": ("w", 141915419), "liuhuixie": ("w", 1056198816),
    "yangzhiting": ("n", 5750575678), "xingjianting": ("n", 11886580907), "meilinggong": ("w", 338667850),
    "observatory": ("w", 256405122), "yongmulu": ("n", 5755478761), "boai": ("n", 12345226894),
    "guanghuating": (32.0551, 118.8575), "cangjinglou": (32.0598, 118.8565),
}
PATHS = {"shendao": [249355082, 249355083, 52508833], "baocheng": [380923041], "yinyuetai": [141915419],
         "liuhuihu": [1056198816]}


def sites_and_paths(scene):
    refs = {v for v in SITES.values() if isinstance(v[0], str)} | {("w", i) for v in PATHS.values() for i in v}
    q = "".join(f"{'node' if t == 'n' else 'way'}({i});" for t, i in sorted(refs))
    els = {(e["type"][0], e["id"]): e for e in overpass("sites.json", q)}
    assert set(els) == refs, f"missing OSM elements: {refs - set(els)}"

    def xy(pts):
        x, z = scene(np.array([p[0] for p in pts]), np.array([p[1] for p in pts]))
        return np.stack([x, z], 1)

    sites = {}
    for key, ref in SITES.items():
        if not isinstance(ref[0], str):
            (x, z), = xy([ref])
            sites[key] = {"x": round(float(x), 1), "dz": round(float(z), 1), "a": 0, "w": 0, "d": 0}
            continue
        e = els[ref]
        if ref[0] == "n":
            (x, z), = xy([(e["lat"], e["lon"])])
            sites[key] = {"x": round(float(x), 1), "dz": round(float(z), 1), "a": 0, "w": 0, "d": 0}
            continue
        p = xy(line(e))[:-1]
        c = p.mean(0)
        # The footprint's main axes, and its extent along them.
        _, _, vt = np.linalg.svd(p - c)
        u = (p - c) @ vt.T
        lo, hi = u.min(0), u.max(0)
        c = c + ((lo + hi) / 2) @ vt
        a = float(np.arctan2(vt[0, 1], vt[0, 0]))
        a = (a + np.pi / 2) % np.pi - np.pi / 2
        sites[key] = {"x": round(float(c[0]), 1), "dz": round(float(c[1]), 1), "a": round(a, 3),
                      "w": round(float(hi[0] - lo[0]), 1), "d": round(float(hi[1] - lo[1]), 1)}
    paths = {}
    for key, ways in PATHS.items():
        lines = join([line(els[("w", i)]) for i in ways])
        paths[key] = [np.round(approximate_polygon(xy(p), 0.5), 1).tolist() for p in lines]
    return sites, paths


# How closely the 1930s city was built up, by quarter (estimated from maps of the period): densest in the old
# city south of 白下路 and round 夫子廟 and 門西, thinning north past 新街口 and 鼓樓 to fields and gardens; the
# 明故宮 ground was ruins and the 1929 airfield. (lat, lon, density 0..1, radius m)
QUARTERS = [
    (32.021, 118.788, 1.0, 2000), (32.020, 118.768, 0.9, 1400), (32.036, 118.780, 0.8, 1300),
    (32.046, 118.786, 0.65, 1100), (32.060, 118.778, 0.45, 1100), (32.085, 118.750, 0.3, 900),
]
VOIDS = [(32.040, 118.812, 1000), (32.072, 118.796, 500)]  # 明故宮 and its airfield; 北極閣 and 雞鳴寺
BASE = 0.08
CELL = 30.0


def blocks(real, wall_xy, rs):
    lo, hi = wall_xy.min(0) - CELL, wall_xy.max(0) + CELL
    nx, ny = (int(v) for v in np.ceil((hi - lo) / CELL))
    to_px = lambda x, z: ((x - lo[0]) / CELL, (z - lo[1]) / CELL)  # noqa: E731
    inside = Image.new("L", (nx, ny), 0)
    ImageDraw.Draw(inside).polygon([to_px(*p) for p in wall_xy], fill=255)
    keep = np.asarray(inside) > 0
    # Not on the roads, which the houses face; not in the water.
    road = Image.new("L", (nx, ny), 0)
    d = ImageDraw.Draw(road)
    for r in rs:
        d.line([to_px(*p) for p in r["pts"]], fill=255, width=max(1, round((r["w"] + 4) / CELL)))
    keep &= np.asarray(road) == 0
    _, scene = axis_frame()

    def ll_px(lat, lon):
        x, z = scene(lat, lon)
        return to_px(float(x), float(z))

    keep &= ~water_mask((ny, nx), ll_px)
    keep = nd.binary_erosion(keep, iterations=1)  # a margin inside the wall
    xs = lo[0] + (np.arange(nx) + 0.5) * CELL
    zs = lo[1] + (np.arange(ny) + 0.5) * CELL
    X, Z = np.meshgrid(xs, zs)
    lat, lon = real(X, Z)
    m_lat, m_lon = 111_000.0, 111_000.0 * np.cos(np.radians(32.05))
    dist = lambda a, b: np.hypot((lat - a) * m_lat, (lon - b) * m_lon)  # noqa: E731
    dens = np.full(X.shape, BASE)
    for a, b, w, r in QUARTERS:
        dens = np.maximum(dens, w * np.exp(-((dist(a, b) / r) ** 2)))
    for a, b, r in VOIDS:
        dens *= 1 - 0.9 * np.exp(-((dist(a, b) / r) ** 2))
    data = np.where(keep, np.clip(dens * 255, 1, 255), 0).astype(np.uint8)
    print(f"blocks: {nx} x {ny} cells, {(data > 0).sum()} built")
    return {"x0": round(float(lo[0]), 1), "dz0": round(float(lo[1]), 1), "cell": CELL, "nx": nx, "ny": ny,
            "data": base64.b64encode(data.tobytes()).decode()}


def main():
    real, scene = axis_frame()
    xy = np.round(wall(scene), 1)
    rs = roads(scene)
    sites, paths = sites_and_paths(scene)
    data = {"wall": xy.tolist(), "gates": gates(scene, xy, rs), "roads": rs, "sites": sites, "paths": paths,
            "blocks": blocks(real, xy, rs)}
    (OUT / "features.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    sys.exit(main())
