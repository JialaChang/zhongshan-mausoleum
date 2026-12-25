# Architecture

Vite + React 19 + Three.js. The whole monument is generated procedurally at start-up; only the two statues and the inscription textures are loaded from files.

## Layout

```text
.
├── index.html, vite.config.ts, tsconfig.json
├── CLAUDE.md               short notes for coding agents
├── src
│   ├── main.tsx              React entry
│   ├── App.tsx               page chrome (masthead, place menu, timeline); owns progress (0..1), view, follow,
│   │                         mode (walk / orbit) and the first-visit intro
│   ├── places.ts             the place menu's groups and labels (DetailView)
│   ├── MausoleumScene.tsx    Three.js scene, camera presets and follow shots, walking, lighting, render loop
│   ├── walk.ts               the walker: keys and stick, ground following, steps, bounds
│   ├── collision.ts          BVH of the mausoleum's solid geometry, filtered by build progress
│   ├── style.css
│   ├── ui
│   │   ├── Loader.tsx        paper loading screen driven by real progress
│   │   └── Joystick.tsx      on-screen stick for walking on touch screens
│   └── heritage
│       ├── timeline.ts       T (phase start times), STAGES (caption data), year ticks
│       ├── site.ts           axis layout, landmarks, terrain, trees, steps, walls, tomb road
│       ├── region.ts         loads the baked Zijin Mountain / Nanjing heightmaps and features
│       ├── city.ts           Ming city wall, its gates and the 1929 funeral road
│       ├── houses.ts         the 1930s city inside the wall: instanced one-storey houses by built-up density
│       ├── trees.ts          instanced tree templates (檜柏, 圓柏, pine, broadleaf, sapling, distant stands) and the Grove that plants them
│       ├── haze.ts           height fog: patches three's fog chunks
│       ├── park.ts           明孝陵, 靈谷寺 and the 1930s park buildings round the mausoleum (always built)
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
  Scene->>B: progress.value = progress (each frame)
  B->>GPU: shared uniform
  GPU->>GPU: lift or discard each vertex by aBuild
  Scene-->>App: onLoadProgress(0..1)
  Scene-->>App: onReady()
  Scene-->>App: onUserCamera() on first drag or scroll (orbit)
```

## Contracts and timeline

```mermaid
gantt
  title Three contracts, 1926-1931
  dateFormat YYYY-MM
  axisFormat %Y
  section Part 1
  Hall, tomb, upper terraces :1926-01, 1929-06
  section Part 2
  Steps, platforms, walls :1927-11, 1929-06
  section Part 3
  Gate, pavilion, archway, tomb road :1929-08, 1931-12
```

Calendar dates are mapped onto build progress piecewise by `ANCHORS` in `timeline.ts`: 1 is the mausoleum finished (1931), and the timeline runs on to `END` (1.25, mid-1937), the park round it (陵園建設). The state funeral (1 June 1929) falls at 0.68. `T` holds the start of each building phase on the same scale. The UI (`App.tsx`: playback, slider, ticks, marks) works in `progress / END`, 0..1; the scene multiplies back before setting `uBuildProgress` and the follow camera. Only the mausoleum is built part by part; the park buildings (`park.ts`, `when(y0, y1)`) and the city roads rise whole in the years they were built, and the houses and the Ming buildings stand from the start. `?t=<year>` opens the page paused at that year, for checking. `region.ts` grades the 音樂台 lawn on load (`grade`): the 25 m elevation grid tilts it sideways, so a disc round the stage is set to a plane that keeps only its fall along the axis.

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
- The other city roads built up to 1937 come from `features.json` with their widths (18–30 m, a carriageway between 4 m pavements); `houses.ts` fills the city inside the wall with one-storey houses, two instances each (walls, gable roof) in one `InstancedMesh` per material via `HeritageBuilder.instances`, by the density raster `blocks`: they face the nearest road, keep off roads, water (`wet`) and steep ground, and stand from the start.
- `park.ts` places the outlying buildings at their OSM footprints (`sites` in `features.json`) as massing models built from a few kits: `hall` (plinth, walls or a colonnade, windows, single or double hip-gable roof), `pavilion` (square or octagonal, one or two eaves), `arched` (a block pierced by round arches, with a ragged top for the roofless Ming ruins) and `roof` (a curved roof with lifted corners). All of them stand from the start (`ALWAYS`). `nearSite` keeps trees off the footprints and the spirit way.

## Cameras

`DetailView` is defined by the place menu in `places.ts`: the mausoleum only (`overview`, `boai`, `gate`, `stele`, `stairs`, `hall`, `hallInside`, `tomb`). The park and the city are backdrop, seen from the mausoleum, with no views of their own. `presets()` in `MausoleumScene.tsx` maps each to a camera position and target. `hallInside` and `tomb` are interiors: they are only walked into.

## Walking

`App` holds `mode`. On the first visit (no `zsl-intro-seen` in localStorage) the build plays as an intro with the follow camera and a 跳過 button; when it ends or is skipped the camera comes down over two seconds to the walker in front of the archway. Later visits start there on foot, finished. Every place in the menu (`WALKABLE` in `places.ts`) is a walking spot (`WALK_AT` in `MausoleumScene.tsx`: position along and across the axis, the point faced, and for interiors the height the ground is searched from). Playing or scrubbing the timeline while walking leaves the camera with the walker.

`Walker` (`walk.ts`) moves the feet at 1.6 m/s (4 with Shift) from WASD, the arrows or the on-screen stick, with the eyes 1.6 m up; a drag turns the head and a click locks the pointer. Each step it asks the scene's `World` for walls, bounds and ground: rises up to 0.45 m are climbed, eased, so the stairs are taken step by step; anything taller is a wall. Ground is the higher of the site's own surface (`groundY`) and the collision mesh. The bounds keep the walker within the axis zone and the enclosure (`zoneHW`, `encHW`), from the plaza to behind the tomb.

The collision mesh is collected while the site is built: from `FIRST_SOLID` on (the mausoleum's own build steps, and the statues) `HeritageBuilder.collect` copies each solid piece's triangles (not foliage or water, `SOFT`) with the progress at which it is finished, and `Collision` puts them in one undrawn `MeshBVH`. Walls push a capsule of radius 0.3 m from knee to head height out sideways; the ground is a downward ray. Triangles not yet finished at the current progress are skipped, so while the site is building the walker stands on what exists. The doors of the hall and the gate stand open so they can be walked through.

While walking the shadow frustum covers 45 m round a point 20 m ahead, refitted every 6 m, and the near plane is 0.15 m. If walking stays under 40 fps for three seconds the renderer drops once to pixel ratio 1 and a 2048 shadow map.

The follow camera (`follow` prop, on by default) holds one pose per subject, set in `shots()` (partly reusing the presets): hall platforms, hall, lower stairs, gate, pavilion, archway, the overview, and for 1931–37 a high view over the park that circles a quarter turn (`followPose`). `SUBJECTS` in `timeline.ts` gives each subject's first and last build progress (read from the baked `aBuild` schedule). In the gap between two subjects the camera dwells 1 s on the finished one, flies for 1.2 s with a smoothstep, and arrives 1 s before the next begins, so nothing is built mid-flight. The pose is applied exactly each frame, with no extra smoothing, and scrubbing the timeline moves the camera too. Interior presets are left out so the interior lamps never switch on mid-build. The first drag or scroll (`onUserCamera`) or any place in the menu turns follow off; the 隨工鏡頭 toggle turns it back on.

Playback uses a piecewise-linear clock (`progressAt` / `timeAt`): progress advances at 44 s per unit while something is built and crosses each gap in a fixed 3.2 s, so the full run lasts about 58 seconds. The third contract's buildings are built in sequence, so `architecture.ts` shortens each one's internal schedule by `K3` through `HeritageBuilder.scaled()`.

A URL hash frames a fixed spot: `#cam=px,py,pz,tx,ty,tz` sets the camera position and orbit target in world coordinates, lifts the distance limits, and opens the page finished, paused, with follow off. `#walk=<place>` or `#walk=x,z,yaw[,look]` opens it finished and on foot there, without the intro. It is read once on load, so open the link in a new tab. Headless screenshots use the same hash.

## Rendering notes

Shadows come from one directional light with a 4096 map that is re-fitted to the view and re-rendered only when needed. Tone mapping is ACES. The sky is a dome that follows the camera (pale blue overhead to haze at the horizon, unaffected by fog); the fog takes the haze colour, so distant hills fade into the sky rather than into the page. `haze.ts` replaces three's fog chunks with a height fog (densest in the valleys, averaged along each ray) that leans blue part-way, so ridges stand out in layers.

Trees (`trees.ts`) are instanced: each kind has three variants built once in units of height, a crown of many small clumps spread over an outline round a filling core, their normals mixing each clump's roundness with the crown's (soft light, no facets) and a trunk, drawn as one `InstancedMesh` per variant and part through `HeritageBuilder.instances`. Park trees carry their foliage as cut-out cards (`needles` / `leaves`, sprays drawn on a canvas, alpha-tested, two-sided, lit with the crown's outward normal and darker inside) round a small dark solid core; their shadows use the same cut-out. Only clipped shrubs stay solid. The park is mostly a plantation of saplings in rows (`forest`), with a few patches of old trees (`oldWood`, shared with the terrain colour and the distant stands); saplings, the tomb road's 檜柏 and 1935 雪松 and the 陵園大道 plane trees (`avenue`) grow on the timeline: a negative lift in `aBuild` scales the instance up from that fraction of its 1937 size (`grow` in `trees.ts`), slowly at first, until `END`. Beyond the park, `saplings` adds stands of the 1928–30 plantation that green the hills by 1937. A per-copy `aBuild` (`InstancedBufferAttribute`) lets the tomb road's 檜柏 rise on the timeline; near trees cast shadows, the distant pine wood (`saplings`) does not, and park trees more than 70 m off the axis use coarser clumps. The hall and tomb have extra point lights that are on only while the camera is inside.
