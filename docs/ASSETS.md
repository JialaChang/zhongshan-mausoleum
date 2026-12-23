# Regenerating assets

The inscription textures and the two statue models are generated files, committed under `public/`. You only need this page to change them. The inputs live in `refs/`, which is local-only and not in git.

## Inscriptions: `tools/inscribe.py`

Rectifies reference photos, isolates the gilded characters, and composites them on clean stone. Output goes to `public/inscriptions/*.png`.

- Needs Python 3 with Pillow, numpy and scipy; the stele job also needs opencv-python-headless. Install them in a virtual environment, not system-wide.
- `python3 tools/inscribe.py` rebuilds everything; `python3 tools/inscribe.py stele,tiandi` rebuilds only the named jobs (`boai`, `tianxia`, `minquan`, `minsheng`, `minzu`, `tiandi`, `haoqi`, `tombseal`, `stele`).
- Inputs are in `refs/hires/` (for example `stele-detail.jpg`, `hall.jpg`, `tiandi-front.jpg`, `haoqi-huanghuagang-2013.jpg`) and the hand-traced outlines in `tools/lettering/`; `tools/lettering/seal/` holds the public-domain small-seal glyphs for `tombseal` (rasterised with ImageMagick).
- The stele is rectified with a 4-point homography; the straight panel edges and their measured coefficients are written in the script.
- `cleanStone` in `src/heritage/text.ts` runs in the browser afterwards to smooth the stone around the lettering.

## Terrain: `tools/terrain.py`

Writes `public/terrain/` (`core.png`, `far.png`, their `-water.png` surfaces and `meta.json`). Needs Pillow, numpy and scipy. On the first run it downloads AWS Terrain Tiles (terrarium, zoom 13) and the OSM water polygons into `refs/dem/`; later runs reuse that cache. The far grid keeps only water wider than about 130 m (長江, the lakes); narrower rivers would show as square blots in its 125 m cells. The landmark positions it aligns to (`HALL`, `BOAI`, `HALL_Y`, `GATE_DZ`, `BOAI_DZ`) must match `src/heritage/site.ts` if the site layout changes.

## City wall and roads: `tools/features.py`

Writes `public/terrain/features.json`: the wall's centre line, the two gates on it, the 1929–37 road centre lines (`ROADS`: width, year and name of the day), the city's built-up density raster (`blocks`, from the estimated `QUARTERS` and `VOIDS`), and the footprints (`SITES`) and lines (`PATHS`) of the buildings round Zijin Mountain, in the same (x, dz) frame as the terrain (it reuses `terrain.py`). Needs numpy, scipy, Pillow and scikit-image. It downloads the OSM wall, gate and road ways into `refs/dem/` on the first run. The wall is traced as one ring: the mapped ways and the estimated `FILLS` are drawn as a band, the city inside is filled and the band's centre traced. `PLAZA_DZ` must match `LM.hall.s` in `site.ts`.

## Statues: `tools/statues/`

Blender 5.x, headless. The two scripts are independent:

```sh
blender -b --python tools/statues/seated_hf.py
blender -b --python tools/statues/recumbent_hf.py
```

| Script | Reads | Writes |
|---|---|---|
| `seated_hf.py` | `refs/hf/seated_hunyuan.glb` (Hunyuan3D-2 body and throne) and `refs/hf/seated_scan.glb` (head) | `public/models/seated.glb` |
| `recumbent_hf.py` | `refs/hf/recumbent_hunyuan.glb` (Hunyuan3D-2 body and pillow) and `refs/hf/seated_scan.glb` (head) | `public/models/recumbent.glb` |

Both `refs/hf/*_hunyuan.glb` came from the Hunyuan3D-2 Hugging Face Space (shape only, octree 384, 50 steps, seed 1234). The seated one was fed a front photo cropped from `中山陵祭堂内中山像.jpg` with the flowers painted out; the recumbent one the figure cropped from `孙中山卧像.jpg`. `refs/hf/seated_scan.glb` is the akidai scan with cane, chair and base removed, kept as a fixed intermediate; it is stretched (1.2, 0.8, 1.1), which both scripts undo.

Each script prints its triangle count. Set `PREVIEW_DIR=/some/dir` to also write Workbench preview PNGs there. Other knobs are read from environment variables and are listed in each script's docstring (for example `ZC`, `HS`, `VOX`, `TILT`).

NOTE: use the Workbench render engine only, and always run Blender under a memory cap, for example `systemd-run --user --scope -q -p MemoryMax=3G -p MemorySwapMax=0 blender -b --python ...`. Headless EEVEE renders have exhausted RAM and killed the desktop session. `tools/statues/common.py` already selects Workbench for previews.

## Inputs not in git

`refs/` holds the inscription source photos (`refs/hires`), the terrain download cache (`refs/dem`), comparison photos of the site (`refs/zhongshan_refs`) and the generated statue inputs (`refs/hf`). They are kept locally because of size and licensing. Obtain them from the sources in `CREDITS.md`; without them the committed outputs in `public/` still work, and only regeneration is blocked.
