# Testing the car port

How to run and test the final version of the Forza Horizon 2 car port.

## What the final version is

There are two versions, by design:

| Version | Cars | Who sees it |
|---|---|---|
| **Local dev game** (`npm run local`) | your three local cars in Strada's three slots | only you, on this computer |
| **Production build** (`npm run build`, `npm run portable`) | the three original Verona cars | everyone else |

The local cars use your private files in `local-assets/`. Those files never go into a build, `git` or `play/`, and `npm test` checks that.

| Slot | Shown as | Starts in | Cockpit, instruments and engine-sound character |
|---|---|---|---|
| 0 | Porsche 911 GT2 RS | Quartz blue | Corsa 6S |
| 1 | Ferrari 458 Speciale | Sunset orange | Falco R |
| 2 | Ferrari 288 GTO | Alpine white | Strale 82 |

Each car's body is the 3D model you supplied in `forza/converted/`, converted by `art/import_glb.py` into Strada's car format and finishes: `model.car`, `model-lite.car` and `model.json` in `local-assets/cars/<id>/`. Where a car has no converted model, it falls back to its original Strada-style design (`body.*`, from `art/coachwork_local.py`), and then to the slot's Verona body. Handling and performance come from your local specs (Phase 3). Grip stays at Strada's level, and acceleration is tuned towards the real cars.

## Start it

```
npm run local
```

This checks `local-assets/` (`tools/local-check.mjs`), lists what each slot will load, then starts the dev server and opens the game in your browser. If something is missing or out of date, it names the command that fixes it, and does not start.

The same game without the check: `npm run dev`, then open http://127.0.0.1:5173/.

Add `?verona` to the address (http://127.0.0.1:5173/?verona) to drive the original cars in the same dev game.

Needs: Node 24, a browser with WebGL 2 (Chrome or Edge), and `local-assets/` as written by the converter and the body build.

**Open it from a link instead (Windows).** `npm run local:install` adds a desktop link, **Strada (private)**, and starts a small server when you log in. The game is then at http://127.0.0.1:5180/ whenever the computer is on: bookmark it. The server serves this computer only. It reads the cars from `local-assets/` as they are on disk, and it rebuilds the private copy in `local-build/` (ignored by git) when the game's code is newer. Messages go to `temp/local-server.log`. `node tools/local-install.mjs --remove` takes the link and the start-up entry away. Without installing: `npm run local:serve`.

## What to test

**Garage** (pause menu → garage):
- [ ] The three slots show the local cars' names and stats.
- [ ] Each car starts in its own colour. There are 9 swatches: Strada's 8 plus the car's own.
- [ ] A picked colour is remembered after a reload. `?verona` keeps its own colours.

**Driving**, each car on the open road:
- [ ] The cars feel different from each other, and from the Verona cars under `?verona`.
- [ ] Acceleration and top speed suit the car. `node tools/car-bench.mjs --local` prints the measured figures beside the published ones.
- [ ] Braking and cornering feel like Strada. That is by decision: Strada's grip is kept.
- [ ] Engine sound keeps the slot's character.

**Views** (**C** cycles the cameras):
- [ ] Chase views show your model, with all four wheels in their arches, including at full steering lock.
- [ ] The brake calipers turn with the front wheels, and the discs spin with them.
- [ ] Cockpit view uses the slot's Verona interior, lowered where the new roof is lower.

**Lamps and weather:**
- [ ] Headlamps light in tunnels and at night. Brake lamps light under braking, and reversing lamps when reversing.
- [ ] Rain: the windows and the paint get wet as they do on the Verona cars.

**Damage:**
- [ ] Hit a barrier: the body dents, and lamps, mirrors and glass break as on the Verona cars.

**Ghost and time trial:**
- [ ] A time trial saves a ghost, and the ghost replays as the same local car.

**Controls** (pause menu → Controls), in both the private and the public version:
- [ ] Select an action, press a new key: the row shows it and driving uses it.
- [ ] A key another action uses swaps over, and the note under the list says what changed.
- [ ] Delete clears a key, Esc cancels a change, and **Restore default keys** puts them all back.
- [ ] Changed keys are kept after a reload, and the loading screen and repair hint name them.

**Production build** (optional):
- [ ] `npm run build`, then `npm run preview`: the Verona cars, and no requests to `local-assets/`.
- [ ] `npm run portable`: the single file in `play/` runs with the Verona cars.

## After changing something

| You changed | Run |
|---|---|
| `forza/converted/cars_index.json` (cars added or removed), or a model in `forza/converted/` | `npm run local:cars` |
| `art/import_glb.py` | `npm run local:cars` (it rebuilds every body, since the importer is newer) |
| a body design in `art/coachwork_local.py` | `blender -b --factory-startup --python art/coachwork.py -- 3 4 5`, then `node tools/forza-to-strada.mjs` |
| the converter or its car table | `node tools/forza-to-strada.mjs` |
| anything that changes how a car accelerates (the converter, `src/chassis.js`, `src/cars/derive.js`), or after `npm run local:cars` adds a car | `npm run local:tune` |
| game code | nothing; the dev server reloads |

Then `npm run local` again. `npm run local:cars` makes a spec for every car in your index, imports the models that are new or changed since their body was built (`-- --all` for all of them, `-- 3 7` for those slots), and converts again so each spec uses its body. It finds Blender by itself; set `BLENDER` to use another copy. Importing all 19 cars takes about 5 minutes. A car already in the lineup keeps its slot, new cars are added after the last one, and removing a car moves the later ones up. By hand, `blender -b --factory-startup --python art/coachwork.py -- import 0 2` converts only those slots. Ids 3, 4 and 5 are slots 0, 1 and 2, and you can build one at a time. To go back to a designed body, delete that car's `model.json` and run the converter. Blender 5.2 is the portable copy in `%LOCALAPPDATA%\Programs\Blender\`.

`npm run local:tune` fits the launch of every car past the first three to the database's 0-60 mph time, saves the result in `forza/tuning.json` and converts again. Add car ids (`-- FER_Enzo_02`) to tune only those. It takes a few minutes for 16 cars.

Before you commit: `npm test`. It also runs the licence guard, `tools/check-local-assets.mjs`.

## Steering

Your private copy starts with the Handling assist set to **Off**: the car no longer follows the road by itself, so steer into every bend. Settings › Driving › Handling switches between Tour, Sport and Off. The converted cars' steering is speed-sensitive above about 80 km/h: taps make small corrections, and holding the key still turns hard.

## Smoothness

Every frame at 60, 30 or 120 Hz now moves the car the same distance, and no shader is built in the middle of a drive (`docs/CAR_SYSTEM_NOTES.md` item 34). On a laptop with integrated graphics, Auto quality is limited by the GPU and runs at about 52 to 55 fps at 1080p. For the smoothest drive choose Settings › Video › Graphics › **Low**, which held 60 fps, or Frame limit › **30 FPS**, which is perfectly even.

## Exhaust pops

Every drivable car now crackles when you lift off at high revs, bangs on a full-throttle upshift and on the limiter, and often blips on a downshift. Each bang puts a short flame at the car's own exhaust tips (`docs/CAR_SYSTEM_NOTES.md` item 35). To hear and see it, drive hard in 3rd or 4th, then lift off completely. A strong bang shows flame for about a fifth of a second. Settings › Driving › **Exhaust pops** turns the sound and the flames off together.

If a converted car's flames come from the wrong place, the importer has misread its exhaust. Measure the outlets again with `blender -b --factory-startup --python art/coachwork.py -- import outlets <slot>`, then run `node tools/forza-to-strada.mjs`.

## Cockpits

Each car uses one of Strada's three cockpits: 0 Corsa 6S, 1 Falco R or 2 Strale 82. To change one, set `"cockpit"` on that car's entry in `forza/converted/cars_index.json`, then run `node tools/forza-to-strada.mjs` and reload. A car whose entry says `"driverSide": "right-hand drive"` (the M600) sits on the right, in a mirrored cockpit whose dials, screens and labels still read normally.

## Known limitations

All are explained in `docs/CAR_SYSTEM_NOTES.md` §8:
- In a private drive, your partner sees your car's colour as the nearest of Strada's 8, and, on a production build, your car as a Verona car.
- Liveries other than Plain are off for the new bodies. They follow the Verona panel layout.
- A converted model's lamp lenses are left out, so the lit reflectors behind them show. It has no Strada registration plate.
- If a model's two wheels on one axle sit at different widths, the importer keeps the one nearer the spec's track and mirrors it, and says so. The game draws each axle symmetrically.
- A converted model has roughly twice the triangles of a Verona car.
- A model reaching more than 2.73 m from its centre, the most the body format holds, is flattened at that limit. The importer names the parts it clamps.
- Some models have no separate reversing lamp.
- The cars stop a few per cent short of the database's top speed: Strada's limiter starts closing the throttle at 95 % of the limit.
- A car tuned with a long launch to match the database's 0-60 mph time is slow to pull away from rest. Once moving, it responds on the throttle as quickly as a Verona car with the same induction (`docs/CAR_SYSTEM_NOTES.md` item 32).
- All the added cars past the first three use the Falco R engine-sound tracts. Each uses one of Strada's three cockpits, chosen in your car list (`docs/CAR_SYSTEM_NOTES.md` item 36), not its own interior.
- In a right-hand-drive cockpit (the M600), the centre-console switches and the Strale 82's gear gate are mirrored, and a knocked wing mirror folds on the other side.
- Distant-car copies and crash debris use the slot's Verona shapes.
- Where the steered front tyre needs it, a body can be a few centimetres wider than the real car.
- Map sections are deferred (`docs/MAP_SECTIONS_PLAN.md`).
