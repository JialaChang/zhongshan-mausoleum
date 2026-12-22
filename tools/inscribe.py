"""Build the inscription textures in public/inscriptions from the reference photos.

Each inscription is rectified, its gilded characters are isolated by colour and composited onto a clean
stone plaque, so the calligraphy stays the real one. Usage: python3 tools/inscribe.py [name,name,...]
Needs numpy, scipy, Pillow and opencv-python-headless (stele only).
"""

import numpy as np
from PIL import Image, ImageFilter, ImageDraw
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
R = ROOT / "refs" / "hires"
OUT = ROOT / "public" / "inscriptions"


def coeffs(src_quad, w, h):
    dst = [(0, 0), (w, 0), (w, h), (0, h)]
    A = []
    B = []
    for (x, y), (X, Y) in zip(dst, src_quad):
        A += [[x, y, 1, 0, 0, 0, -X * x, -X * y], [0, 0, 0, x, y, 1, -Y * x, -Y * y]]
        B += [X, Y]
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()


def gold_mask(img, t0, t1, mode="warm"):
    a = np.asarray(img).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    if mode == "carved_gold":
        # Filter out the cold stone and the dark lip of the incised letters.
        from scipy.ndimage import gaussian_filter

        luma = 0.30 * r + 0.59 * g + 0.11 * b
        score = (r + g) * 0.5 - b + 0.28 * (luma - gaussian_filter(luma, 23))
    elif mode == "row_gold":
        # Stone shifts from shaded grey to pale pink down the face.
        # Estimate its colour separately on each scanline.
        yellow = r - b
        stone_colour = np.percentile(yellow, 25, axis=1, keepdims=True)
        score = yellow - stone_colour
    elif mode == "bright_gold":
        score = g + 0.3 * (g - b)
    elif mode == "flat":
        # flatten uneven lighting (divide by a heavy blur), then gilding = warm and bright
        def blur3(x, rad):
            return np.asarray(
                Image.fromarray(np.clip(x, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(rad))
            ).astype(float)

        rad = max(a.shape[:2]) / 10
        n = a / np.maximum(blur3(a, rad), 1) * 170
        r, g, b = n[..., 0], n[..., 1], n[..., 2]
        score = ((r + g) / 2 - b) + 0.35 * ((0.3 * r + 0.59 * g + 0.11 * b) - 170)
    elif mode == "lum":
        score = 0.3 * r + 0.59 * g + 0.11 * b  # over-exposed gilding: simply the brightest
    elif mode == "abs":
        score = ((r + g) / 2 - b) + 0.5 * ((0.3 * r + 0.59 * g + 0.11 * b) - 200)  # bright, warm gilding vs. grey stone
    elif mode == "warm":
        score = (r + g) / 2 - b  # gilding is warm; granite is neutral grey
    else:
        # pale gilding: brighter and slightly warmer than the stone just around it
        lum = 0.3 * r + 0.59 * g + 0.11 * b
        warm = (r + g) / 2 - b

        def blur(x, rad):
            return np.asarray(
                Image.fromarray(np.clip(x, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(rad))
            ).astype(float)

        rad = max(a.shape[:2]) / 12
        score = (lum - blur(lum, rad)) + 1.2 * (warm - blur(warm + 20, rad) + 20)
    m = np.clip((score - t0) / (t1 - t0), 0, 1)
    return Image.fromarray((m * 255).astype(np.uint8))


def stone(w, h, base, seed):
    rng = np.random.default_rng(seed)
    c = np.array(Image.new("RGB", (1, 1), base).getpixel((0, 0)), float)
    n = (
        rng.normal(0, 9, (h, w, 1))
        + np.asarray(
            Image.fromarray((rng.random((h // 24 + 1, w // 24 + 1)) * 255).astype(np.uint8)).resize(
                (w, h), Image.BICUBIC
            )
        )[..., None]
        / 255
        * 14
        - 7
    )
    return Image.fromarray(np.clip(c + n, 0, 255).astype(np.uint8))


def make(
    name, src, quad, size, base, t=(22, 55), frame=True, seed=1, mode="warm", scale=3, inset=0.0, minarea=0.0, erase=()
):
    w, h = size
    if mode == "traced":
        # Render the reviewed outlines with antialiased edges at the plaque's scale.
        from io import BytesIO
        import subprocess

        svg = ROOT / "tools" / "lettering" / (name + ".svg")
        result = subprocess.run(
            ["rsvg-convert", "--width", str(w), "--height", str(h), "--keep-aspect-ratio", str(svg)],
            check=True,
            capture_output=True,
        )
        m = Image.open(BytesIO(result.stdout)).convert("RGBA").getchannel("A")
    else:
        im = Image.open(R / src).convert("RGB")
        rect = im.transform(
            (w // scale, h // scale), Image.PERSPECTIVE, coeffs(quad, w // scale, h // scale), Image.BICUBIC
        )
        m = (
            gold_mask(rect, *t, mode=mode)
            .filter(ImageFilter.MedianFilter(3))
            .resize((w, h), Image.LANCZOS)
            .filter(ImageFilter.GaussianBlur(1.6 if scale > 1 else 1.0))
        )
        m = m.point(lambda v: 0 if v < 90 else 255 if v > 150 else int((v - 90) * 255 / 60))
    import scipy.ndimage as nd

    a = np.asarray(m).astype(float)
    if inset:  # the plaque's own border mouldings are not characters
        ix, iy = int(w * inset), int(h * inset)
        a[:iy] = 0
        a[-iy:] = 0
        a[:, :ix] = 0
        a[:, -ix:] = 0
    # Exclude the mouldings and patches of sunlit stone between the characters.
    regions = {
        "minsheng": [(0.045, 0.075, 0.44, 0.94), (0.61, 0.085, 0.96, 0.94)],
        "minzu": [(0.045, 0.075, 0.48, 0.935), (0.59, 0.10, 0.95, 0.935)],
    }
    if name in regions:
        inside = np.zeros(a.shape, dtype=bool)
        for left, top, right, bottom in regions[name]:
            inside[round(top * h) : round(bottom * h), round(left * w) : round(right * w)] = True
        a[~inside] = 0
    if minarea:  # drop specks: keep only stroke-sized blobs
        lab, n = nd.label(a > 128)
        sizes = nd.sum(a > 128, lab, range(1, n + 1))
        keep = np.isin(lab, 1 + np.nonzero(sizes >= minarea * w * h)[0])
        a = np.where(nd.binary_dilation(keep, iterations=3), a, 0)
    for x0, y0, x1, y1 in erase:
        a[int(y0 * h) : int(y1 * h), int(x0 * w) : int(x1 * w)] = 0
    m = Image.fromarray(a.astype(np.uint8))
    if name != "stele" and mode != "traced":
        # Remove narrow spurs, then bridge small breaks along the gilded strokes.
        radius = 2 * max(1, round(min(w, h) / 200)) + 1
        m = m.filter(ImageFilter.MinFilter(radius)).filter(ImageFilter.MaxFilter(radius))
        m = m.filter(ImageFilter.MaxFilter(radius)).filter(ImageFilter.MinFilter(radius))
    elif name == "stele":
        # Preserve the bevel of the shallow relief. The gold coverage alone
        # merges neighbouring strokes where the photograph has warm shadows.
        lum = np.asarray(rect.convert("L"), dtype=float)
        diffuse = np.asarray(rect.convert("L").filter(ImageFilter.GaussianBlur(12)), dtype=float)
        bevel = Image.fromarray(np.uint8(np.clip(154 + 3 * (lum - diffuse), 60, 255)))

    if frame or name == "stele":
        # Centre the complete group of strokes within the inner moulding.
        # Scale once for both axes so spacing and brush proportions survive.
        ink = m.getbbox()
        if ink is None:
            raise ValueError(f"No calligraphy found for {name}")
        glyphs = m.crop(ink)
        margin = round(min(w, h) * (0.09 if name == "stele" else 0.16))
        scale = min((w - 2 * margin) / glyphs.width, (h - 2 * margin) / glyphs.height)
        if mode != "traced":
            scale = min(1, scale)
        glyphs = glyphs.resize((round(glyphs.width * scale), round(glyphs.height * scale)), Image.LANCZOS)
        m = Image.new("L", (w, h))
        origin = ((w - glyphs.width) // 2, (h - glyphs.height) // 2)
        m.paste(glyphs, origin)
        if name == "stele":
            detail = Image.new("L", (w, h), 154)
            detail.paste(bevel.crop(ink).resize(glyphs.size, Image.LANCZOS), origin)
    if name == "stele":
        gold = Image.merge(
            "RGB",
            [
                detail.point(lambda v: 75 + 0.69 * v),
                detail.point(lambda v: 39 + 0.71 * v),
                detail.point(lambda v: 17 + 0.46 * v),
            ],
        )
        bg = Image.new("RGBA", (w, h))
        bg.paste(gold, mask=m.point(lambda v: 255 if v else 0))
        bg.putalpha(m)
        bg.save(OUT / (name + ".png"), optimize=True)
        return
    bg = stone(w, h, base, seed)
    if frame:
        d = ImageDraw.Draw(bg)
        i = int(min(w, h) * 0.05)
        d.rectangle([i, i, w - i, h - i], outline=(95, 88, 72), width=max(3, h // 40))
        d.rectangle([2 * i, 2 * i, w - 2 * i, h - 2 * i], outline=(240, 234, 218), width=max(2, h // 90))
    # gilding: vertical gradient, with a dark carved edge offset below-right
    grad = Image.linear_gradient("L").resize((w, h)).point(lambda v: v)
    gold = Image.merge(
        "RGB",
        [
            grad.point(lambda v: int(238 - 38 * abs(v / 255 - 0.5) * 2)),
            grad.point(lambda v: int(196 - 50 * abs(v / 255 - 0.5) * 2)),
            grad.point(lambda v: int(96 - 40 * abs(v / 255 - 0.5) * 2)),
        ],
    )
    if mode == "carved_gold":
        # Keep brush terminals and model the narrow dark edge of the relief.
        distance = nd.distance_transform_edt(np.asarray(m) > 127)
        bevel = np.clip(distance / 5, 0, 1)
        highlight = np.clip(nd.gaussian_filter(distance, 2, order=(1, 0)), -1, 1)
        color = np.asarray(gold, float) + ((bevel - 1) * 80 + highlight * 27)[..., None]
        gold = Image.fromarray(np.uint8(color.clip(0, 255)))
        m = m.filter(ImageFilter.GaussianBlur(0.85))
    sh = m.transform(m.size, Image.AFFINE, (1, 0, -max(2, w // 250), 0, 1, -max(2, w // 250))).filter(
        ImageFilter.GaussianBlur(2)
    )
    bg = Image.composite(Image.new("RGB", (w, h), (48, 38, 20)), bg, sh.point(lambda v: int(v * 0.55)))
    bg = Image.composite(gold, bg, m)
    bg.save(OUT / (name + ".png"), optimize=True)
    print(name, bg.size)


import sys

J = sys.argv[1] if len(sys.argv) > 1 else ""


def job(n, *a, **k):
    if not J or n in J.split(","):
        make(n, *a, **k)


job("boai", None, None, (2048, 980), "#d4cfc1", mode="traced")
job("tianxia", None, None, (2048, 800), "#cfc9b9", mode="traced")
job(
    "minquan",
    "hall.jpg",
    [(405, 1550), (706, 1572), (687, 1711), (383, 1689)],
    (1024, 520),
    "#d3ccb9",
    t=(228, 240),
    mode="lum",
    scale=1,
    minarea=0.003,
)
job(
    "minsheng",
    "hall.jpg",
    [(1917, 1670), (2190, 1686), (2191, 1812), (1911, 1795)],
    (1024, 494),
    "#d3ccb9",
    t=(244, 254),
    mode="bright_gold",
    scale=1,
    minarea=0.003,
)
job(
    "minzu",
    "hall.jpg",
    [(3257, 1756), (3491, 1767), (3501, 1888), (3260, 1876)],
    (1024, 494),
    "#d3ccb9",
    t=(15, 32),
    mode="local",
    scale=1,
    minarea=0.003,
)
job(
    "tiandi",
    "tiandi-front.jpg",
    [(3831, 1285), (3948, 1285), (3948, 1591), (3831, 1591)],
    (576, 1224),
    "#b9b4a7",
    t=(30, 44),
    mode="carved_gold",
    scale=1,
    minarea=0.00022,
    frame=False,
)
# 浩氣長存: Sun Yat-sen wrote it for the 黃花岡 72 Martyrs; the hall lintel repeats his hand. Each character is lifted
# from its medallion on the Huanghuagang archway and set close together on a black marble lintel.
if not J or "haoqi" in J.split(","):
    import scipy.ndimage as nd

    ERODE = 3  # MinFilter size that thins the gilded strokes back to the photographed weight

    photo = Image.open(R / "haoqi-huanghuagang-2013.jpg").convert("RGB")
    w, h, up = 1536, 440, 3
    boxes = [(3190, 1282, 3325, 1428), (2865, 1280, 3000, 1430), (2540, 1282, 2675, 1428), (2215, 1282, 2350, 1428)]
    cell = w * 0.86 / 4
    m = Image.new("L", (w, h))
    for i, box in enumerate(boxes):  # right to left, as on the lintel
        crop = photo.crop(box)
        crop = crop.resize((crop.width * up, crop.height * up), Image.BICUBIC)
        g = gold_mask(crop, 14, 30, mode="warm").filter(ImageFilter.GaussianBlur(1.8))
        g = g.point(lambda v: 0 if v < 115 else 255 if v > 155 else int((v - 115) * 255 / 40))
        a = np.asarray(g) > 128
        lab, n = nd.label(a)
        sizes = nd.sum(a, lab, range(1, n + 1))
        keep = np.isin(lab, 1 + np.nonzero(sizes >= 0.004 * a.size)[0])
        g = Image.fromarray(np.where(nd.binary_dilation(keep, iterations=2), np.asarray(g), 0).astype(np.uint8))
        glyph = g.crop(g.getbbox())
        k = min(cell * 0.82 / glyph.width, h * 0.72 / glyph.height)
        glyph = glyph.resize((round(glyph.width * k), round(glyph.height * k)), Image.LANCZOS)
        cx = w - w * 0.07 - cell * (i + 0.5)
        m.paste(glyph, (round(cx - glyph.width / 2), round((h - glyph.height) / 2)))
    # The photo's soft edges fatten the strokes; pare them back to the brush width.
    m = m.filter(ImageFilter.MinFilter(ERODE)).filter(ImageFilter.GaussianBlur(1.5))
    m = m.point(lambda v: 0 if v < 90 else 255 if v > 165 else int((v - 90) * 255 / 75))
    bg = stone(w, h, "#202123", 5)
    d = ImageDraw.Draw(bg)
    d.rectangle([10, 10, w - 10, h - 10], outline=(70, 70, 72), width=4)
    gold = Image.merge(
        "RGB",
        [
            Image.linear_gradient("L").resize((w, h)).point(lambda v: int(226 - 40 * abs(v / 255 - 0.5) * 2)),
            Image.linear_gradient("L").resize((w, h)).point(lambda v: int(184 - 46 * abs(v / 255 - 0.5) * 2)),
            Image.linear_gradient("L").resize((w, h)).point(lambda v: int(92 - 36 * abs(v / 255 - 0.5) * 2)),
        ],
    )
    # Incised: a dark lip on the upper left of each stroke, the gilding inside it.
    lip = m.transform(m.size, Image.AFFINE, (1, 0, 4, 0, 1, 4)).filter(ImageFilter.GaussianBlur(2))
    bg = Image.composite(Image.new("RGB", (w, h), (6, 6, 7)), bg, lip.point(lambda v: int(v * 0.8)))
    bg = Image.composite(gold, bg, m.filter(ImageFilter.GaussianBlur(0.7)))
    bg.save(OUT / "haoqi.png", optimize=True)
    print("haoqi", bg.size)

# 孫中山先生之墓 on the inner tomb door: 張靜江 wrote it in small seal. His hand is not photographed, so the
# glyphs are the standard 說文 small-seal forms (Wikimedia Commons "<char>-seal.svg", public domain). Rendered as a
# transparent gold-incised column that text.ts lays over the procedural bronze leaf.
if not J or "tombseal" in J.split(","):
    import subprocess
    import tempfile

    w, h, cell = 720, 1180, 132
    col = Image.new("L", (w, h), 0)
    for i, ch in enumerate("孫中山先生之墓"):
        with tempfile.TemporaryDirectory() as td:
            png = Path(td) / "g.png"
            subprocess.run(
                ["magick", "-density", "200", "-background", "white",
                 str(ROOT / "tools" / "lettering" / "seal" / f"{ch}.svg"),
                 "-flatten", "-alpha", "off", "-colorspace", "gray", "-negate", str(png)],
                check=True,
            )
            g = Image.open(png).convert("L")
            g = g.crop(g.point(lambda v: 255 if v > 40 else 0).getbbox())
        k = cell / max(g.size)
        g = g.resize((max(1, round(g.width * k)), round(g.height * k)), Image.LANCZOS)
        y = round(h * 0.11 + i * cell * 1.1)
        col.paste(g, ((w - g.width) // 2, y))
    # Thicken the hairline 說文 strokes a little so they read at door scale.
    m = col.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(0.8))
    gold = Image.new("RGBA", (w, h), (201, 165, 98, 0))
    lip = Image.new("RGBA", (w, h), (18, 12, 4, 0))
    lip.putalpha(m.transform(m.size, Image.AFFINE, (1, 0, -3, 0, 1, -3)).point(lambda v: int(v * 0.75)))
    gold.putalpha(m)
    out = Image.alpha_composite(lip, gold)
    out.save(OUT / "tombseal.png", optimize=True)
    print("tombseal", out.size)

# The stele face is rectified as a whole so the emblem, cloud border, grooves and lettering share one projection.
if not J or "stele" in J.split(","):
    photo = Image.open(R / "stele-detail.jpg").convert("RGB")
    w, h = 1024, 2048
    y, x = np.mgrid[0:h, 0:w]
    # True 4-point homography. The shaft edges and the incised panel borders are straight, parallel lines in the world.
    # They were traced to sub-pixel precision in stele-detail.jpg (x = a*y + b, rows 500-1560, residual < 1 px; the
    # vanishing point of all four lies at about (670, -2216)) and the two horizontal panel edges (y = a*x + b):
    VL = {
        "outL": (-0.121543071, 407.654171),
        "L": (-0.0671516845, 524.925079),
        "R": (0.0824224544, 855.577441),
        "outR": (0.142715470, 967.544697),
    }
    HT = (0.00953565167, 251.506667)
    HB = 0.0103946  # top edge of the recessed emblem panel; common slope of the horizontals

    def corner(n, hh):
        a_, b_ = VL[n]
        ah, bh = hh
        cx = (a_ * bh + b_) / (1 - a_ * ah)
        return (cx, ah * cx + bh)

    YBOT = 1560
    hb = (HB, YBOT - HB * (VL["L"][0] * YBOT + VL["L"][1]))
    RHO = 1.85  # panel height/width, fixed so that the sun emblem is a circle and the big characters are square
    src_quad = np.float32([corner("outL", HT), corner("outR", HT), corner("outR", hb), corner("outL", hb)])
    import cv2

    M0 = cv2.getPerspectiveTransform(src_quad, np.float32([[0, 0], [w, 0], [w, RHO * w], [0, RHO * w]]))
    Minv = np.linalg.inv(M0)

    def to_photo(X, Yr):
        q = Minv @ np.stack([X.ravel(), Yr.ravel(), np.ones(X.size)])
        return (q[0] / q[2]).reshape(X.shape), (q[1] / q[2]).reshape(X.shape)

    def to_rect(px, py):
        q = M0 @ np.array([px, py, 1.0])
        return q[0] / q[2], q[1] / q[2]

    crown_r = to_rect(700, 130)[1]  # top of the cloud head
    ppm = w / 3.9  # texels per metre across the 3.9 m shaft
    # The face shows the crown at 9 m down to the last character just above the model's mountain tops (~1.85 m): the
    # photographed stele is slightly taller than the model, so that span is compressed vertically by ~10 %.
    text_bottom_r = to_rect(700, 1465)[1]
    per_row = (text_bottom_r - crown_r) / ((9 - 1.85) / 8.2 * h)
    yr = crown_r + y * per_row
    print("vertical compression vs true proportions:", round(ppm * 8.2 / h / per_row, 3))
    fold_r = to_rect(700, 1497)[1]  # below this the photo shows the mountains: mirror bare shaft instead
    yr_s = np.where(yr > fold_r, 2 * fold_r - yr, yr)
    px_f, py_f = to_photo(x.astype(float), yr_s)
    px_u, py_u = to_photo(x.astype(float), yr)
    sy = np.clip(py_u, 0, 1706) / 2.5  # photo row in the 512-wide frame used by the thresholds below
    uL, uR = (
        to_rect(*[VL["L"][0] * 800 + VL["L"][1], 800])[0] / w,
        to_rect(*[VL["R"][0] * 800 + VL["R"][1], 800])[0] / w,
    )
    print(
        "stele rectification: crown row",
        round(crown_r, 1),
        "panel u",
        round(uL, 3),
        round(uR, 3),
        "texels/row",
        round((9 - 0.8) * ppm / h, 3),
    )
    from scipy.ndimage import map_coordinates

    source = np.asarray(photo)

    def sample(px, py):
        coords = np.stack([py * photo.width / 512, px * photo.width / 512])
        return np.stack(
            [map_coordinates(channel, coords, order=1, mode="nearest") for channel in source.transpose(2, 0, 1)],
            axis=-1,
        ).astype(float)

    u = x / (w - 1)
    rgb = np.stack(
        [map_coordinates(c, np.stack([py_f, px_f]), order=1, mode="nearest") for c in source.transpose(2, 0, 1)],
        axis=-1,
    ).astype(float)
    # Across the text columns use the unlettered strip at the left of the
    # inscription. Mirror its grain at tile boundaries for a continuous join.
    transition = np.clip((sy - 594) / 5, 0, 1)
    centre = np.clip((u - uL) / 0.035, 0, 1) * np.clip((uR - u) / 0.035, 0, 1)
    mix = (transition * centre)[..., None]
    donor_y = 340 + 150 * (1 - np.abs(((x / 370) + (sy - 599) / 170) % 2 - 1))
    donor_x = 141 + 22 * (1 - np.abs(((sy - 599) / 24 + x / 1380) % 2 - 1))
    grain = sample(donor_x, donor_y)
    # Match the local stone brightness while carrying the donor's fine texture.
    from scipy.ndimage import gaussian_filter

    grain_luma = grain @ np.array([0.30, 0.59, 0.11])
    grain_detail = grain_luma - gaussian_filter(grain_luma, 9)
    baseline = np.median(rgb[np.argmax(sy[:, 0] > 594) - 1], axis=0)
    grain = baseline + grain_detail[..., None]
    rgb = rgb * (1 - mix) + grain * mix
    luma = rgb @ np.array([0.30, 0.59, 0.11])
    ambient = np.percentile(luma, 50, axis=1, keepdims=True)
    from scipy.ndimage import gaussian_filter1d

    ambient = gaussian_filter1d(ambient, 28, axis=0)
    # Retain the carved outlines while suppressing lighting and camera grain.
    smooth = gaussian_filter(luma, 1.25)
    relief = smooth - gaussian_filter(smooth, 17)
    # Match the fine-grained stone used by the modelled base. Only the
    # crown and vertical incisions need the high contrast of the original.
    # Isolate deeply cut lines from the weaker speckling on both margins.
    carving = np.where(sy < 193, 1.7, 0.30)
    grooves = (sy >= 193) & ((u < uL + 0.005) | (u > uR - 0.005))
    vertical = gaussian_filter(relief, (5, 0.8))
    relief = np.where(grooves, relief + 3.5 * np.minimum(vertical + 3, 0), relief)
    stone_rgb = np.asarray(stone(w, h, "#a6a194", 11), float) + carving[..., None] * relief[..., None]
    warm = rgb[..., 0] - rgb[..., 2]
    gold = np.clip((warm - np.percentile(warm, 24, axis=1, keepdims=True) - 7) / 15, 0, 1)
    gold *= (u > uL + 0.012) & (u < uR - 0.012) & (sy > 194) & (sy < 592)
    detail = np.clip(174 + 1.65 * (luma - ambient), 78, 247)
    metal = np.stack([75 + 0.69 * detail, 39 + 0.71 * detail, 17 + 0.46 * detail], axis=-1)
    face = stone_rgb * (1 - gold[..., None]) + metal * gold[..., None]
    Image.fromarray(np.uint8(face.clip(0, 255))).save(OUT / "stele.png", optimize=True)
