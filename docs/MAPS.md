# Maps

Strada can drive a road other than the 24 km Passo di Sera route. This is step 1 of the freeway plan. It builds on [MAP_SECTIONS_PLAN.md](MAP_SECTIONS_PLAN.md), with one difference: maps are original road definitions in code (`src/maps/`), not files exported from Blender.

**Status:** in progress. Maps open in the dev game and the private build only. The public build ignores `?map=`, and the main route is unchanged. A test compares its tables and terrain with fingerprints recorded before maps existed.

## Driving a map

- Dev game: `npm run dev`, then `http://localhost:5173/?map=prova`
- Node tools and tests: `STRADA_MAP=prova node …`

An unknown id prints a warning and drives the main route.

## How it works

- `src/maps/index.js` lists the maps and reads the choice: `?map=` in the page, the worker's name in the scenery worker, `STRADA_MAP` in Node.
- `src/route.js` reads the choice once, when it loads. On a map:
  - `LENGTH`, `STAGE`, `sections`, `finishName` and the feature lists are the map's;
  - the tables are built from the map's heading and height splines;
  - `terrainHeight` asks the map;
  - `mainRoute` is `false`.
- `src/landscape.js` names the scenery worker `strada-map:<id>`, so the worker's own copy of `route.js` builds the same road.
- `src/renderer.js` loads none of the main route's landmarks on a map: villages, bridges, tunnels, the lake, the cable car, Punta Stella, the fort, the birds, the harbour, the waterfall, the observatory, the timing gantries and the shore survey. Each is an empty stand-in.
- The far terrain (`src/crinale.js`) is surveyed from the map's terrain when it loads. `tools/crinale.mjs` bakes only the main route.
- The minimap draws no shore when a map has no lake.
- The in-car navigation screen draws the map's road over a plain ground; its relief image is the main route's.
- Modules that know the main route's own places switch them off on a map (`mainRoute` false):
  - the harbour, observatory, pass and finish clearings in the scatter, banks, beds and undergrowth;
  - the creek and the waterfall clearing;
  - the snow poles, the pass's sparse planting and its late snow;
  - the sign survey corrections, and the bells, gulls, alpine birds, lake, coast and bridge-stay sounds;
  - drains, studs, rails and roadworks that stop at the main route's finish plaza.
- The timing stripes and the chequered finish line on the road follow `STAGE` and `LENGTH`.
- One direction board stands before the end of each stage, so a map with fewer stages has fewer boards.
- Each map saves its own times, ghost, split times and road bookmark under `strada-map-<id>-…` keys. Its best time goes there too. The settings (controls, paints) stay shared, and they keep the main route's best time untouched.

## Road width

A map can give its own cross-section, `road: {lanes, lane, median, shoulder, dash}` (`src/cross-section.js`). Without one it keeps the main route's road exactly: one 3.937 m lane each way, a dashed centre line, pavement to 4.25 m and the rail at 4.68 m.

From the cross-section, `route.js` derives:
- `PAVE`: the pavement's half width, `edgeLine + shoulder`;
- `RAIL`: `PAVE + 0.43`;
- `WIDEN = PAVE − 4.25`: exactly 0 on the main route;
- `across`: the road mesh's columns;
- `customRoad`: whether the map has its own cross-section.

On a wider road:
- **Moved out by `WIDEN`.** Everything past the edge: the verge survey (`cuts`) and far terrain, the scatter and its plants, signs and their sight lines, the kerb, drains and studs, roadworks, leaves, ivy, crash ground and debris.
- **Built from the lanes.** The road mesh columns, the paint in the road shader (`laneGLSL`) and its grip effect in `ride.js` (`paintCover`). Each lane gets its own wheel-track wear and puddle pattern (`laneTrack`), in the shader and in the physics' puddle sampler.
- **Main-route frame.** Scenery is planned in main-route offsets and moved out when it becomes a world point: the scatter's `plant`, `outward(l)`. Sign sites are stored where they stand, and `signPocket` answers in the scenery's frame.

### Median barrier

A median above 0 puts a concrete barrier on the centreline: the published New Jersey shape, 813 mm tall, 610 mm across the foot and 152 mm across the top (`BARRIER`). The median must be at least 0.61 m so the foot fits. `carriageway.barrier` is half the foot, or 0 when there is no barrier.
- **Mesh.** `road.js` draws it in the hard batch with the kerb's concrete, and as three quads far away.
- **Cars.** `barrierContact` in `contact.js` first meets the foot from the car's own carriageway, with the rail's arc correction, then the outer rail as before. Concrete doesn't bend, so there's no rail wear.
- **Debris.** Chips and sparks bounce off the foot back to the side they came from, or fly over the top (`crash-road.js`, `debris.js`).
- **Surface.** The road shader darkens the asphalt by the foot, and leaves keep off it.

### Lanes for cars

Cars keep the main route's offsets within a lane and add `laneShift(i)`, lane i's centre less 2.033 m: exactly 0 on the main route, so its traffic, starts and races keep every bit.
- **Traffic.** On a road with more than one lane each way, each car draws a lane when it appears and keeps to it; oncoming cars mirror it. A one-lane road draws nothing extra, so the main route's traffic is unchanged.
- **The player.** Starts in the outermost lane (`START_LANE`, keep right), and a recovery comes back in the lane they were in (`laneAt`).
- **Cruise control.** Holds the lane it was switched on in. It overtakes across the centre line only on a two-lane road without a median; elsewhere it follows until lane changes come in (step 4).
- **Races and two-player drives.** They line up on one carriageway: the field (`FIELD`) is centred on its middle, and the drivers' lines and limits are offsets from there. On the main route the field is the whole road, as before.

`src/maps/larga.js` is the test road with three 3.6 m lanes each way, a 1.2 m median with a barrier and 2.4 m shoulders.

## A map's shape

See the comment at the top of `src/maps/schema.js`. `checkMap` enforces:
- a whole number of stages, at most 6, starting at `i·stage`;
- sign names that the plate lettering can draw (`src/sign-type.js`);
- at most 10 tunnels;
- feature lists that are sorted and don't overlap;
- spline nodes covering the road plus 1600 m at each end.

`src/maps/prova.js` is a 3.2 km invented test road.

## Not done yet

- **Bridges, tunnels, towns and creeks on a map.** Their meshes are baked for the main route, so a map's lists stay empty for now. Forests work.
- **Lighting and sky.** They are still set for the lake valley, and the sky keeps its mountain silhouettes.
- **Lane changes.** Traffic and cruise control keep their lanes; changing lanes, and traffic speeds and spacing for a freeway, come in step 4.
