# Architecture

Vite + React 19 + Three.js. The whole monument is generated procedurally at start-up; only the two statues and the inscription textures are loaded from files.

## Layout

```text
.
├── index.html, vite.config.ts, tsconfig.json
├── CLAUDE.md               short notes for coding agents
├── src
│   ├── main.tsx              React entry
│   ├── App.tsx               page chrome (masthead, place menu, timeline); owns progress (0..1), view and follow
│   ├── places.ts             the place menu's groups and labels (DetailView)
│   ├── MausoleumScene.tsx    Three.js scene, camera presets and follow shots, lighting, render loop
│   ├── style.css
│   ├── ui
│   │   └── Loader.tsx        paper loading screen driven by real progress
│   └── heritage
│       ├── timeline.ts       T (phase start times), STAGES (caption data), year ticks
│       ├── site.ts           axis layout, landmarks, terrain, trees, steps, walls, tomb road
│       ├── region.ts         loads the baked Zijin Mountain / Nanjing heightmaps and features
│       ├── city.ts           Ming city wall, its gates and the 1929 funeral road
│       ├── houses.ts         the 1930s city inside the wall: instanced one-storey houses by built-up density
│       ├── park.ts           明孝陵, 靈谷寺 and the 1932–37 park buildings round the mausoleum
│       ├── architecture.ts   BUILD_STEPS: every builder function, in construction order
│       ├── buildings.ts      hall, tomb chamber, gate, stele pavilion, archway, statue placements
│       ├── roofs.ts          hip and hip-gable roofs, lean-to eaves, dougong bracket sets
│       ├── masonry.ts        coursed walls, arched voids, carved arch surrounds
│       ├── geom.ts           geometry helpers (surface grids, slabs, frames)
│       ├── materials.ts      procedural surface materials
│       ├── text.ts           painted and inscribed canvas textures, wall texts, inscription loading
│       ├── statues.ts        loads the GLB figures, adds them through a second builder
│       ├── builder.ts        HeritageBuilder
│       └── jianguo.txt       建國大綱 (Outline of National Reconstruction), carved on the hall walls
├── public
│   ├── inscriptions          stele, boai, tianxia, tiandi, minzu, minquan, minsheng, haoqi, tombseal
│   ├── terrain               core / far heightmaps, water surfaces, meta.json, features.json
│   └── models                seated.glb, recumbent.glb
├── tools
│   ├── inscribe.py           builds public/inscriptions from reference photos
│   ├── terrain.py            bakes public/terrain from elevation tiles and OSM water
│   ├── features.py           traces the city wall, roads and outlying sites into public/terrain/features.json
│   ├── lettering             hand-traced outlines (boai, tianxia) and small-seal glyphs (seal/)
│   └── statues               Blender scripts that build the two GLBs
├── refs                      local-only reference material, not in git
└── docs
```

## Module graph

```mermaid
flowchart LR
  App --> Loader
  App --> MausoleumScene
  App --> timeline
  MausoleumScene --> architecture
  MausoleumScene --> materials
  MausoleumScene --> text
  MausoleumScene --> statues
  MausoleumScene --> timeline
  MausoleumScene --> HeritageBuilder
  MausoleumScene --> region
  site --> region
  architecture --> city
  architecture --> park
  park --> city
  park --> region
  park --> site
  park --> timeline
  city --> region
  city --> site
  city --> timeline
  architecture --> site
  architecture --> buildings
  architecture --> timeline
  buildings --> roofs
  buildings --> masonry
  site --> roofs
  site --> masonry
  statues --> buildings
  site --> HeritageBuilder
  buildings --> HeritageBuilder
  roofs --> HeritageBuilder
  masonry --> HeritageBuilder
  statues --> HeritageBuilder
  site --> timeline
  buildings --> timeline
```

## Data flow

```mermaid
sequenceDiagram
  participant App
  participant Scene as MausoleumScene
  participant B as HeritageBuilder
  participant GPU as Shader (uBuildProgress)
  App->>Scene: progress, view, follow
  Scene->>B: progress.value = toBuild(progress) (each frame)
  B->>GPU: shared uniform
  GPU->>GPU: lift or discard each vertex by aBuild
  Scene-->>App: onLoadProgress(0..1)
  Scene-->>App: onReady()
  Scene-->>App: onUserCamera() on first drag or scroll
```

## Contracts and timeline

```mermaid
gantt
  title Three contracts, 1926-1931, then the park, 1932-1937
  dateFormat YYYY-MM
  axisFormat %Y
  section Part 1
  Hall, tomb, upper terraces :1926-01, 1929-06
  section Part 2
  Steps, platforms, walls :1927-11, 1929-06
  section Part 3
  Gate, pavilion, archway, tomb road :1929-08, 1931-12
  section Park
  Pavilions, 音樂台, 靈谷塔, 美齡宮, observatory, 藏經樓 :1932-03, 1937-06
```

Calendar dates are mapped onto build progress piecewise by `ANCHORS` in `timeline.ts`: 0..1 for 1926–31, on to `END` (1.28) for 1937. The state funeral (1 June 1929) falls at 0.68. `T` holds the start of each building phase on the same scale. The page (slider, playback, `STAGES`, ticks) uses 0..1 over the whole span; `toBuild` converts, and the scene sets the shaders' clock with it, so the mausoleum's schedule did not change when the park was added.

## South-to-north axis

```mermaid
flowchart TB
  P["Half-moon plaza (s = 0)"] --> B["Boai archway"]
  B --> M["Tomb road (130 m, shortened)"]
  M --> G["Gate"]
  G --> V["Stele pavilion"]
  V --> F["392 steps, 10 platforms (y rises)"]
  F --> H["Sacrificial hall"]
  H --> C["Tomb chamber"]
```

The positions along `s` and the heights `y` of each landmark are in `LM`; `axisY(s)` interpolates between them.

## HeritageBuilder and the timeline

Every part of the monument (a block, a tile, a step) is added with `builder.add(geometry, material, start, options)` or one of the shape helpers (`box`, `cylinder`, `tube`, `sphere`, ...). `start` is a point on the construction timeline in 0..1.

- `add` bakes the transform into the geometry and writes two per-vertex attributes: `aBuild = (start, duration, lift)` and a vertex colour that carries shade and tint.
- Parts with the same material are merged into one `BufferGeometry` when `finish(scene)` is called, so the whole site costs a few dozen draw calls.
- The materials get a small shader patch driven by the uniform `uBuildProgress`. Per vertex, it computes how far the part has progressed and lifts the vertex up from below while it appears. No opacity is used, so unfinished walls never show through.
- `builder.progress.value` is the shared clock. A second `HeritageBuilder` can be given the same object, which is how the GLB statues, loaded asynchronously, still appear at their scheduled time.
- `T` in `timeline.ts` follows the three historical contracts (Part 1: hall, tomb, upper steps; Part 2: lower steps and walls; Part 3: gate, pavilion, archway). The order in which `buildArchitecture` calls the builders does not matter; only `start` values do.
- `App.tsx` advances `progress` with the playback clock described under Cameras and passes it to the scene as a prop.

## Site coordinates

- The axis runs south to north. `s` is the distance from the south rim of the half-moon plaza; world `z = Z0 - s` (so south is +z, `Z0 = 270`). World `y` is height; `x = 0` is the axis.
- `SEGS` lists the axis in order (plaza, archway steps, tomb road ramp, flights and platforms, hall terrace). Each segment has `s0`, `s1`, `y0`, `y1`, step count and half-width. `axisY(s)` and `zoneHW(s)` interpolate height and width.
- `LM` holds landmarks `{ s, y }`: `boai`, `gate`, `pavilion`, `hall`, `tomb`, `plaza`. Buildings place themselves with `zOf(LM.x.s)`.
- The step counts (392 steps, 10 platforms) follow the record; the tomb road is shortened from about 480 m to 130 m.
- Units are metres, except the stele and statues, whose sizes were fitted to their photographs.

## Regional terrain

Beyond the site the real terrain takes over. `tools/terrain.py` samples elevation (about 16 m) and OSM water into two grids in world coordinates around the hall: `core` (6.4 km square, 25 m) and `far` (24 km square, 125 m). It rotates the samples by the real axis bearing (3.1° west of north, from 博愛坊 to the hall) and stretches the shortened tomb road between the gate and 博愛坊 back to its real length, so the site lines up with the real slope; world `y = ASL - 84`.

- `loadRegion` fetches the grids before the build. Inside the near grid, `groundY` keeps the recorded step and platform heights on the axis; beyond the formal zone it adds the real relief across the axis (the site stands on a spur, with valleys 10–25 m lower on both sides), then blends into `regionY` towards the grid edges. Trees, walls and the near mesh all use it. The axis heights are not taken from the elevation data, which includes the tree canopy and smooths the steps.
- `regionTerrain` (site.ts) adds the core and far grids as `land` and `water` meshes with per-vertex colour. Each coarser grid sinks below the finer one it surrounds and drops the triangles fully inside it.
- The planted park forest thins towards a rounded outline, and sparse young pines cover the hills, as Zijin Mountain was replanted from 1928.
- `FogExp2` in the page colour hides the edge at about 12 km; the camera's near plane follows the orbit distance to keep depth precision.
- `city.ts` builds the Ming wall from `features.json` as one closed extruded ring (battered faces, walk, parapets), its top following the ground smoothed over about 120 m. The ring runs on over the two gates (挹江門 and 中山門): across each it is straight, its faces stand upright at the gate's depth, and only a band of it is drawn on top of the gate's mass, an extrusion pierced by three round-headed arches at 中山門's 1929 dimensions. So walk, parapets and battlements are one mesh with no seam at the gates. Battlements are modelled on the gates and within 300 m of them, on one rhythm; elsewhere the parapet is plain. The 中山大道 ribbons are draped on `groundY`; they appear with the 1928–29 works, and `nearRoad` keeps trees off them.
- The 中山大道 inside the city has the 1929 section, 40 m: the carriageway, two planted islands, side lanes and pavements, each surface meeting the next at road level. `features.py` merges today's split carriageways into one centre line.
- The other city roads of 1929–37 come from `features.json` with their own years and widths (18–30 m, a carriageway between 4 m pavements); `houses.ts` fills the city inside the wall with one-storey houses, two instances each (walls, gable roof) in one `InstancedMesh` per material via `HeritageBuilder.instances`, by the density raster `blocks`: they face the nearest road, keep off roads, water (`wet`) and steep ground, and stand from the start.
- `park.ts` places the outlying buildings at their OSM footprints (`sites` in `features.json`) as massing models built from a few kits: `hall` (plinth, walls or a colonnade, windows, single or double hip-gable roof), `pavilion` (square or octagonal, one or two eaves), `arched` (a block pierced by round arches, with a ragged top for the roofless Ming ruins) and `roof` (a curved roof with lifted corners). 明孝陵 and 無梁殿 stand from the start; the 1932–37 buildings each rise over the months before their completion. `nearSite` keeps trees off the footprints and the spirit way.

## Cameras

`DetailView` is defined by the place menu's groups in `places.ts`: the mausoleum (`overview`, `boai`, `gate`, `stele`, `stairs`, `hall`, `hallInside`, `tomb`), the park, 明孝陵, 靈谷寺, the view over the city (`cityview`) and the two city gates. `presets()` in `MausoleumScene.tsx` maps the mausoleum views and `park` to a camera position and target; the others depend on `features.json`, so `regionPresets()` frames them from the site footprints once the region has loaded (the menu is disabled until the scene is ready). `hallInside` and `tomb` are interior presets (`inside: true`): the camera cuts instead of flying, interior lights switch on, and the scroll wheel moves the camera forward or back, clamped to the room.

The follow camera (`follow` prop, on by default) holds one pose per subject, set in `shots()` (partly reusing the presets): hall platforms, hall, lower stairs, gate, pavilion, archway, the overview, then the park seen from over the plain for 1932–37. `SUBJECTS` in `timeline.ts` gives each subject's first and last build progress (read from the baked `aBuild` schedule). In the gap between two subjects the camera dwells 1 s on the finished one, flies for 1.2 s with a smoothstep, and arrives 1 s before the next begins, so nothing is built mid-flight. The pose is applied exactly each frame, with no extra smoothing, and scrubbing the timeline moves the camera too. Interior presets are left out so the interior lamps never switch on mid-build. The first drag or scroll (`onUserCamera`) or any place in the menu turns follow off; the 隨工鏡頭 toggle turns it back on.

Playback uses a piecewise-linear clock (`progressAt` / `timeAt`): progress advances at 44 s per unit while something is built and crosses each gap in a fixed 3.2 s, so the full run lasts about 73 seconds. The third contract's buildings are built in sequence, so `architecture.ts` shortens each one's internal schedule by `K3` through `HeritageBuilder.scaled()`.

A URL hash frames a fixed spot: `#cam=px,py,pz,tx,ty,tz` sets the camera position and orbit target in world coordinates, lifts the distance limits, and opens the page finished, paused, with follow off. It is read once on load, so open the link in a new tab. Headless screenshots use the same hash.

## Rendering notes

Shadows come from one directional light with a 4096 map that is re-fitted to the view and re-rendered only when needed. Tone mapping is ACES. The hall and tomb have extra point lights that are on only while the camera is inside.
