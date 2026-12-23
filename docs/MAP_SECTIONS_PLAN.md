# Map sections plan

Phase 5 of the car port: a plan only. No code has changed for it.

**Status: deferred.** On 2026-12-19 you chose to leave map sections out of the final version of the port. It stays here for later. Its steps 1–5 are now being done for the freeway plan, with maps written in code: see [MAPS.md](MAPS.md).

**Goal.** Let you drive a short road section that you build in Blender. A section has a centreline, a cross-section, a heightfield and props. It loads in the same local-only way as the Phase 4 cars: dev mode with `local-assets/` present. The production build and the 24 km Passo di Sera route stay exactly as they are.

**Scope.**
- The format takes whatever your Blender exporter writes. The plan does not cover getting map geometry out of the game's files, for the same reason as the car bodies in Phase 4. The examples use an invented place, *Valle Chiara*.
- Section data lives in `local-assets/sections/`, which git ignores and `tools/check-local-assets.mjs` already guards.
- Surface grip can be scaled from your local `forza/physics/surfaceTypes.xml`. As for the cars, committed code would hold field names and formulas only, never values from that file.

Paths are relative to the repository root. **d** is the distance along the road in metres. **l** is the sideways offset in metres; positive is the uphill shoulder, as in `route.js`.

## 1. How the road works today

A section has to fit these facts.

**One line, not a network.** `src/route.js` builds the whole drive as one 24 km line when the module loads:
- Seeded heading nodes and an elevation spline become tables with a 1 m step. They hold position `X Y Z`, heading `A`, curvature `K`, grade `S` and bank `B`.
- The tables have 1600 m of padding before the start and after the finish.
- Each step is 1 m of road measured along the slope.
- Everything asks the world by `(d, l)`: `roadPoint`, `sidePoint`, `terrainHeight`, `groundPoint`, `heading`, `grade`, `curve`, `bank`.

**Features are station ranges.** `tunnels`, `bridges`, `towns`, `creeks` and `forests` are lists of `[d0, d1]`. `sections` names six 4 km stages, and `finishName` names the finish.

**Hard-coded places.** `terrainHeight` contains fixed stations: the creek valley and the snow drift band. Twenty modules compare `d` with literal stations: `alpine.js`, `argine-sites.js`, `audio.js`, `bedding.js`, `chart.js`, `forte.js`, `ivy.js`, `leaf-drift.js`, `osservatorio.js`, `porto.js`, `rails.js`, `riva-sites.js`, `road-detail.js`, `roadworks.js`, `route.js`, `scatter.js`, `sign-sites.js`, `sonic-cues.js`, `surface.js` and `underplant.js`.

**Limits of today's road** (measured from `route.js`): tightest radius 57 m, steepest grade 12.4 %, cross slope up to 6.5 %.

**Fixed cross-section.**
- Pavement half-width `PAVE` = 4.25 m and rail offset `RAIL` = 4.68 m.
- The road strip is built at fixed offsets, with a camber of −0.00117·l².
- `ride.js` puts the edge line at 3.937 m, and its shoulder blend runs from 3.71 m to 4.36 m.

**Streaming in 80 m packets.**
- `renderer.stream(d)` keeps a window of chunks, `index = floor(d / CHUNK)`. The window size comes from the `fidelity.js` preset.
- `Landscape` (`src/landscape.js`) asks a single worker (`scatter-worker.js`) for three kinds of data per index:
  - `road`: `roadData` in `road.js`
  - `grove`: `scatter` in `scatter.js`
  - `soil`: `soilTile` in `soil.js`
- All three call `route.js` functions. **The worker has its own copy of `route.js`,** a second module graph.

**Data baked from the route** (in `public/`):

| File | Tool | What it holds |
|---|---|---|
| `models/crinale.bin` | `tools/crinale.mjs` | far terrain: one cross-section every 10 m, at 24 fixed offsets out to 468 m, heights ×32 as Int16 |
| `models/riva.bin` | `tools/riva.mjs` | shore stones, brush and trees, sorted by station |
| `surface/relief.webp` | `tools/relief.mjs` | the map plate, surveyed from the same terrain |
| about 20 landmark packs | `tools/check-*.mjs`, art scripts | bridges, tunnels, villages, the harbour, the fort, the cable car and others, at fixed stations, each with its own loader |

**Grip has no surface types.** `ride.js` sets each wheel's grip as:

```
w.grip = 1 − .238·shoulder − .042·wet·paint − loss·film − .036·stud·wet − .202·skim
```

The terms are the road edge, the paint lines, the water film, the shoulder studs and aquaplaning. `chassis.js` multiplies in the car's grip and a global wetness term. Off the pavement there is only the fixed shoulder loss.

**Saved progress is tied to this route.** The keys are `strada-passo-sera-ghost-1` (`trial.js`), `strada-passo-sera-sectors-1` (`sectors.js`) and `strada-passo-sera-road-bookmark` (`journey.js`).

## 2. Where the brief and the code disagree

Each item gives the smallest change I propose.

1. **"Add a section using the `route.js` streaming."** There is only one line, so a section can't branch off it. Splicing a section into the 24 km line would:
   - move every station after it.
   - invalidate the baked packs, the landmarks, trial times and ghosts.

   **Proposal:** a section is a separate local drive. While you drive it, it replaces the route tables, the way `benchRoad()` already does for the bench. Streaming, road building, scatter and physics then need no new paths, because they already ask `route.js`. Splicing stays a later option (§7).
2. **"Cross-section."** The pavement width and the paint lines are constants shared by physics, audio and rendering. **Proposal for version 1:** sections keep Strada's two-lane, 8.5 m pavement. The section's cross-section describes:
   - camber and bank of the pavement
   - the verge profile beyond the rail
   - surfaces by offset

   Other widths are a later step, with the files listed in §7.
3. **"Heightfield."** Strada asks for terrain by `(d, l)`, not by world `(x, z)`. Turning a world grid into `(d, l)` needs the search that `relief.mjs` does per sample, which is too slow per frame. **Proposal:** the Blender exporter samples the terrain along the centreline into a `(d, l)` grid. That is the same layout as `crinale.bin`, with a finer grid near the road.
4. **"Props."** Strada scatters vegetation from code and places landmarks from baked packs, each with its own loader. There is no general prop format. **Proposal:**
   - your props come as one mesh library plus a placement list.
   - trees and undergrowth keep Strada's own scatter, steered by the section's `forests` ranges.
5. **"`surfaceTypes.xml` sets grip."** The brief also says to use `forza/physics/` only as a reference for tuning the feel, and Strada has no surface types. **Proposal:** add a per-wheel surface factor relative to asphalt. Asphalt grip stays exactly as decided in Phase 3. Only the ratios between surfaces come from your file (§5).

## 3. Section mode

### 3.1 How it is switched on

The same pattern as the local cars:
- In dev, with `local-assets/` present and `?section=<id>` in the address, a new `src/sections/index.js` loads the section with a top-level `await`.
- `route.js` imports it before it builds its tables. So every constant that other modules read when they load is already the section's. That includes `LENGTH`, which 32 files import.
- In a build, `import.meta.env.DEV` is false. The branch and `src/sections/local.js` are removed, and the route is identical to today.
- Node tools and tests have no `location`, so they read `STRADA_SECTION=<id>` from the environment instead.

**Without `?section`, nothing changes.** A test compares hashes of the route tables with today's tables, like the existing `benchRoad(null)` test.

### 3.2 What the section replaces

- **Route tables.** `buildPath()` takes a source. Today's seeded generator stays the default. A section fills `X Y Z` and bank `B` from its centreline. `A`, `K` and `S` are derived exactly as now:
  - `dX = sin A`
  - `dZ = −cos A`
  - `K` and `S` from central differences
- **Length and stages.**
  - `LENGTH` becomes the section's drivable length.
  - `sections` becomes the section's own stage names. `stageAt` already clamps to the number of stages.
  - `finishName` becomes the section's.
- **Feature lists.** The lists are filled in place from the section, and are empty unless the section names them. `route.js` exports these arrays, so their importers keep working.
- **Hard-coded places.** `route.js` exports one new flag, `mainRoute`, that is false in section mode. The two fixed stations in `terrainHeight`, and the 20 modules listed in §1, skip their fixed places when it is false.
- **Landmark packs.** They are not loaded in section mode. The far terrain (`crinale.bin`), the shore data (`riva.bin`) and the map plate (`relief.webp`) are re-surveyed for the section (§4.3).
- **Terrain.** `terrainHeight(d, l)` reads the section grid in section mode (§3.3).
- **Saved progress.** The three storage keys get a section suffix, so section times and ghosts never mix with the main route.
- **Not in version 1:**
  - private drives with a second player: off in section mode.
  - traffic and the rival: off unless the section turns them on. They follow lanes by `(d, l)`, so they should work as they are.
  - lake water: off unless the section asks for it.

### 3.3 Terrain

- **Near grid.** Rows every 2 m along `d`. Columns every 0.5 m out to ±12 m, then every 2 m out to ±60 m. Heights in metres ×32, as Int16, giving ±1024 m in 3 cm steps.
- **Far grid.** The `crinale.bin` layout: rows every 10 m, at the 24 fixed offsets out to 468 m. It is surveyed by `tools/crinale.mjs --section`.
- **Lookup.**
  - On the pavement, the height comes from the road surface.
  - Between the rail and 12 m, it blends from the cross-section verge profile into the near grid.
  - Past 60 m, it uses the far grid.
  - The blends use `smooth()`, as `terrainHeight` does today.
- **Check.** Beyond the rail, the terrain must meet the road within 5 cm, with no gaps or overlaps at chunk joins. `road.js` already joins the shoulders across chunk cuts (`joinBanks`).

### 3.4 Streaming and the worker

`renderer.js` and `landscape.js` need no change for chunking. A section of length L uses chunk indices 0 to `ceil(L / 80)`, plus the padding.

The worker evaluates its own `route.js`, so it must load the same section. **Proposal:** before the first job, the main thread posts the section's tables (seven Float64 tables, about 0.2 MB for 3 km), and the worker's `route.js` builds from them. Letting the worker fetch the files itself would also work, but then the two copies could disagree. That risk is in §6.

## 4. Data format

Everything for one section is in `local-assets/sections/<id>/`:

```
section.json        description, lists, surfaces, stages
centreline.bin      Float32 x, y, z, bank per 1 m of road
near.bin            Int16 heights ×32, near grid (§3.3)
crinale.bin         Int16 heights ×32, far grid, from tools/crinale.mjs --section
riva.bin            shore data, from tools/riva.mjs --section (empty if no water)
relief.webp         map plate, from tools/relief.mjs --section
props.bin           prop meshes (§4.2)
```

### 4.1 `section.json`

```json
{
  "format": 1,
  "id": "valle-chiara",
  "name": "Valle Chiara",
  "length": 3200,
  "pad": [400, 400],
  "stages": [{"name": "Valle Chiara", "label": "Valley road", "start": 0}],
  "finish": "Ponte Chiaro",
  "start": {"d": 0, "lane": 1},
  "crossSection": {
    "camber": -0.00117,
    "verge": [[4.68, 0.0], [5.5, 0.12], [8.0, 0.9]]
  },
  "near": {"pitch": 2, "offsets": "standard"},
  "features": {"tunnels": [], "bridges": [], "towns": [], "creeks": [], "forests": [[300, 900]]},
  "surfaces": {
    "bands": [{"from": 4.36, "to": 6.0, "surface": "gravel"}, {"from": 6.0, "to": 60, "surface": "grass"}],
    "patches": [{"d": [1200, 1260], "l": [-4.25, 4.25], "surface": "cobbles"}]
  },
  "props": [{"prop": "stone-wall", "d": 410, "l": -6.2, "h": 0, "yaw": 0.0, "scale": 1}],
  "flags": {"traffic": false, "rival": false, "water": false}
}
```

| Field | Meaning | Checked by `tools/section-check.mjs` |
|---|---|---|
| `length` | drivable metres, start to finish | 500–24000 |
| `pad` | run-in before the start and run-out after the finish, in m. The route needs road past both ends for cameras and the far terrain. | ≥ 200 each |
| `centreline.bin` | one sample per 1 m of road measured along the slope, so `length + pad` samples. The Strada frame: x right, y up, z towards the start. | step 1 m ± 1 mm; radius ≥ 50 m; grade ≤ 15 %; bank ≤ 0.065 |
| `crossSection.verge` | `[l, height above the rail]` pairs beyond the rail. Used on both sides, mirrored. | rising offsets |
| `features` | the same meaning as the lists in `route.js` | sorted, no overlaps, inside the road |
| `surfaces.bands` | a surface by distance from the centre line, on both sides | known surface ids |
| `surfaces.patches` | a surface over a box of `d` and `l`, placed over the bands | inside the road |
| `props` | placements in `(d, l)` with height above the ground, yaw in radians and scale | a prop with that name exists |
| `flags` | systems turned on for this section | — |

The pavement itself is always asphalt unless a patch says otherwise.

### 4.2 Props

`props.bin` reuses the vertex layout of the STR1 packet (§1.2 of the car notes):
- Int16 position and normal, a finish slot and a baked shade.
- One mesh group per prop, after a small name table.

The existing packet reader in `motor.js` already decodes those groups. A new prop material maps the finish slots to Strada's scenery colours rather than to car paint. Placed props are merged into one batch per 80 m chunk, so draw calls grow by one per chunk at most.

### 4.3 Your Blender side

A new script, `art/section_export.py`, run as `blender -b <file.blend> --python art/section_export.py -- <id>`. It:
- reads a curve object named `centreline`, a terrain mesh named `terrain` and a collection named `props`.
- resamples the curve every 1 m along the slope.
- writes `centreline.bin`, `near.bin`, `props.bin` and a starter `section.json`.

Axes follow the car frame mapping: Strada `x = X`, `y = Z`, `z = −Y`. The start of the road is moved to the origin.

The script reads only the open `.blend` file. It refuses to write anywhere except `local-assets/sections/<id>/`.

Then run, in order:

```
node tools/section-check.mjs valle-chiara                 # validate the files
STRADA_SECTION=valle-chiara node tools/crinale.mjs --section
STRADA_SECTION=valle-chiara node tools/riva.mjs --section
STRADA_SECTION=valle-chiara node tools/relief.mjs --section
npm run dev  →  http://localhost:5173/?section=valle-chiara
```

With `--section`, the three survey tools write into the section's folder, and they refuse to write into `public/`.

## 5. Surfaces and grip

### 5.1 In the game

- A new `src/grip-surfaces.js` (`src/surface.js` already holds the ground shaders) looks up each wheel's surface from `(w.d, w.l)`: patches first, then bands, then asphalt.
- `ride.js` multiplies the result in, after today's terms:

```
w.grip ×= mix(dry[s], wet[s], wetness)
w.drag += drag[s] · speed
roughness amplitude ×= bump[s]
```

- On asphalt every factor is 1, so the main route and asphalt in a section behave exactly as today.
- Rumble surfaces reuse the existing shoulder studs (`w.stud`).
- Loose surfaces set the flag that `sonic-road.js` already uses for damp, loose tyre noise.

### 5.2 Values from your `surfaceTypes.xml`

A new tool, `tools/forza-surfaces.mjs`, reads `forza/physics/surfaceTypes.xml` locally and writes `local-assets/surfaces.json`.

**Which records it reads.** Each surface is one element under `<SurfaceTypes>`, named after the surface, for example `<Asphalt Category="HardWorld">`. A short map in the tool links each Strada surface id to one of those element names:

| Strada id | Element in the file |
|---|---|
| `asphalt` | `Asphalt` |
| `gravel` | `Gravel` |
| `dirt` | `Dirt` |
| `grass` | `Grass` |
| `cobbles` | `CobblestoneSmall` |
| `concrete` | `Concrete` |

**Fields it reads,** with the formulas. Everything is a ratio to `Asphalt`, so Strada's own asphalt grip is untouched:

| Strada factor | From | Formula |
|---|---|---|
| `dry[s]` | `Friction/FrictionScale` | FrictionScale(s) ÷ FrictionScale(Asphalt) |
| `wet[s]` | `WetWeather/WetFrictionScale` | WetFrictionScale(s) ÷ WetFrictionScale(Asphalt), then × `dry[s]` |
| off-road wet blend | `OffRoadness`, `OffRoadWetFrictionScale` | where OffRoadness > 0, blend `wet` toward OffRoadWetFrictionScale ÷ that of Asphalt, by OffRoadness |
| `slip[s]` (optional) | `OffRoadDryPeakSA`, `OffRoadWetPeakSA` | the car's cornering slope × PeakSA(Asphalt) ÷ PeakSA(s), so loose surfaces peak at a larger slip angle |
| `drag[s]` | `Aerodynamics/LinearDrag` | k · (LinearDrag(s) − LinearDrag(Asphalt)), with k tuned on the bench |
| `bump[s]` | `Bumpiness/Scale` | Scale(s) ÷ Scale(Asphalt) |
| rumble | `Rumble`, `IsPenaltySurface` | rumble surfaces use the shoulder-stud path. Penalty flags are not used. |

These fields are not documented, so I can only infer what they mean from their names. The tool prints each ratio. `tools/car-bench.mjs --surface <id>` then measures 0–100 km/h, 100–0 km/h braking and the 100 m circle on a flat road of that surface, against asphalt.

**Without the file,** every surface is asphalt and `section-check` warns. Production never loads sections, so it is not affected.

### 5.3 What stays private

Like the car specs:
- `surfaces.json` holds the ratios and stays in `local-assets/`.
- The committed tool contains the element map and the formulas above, nothing else.
- `tools/check-local-assets.mjs` already indexes every file under `local-assets/` and `forza/`, so no change is needed there.

## 6. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| The worker's copy of `route.js` builds a different road from the main thread's | the road you see and the road you drive on disagree | post the tables from the main thread; a test compares main and worker samples |
| A module with a fixed station is missed when adding `mainRoute` | a landmark, sound cue or roadwork appears in the section | the 20 files listed in §1; a section-mode test checks that no landmark meshes are made |
| Fixed cross-section | sections must use Strada's 8.5 m two-lane road | §7 lists what a variable width needs |
| Tighter curves or steeper grades than today's road | the chase camera, AI and steering assist were tuned for radius ≥ 57 m and grade ≤ 12.4 % | `section-check` limits: radius 50 m, grade 15 %; allow more only after a drive check |
| Lighting, sky and probes are set for the lake valley | a section can look lit for another place | version 1 accepts this; per-section light settings are a later step |
| The map extent in `chart-extent.js` is fixed | the minimap is wrong | the relief plate is re-surveyed with its own extent; the map is hidden if the plate is missing |
| The `surfaceTypes.xml` field meanings are inferred | wrong grip on loose surfaces | ratios only, asphalt fixed, bench per surface, values easy to override in `surfaces.json` |
| Terrain seams | cracks or floating verges at chunk joins | the 5 cm seam check in §3.3, and the existing `joinBanks` |
| Load time and memory | a 10 km section is about 11 k centreline samples (0.2 MB) plus about 1 MB of near grid | fine for dev; a warning above 10 km |
| Private data in a build | section files in `dist/` or `play/` | dev-only branch removed by Vite; the existing guard fails `npm test` |

## 7. Later options, not in version 1

- **Splice a section into the main route.** This needs matching position and heading at both joins. It would mean re-baking every pack in §1 for stations after the splice, and changing the storage keys. Large, and it changes the shipped route, so only as a separate design.
- **Other road widths.** `PAVE`, `RAIL`, the strip offsets in `road.js`, the edge line and shoulder thresholds in `ride.js`, the rails in `rails.js`, and the lane offsets used by traffic and the rival would all become per-station values.
- **Per-section light and sky.**

## 8. Files that would change

New:
- `src/sections/index.js`, `src/sections/local.js`, `src/sections/schema.js`
- `src/sections/terrain.js` (grid lookup)
- `src/grip-surfaces.js`
- `tools/section-check.mjs`, `tools/forza-surfaces.mjs`
- `art/section_export.py`
- `tests/sections.test.js` and `tests/grip-surfaces.test.js`. They run on a small fixture section that a script generates from a few spline points: an invented road with no game data. So they run without `local-assets/`.

Changed:
- `route.js`: route source, `mainRoute`, section lists, terrain dispatch
- `landscape.js`, `scatter-worker.js`: section tables to the worker
- `ride.js`: surface factors; `sonic-road.js`: loose flag
- the 20 modules with fixed stations (§1): a `mainRoute` check
- `renderer.js` and the landmark loaders: skipped in section mode
- `trial.js`, `sectors.js`, `journey.js`: storage keys
- `chart.js`, `chart-extent.js`: the section's plate and extent
- `tools/crinale.mjs`, `tools/riva.mjs`, `tools/relief.mjs`: `--section` output
- `tools/car-bench.mjs`: `--surface`

Not changed: the cars, the cockpits, the UI, the cameras, the fidelity presets, the build, and the production route.

## 9. Order of work

Each step keeps `npm run dev`, `npm test` and `npm run build` working, and stops for your review:

1. Route source abstraction, with the equality test. No behaviour change.
2. The section loader, the schema and the generated fixture section. Drive it in dev on flat ground.
3. The terrain grid, the tables in the worker, and the seam test.
4. `mainRoute` in the 20 modules, landmark skipping, storage keys and the minimap.
5. `--section` on the three survey tools.
6. Surfaces: `forza-surfaces.mjs`, the factors in `ride.js`, and the bench `--surface`.
7. The Blender exporter, then your first real section.
