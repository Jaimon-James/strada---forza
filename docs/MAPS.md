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
- **Road width.** The road is still 8.5 m with two lanes (step 2).
