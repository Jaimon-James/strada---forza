# Strada car system notes

Phase 1 of the Forza Horizon 2 car port. The three Verona cars keep their slots, garage places, cockpits and engine-sound characters. Each slot gets one Forza car's name, specs and handling. From Phase 4 it also gets a new body: an original Verona design built to that car's package, not a copy of the car (§7, Phase 4):

| Slot (numeric id) | Verona car today | Forza car (MediaName) | Shown as |
| --- | --- | --- | --- |
| 0 | Corsa 6S | `POR_911GT2_12` | Porsche 911 GT2 RS |
| 1 | Falco R | `FER_458Speciale_15` | Ferrari 458 Speciale |
| 2 | Strale 82 | `FER_GTO_84` | Ferrari 288 GTO |

No game code was changed in this phase.

- Source: upstream `Leonxlnx/Strada`, branch `main`, commit `49c6e86`, checked out on 2026-12-18. The port is on branch `forza-port`.
- Paths are relative to the repository root. `file.js:123` means a line number in that file.
- **Car frame** means Strada's body space: metres, +X right, +Y up, +Z toward the **rear**, origin on the ground. The front axle has a negative Z.
- **Forza frame** means the space of the car's `Locators.xml` and models: metres, +X right, +Y up, +Z toward the **front**. See §6.1 for where its origin is.
- **Private data.** Game files, the database and anything converted from them stay in `forza/` and `local-assets/`, which git ignores. `tools/check-local-assets.mjs` enforces this during `npm test`. This document names database fields and formulas but contains no values from the game.

## 0. Baseline

| Check | Result |
| --- | --- |
| `npm ci` | OK |
| `npm test` | 403 tests, 403 pass, 0 fail, about 90 s. This is the original 400 plus 3 for the licence guard. |
| `npm run build` | OK: 174 modules, one 1.87 MB JS chunk. The "chunk larger than 500 kB" warning was already present. |
| `npm run dev` | Vite 7.3.8 ready on `127.0.0.1`. Vite serves any file under the project root in dev mode, but it cannot list a folder. |

The browser checks in `tools/` (`drive-check`, `parts`, `budget`, `measure`) need the system Chrome and Playwright. They were not run in Phase 1.

## 1. From `art/Verona.blend` to the running game

### 1.1 The pipeline starts from Python, not from the .blend

`art/Verona.blend` is an **output**. `art/coachwork.py` builds all three cars procedurally in Blender 5.2 (bpy + NumPy), writes the game packets, and then saves `Verona.blend` as a poseable "workshop" scene. The scene's own guide text says that saving the .blend does not publish changes to the game.

```sh
blender -b --factory-startup --threads 2 --python-exit-code 1 --python art/coachwork.py
# options after "--": 0|1|2 (one car), body | low (one detail level), preview (write temp/v*.car), quick, scene
```

| Script | Output | Content |
| --- | --- | --- |
| `art/coachwork.py` | `public/models/{0,1,2}.car`, `{0,1,2}-lite.car`, `art/Verona.blend` | Hero and low-detail Verona bodies, one wheel master each |
| `art/viaggio.py` | `public/models/{3,4,5}-lite.car`, `art/Viaggio.blend` | Local traffic: Livia estate, Rocca crossover, Borgo van |
| `art/lampglass.py` | `public/models/lampglass.bin` | Clear lamp covers, one mesh per Verona car |
| `art/cockpit.py` (after `node tools/cockpit-layout.mjs`) | `public/models/cockpit.bin`, `art/Cockpits.blend` | Three interiors with steering wheels, gloves and interior glass |

### 1.2 The STR1 packet (`.car`)

All values are little-endian. `motor.js:27` (`vehicleData`) is the reader; `coachwork.py:3080` (`packet`) and `coachwork.py:3262` (`build`) are the writer.

| Offset | Type | Field | Corsa 6S |
| --- | --- | --- | --- |
| 0 | char[4] | Magic `STR1` | |
| 4 | f32 | `offset`: lateral hub offset (half track at the hub), m | 0.842 |
| 8 | f32 | `radius`: rear rolling radius, m | 0.352 |
| 12 | f32 | `frontRadius`, m | 0.340 |
| 16 | f32 | `rear`: rear axle Z, m | 1.338 |
| 20 | f32 | `front`: front axle Z, m | −1.202 |
| 24 | f32 | `tail`: rear extent, m | 2.274 |
| 28 | group | Body | |
| … | group | Wheel master | |

A **group** is `u32 vertexCount`, `u32 indexCount`, then `vertexCount × 8 × i16`, then `indexCount × u32`. The eight i16 values per vertex are x, y, z (× 1/12000 m), nx, ny, nz (normalized), the **finish slot** (material ID) and a baked occlusion value (0–255).

The exporter evaluates every Blender object, takes the index of the object's first material as its finish slot and merges everything into **one welded mesh per group**. It then converts Blender axes (X right, +Y forward, Z up) to the car frame, quantizes, removes degenerate triangles, fixes the winding and bakes occlusion.

**Consequence:** object names, collections, pivots and empties never reach the game. The game gets one body mesh and one wheel mesh. The four brake calipers are packed as the last islands of the body group, and `calipers.js` slices them off at load time.

Measured packets (`.car` files in `public/models/`):

| File | Size | Body verts / tris | Wheel verts / tris | Body bounds X / Y / Z (m) |
| --- | --- | --- | --- | --- |
| `0.car` Corsa 6S | 2.9 MB | 87,564 / 114,140 | 7,124 / 10,072 | ±1.10 / 0.10–1.31 / −2.25…2.27 |
| `1.car` Falco R | 3.1 MB | 99,004 / 122,582 | 7,145 / 10,140 | ±1.12 / 0.07–1.27 / −2.32…2.37 |
| `2.car` Strale 82 | 2.8 MB | 80,521 / 121,576 | 6,967 / 9,880 | ±1.07 / 0.11–1.28 / −2.24…2.24 |
| `0-lite` … `2-lite` | 185–221 kB | 5,814–6,922 / 7,310–8,906 | ≈280 / ≈350 | same as hero |
| `3-lite` … `5-lite` (traffic) | 344–374 kB | 11,836–13,409 / 11,844–12,352 | ≈700 / ≈720 | taller cabins, up to Y 1.76 |

The car's origin is on the ground near the middle of the **body length**, not at the middle of the wheelbase. For the Corsa, the front axle is at −1.202 and the rear axle at +1.338.

### 1.3 Finish slots (material IDs)

Fixed order shared by `coachwork.py` (`MATS`), `motor.js` (`finishColor`), `calipers.js`, `flex.js` and the damage code:

| Slot | Name | Slot | Name |
| --- | --- | --- | --- |
| 0 | Lacquer: **paint** (`paintRGB`) | 10 | Running lamp / headlamp emitter |
| 1 | Smoked crystal: **glass** and lamp lenses | 11 | Registration enamel |
| 2 | Satin black | 12 | Cobalt (plate band) |
| 3 | Ceramic (arch liners) | 13 | Amber (indicators) |
| 4 | Billet (machined alloy) | 14 | Carbon weave |
| 5 | Chrome | 15 | Forged graphite (rims) |
| 6 | Rubber (tyres) | 16 | Calipers |
| 7 | Red lens | 17 | Silencer / steel |
| 8 | Stop lamp | 18 | Accent |
| 9 | Tail lamp | 19–20 | Runtime only: torn tread (`torn-tread.js`) |

The car shader has **no texture input** for the body. All colour comes from the finish slot, procedural noise maps, the reflection probe and the procedural livery.

### 1.4 Loading at runtime

1. `motor.js:27` `vehicleData(id, lite)` fetches `./models/<id>[-lite].car` through `asset.js` `binary()`. The portable file injects Blob URLs, the hosted site uses a gzip pack index, and the plain site uses `fetch`.
2. It returns `{id: id%3, variant: id, label, lite, offset, radius, frontRadius, rear, front, tail, body, wheel}`. `prepareCalipers` then splits off the calipers of hero models.
3. `renderer.js:129` loads `0.car` and all six `-lite` packets at start. Other hero cars load on demand (`renderer.model`, `changeCar`).
4. Each player car is a `Motor` (`motor.js:388`): a shell, four wheel meshes sharing one geometry (mirrored by scale, front wheels scaled by `frontRadius/radius`), calipers and a depth-only cover. A second, **lite** `Motor` (the "reflector") draws the car into the puddle reflection pass. Each pair is cached per id in `renderer.garage`.
5. The time-trial ghost (`rival.js`) and all traffic use the lite models.

### 1.5 Paint, wheel and trim options

These are not part of the art pipeline. They are runtime uniforms:

- `motor.js:19` `colours`: eight named paints that set `paintRGB`.
- `livery.js:3-6` `designOptions`: livery (Plain, Twin stripe, Targa, Tricolore), finish (Gloss, Satin, Pearl) and rims (Factory, Silver, Bronze, Graphite). They are sent as `coachFinish.xyz`, and `coachFinish.w` carries the car id.
- Liveries and race roundels are **drawn procedurally in the fragment shader** at fixed positions in Verona shell coordinates (`livery.js` `racingPaint`, `roundel`). Race numbers come from `raceNumbers` (`'24','68','82'`), and the roundel digits are chosen by `coachFinish.w`.
- They are saved in `localStorage` under `strada-passo-sera-1` as `prefs.car` (an index), `prefs.paints[i]` and `prefs.designs[i]`. Both arrays are sized by `lineup.length` and indexed by car number. `caps.car = lineup.length − 1` clamps the saved car (`main.js:32-48`).

## 2. Where the three cars are hard-coded

The "Unknown id" column says what happens today if a fourth car id reaches that code: **crash** (property of `undefined`), **NaN** (silent bad numbers), **fallback** (uses car 0 or a default) or **off** (the feature is skipped).

### Identity, garage and saves

| Location | What | Unknown id |
| --- | --- | --- |
| `motor.js:14` `lineup` | Name, year, type, power, weight, top speed, grip, half width, default paint | crash |
| `main.js:32,38,47-48` | Default paints and designs per car, `caps.car` | clamps the saved car to the Verona range |
| `menu.js:186,243-256,414,486-497` | Garage and Design pages. "Verona / year" header, stats rows, `raceNumbers[s.carId]` | crash |
| `classification.js:25` | Race standings names | crash |
| `duo.js:274,296` | Private drive car picker cycles `(carId+step+3)%3` | can't be reached |
| `plates.js:6-13` | Photo captions (static text) | n/a |
| `coachwork.py:38-39` | `MODELS`, `LACQUER` | n/a |

### Simulation, AI and networking

| Location | What | Unknown id |
| --- | --- | --- |
| `chassis.js:13` `setup` | 20 handling parameters (§3) | crash |
| `chassis.js:52` | Upshift time `[.151,.092,.243]`. Downshift is `.126` for all. | NaN |
| `drive.js:83` | `maxRPM = setup.redline` | crash |
| `ride.js:10` `skimStart` | Aquaplaning onset `[33,30.5,34]` km/h | NaN |
| `ride.js:15` `patches` | Hub offset and axle Z (copies of the STR1 header) | crash |
| `thermals.js:9` `brakeSets` | Disc heat capacity, cooling and fade | crash |
| `casing.js:82` | Tyre fold depth, `carId===2` | default |
| `contact.js:12` `hulls` | Collision polygon from `nose`, `tail`, `edge` and shoulder chamfer `.178/.137/.091` | crash |
| `contact.js:76,101` | Contact height `+.013` for id 2. Mid-engine damage zone for id 1. | default |
| `traffic.js:13,216` | Traffic chassis `floor(rng()*3)`, `setup[t.id]` | n/a |
| `fleet.js` | Three cars plus three traffic variants. `variantAt` returns `id+3`. | n/a |
| `race.js:9` `raceGrid` | Five AI drivers on cars 0–2. `Opponent` runs the full chassis. | n/a |
| `trial.js:91` | Ghost files are rejected when `id>2` | rejected |
| `server/index.js:22` | Private drive setup only allows `car` 0–2 | rejected |

### Body, damage and visual effects

| Location | What | Unknown id |
| --- | --- | --- |
| `motor.js` shader | Headlamp lens and emitter tests: `vLocal.z<-1.38` or `<-1.54`, `abs(x)>.38`, `y>.53`, gated by `wheelFinish.w<2.5` (hero) and `>1.5` (Strale). Window panes: `y>.73`, `-1.32<z<1.69`. | wrong shading on other shapes |
| `livery.js:77,95-140` | Stripe and roundel positions in Verona shell metres, roundel digits by id | stripes in Verona positions |
| `glazing.js:8` `cabins` | Window rails and rake, exterior steering wheel | **crash** in `attachCabin` |
| `flex.js:7` `casings` | Tyre lip, sidewall stroke, front share | off |
| `rolling.js:6` `profile` | Rim bead, tyre half width, spoke count for six wheels; split spokes for ids 0, 1, 3 | fallback |
| `torn-tread.js:12` | Tread width `[.147,.149,.130]` | NaN geometry |
| `coach-lod.js:9` | Generated chase-view triangle ranges, checked by hash | off |
| `calipers.js:6` | Calipers found by finish slot near the hubs | off |
| `aero.js:5` | Active rear wing, Corsa only | off |
| `damage-components.js:9` `housings` | Mirror boxes for variants 0–5. The plate is finish 12 at `z>1.8`. | off |
| `damage-glass.js:21` | Pane labels: runs of finish 1 for heroes, Z/Y tables for variants 3–5 | generic path |
| `damage.js:557,571` | Wheel-arch limit `[.018,.015,.022]`, flat-tyre fold `id===2` | default |
| `crash-bodies.js:19-51` | Planes for debris chips: roof, lip, hatch, shoulder per car | fallback to car 0 |
| `crash-wear.js:13` | `variant>=3` means "traffic car" | wrong class |
| `lamp-glass.js:100,152` | Three lamp-cover meshes | off |
| `dent-lamps.js:14-31` | Lamp emitters are finish 8–10 with `abs(z)>1.38`, sorted into eight slots by quadrant | generic |
| `machining.js`, `rolling.js` shaders | Wheel machining and rim colour branch on `wheelFinish.w` | default branch |
| `rim.js:73` | Fine traffic wheels only for variants 0–2 | off |

### Cockpit, cameras and instruments

| Location | What | Unknown id |
| --- | --- | --- |
| `cockpit.js:944,1044-1057` | `cockpit.bin` holds exactly three interiors, chosen by `car.data.id` | crash |
| `cockpit.js:1097` | Driver eye `(-.345, 1.105, .18)` for every car | shared |
| `cockpit.js:1113` | Mirror camera `(0, 1.117, 2.067)` for every car | shared |
| `cockpit-dials.js:619-638` | Dial faces and live drawing: `corsa`, `falco`, `strale`. The tachometer scale uses `s.maxRPM`. | crash |
| `cockpit-hands.js:11-36` | Steering rim shapes per cockpit | default |
| `cockpit-weather.js:348` | Windscreen wiper width, `id===2` | default |
| `photo-views.js:5` | Steering-wheel photo camera per cockpit. Exterior views are shared. | fallback |
| `renderer.js:59` `defaultViews` | Chase, wide, hood (z −0.68, y 1.137), bumper (z −2.34, y 0.76), driver (z 0.18, y 1.105). Shared by all cars. | shared |
| `hud.js` | Tachometer range from `maxRPM` | follows `redline` |

### Audio

| Location | What | Unknown id |
| --- | --- | --- |
| `sonic-power.js:10` `powerBank` | Three engine models (§5) plus dozens of inline `id===0/1/2` constants (lines 51–93, 112, 212–336) | engine not switched |
| `sonic-state.js:11,16,145,188` | Traffic gears, `cylinders=[6,10,6,4,6,4]`, redline clamp, `p[29]=carId` | engine not switched |
| `engine.js:51,63,109-111` | Cabin glass filter (916/1132/1240 Hz) and absorption (.861/.772/.717). `MotorSynth.set` ignores ids it has no model for. | keeps the previous engine |
| `sonic-cues.js:219-230,275,450` | Gear-change sounds: timing, pitch (1 / 1.124 / .883), lever gains. Axle positions for bridge joints. | NaN |
| `sonic-traffic.js:8-10` | Traffic voices borrow models `[0,1,2,0,2,2]` | n/a |

## 3. The vehicle model

`drive.js` is a thin wrapper. It handles input, events, the 120 Hz tick and up to eight collision substeps. The model itself is split across:

- `chassis.js`: powertrain, tyres, axles, yaw, body motion
- `ride.js`: per-wheel load, road surface, water
- `casing.js`: tyre pressure and failure
- `thermals.js`: brake heat and the Corsa wing
- `contact.js`: hull collisions

### 3.1 What kind of model it is

It is a single-track (bicycle) yaw model with a separate friction circle per wheel. It works **per kilogram**, so forces are accelerations in m/s². It is not a torque-and-ratio drivetrain model:

- **Gears** are the road speed at redline in each gear, in km/h, not ratios.
- **Engine output** is the same formula for every car. Wheel force per kg = `driveLoad × (power_hp × 745.7 × 0.893 / mass) × shape(rpm/redline) × boost / v_gear`, where `shape(x) = 0.735 + 0.465·sin(clamp((x+0.13)·2.522, 0, π))`. No torque curve data exists.
- **Top speed is an input, not a result.** Drive force fades to zero between `speed−5` and `speed+2` km/h and velocity is clamped at `speed` (`chassis.js:98,309`). Aerodynamic drag is derived so that drag at top speed is 0.89 × wheel power.
- **Grip** is one multiplier per car. **Cornering stiffness** is one number per car, and the rear axle uses ×1.082 of it.
- **Suspension** springs only drive the visible body pitch, roll and heave and the camera. Per-wheel loads come from `ride.js`, using front weight share and centre-of-mass height.
- **Assists:** the Tour assist and cruise autopilot add 6.5 % grip, steering help and stronger stability control.

### 3.2 Parameters per car

| Parameter | Unit | Corsa 6S | Falco R | Strale 82 | Use |
| --- | --- | --- | --- | --- | --- |
| `lineup.power` | hp (× 745.7 W) | 518 | 702 | 362 | Force scale, garage stat |
| `lineup.weight` | kg | 1510 | 1430 | 1150 | Mass |
| `lineup.speed` | km/h | 305 | 335 | 278 | Hard top speed, sets drag |
| `lineup.grip` | × | 1.08 | 1.16 | 0.98 | Friction multiplier |
| `lineup.edge` | m | 0.994 | 1.04 | 0.955 | Body half width (hull uses edge − 0.011) |
| `lineup.tint` | paint index | 0 Titanium | 1 Vermilion | 3 Alpine | Default paint |
| `setup.wb` | m | 2.54 | 2.77 | 2.49 | Wheelbase |
| `setup.radius` | m | 0.352 | 0.364 | 0.334 | Rear rolling radius. The STR1 front radii are 0.340 / 0.352 / 0.322. |
| `setup.front` | fraction | 0.421 | 0.438 | 0.484 | Static front weight share |
| `setup.height` | m | 0.465 | 0.412 | 0.528 | Centre-of-mass height |
| `setup.inertia` | m² (per kg) | 1.55 | 1.624 | 1.47 | Yaw inertia ÷ mass |
| `setup.drive` | fraction | 0.34 | 0 | 0 | Front torque share: the Corsa is AWD, the others RWD |
| `setup.nose` | m | 2.24 | 2.305 | 2.215 | Front extent from origin |
| `setup.tail` | m | 2.274 | 2.36 | 2.208 | Rear extent |
| `setup.redline` | rpm | 7850 | 8850 | 7440 | Also the limiter. Throttle is cut between 95 % and 100.8 % of redline. |
| `setup.gears` | km/h at redline | 72 113 159 204 248 283 318 | 89 132 180 228 273 313 349 | 82 133 191 243 292 | 7, 7 and 5 speeds. Reverse is 48 km/h for all. |
| `setup.corner` | slope of tanh per rad | 11.2 | 12.4 | 10.1 | Front cornering stiffness, rear × 1.082 |
| `setup.aero` | g per (m/s)² | 1.43e-4 | 1.96e-4 | 0.89e-4 | Downforce |
| `setup.delivery` | s | 0.104 | 0.068 | 0.235 | Throttle and boost build-up time |
| `setup.spring` | × | 1 | 1.115 | 0.873 | Body natural frequency scale |
| `setup.brakes` | fraction | 0.604 | 0.615 | 0.646 | Static front brake bias, blended 46 % toward the dynamic front weight |
| `setup.lock` | rad | 0.487 (27.9°) | 0.441 (25.3°) | 0.524 (30.0°) | Maximum road-wheel angle |
| `setup.boost` | × | 0.994 | 0.969 | 0.941 | Torque scale |
| Upshift / downshift | s | 0.151 / 0.126 | 0.092 / 0.126 | 0.243 / 0.126 | `chassis.js:52` |
| `skimStart` | km/h | 33 | 30.5 | 34 | Aquaplaning onset |
| Hub offset | m | 0.842 | 0.885 | 0.823 | `ride.js`, STR1 |
| Front / rear axle Z | m | −1.202 / 1.338 | −1.317 / 1.453 | −1.177 / 1.313 | `ride.js`, STR1 |
| Disc heat capacity F / R | J/K | 4650 / 4070 | 5090 / 4550 | 3220 / 2900 | `thermals.js` |
| Pad fade soft / hot / max loss | °C, °C, × | 433 / 698 / 0.49 | 527 / 799 / 0.43 | 395 / 623 / 0.533 | `thermals.js` |
| Tyre lip / sidewall stroke | m | 0.268 / 0.0076 | 0.279 / 0.0068 | 0.227 / 0.0089 | `flex.js` |
| Hull shoulder chamfer | m | 0.178 | 0.137 | 0.091 | `contact.js` |

**Shared by every car:**

- Service brake request up to 16.42 m/s² (about 1.67 g) before grip limits; handbrake 11 m/s²
- Drivetrain efficiency 0.893
- Rolling resistance 0.129 + 0.005·v m/s²
- Engine braking (1 − throttle)(0.373 + 0.692·rpm/redline) m/s²
- Lateral load transfer 0.035 per g
- Idle about 917 rpm
- Body stiffness for pitch / roll / heave 338 / 302 / 248 and damping 13 / 12 / 9.5, both scaled by `spring`
- Reverse drive 5.31 m/s²

### 3.3 SI equivalents of today's values

These are derived from the formulas above and are not stored anywhere. They show how the requested SI schema maps onto the current model. Air density is 1.225 kg/m³.

| | Corsa 6S | Falco R | Strale 82 |
| --- | --- | --- | --- |
| Yaw inertia Izz | 2341 kg·m² | 2322 kg·m² | 1691 kg·m² |
| Centre of mass to front axle | 1.471 m | 1.557 m | 1.285 m |
| Overall ratio per gear (engine : wheel) | 14.47 9.22 6.55 5.11 4.20 3.68 3.28 | 13.65 9.20 6.75 5.33 4.45 3.88 3.48 | 11.42 7.04 4.90 3.86 3.21 |
| Implied drag area CdA | 0.82 m² | 0.84 m² | 0.76 m² |
| Implied downforce area ClA | 3.46 m² | 4.49 m² | 1.64 m² |
| Implied engine torque peak | 560 N·m at 3870 rpm | 657 N·m at 4363 rpm | 391 N·m at 3668 rpm |
| Implied engine power peak | 337 kW at 7240 rpm | 446 kW at 8160 rpm | 223 kW at 6860 rpm |
| Garage power figure | 386 kW (518 hp) | 523 kW (702 hp) | 270 kW (362 hp) |

The overall ratio is redline (rad/s) × rear rolling radius ÷ gear speed. The implied engine torque is `power × 745.7 × boost ÷ ω_redline × shape`. Its power peak is 13–17 % below the garage figure, so `power` acts as a scale constant rather than as the true peak of the simulated curve. The peak of `shape(x)·x` is 0.879, at x ≈ 0.93. This is why §6.4 replaces `power × shape` with a real torque curve for the Forza cars, instead of entering their real power into `power`.

### 3.4 Not modelled

The following have no parameter in the simulation today:

- Spring rates (N/m), damper rates, anti-roll bars, camber, toe and caster
- Differential type and lock
- Tyre sizes, apart from the rolling radius
- Tyre load sensitivity
- Brake torque
- Steering ratio. The only ratio is visual: the steering wheel animation in `glazing.js` uses 9.52 / 7.37 / 10.8.
- Final drive separately from the gear speeds
- CdA and ClA as inputs

These fields can be stored in a spec, but they must be reduced to the existing parameters (§6). The only new simulation input proposed is the torque curve (§6.4), plus an optional per-car rear cornering factor (§8, item 6).

## 4. What the damage system needs from a car mesh

Strada damage does **not** use named panels or pivot nodes. It works on the merged STR1 body and keys on finish slots and coordinates.

1. **Inputs** (`damage.js:177` `sourceOf`): rest positions, normals, finish slots, index buffer, front and rear axle Z, and the variant number.
2. **Panel deformation** (`damage-core.js` `DentSolver`): a displacement field around the contact point in the car frame. It runs in `damage-worker.js`, with a CPU fallback, and works on any mesh. The hit point is clamped to the Verona envelope: X ±1.06, Y 0.268–0.917, Z −2.36 to 2.40 (`contactFrame`). Hard points near the wheel arches use the axle Z values.
3. **Glass:** finish 1. `damage-glass.js` labels windscreen, rear and side panes and draws a fracture pattern.
4. **Lenses and lamps:** `damage-lenses.js` groups connected lamp-finish triangles. `dent-lamps.js` uses emitters with finish 8–10 and `abs(z) > 1.38`, in eight slots: front upper and lower on each side, rear on each side, and two rear-centre slots (low, and high above Y 0.867). Lamp output drops with damage.
5. **Detachable trim** (`damage-trim.js`, `crash-trim.js`): wing mirrors are found inside per-variant boxes (`housings`), and the number plate by finish 12 at `z > 1.8`. This is surveyed only for meshes with more than 20,000 vertices.
6. **Wheels and tyres:** wheel pivots come from the STR1 header. Tyre leaks and bursts are in `casing.js`, torn tread geometry in `torn-tread.js`, casing flex in `flex.js` and the wheel-arch limit at `damage.js:557`.
7. **Debris chips:** planes per car in `crash-bodies.js`.
8. **Sparks, scraping and impact sound** use the hull contact points and do not depend on the mesh.
9. **Collision hull:** the eight-point chamfered polygon in `contact.js`, built from `nose`, `tail`, `edge` and the shoulder chamfer.

**For an imported GLB car**, the key inputs are therefore a correct finish slot per triangle (paint, glass, lamps, rubber, trim), the axle positions and the hub offset. With those:

- **Works:** panel deformation, glass, lamps, tyres, sparks.
- **Turns off:** mirror and plate detachment, separate calipers, lamp covers, the chase-view LOD and the Corsa wing, because they depend on Verona-specific geometry.

That is the "simplified damage mode" the brief asks for, and it follows from the design without special code. Cars longer or wider than the Verona envelope need per-car limits for the `contactFrame` clamp.

## 5. What `engine.js` needs per car

`engine.js` (`MotorSynth`) runs in an AudioWorklet. The sound is **fully synthesized**, with no samples. `MotorSynth` and `PowerUnit` are turned into source text with `Function.toString()` and loaded as a Blob worklet (`engine.js:154`), so they cannot import modules. All car data must reach them through the bank in `processorOptions`.

Per frame, from `sonic-state.js`: rpm (clamped to redline + 200), throttle, `driveLoad`, speed, slip, shift cut, damage and the car id in `p[29]`.

Per engine model (`sonic-power.js:10`):

| Field | 6S (Corsa) | R (Falco) | 82 (Strale) | Meaning |
| --- | --- | --- | --- | --- |
| Layout | flat six, twin turbo | V10, naturally aspirated | V6, turbo | |
| `rpm` | 7850 | 8850 | 7440 | Equals the redline |
| `spacing` | `[1,1,1,1,1,1]` | `[.75,1.25]×5` | `[.75,1.25]×3` | Firing intervals in units of 720°/cylinders, so the length is the cylinder count. Even 120°; 54°/90°; 90°/150°. |
| `turbo`, `lag` | 0.78, 10.4 | 0, 16.5 | 1.17, 4.71 | Boost amount and spool |
| `teeth` | 7 values | 7 values | 5 values | Gear tooth count per forward gear for whine (frequency = rpm × teeth ÷ 60). The length must equal the gear count. |
| `gain`, `mountArm`, `runner` | per cylinder | per cylinder | per cylinder | Cylinder balance, engine rock, intake runners |
| `ducts`, `modes`, `chamber`, `throat`, `flap`, `outlet`, `mount`, `height`, `mix`, `rock`, `torque`, `scale` | | | | Exhaust and intake tract resonances, mounts, mixing |

Inline constants that also differ per car and must be moved into the model before new engines can be added:

- `sonic-power.js` `response()`, `fire()` and `process()`: skew, mode amplitudes, damping, echo, `near`, duct, inlet, runner, gate loss, rasp, lash
- `engine.js`: cabin glass filter and absorption
- `sonic-cues.js`: gear-change timing, pitch and gains
- `sonic-state.js`: `cylinders` table for traffic voices

A new car can start from the nearest of the three engine models (by layout and aspiration) and override `rpm`, `spacing`, turbo, lag and `teeth`. The synthesizer already accepts any `spacing` array, so an inline four or a cross-plane V8 only needs a new pattern once the inline constants are in the model.

## 6. Forza database → Strada mapping

### 6.1 Frames and origin

These facts come from the three cars' `Locators.xml` files and `Data_CarBody` rows.

- **Axes.** +X right, +Y up, +Z forward. The front wheels have a positive Z, and the rear and mid engines a negative Z. To convert to the car frame: `x_s = x_f`, `z_s = −z_f`.
- **Origin along the length.** The origin is midway between the front and rear bumper locators, within a few centimetres. That is also Strada's convention (§1.2). It is **not** at the middle of the wheelbase. `Data_CarBody.BottomCenterWheelbasePosZ` holds that offset, with the opposite sign to the locators' mid-wheelbase Z.
- **Origin height.** The origin is **not on the ground**. Hub height minus tyre radius puts the ground about one stock ride height below it, and `PristineBoundingBoxMaxY` plus the ride height comes out close to `Height`. To convert: `y_s = y_f + h`, where `h` is `Data_Car.FrontStockRideHeight` at the front axle and `RearStockRideHeight` at the rear, interpolated linearly along Z between them.
- **Wheel locators.** Their Z is the axle position and matches `Data_CarBody.Wheelbase` within 4 cm. Their X is not the tyre centre: it lies outside the tyre's outer edge, and on one car left and right differ by more than 10 cm. Track widths come from the database instead.

### 6.2 Finding the rows

For a car with `Data_Car.Id = N`, using stock parts only (`IsStock = 1`):

| Data | Path |
| --- | --- |
| Car | `Data_Car` (Id = N) |
| Body | `Data_CarBody` (Id = N × 1000) |
| Mass and balance | `List_UpgradeCarBodyWeight` (CarBodyId = N × 1000) |
| Engine | `List_UpgradeEngine` (Ordinal = N) → `Data_Engine` (EngineID) |
| Torque curve | `List_UpgradeEngineCamshaft` (EngineID) → `List_TorqueCurve` (TorqueCurveID = TorqueCurveFullThrottleID). The values are in columns `v0`, `v1`, … |
| Boost | `List_UpgradeEngineTurboSingle`, `…TurboTwin`, `…DSC` or `…CSC` (EngineID) |
| Gearbox and differential | `List_UpgradeDrivetrain` (Ordinal = N) → `List_UpgradeDrivetrainTransmission` and `List_UpgradeDrivetrainDifferential` (DrivetrainID) |
| Springs and dampers | `List_UpgradeSpringDamper` (Ordinal = N) → `List_SpringDamperPhysics`, one row each for front and rear. The stock values are in the `Def…` columns. |
| Anti-roll bars | `List_UpgradeAntiSwayFront` and `…Rear` → `List_AntiSwayPhysics.DefSwaybarStiffness` |
| Brakes | `List_UpgradeBrakes` (Ordinal = N) |
| Tyres | Sizes are in `Data_Car`. Compound: `List_UpgradeTireCompound` → `List_TireCompound` |
| Lookups | `Data_Car.MakeID` → `List_CarMake.ManufacturerCode`. `Data_Car.PowertrainID` → `Powertrains`, whose `DrivetrainId` → `List_DriveType` and `EnginePlacementId` → `List_EnginePlacement`. `Data_Engine.ConfigID` → `List_EngineConfig`, `CylinderID` → `List_Cylinders.Number`, `AspirationID_Stock` → `List_Aspiration`. |

Units and traps found in Phase 0, beyond those in the brief:

- `Data_Car.SimPeakPower` is in units of 100 W and `SimPeakTorque` in units of 100 N·m. For the three cars, both match the published manufacturer figures.
- The other `Sim…` fields are the game's own computed results, in these units:
  - `SimPeakAngVel`, `SimPeakTorqueAngVel` and `SimRedlineAngVel`: rad/s
  - `SimTopSpeed`: m/s
  - `SimBrakeDistance60MPH` and `…100MPH`: metres
  - `SimLatGees…`: g
- `Time:0-100-sec` is 0–100 **mph**, like `Time:0-60-sec` and `TopSpeed-mph`.
- `ModelFrontTrackOuter` and `ModelRearTrackOuter` are measured to the outer tyre edges.
- `NumGears` includes reverse (`GearRatio0`). Unused gears are −1.
- In the torque curve, the last value is a negative end marker. The values are spaced `TorqueCurveMaxRPM / (NumRPMEntriesArray − 1)` apart, starting at 0 rpm.
- `List_UpgradeBrakes.BrakeBiasSlider` is a neutral tuning slider set to 0.5, not a brake balance.
- `Data_Car.SteerMaxAngle` has the same value for all three cars, so it is not a road-wheel lock.
- `Data_Car.CurbWeight` is in units of 100 kg. Use `List_UpgradeCarBodyWeight.Mass` instead.
- The differential's torque-split column is spelled `RearToqueSplit`.
- **Suspension units (inferred).** The `Def…` spring rates behave like wheel rates in N/mm, and the damper rates like N·s/mm. With those units, all three cars come out at front and rear natural frequencies of 2–2.7 Hz and damping ratios of 0.45–1.0, which are typical for road and track cars. Two of the cars have identical front and rear frequencies, as a chassis engineer would set them. Anti-roll bar stiffness is assumed to be in the same unit as the springs. The converter applies these units and lists them in `estimated`.

### 6.3 Field by field

Status values:

| Status | Meaning |
| --- | --- |
| **exact** | Copied, with at most a unit change |
| **derived** | Computed from exact fields with plain geometry or physics |
| **estimated** | An assumption or approximation. Listed in the spec's `estimated`. |
| **scaled** | Forza tuning units or game results, made relative and multiplied by a named global factor (§6.5). Listed in `estimated`. |
| **slot** | Kept from the Verona car in the same slot |
| **hand** | Written by hand in the converter's car table, not taken from the game |
| **unused** | Stored in the spec for reference. Nothing in Strada reads it. |

**Phase** says when a value takes effect:

- **3:** physics, with the Verona bodies.
- **4:** with the Forza bodies.

Values tied to the body's shape stay with the Verona body until Phase 4, so the visible car and its collision shape always agree.

**Identity and garage**

| Strada parameter (where) | Forza source | Conversion | Status | Phase |
| --- | --- | --- | --- | --- |
| spec `id` | MediaName | As is | exact | 3 |
| `lineup.name` | None: `DisplayName` is a localisation code | "Porsche 911 GT2 RS", "Ferrari 458 Speciale", "Ferrari 288 GTO" | hand | 3 |
| `lineup.year` | `Data_Car.Year` | As text | exact | 3 |
| spec `make` | `List_CarMake.ManufacturerCode` | POR → Porsche, FER → Ferrari | hand | 3 |
| `lineup.type` | `List_EngineConfig`, `List_Cylinders`, `List_Aspiration` | For example "Twin-turbo flat six" | derived | 3 |
| `lineup.tint`, cockpit, dials, garage place | None | Slot value | slot | 3 |

**Mass, balance and size**

| Strada parameter (where) | Forza source | Conversion | Status | Phase |
| --- | --- | --- | --- | --- |
| `lineup.weight` (kg) | `List_UpgradeCarBodyWeight.Mass` | As is | exact | 3 |
| `setup.front` | `CMBackFront` | As is (front share) | exact | 3 |
| `setup.height` (m) | `CMHeight` | As is. Assumed to be measured from the ground. | exact | 3 |
| `setup.inertia` (m²) | `Data_CarBody.Length`, `Width` | `0.757 × (L² + W²) / 12`. The 0.757 is fitted to the three Verona cars, which range from 0.747 to 0.765. | estimated | 3 |
| `setup.wb` (m) | `Data_CarBody.Wheelbase` | As is, checked against the wheel locators | exact | 3 |
| Axle Z, STR1 `front` and `rear` (`ride.js`, model) | `carLocator_wheelLF.z`, `carLocator_wheelLR.z` | `z_s = −z_f` | exact | 4 |
| Hub offset, STR1 `offset` | `ModelFrontTrackOuter`, `ModelRearTrackOuter`, `FrontTireWidthMM`, `RearTireWidthMM` | `((T_F − w_F) + (T_R − w_R)) / 4`: the mean half track at the tyre centres. Strada has one value for both axles. | derived | 4 |
| `setup.nose`, `setup.tail`, hull (`contact.js`) | `Data_CarBody.Length`, `carLocator_bumperF.z`, `carLocator_bumperR.z` | Split `Length` in the ratio of the two bumper distances | estimated | 4 |
| `lineup.edge` (m) | `Data_CarBody.Width` | `Width / 2` | exact | 4 |
| Damage `contactFrame` clamp | `Data_CarBody.Length`, `Width`, `Height` | A per-car envelope instead of the Verona one | derived | 4 |
| Model height | `FrontStockRideHeight`, `RearStockRideHeight` | `y_s = y_f + h` (§6.1) | derived | 4 |

**Tyres and grip**

| Strada parameter (where) | Forza source | Conversion | Status | Phase |
| --- | --- | --- | --- | --- |
| `setup.radius` (m, rear; wheel speed for ABS and traction control) | `RearTireWidthMM`, `RearTireAspect`, `RearWheelDiameterIN` | `r = 0.0127 × D + W × A / 100 000`: the unloaded radius | derived | 3 |
| STR1 `radius` and `frontRadius` (wheel model) | The same fields, front and rear | The same formula | derived | 4 |
| `lineup.grip` | `Data_Car.SimLatGees60MPH` | `GRIP_SCALE × SimLatGees60MPH` | scaled | 3 |
| `setup.corner` | Nothing usable | Slot value, tuned with the bench | slot | 3 |
| Front/rear handling balance (new; `ride.js`, `chassis.js`) | `DefSpringRate` and `DefSwaybarStiffness` per axle, track per axle, `CMBackFront` | Roll stiffness per axle `K_i = (k_spring,i + k_arb,i) × t_i² / 2`. Front share `φ = K_F / (K_F + K_R)`. Each axle's lateral load transfer is scaled by `q_i = φ_i / w_i` (§6.6). | derived (spring units inferred) | 3 |
| `skimStart` (km/h) | Tyre width | Slot value | slot | 3 |
| Tyre lip, sidewall and tread width (`flex.js`, `torn-tread.js`, `rolling.js`) | Tyre sizes | Sidewall `W × A / 100 000`, width `W / 1000` | derived | 4 |
| Tyre compound | `List_TireCompound` | Stored | unused | – |

**Powertrain**

| Strada parameter (where) | Forza source | Conversion | Status | Phase |
| --- | --- | --- | --- | --- |
| `sim.curve` (new; N·m at rpm) | `List_TorqueCurve` values and `TorqueScale`; camshaft `TorqueCurveMaxRPM` and `NumRPMEntriesArray`; boost `MaxScale`; `Data_Car.SimPeakPower` | §6.4 | derived. Spreading the boost evenly over the rpm range is estimated. | 3 |
| `lineup.power` (hp; garage and drag) | `Data_Car.SimPeakPower` | `SimPeakPower × 100 / 745.7` | exact | 3 |
| Peak torque (garage) | `SimPeakTorque`, `SimPeakTorqueAngVel` | `× 100` N·m at `ω × 30 / π` rpm | exact | 3 |
| `setup.boost` | None | 1, because the curve already includes the boost | derived | 3 |
| `setup.delivery` (s; throttle and boost build-up) | Aspiration | Slot value, or a hand value in the converter's car table, tuned with the bench (§8, item 20), or for the other cars of your index a value in the private `forza/tuning.json` (item 32) | slot or hand | 3 |
| Rotating inertia (new; `setup.spinMass`, one factor per gear) | `Data_Engine.MomentInertia` + transmission `MomentInertia` (kg·m² assumed); wheel inertia `12 kg × r²` per wheel | `k = 1 + (I_crank × (ratio × final drive / r)² + 4 I_wheel / r²) / mass`. `chassis.js` passes `(F + (k − 1) R) / k` of the drive force `F` to the body, with `R` the resistance: acceleration falls, top speed does not change. Grip still caps the force at the tyres. | derived (wheel estimated) | 3 |
| `setup.redline` (rpm; also the limiter) | Camshaft `RedlineRPM` | `× LIMITER_OVER_REDLINE` (1.1), but not past the torque curve's last sample (`limiterFor`; §8, item 32) | derived | 3 |
| Idle (917 rpm, shared) | Camshaft `StallRPM` is the stall speed, not idle | Shared value kept | – | – |
| `setup.gears` (km/h at redline) | `GearRatio1` … `GearRatio8`, `FinalDriveRatio`, `NumGears`, rear radius | `v_i = 3.6 × (redline × π / 30) × r / (g_i × FinalDriveRatio)` | derived | 3 |
| Reverse (48 km/h, shared) | `GearRatio0` | Shared value kept | – | – |
| Upshift time (s, `chassis.js:52`) | `GearShiftTime` | As is | exact | 3 |
| `setup.drive` (front torque share) | `List_DriveType` via `Powertrains`; `RearToqueSplit` | RWD 0, FWD 1, AWD `1 − RearToqueSplit` | exact | 3 |
| Differential | `…LimitedSlipTorqueAccel`, `…Decel` | Stored | unused | – |

**Top speed, aero, suspension, brakes and steering**

| Strada parameter (where) | Forza source | Conversion | Status | Phase |
| --- | --- | --- | --- | --- |
| `lineup.speed` (km/h) | None: the real-world figure, by your decision | As is. Strada derives drag from it. | hand | 3 |
| Drag | `BodyAeroLongitudinalDrag`, `GameDragScale` | Stored. Strada derives drag from power and top speed. | unused | – |
| `setup.aero` (g per (m/s)²) | `BodyAeroForwardDownforceFront` + `…Rear`, mass | `AERO_SCALE × (DF_F + DF_R) / mass` | scaled | 3 |
| Corsa active wing (`aero.js` motion, `thermals.js` `wingDragN`) | None. The 911 has a fixed wing. | Off for the 911 spec. The fixed wing is part of `aero`. | derived | 3 |
| `setup.spring` (body and camera motion frequency scale) | `List_SpringDamperPhysics.DefSpringRate`, front and rear (N/mm → N/m); mass | `√(2 (k_F + k_R) / (248 × mass))`. 248 s⁻² is Strada's heave stiffness per kg at `spring` = 1, so this gives the car's real heave frequency. | derived (units inferred) | 3 |
| Body damping (new multiplier on Strada's body damping) | `DefDampenBumpRate`, `DefDampenReboundRate` (N·s/mm → N·s/m), front and rear | Mean damping ratio `ζ = c / (2 √(k × m_corner))` over bump and rebound, front and rear, times `DAMPING_SCALE` | scaled | 3 |
| Anti-roll bars | `List_AntiSwayPhysics.DefSwaybarStiffness` | Used for the handling balance above | derived (units assumed) | 3 |
| `setup.brakes` (static front bias) | No balance field | Slot value | slot | 3 |
| Disc heat capacity (`thermals.js` `brakeSets`) | `FrontBrakeSizeMM`, `RearBrakeSizeMM` | `C = C_slot × (D / D_slot)²`, with `D_slot = 2 × 0.782 × rim radius` from `coachwork.py` `rotor()`. Assumes equal disc thickness. | estimated | 3 |
| Pad fade and cooling | None | Slot value | slot | 3 |
| `setup.lock` (rad) | `SteerMaxAngle` is not a road-wheel lock | Slot value | slot | 3 |

**Engine sound** (the `sonic-power.js` bank, per slot)

| Strada parameter | Forza source | Conversion | Status | Phase |
| --- | --- | --- | --- | --- |
| `rpm` | `RedlineRPM` | The limiter, as `setup.redline` | derived | 3 |
| `spacing` (firing intervals; its length is the cylinder count) | `List_EngineConfig`, `List_Cylinders.Number` | Flat six: six equal intervals. Flat-plane V8: eight equal intervals. The crank type is not in the database. | derived and hand | 3 |
| `turbo`, `lag` | `List_Aspiration` | No turbo: `turbo` set to 0. Turbo: slot values. | slot | 3 |
| `teeth` (one per forward gear) | `NumGears` | The slot's first n values, extended if the car has more gears | estimated | 3 |
| All other synth fields, cabin filter, gear-change sounds | None | Slot values: this is the slot's sound character | slot | 3 |
| `Audio_Engine`, `Audio_Exhaust`, `Audio_Intake` | Locators | Stored. The synth has no source positions. | unused | – |

**Cockpit, cameras and lamps**

| Strada parameter | Forza source | Conversion | Status | Phase |
| --- | --- | --- | --- | --- |
| Cockpit interior and dials | None | Slot | slot | 3 |
| Driver eye and cockpit position | `carLocator_seatCamLF` | Move the Verona interior and its eye together, so the eye sits at the seat locator | derived | 4 |
| Hood, bumper and mirror cameras | `Data_CarBody` size, `carLocator_bumperF` | Derived from the body size | derived | 4 |
| Lamps | `carLocator_headlightL/R`, `carLocator_taillightL/R` | Strada finds lamps by finish slot on the mesh. The locators check the material mapping. | unused (check only) | 4 |
| Exhausts | `carLocator_Exhaust_…` | Stored. Nothing in Strada emits from the tailpipes today. | unused | – |

**Benchmark reference** (`spec.reference`)

| Figure | Source | Status |
| --- | --- | --- |
| 0–100 km/h, 0–200 km/h, top speed | Manufacturer figures, each with its source | hand |
| 100–0 km/h braking, steady cornering | Published road tests where they exist. Otherwise `SimBrakeDistance60MPH` and `SimLatGees60MPH`, marked as game figures. | hand, or exact for the game figures |
| Database comparison column | `Time:0-60-sec`, `Time:0-100-sec` (both mph), `TopSpeed-mph` | Shown only, converted with mph × 1.609 |

### 6.4 Torque curve mode

Today's drive force per kg in `chassis.js` `powertrain()` is:

`demand = driveLoad × (hp × 745.7 × 0.893 / mass) × shape(rpm / redline) × boost / v_gear`

Here `v_gear` is the gear's road speed at redline, in m/s. `ω_redline / v_gear` equals the overall ratio divided by the tyre radius, so a real torque curve fits the same formula:

`demand = driveLoad × T(rpm) × ω_redline × 0.893 / mass / v_gear`, with `ω_redline = redline × π / 30`.

The change is therefore one branch: when `sim.curve` exists, use `T(rpm) × ω_redline` in place of `hp × 745.7 × shape × boost`. Everything else stays: throttle, limiter, shift cut, drag and the top-speed fade. The Verona cars have no curve, so they behave as before, and the Phase 2 equivalence test proves it.

The curve comes from the database in three steps:

1. `rpm_i = i × TorqueCurveMaxRPM / (NumRPMEntriesArray − 1)`. Drop the negative end marker and any points above the limiter (`setup.redline`).
2. `T_i = v_i × TorqueScale × MaxScale`. `MaxScale` is 1 for an engine without forced induction.
3. Normalise the curve so its peak power equals `SimPeakPower`: `k = SimPeakPower × 100 / max_i(T_i × rpm_i × π / 30)`, then `T_i ← k × T_i`.

Step 3 removes the 5–8 % excess mentioned in the brief. For the three cars, the normalised curve reproduces both the database's peak power and its peak torque, and so the manufacturer figures. Turbo spool is not in the curve; the slot's `delivery` value keeps handling it.

Drag keeps today's formula, with `power` set to the real peak power. Each of the three cars reaches its real top speed in top gear, close to its power peak. So drag and the top-speed fade work as they do now.

### 6.5 Global factors

Four named constants in the converter turn Forza units into Strada's:

| Factor | Rule |
| --- | --- |
| `INERTIA_K` = 0.757 | Fitted to the Verona cars (§6.3) |
| `GRIP_SCALE` | Makes the mean `grip` of the three Forza cars equal the mean of the three Verona cars today, 1.073 |
| `AERO_SCALE` | The same rule for `aero`, mean 1.427e-4 |
| `DAMPING_SCALE` | Makes the mean body damping multiplier of the three Forza cars 1, so the camera keeps Strada's motion on average |

Spring rates need no factor: with the inferred units they give real frequencies, and Strada's body model is already in real units (per kg, s⁻²).

Taken together, the three cars stay as grippy as Strada's cars are today, which keeps the Strada feel. The differences between the cars come from Forza. The converter computes the factors on each run from the three slot cars and prints them. Changing one car therefore changes the factors for all three; a fixed value can be set in the converter instead. Bench tuning changes only these factors or single spec values.

### 6.6 Front/rear suspension balance

Strada's tyre force is proportional to tyre load, so moving load from one wheel to the other on the same axle hardly changes that axle's grip. Two terms carry the effect of cornering load transfer:

1. **Wheel loads** (`ride.js`): `left = 0.5 + a_y × h / (track × g)`, with the same fraction on both axles.
2. **Grip loss** (`chassis.js`): `capacity × (1 − 0.035 × |a_y| / g)`, the same on both axles. This acts as Strada's tyre load sensitivity.

Both assume that each axle carries a share of the roll moment equal to its share of the weight. That is a neutral balance, so it suits the Verona cars, which have no spring or bar data. For the Forza cars, each axle uses its real share instead:

- **Wheel loads:** `left_i = 0.5 + a_y × h × q_i / (t_i × g)`, where `q_i = φ_i / w_i`. Here `φ_i` is the axle's share of the roll stiffness (§6.3), `w_i` its share of the weight and `t_i` its own track.
- **Grip loss:** `0.035 × |a_y| / g × q_i²`. The square follows from tyre load sensitivity: the grip an axle loses grows with the square of its load transfer.

With `q_i = 1` and one track, both formulas reduce exactly to today's, so the Verona cars do not change. An axle with more roll stiffness than weight (`q > 1`) loses grip first. More front roll stiffness gives understeer, more rear gives oversteer, as on the real cars.

**Cornering stiffness (added in Phase 3).** The two terms above act only near the grip limit, and at Strada's lateral accelerations their effect was too small to measure. A real tyre that carries more load transfer also builds its cornering force more slowly, so each axle's cornering stiffness is scaled too:

- front: `corner × (1 − BALANCE_GAIN × (q_F − 1))`
- rear: `corner × 1.082 × (1 − BALANCE_GAIN × (q_R − 1))`

`BALANCE_GAIN` = 0.5 (`src/cars/derive.js`): an axle with 10 % more of the roll moment than of the weight loses 5 % of its cornering stiffness. With `q = 1` the factor is exactly 1.

`tests/car-features.test.js` checks the effect on the bench circle (§7, Phase 3). The test compares a car with front-heavy roll stiffness, a neutral car and a rear-heavy one. At 0.6 g, their understeer angles (road-wheel angle minus wheelbase over radius) must fall in that order, each step by at least 20 %.

## 7. Plan for Phases 2–5

### Phase 2: data-driven definitions, Verona cars only, same behaviour

1. **Record a golden trace first**, from the unchanged code. For each car, run scripted inputs through the headless `Drive` class: launch, braking, slalom, Tour and Sport assists, dry and wet. Save `d, l, vel, sideVel, yaw, rot, rpm, gear` every 0.25 s to `tests/fixtures/verona-golden.json`. The new test requires a match within 1e-9.
2. **Add `src/cars/schema.js`**, with JSDoc types and `validateCar()`. It covers the sections in the brief, in SI units: `id`, `displayName`, `year`, `make`, `source`, `model`, `dimensions`, `mass`, `engine`, `drivetrain`, `tyres`, `suspension`, `brakes`, `aero`, `steering`, `audio`, `cockpit`, `estimated`, `reference`. The sections follow the real car, as the database describes it, so a Forza car fits without Strada-only units:
   - **Engine:** a torque curve in N·m, or Strada's analytic engine (rated power in W and a torque scale) for the Verona cars.
   - **Drivetrain:** gear ratios plus final drive, not km/h at redline.
   - **Mass:** yaw inertia in kg·m².
   - **Suspension:** spring and damper rates in N/m and N·s/m.
   - **Aero:** downforce area ClA in m².
   - **Top speed:** in m/s.

   `style` holds the slot (0–2). It chooses the shell rules, cockpit, sound character, lamp covers and liveries.

   `src/cars/derive.js` turns a definition into the values the game uses today (§3.2), such as gear speeds and per-kg inertia. It rounds each derived number to 12 significant figures. The Verona definitions hold today's values converted to SI, so they derive back to exactly today's numbers, and the game code keeps its formulas.
3. **Add the three Verona definitions** as plain JS modules: `src/cars/verona-corsa-6s.js`, `verona-falco-r.js` and `verona-strale-82.js`. Plain JS needs no JSON import attributes, so Vite and Node read them the same way. Their values are today's numbers converted to SI. Where a Verona car has no real-world source, the value is derived from §3.3, or back-computed so it derives exactly to today's number, and listed in `estimated`. This applies to the spring and anti-roll bar rates, which give a neutral balance (§6.6).
4. **Add `src/cars/index.js`**, which builds the roster. It keeps `lineup` and `setup` as derived exports, so existing imports and tests keep working. Each per-car table in §2 then becomes a lookup into the definition. This is done in small commits: simulation, garage, audio, damage, AI.
5. **Keep the numeric slot ids 0–2.** Saves, ghosts, private drive and the traffic variants 3–5 depend on them.

New files: `src/cars/*`, `tests/cars.test.js` and `tests/fixtures/verona-golden.json`.

Changed files:
- Simulation: `chassis.js`, `drive.js`, `ride.js`, `thermals.js`, `casing.js`, `contact.js`
- Body, damage and wheels: `motor.js`, `crash-bodies.js`, `flex.js`, `glazing.js`, `rolling.js`, `torn-tread.js`, `damage.js`, `aero.js`
- Audio: `sonic-power.js`, `sonic-state.js`, `sonic-cues.js`, `engine.js`
- Garage and saves: `menu.js`, `main.js`, `classification.js`

Risks:
- **Exact equality** breaks if any floating-point expression is reordered. Formulas will be moved verbatim, and the golden test catches any drift.
- **The audio worklet cannot import modules**, so engine data must travel in the bank (§5).
- **Variant ids:** `variant` 3–5 already means a traffic car in about ten places.

**Phase 2 status (done).**

`src/cars/` holds four kinds of file:
- `schema.js`: types and `validateCar()`.
- `derive.js`: the conversions.
- The three Verona definitions.
- `index.js`: the roster.

The game now reads these values from the definitions:
- `lineup` and `setup`
- the upshift times, aquaplaning speeds and ride patches
- the brake heat sets
- the race numbers
- each car's engine sound fields: rev limit, turbo, firing intervals, per-cylinder balance and gearbox teeth
- the maker shown in the garage

`tests/verona-equivalence.test.js` proves all of it against the golden trace: identical tables and sound digests, and every sample within 1e-9.

Deliberately still keyed by slot, because each slot keeps its Verona body and character until Phase 4:
- the mesh rules in §2 under body, damage and effects: shader lamp and window tests, livery positions, cabins, trim boxes, debris planes, lamp covers, LOD, tyre and rim visuals, the collision hull chamfer
- the cockpit interiors and dials
- the cabin filter and gear-change sounds, which are part of the slot's sound character
- the photo-mode captions in `plates.js`

Phase 4 moves the mesh rules into `model` when the Forza bodies arrive.

### Phase 3: Forza handling in the three slots, on Verona bodies

1. **`tools/forza-to-strada.mjs`** runs on Node 24 with no new dependency. It:
   - reads `forza/db/gamedbRC.slt` without changing it, through the built-in `node:sqlite`. You chose this; `export_fh2_specs.py` is not in the workspace.
   - reads `Locators.xml` from each car zip with a small ZIP reader built on the central directory and `zlib.inflateRawSync`.
   - holds a hand-written table: slot, MediaName, display name, crank type, and real-world reference figures with their sources.
   - applies §6 and writes `local-assets/cars/<MediaName>/spec.json` and `local-assets/cars/index.json` (slot → id).
   - prints the derived values, the global factors and every `estimated` field.
2. **`chassis.js` and `ride.js`** get torque curve mode (§6.4), the per-axle balance (§6.6) and the body damping multiplier. Each is used only when a definition supplies it, so the Verona cars keep identical results. `thermals.js` moves the rear wing only for a definition with `aero.activeWing`, which the Corsa sets and the 911 does not.
3. **Dev loading.** In `npm run dev`, a guarded branch (`import.meta.env.DEV`) at the end of `src/cars/index.js` fetches `/local-assets/cars/index.json`. If it exists, each slot's definition comes from its spec; otherwise the Verona definitions stay. A `?verona` URL switch turns it off, so the same slot can be driven both ways for comparison. The loader (`src/cars/local.js`) is a separate module imported only inside that branch, and `applyCar()` replaces the slot's derived tables in place before any game module reads them. The build drops both. The licence guard already fails if `local-assets` appears in `dist/`. No `vite.config.js` is needed.
4. **`tools/car-bench.mjs`** runs headless with the same `Drive` class. `benchRoad()` in `route.js` replaces the route tables with a flat straight or a constant 100 m radius road (§8, item 19). A lane keeper holds the starting lane, and on the circle the target speed rises by 0.15 m/s each second. It measures 0–100 km/h, 0–200 km/h, top speed, 100–0 km/h braking distance and steady cornering on a 100 m radius. It prints each result beside `reference` and the database figures, with the percentage difference. It also runs the Verona definitions, as a baseline.
5. **Tune** through spec values or the §6.5 factors until each result is within about 10 % of its reference. Keyboard and gamepad response and the assists stay as they are.
6. **Reference figures:**
   - 0–100 km/h, 0–200 km/h and top speed: manufacturer claims.
   - Braking and lateral grip: published road tests, with their sources.
   - Where no reliable figure exists, the database figure is shown and marked.

New files:
- `tools/forza-to-strada.mjs`, `tools/car-bench.mjs`, `src/cars/local.js`
- Tests for the converter's formulas, using made-up inputs rather than game data
- A test for the curve mode

Changed files: `chassis.js`, `ride.js`, `route.js` (`benchRoad`), `thermals.js`, `src/cars/index.js`, `schema.js` and `derive.js`.

Risks:
- **Forza physics on Verona bodies.** The visible wheels and the collision shape follow the Verona body (§6.3, Phase column), so the wheelbase and wheel positions can look off by up to 0.2 m.
- **Arcade terms limit accuracy.** The Tour assist's +6.5 % grip, stability control and the shared 16.42 m/s² brake request limit how close braking and cornering can get without per-car values.
- **The 911 replaces the AWD Corsa.** Launches will feel different, which is intended.
- **Mixed physics in shared play.** Ghosts and private drives use the Forza cars in dev (§8, item 11, decided).

**Phase 3 status (done).**

Built and tested:
- `tools/forza-to-strada.mjs`, with `tests/forza-to-strada.test.js`, which uses made-up inputs only.
- `tools/car-bench.mjs` and `benchRoad()`, with a test that the real route comes back exactly.
- Curve mode, per-axle balance and body damping, tested in `tests/car-features.test.js`.
- `applyCar()` and the dev loader. In a browser, the dev server loads the three specs, `?verona` keeps the original cars, and the build contains neither.
- The `aero.activeWing` flag.

Bench results for the converted cars, on Verona bodies, with the Tour assist and the grip mean kept at the Verona level (§6.5). This follows your decision in §8, item 20.

| Figure | Against the published figures |
| --- | --- |
| Top speed | 3–4 % under, for all three |
| 0–100 km/h | 911 −9 %, 458 −1 %, 288 GTO −12 % |
| 0–200 km/h | 911 −7 %, 458 −2 %, 288 GTO −22 % (against 15 s; −10 % against the 13.0 s FastestLaps figure) |
| 100–0 km/h | 17 % shorter than the one published test (458). Not tuned, by decision. |
| Cornering | Far above road-car levels, as for the Verona cars. Not tuned, by decision. |

Acceleration came from two changes:
- **Rotating inertia from the database.** It alone brought the 458 within 2 %.
- **A hand response time** (throttle and boost build-up) for the two turbo cars: 0.5 s for the 911 and 1.0 s for the 1984 288 GTO.

The GTO would need about 1.2 s to reach −9 % on 0–100 km/h, and that much lag makes every throttle press feel slow. Its 0–200 km/h reference is uncertain (item 21).

### Phase 4: Forza bodies, dev only

1. **Check for an installed converter** for ForzaTech `.modelbin` bundles, for example Nenkai's ForzaTools. If none works, stop and say what to install. No home-made `.modelbin` parser unless you ask.
2. **Load your converted model.** From `local-assets/cars/<id>/model.glb`, `src/cars/local-model.js` loads it with `GLTFLoader` and builds the same data object as an STR1 packet. `Motor`, damage, reflections and the ghost then need no new code paths. The loader:
   - uses stock `_a` parts only, with axes and height set as in §6.1.
   - maps materials to finish slots: paint, glass, chrome, rubber, lamps and carbon. It reports any material it can't map. Textures are dropped (§8, item 9).
   - keeps one wheel master, as today. It adds a per-axle width scale for cars whose rear tyres are wider than the front, because only one of the three cars has its own rear wheel model.
   - switches the body-tied values in §6.3 (the Phase 4 rows) to the Forza car.
3. **Damage.** Forza part names map to finish slots and to the existing trim rules for mirrors and the plate. Anything unmapped falls back to the simplified mode in §4.
4. **Low detail.** `__SLOD` covers only a few hidden parts, so the low-detail model (reflection, ghost, chase LOD) has to be a decimated copy. It is best made in Blender during your conversion.
5. **Budget.** Measure triangles and draw calls per car against each `fidelity.js` preset and the Verona budget: about 123k body triangles, 4 × about 10k wheel triangles, and about 10 draws including the reflector. Suggest a decimation level for any car over budget.
6. **Fallback.** If no converter works, scale the Verona bodies to each Forza car's length, width, height and axle positions as placeholders.

New files: `src/cars/local-model.js`.

Changed files:
- `motor.js`: wheel width scale and generic shell rules
- `cockpit.js`: per-car offset
- `renderer.js`: per-car cameras
- The damage clamp and trim tables

Risks:
- Arbitrary part and material names
- Flipped normals
- Parts that live in the shared library folder instead of the car's zip
- Lost badge and grille detail
- Load time for large models

**Phase 4, step 1: no converter.**

Nothing that converts `.modelbin` is installed. I found no Blender, no ForzaTools and no .NET runtime in the usual install folders or on `PATH`.

Nenkai's ForzaTools (https://github.com/Nenkai/ForzaTools, MIT) has a library that reads and serializes Grub/`.modelbin` bundles. But its README:
- names no export to glTF, FBX or OBJ;
- does not mention Forza Horizon 2;
- calls its one model tool, an FH4 → FH5 converter, unfinished.

So no tool known to me turns these models into a format Blender opens. The scaled Verona placeholders (step 3) wait for your choice.

**Phase 4 status (done, with your option 3).**

You chose new bodies in Strada's own style instead of scaled Verona bodies or converted game meshes. So nothing is read from the `.modelbin` files. Each slot gets an **original Verona design with its own name**, built by the same Blender generator as the Verona cars:

| Slot | Body | Design colour (the car starts in it) | Plate |
|---|---|---|---|
| 0 | Orbita GT | Quartz blue | VR 230 OG |
| 1 | Vela 8 | Sunset orange | VR 517 VL |
| 2 | Raffica 85 | Alpine white | VR 385 RF |

Each body has its own shape, lamp graphics, intakes, wheels, badges and plate. Only the *package* comes from your local spec: length, width, height, axle positions, track widths and tyre sizes. They are not replicas: no makers' badges, and no copied signature styling. The display names that the garage shows come from your private `local-assets` spec, as in Phase 3.

The production build is unchanged. It has no own bodies and still ships the three Verona cars.

**Pipeline.**

```
blender -b --factory-startup --python art/coachwork.py -- 3 4 5      # all three designs
node tools/forza-to-strada.mjs                                       # picks up each body.json
```

- `art/coachwork.py` gained small hooks: `pick(key, verona)` returns a design's own value when one is loaded, and otherwise the Verona value. With no design loaded, every Verona packet builds byte for byte as before (checked after each hook).
- Ids 3–5 load `art/coachwork_local.py`. It reads `local-assets/cars/index.json` and each `spec.json`, derives the package, and builds one design per slot. It writes `local-assets/cars/<id>/body.car`, `body-lite.car` and `body.json`. It refuses to run without `local-assets/`, and it never writes into `public/`.
- `tools/forza-to-strada.mjs` (`applyBody`) sets `model.body`, the axle positions, the hub offset, the nose, the tail and the width from `body.json`. So the spec, the sidecar and the packet agree.

**`body.json` (sidecar).** It carries what a Verona packet leaves to per-slot tables in the code:

| Field | Meaning |
|---|---|
| `design` | body name |
| `hubOffset`, `frontHub` | rear and front half-track. The packet stores one hub, so the front comes from here. |
| `rearAxle`, `frontAxle`, `nose`, `tail`, `halfWidth`, `height` | package in the car frame (m) |
| `wheel` | `rim`, `tyreHalf`, `frontWidthScale` (front tyre width ÷ rear) |
| `cabin` | `rail` and `rake` planes for the glass and cabin shader, measured from the glasshouse |
| `housing` | mirror housing box for the damage trim |
| `cockpitDrop` | how far the slot's Verona cockpit moves down to fit under the lower roof |
| `paint` | design colour: `name` and sRGB `hex`. A design may set its game colour by hand (`paintHex`) where the game's metallic paint would read lighter than the render. |

**Runtime (dev only).**
- `src/cars/local.js` fetches the sidecar for a car with `model.body`, and fills `bodies[slot]` in `src/cars/index.js`.
- `motor.js`:
  - loads the own packet.
  - places the front wheels at `frontHub` and scales their width.
  - uses the own cabin planes.
  - forces the Plain livery, because the Verona livery masks follow the Verona panels.
- The slot keeps its cockpit, instruments, engine sound and spoke count. `cockpit.js` lowers the interior by `cockpitDrop`.
- Switched off for own bodies, because they are Verona-shape specific:
  - lamp covers (`lamp-glass.js`)
  - the Corsa's active wing (`aero.js`). The Orbita has a fixed wing in its mesh.
- Damage reads the own mirror housing. `rolling.js` and `torn-tread.js` take the rim and tyre width from the sidecar.

**Budget.** Strada has no per-car triangle budget in `fidelity.js`: its presets set resolution, shadows and draw distance. So each body is compared with the Verona packet it replaces:

| Slot | Full body triangles (Verona → own) | Lite body triangles (Verona → own) |
|---|---|---|
| 0 | 114,140 → 77,570 (68 %) | 7,310 → 6,746 (92 %) |
| 1 | 122,582 → 69,684 (57 %) | 7,961 → 6,168 (77 %) |
| 2 | 121,576 → 67,462 (55 %) | 8,906 → 6,198 (70 %) |

The wheel masters stay the same size. Draw calls are the same or one fewer, because there is no lamp-cover mesh. No decimation is needed.

**Tests.** `tests/local-bodies.test.js` skips itself without `local-assets/`. It checks four things for each own body:
- the packet, spec and sidecar agree, and fit the car frame.
- every tyre sits inside the body and clear of its arch.
- lamps and plates sit where the car shader lights them: headlamps, running lamps, brake lamps, tail lamps, reversing lamps and both plates.
- the tyre shoulders stay inside the fenders under hard braking and full lock in both directions. This uses the same fender gauge as `wishbone.test.js`, now shared in `tests/fender-gauge.js`.

### Phase 5: map sections, design only

Write `docs/MAP_SECTIONS_PLAN.md`. It covers:
- adding sections through the `route.js` streaming, the 80 m landscape packets and the terrain tools (`crinale.mjs`, `riva.mjs`, `relief.mjs`).
- how `forza/physics/surfaceTypes.xml` could set the grip of new surfaces.

No code.

**Phase 5 status (done).** The plan is in [`docs/MAP_SECTIONS_PLAN.md`](MAP_SECTIONS_PLAN.md). In short:
- a section is a separate local drive that swaps the route tables while you drive it, rather than a splice into the 24 km line.
- sections keep Strada's two-lane cross-section in version 1.
- surface grip is a ratio to asphalt taken from `surfaceTypes.xml`, so Phase 3's asphalt grip is unchanged.

On 2026-12-19 you chose to leave map sections out of the final version, so none of the plan is implemented. How to test the final version: [`docs/TESTING_THE_PORT.md`](TESTING_THE_PORT.md).

## 8. Where the brief and the code disagree

Each item includes the smallest change I propose.

1. **The locator origin is not on the ground** (§6.1). It is at ride height. The converter adds the stock ride height.
2. **"Origin on the ground at the middle of the wheelbase"** (brief, Phase 4). Strada's origin is at the middle of the body length, and the shared cameras and the damage clamp assume that. The Forza origin is already at mid-length, so only the height changes.
3. **Wheel positions from `Locators.xml`** (brief, Phase 3). The locators give good axle Z values, but their X lies outside the tyres and is not symmetric on every car. Track widths come from `Data_CarBody` instead.
4. **Torque curve as `[rpm, N·m]` pairs.** Strada has no curve today. The smallest change is the torque curve mode in §6.4, used only by cars that have a curve.
5. **Top speed is an input in Strada.** It becomes the real-world figure, and drag is derived from it, as now. So the bench top speed matches by construction, and the bench still shows whether the gearing and power can reach it. Deriving top speed from a drag area instead would change the Verona cars. It would also need Cd·A data, and the database's aero fields are in units I can't confirm.
6. **Springs, dampers and anti-roll bars "keeping each car's front/rear balance".** In Strada these only move the visible body. Handling assumes a neutral front/rear load transfer. **Decided:** each Forza car gets its own balance from its springs, bars and tracks (§6.6). Its springs set the body frequency and its dampers the body damping.
7. **An SI-only schema with "exactly the same values" for the Verona cars.** **Decided:** the definition format follows the real car in SI units (Phase 2, step 2). The Verona cars are converted into it and derive back to today's numbers. The few Strada terms without a real-car source keep their meaning with SI units: `corner` becomes a cornering stiffness slope in 1/rad, `delivery` a response time in s, `boost` a torque scale.
8. **Named damage panels.** Strada has none; damage keys on finish slots and coordinates (§4). A material map replaces the list of panels.
9. **Forza textures.** The car shader has no texture input, so the bodies take Strada's paint and finishes. That keeps the art style and paint selection, but badges and grilles lose their printed detail. A texture path could be added later, but it is shader work.
10. **Keeping a slot's sound with a different engine.** The 458's V8 takes the Falco's V10 slot, and the 288 GTO's V8 takes the Strale's V6 slot.
    - Each slot keeps its exhaust and intake sound, engine mounts and cabin sound.
    - `spacing` must change to eight cylinders. The inline per-id constants in `sonic-power.js` stay with the slot.
    - The crank type is not in the database, so both Ferraris are assumed to be flat-plane.
11. **Ghosts and private drives.** The slots keep their ids, so these keep working. But a dev player driving a Forza spec could meet a production player, and ghost times would mix two kinds of physics. **Decided:** the Forza cars replace the slots everywhere. Ghosts are saved and raced as the Forza cars, and private drives use the Forza specs. A production build still has the Verona cars, so a production player in the same private drive drives a Verona car. Each player simulates their own car, so this works, but it is not a like-for-like race.
12. **The Corsa's active rear wing and AWD** do not apply to the 911. Its spec turns the wing physics off and sets RWD. With its own body (Phase 4) the moving wing is gone, and the Orbita GT has a fixed wing in its mesh.
13. **"Mirror the single wheel to all four corners"** (brief, Phase 4). Two of the cars have rear tyres much wider than the front. **Done:** each own body builds one wheel master at the rear size. `motor.js` scales the front pair by the sidecar's `frontWidthScale` and places it at `frontHub`.
14. **"`__SLOD` versions for lower presets."** They exist only for a few hidden parts, so the low-detail body has to be a decimated copy.
15. **Seat camera from `Locators.xml`** while reusing the Verona cockpits. Moving only the eye would misplace it inside the Verona interior. **Phase 4:** the own bodies are built around each slot's cockpit, so the eye stays in the Verona seat. Where the own roof is lower than the Verona roof, the cockpit and eye move down together by `cockpitDrop`. The car is hidden in cockpit view, so the two never overlap on screen.
16. **Database reference figures.** You chose real-world figures. The database's own "real-world" times are for 0–60 mph and 0–100 mph, and its top speeds for two of the cars are well above the manufacturer figures. They are shown only for comparison.
17. **`export_fh2_specs.py`** is not in the workspace. The converter reads the database directly, as you decided.
18. **Doors and mirrors in a shared folder.** One car's doors, handles and mirrors are in `forza/cars/_library/`, not in its own zip. With option 3 no game mesh is used, so this no longer matters.
19. **The bench road.** I had planned a Node module hook to replace `route.js`. A short `benchRoad(curvature)` in `route.js` does the same with less machinery. The game never calls it, and `benchRoad(null)` rebuilds the real route, which a test checks.
20. **"Within about 10 %" against "still feel like Strada".** Strada's tyre friction is about 1.5 times a real road tyre's. The converted 911 launches at a steady 1.17 g on its rear axle alone, and the Verona cars hold 1.26–1.87 g on the 100 m circle.
    - **With the grip mean kept at the Verona level** (§6.5, today), the cars feel like Strada cars. But launches are 9–30 % quicker than the published figures, braking is 17–36 % shorter and cornering grip is far higher.
    - **With one global grip factor of about 0.7,** the 911 lands within about 10 % on everything except braking (13 % short). But the 458's 0–100 km/h becomes 34 % slow, because its traction control holds it at 0.7 g. The 288 GTO's 0–200 km/h stays 18 % quick.

    No single grip factor meets both aims. **Decided (option a):** keep Strada's grip and tune only acceleration. Braking and cornering stay at Strada's level, and the differences between the three cars come from Forza.
21. **The 288 GTO's 0–200 km/h reference** (15 s) comes from a secondary source. FastestLaps lists 13.0 s. A 1985 Auto Motor und Sport test, reported second-hand, measured 0–100 mph in 10.2 s, which fits about 15 s. Strada has no turbo lag after a shift, and no period tyres or gearbox, so with its power and weight it reaches 200 km/h sooner.
22. **Braking and cornering references.** For the 911 and the 288 GTO I found no published 100–0 km/h test of the exact car, and for none of the three a skidpad figure. The game's figures stand in for these (60–0 mph scaled to 100 km/h, and lateral g at 60 mph) and are marked "game" in the bench.
23. **Photo-mode captions** in `plates.js` name the Verona cars. They caption the bundled sample photos, which show the Verona bodies, so they stay as they are.
24. **Body width against the real width.** The game track, plus room for the tyre sidewall and for the steered front wheel, is sometimes wider than the published body width. Each own body is built to whichever is wider, so the tyres stay inside the fenders. Over the front wheels, the extra width blends back into the design's own line over 0.75 m towards the door, and at most 0.45 m towards the nose (`coverWheels` in `art/coachwork_local.py`). So the wing swells rather than stepping out behind the arch. The build stops if the blend would ever cover a tyre less than the plain minimum did. The mirrors move out with the door they are mounted on, and `tests/local-bodies.test.js` measures their reach from the bodywork beneath them. One design comes out a few centimetres wider than its spec. Taken from the build, this is the width that the spec, collisions and the garage use.
25. **One hub in the STR1 packet.** The packet format has one hub offset, used for all four wheels. Rather than change the format the Verona packets share, the front half-track and tyre width scale travel in the sidecar.
26. **Verona-only shortcuts that switch off for own bodies:**
    - Distant-car impostors (`coach-lod.js`) check a hash of the Verona packet. They don't match an own body, so the full model draws instead.
    - Crash debris (`crash-bodies.js`) uses the slot's Verona hull. It is close in size, but not exact.
    - Liveries follow the Verona panel layout, so own bodies show Plain paint.
27. **Design colours and the 8-colour palette.** Paint is an index into `colours` everywhere: the picker, the results table and the private-drive message. A partner's game rejects any index above 7. So in dev, `motor.js` does this for each own body:
    - adds the design colour after Strada's 8. It is offered only on that car's swatches (`paintChoices`), and it is the slot's default.
    - keeps that car's paint apart from the Verona car's. The save stores it under `ownPaints` by design name, and `paints[]` keeps the Verona choice. So an old save doesn't override the design colour, and `?verona` finds its colours as you left them.
    - sends the nearest of Strada's 8 colours to a private-drive partner (`sharedPaint`).

    In a production build there are no own bodies, and the palette and picker are unchanged (`tests/paints.test.js`).

    Each could move into the sidecar later if needed.

28. **Own rears kept clear of real cars.** The bodies are original designs, so no own body may carry a maker's signature rear. In the final check, two rears read too close to one: a full-width lamp band with the brand lettered in it, and a slatted or louvred engine cover. Both are replaced in `art/coachwork_local.py`:
    - The Orbita GT has a wedge-shaped cluster at each corner (blades that step outboard as they drop) and a flush engine lid with a small gill at each rear corner.
    - The Vela 8 has a pod at each corner, where the top blade turns down at the outer end. Its engine cover is smooth, with a low spine down the centre.

    Body colour runs between the lamps on both, and the brand sits on the paint. The lamps keep the finishes and heights that the shader lights and `tests/local-bodies.test.js` checks. The Raffica 85's rear is a generic square-cell treatment and is unchanged.

29. **Bodies from models you supply.** `art/import_glb.py` (run as `art/coachwork.py -- import`) converts each local car's `.glb` from `forza/converted/` into `model.car`, `model-lite.car` and `model.json`, next to the designed body. The converter prefers `model.json` when it exists. Nothing is added to a model and no part is reshaped:
    - Each material becomes an STR1 finish by its name (`finishFor`). Window glass is Strada glass. Lamp lenses, texture-only cards (decals, blur rings) and back-face copies are left out: Strada draws glass opaque and both sides of every face.
    - A surface lit as a headlamp behind 1.38 m would read as a reversing lamp, so it becomes an amber marker or chrome.
    - The right-rear wheel becomes the one rolling wheel the game draws at each corner. Each brake is turned to face out and set just inside the spokes where its caliper passes. The disc rolls with the wheel, and the caliper is packed last in the body so `src/calipers.js` steers it. That search now uses an own body's front track and tyre width.
    - The game draws each axle symmetrically. Where a model's two wheels on an axle disagree by more than 2 cm, the importer keeps the one nearer the spec's track, mirrors it, and reports it.
    - The packet header takes the spec's tyre radii, so the drawn car matches the simulated ride height. The importer warns if a model's tyre differs by more than 5 mm.
    - The mirror housing for `src/damage-components.js` starts just outside the bodywork, so only the mirror breaks off.

    Tail lamps that are also brake lamps keep the tail finish, which brightens under braking. `tests/local-bodies.test.js` checks a model against the game's rules (spec, frame, lamps, calipers, mirrors) but not against the drawing rules for a designed body.

30. **More than three cars.** A local car may replace slots 0 to 2 or add slots from 3 up (`validateCar`, `applyCar`). `src/cars/local.js` reads every spec, then fills the slots in order. A slot that would leave a gap takes the next free one, so a car that fails to load moves the later cars up instead of breaking them. The public build keeps its three Verona cars.
    - **Body ids.** The garage cars keep their slot as their body id (0 to `lineup.length-1`), and the three Viaggio traffic vehicles follow them (`fleet.js` `firstTraffic`). Traffic vehicle j still borrows car j's footprint and loads `public/models/<3+j>.car`.
    - **What a body says about itself** (`motor.js` `vehicleData`): `variant` is the body id, `slot` the garage car whose setup it uses, `id` the Verona body family (`model.shell`, 0 to 2) for the per-family rules, `kind` the row in the six fixed body tables (the family, or 3 to 5 for traffic), and `cockpit` the interior. Code that used to test `>=3` for traffic, or index the tables by id, now reads `kind`. That also works inside the damage worker, which never sees the car list.
    - **Per slot.** Crash hulls take the slot car's length and width and the family's shape (`crash-bodies.js` `hullFor`). The racer and traffic sound bank has one entry per body id (`sonic-traffic.js`). Gear-shift cues follow `audio.character`; a racer heard from outside fires as many cylinders as its own engine has (`audio.spacing`). Ghosts accept any car in the lineup.
    - **Races.** With more than three cars, opening the Road race page draws five different opponents from the whole lineup (`race.js` `drawGrid`), so the grid shown is the grid raced.
    - **Private drive.** The other player's game accepts car ids 0 to 2 only (`road-pair.js` `readFrame`), so starting a private drive in a later car switches to car 0 first, and the car choice there cycles the first three.
    - `tests/lineup.test.js` builds a six-car lineup and checks slots, body ids, body fields, the sound bank, the race draw, ghosts and crash hulls.
31. **Cars from your index.** `tools/forza-to-strada.mjs` converts every car listed in your private `forza/converted/cars_index.json` (an `id`, the car's MediaName, and a `displayName`, make first), or only the three in `CARS` without that file.
    - **Slots** (`lineupFrom`). The three in `CARS` take slots 0 to 2 with their published figures and bench tuning. A car already in `local-assets/cars/index.json` keeps its slot, so its saved colour, ghost and best times stay with it. New cars follow in index order. Slots are packed from 0.
    - **Verona base** (`veronaFor`). What the database does not give comes from one Verona car: interior, body family (damage and glass rules), engine-sound tracts, brake, steering and tyre constants. A rear engine takes the Corsa's, a car from before 1990 the Strale's, any other the Falco's. That gives the first three their own slots' cars. Each spec lists what it borrowed under `fromVerona`.
    - **Induction** (`inductionFor`). Throttle build-up (`engine.responseTime`) and turbo sound follow the induction. If the base breathes differently from the car, they come from the Verona car with the same aspiration, so a twin-turbo car on the Falco base takes the Corsa's.
    - **Other fields.** A car past the first three has no published figures in the repository: `performance.topSpeed` is the database's `SimTopSpeed`, and the bench compares against the database's times (`reference.database`). Its race number is its slot plus one, and `engine.crank` is left out (nothing reads it; firing is even). The global factors are fitted to the three cars in `CARS` only, so adding cars changes no other car's grip, downforce or damping.
    - **Colours.** `art/import_glb.py` gives each slot its own design colour (`DESIGN_PAINT`, plain colour names), which joins Strada's eight on that car only. The first three keep theirs. The cockpit roof height used for `cockpitDrop` follows the spec's cockpit.
    - **Importer rules for other models** (`art/import_glb.py`). Each says what it did when it runs.
        - **Material names.** Rules read a material's plain name, without a `|mesh` suffix. A piece whose suffix names a wing mirror counts as a mirror, and both spellings, `wingMirror` and `wing_Mirror`, are recognised.
        - **Lamps.** A bulb lights as the lamp it sits in. In a tail lamp, a plain reflector or a `taillight` material is the tail lamp, and `br` is a brake lamp. A headliner or headrest is not a headlamp. If one side's brake lamps are also its tail lamps, they take the tail finish. A stop lamp ahead of 1.6 m stays unlit, as the shader lights tail and brake finishes only behind that line.
        - **Brakes.** A brake piece that reaches past the rim (a duct or carrier arm) stays with the body, so the caliper can be separated.
        - **Unplaced or spare parts.** A suspension part that isn't at its wheel is left out, since the original game places it as it runs. Where one side has a second, spare mirror, only the one matching the other side is kept.
        - **Packet range.** Positions past the packet's ±2.7306 m (1/12000 m in 16 bits) are clamped there. Otherwise they wrap round to the other end of the car.
        - **Unpainted bodies.** A body whose `body` part and outer panels (at least two) carry no car paint takes its colour on the panels' colour-named material, so a two-tone body keeps its bare carbon, or else on their plain `carbonfiber`. Badges never count.
        - **Roof height.** The roof is the highest bodywork over the middle of the car, a glass roof included, but not mirrors or antennas.
    - **One command.** `npm run local:cars` (`tools/local-cars.mjs`) converts, imports in Blender the models newer than their bodies, converts again and runs the local check.
32. **Rev limit, gear changes and launch tuning.**
    - **Limiter.** The database's `RedlineRPM` marks the rev counter, and its engines run on past it. The torque curves continue above it, and the cars whose database top speed is set by their gearing reach it at 1.1 × `RedlineRPM` in top gear. Strada has one number for the redline and the limiter, so the converter sets it to `LIMITER_OVER_REDLINE × RedlineRPM`, which is 1.1, or the torque curve's last sample if that comes first (`limiterFor`). The curve runs to the limiter. The rev counter's red zone, the gear speeds and the engine sound follow it.
    - **Gear changes.** The automatic gearbox changes up at full throttle at 0.969 of the gear's speed at the limiter, and the limiter starts closing the throttle at 0.952 of it (`chassis.js`). With the limit above the tach redline, a car could level off in the gear below top, between those two points, with its torque falling away. So a car with a torque curve changes up as soon as the next gear pulls harder: `upshiftFactors` in `derive.js` compares `T(rpm) × ratio` in each gear, the limiter's throttle cut included, and gives one factor per gear on Strada's own point. It is never above 1 and never below 0.85 / 0.969, so a change up cannot fall straight back. Cars without a curve, the Verona cars among them, have no factors and keep Strada's points exactly.
    - **Launch tuning.** The three cars in `CARS` are tuned in the repository against published road tests. The others have only the database's own times, which are game values, so their tuning stays private: `npm run local:tune` (`tools/tune-local-cars.mjs`) finds each one's `engine.launchResponse` by bisection on the bench until its 0-60 mph time matches `reference.database.zeroTo60mph`. It writes the values to `forza/tuning.json` and runs the converter, which applies them (`withTuning`). A tuning in `CARS` always wins. A car already slower than its time at the shortest response time keeps that and is reported as not reached.
    - **A launch rate, not one rate everywhere** (`src/chassis.js`, `LAUNCH_SPEED`, `LAUNCH_LIFT`). The tuned value is `engine.launchResponse`: how fast drive builds when pulling away. Below 2 m/s the next opening of the throttle is a launch, and the launch lasts until the throttle falls below 0.3. Every other time the throttle opens, out of a corner for example, the car builds drive at its `engine.responseTime`, which comes from the Verona car with its induction. A bench launch never lifts before 60 mph, so its times are unchanged and no car needs tuning again. Out of a corner, drive now reaches 90 % in 0.23 to 0.6 s on every car; before, the slowest tuned cars took up to 3.7 s. A car whose launch is quicker than its induction's rate builds drive at the launch rate everywhere (`derive`). A `forza/tuning.json` written before this names the value `responseTime`; it was fitted on the same launch, so `withTuning` reads it the same way.
33. **Steering: the Off assist and speed-sensitive steering** (`src/chassis.js`).
    - **What the assists do.** On top of the driver's input, Strada steers along the road's bend (`feed`: Tour 0.889, Sport 0.436 in free drive) and turns the car back towards the road's direction (`straighten`). That is why a car follows a bend with no input. **Off** (`assist` 2) leaves out both, so the car goes where it is pointed; the stability control that stops a spin stays. Cruise still steers with the assist off.
    - **Default.** Your private copy (dev game or private build) starts with Off, and switches a browser's saved settings to Off once if they were saved before Off existed (`offDefault`); after that your choice in Settings stands. The public build keeps Tour.
    - **Speed-sensitive steering** (`steering.speedSensitive`, set by the converter on every converted car). Full steering asks for all the grip the tyres have at that speed, and the converted cars' downforce gives them far more at speed than the Verona cars. Between `STEER_CALM_FROM` and `STEER_CALM_TO` (22 to 70 m/s, about 80 to 250 km/h) their wheel turns in more slowly, down to 1 − `STEER_CALM` of its rate, and full lock comes to ask for the tyres' own grip plus `STEER_DOWNFORCE` (half) of what downforce adds. A tap at speed is a small correction; holding the key still reaches most of the grip. Below 80 km/h the steering is unchanged. The Verona cars have no flag and keep their steering exactly.
34. **Smoothness at speed** (`src/pacing.js`, `src/main.js`, `src/villages.js`). Measured on an integrated GPU (Intel UHD) at 1920 × 1080; it applies to every car, Verona or converted.
    - **Physics steps per frame.** The physics runs at a fixed 120 Hz (`TICK`) and nothing is drawn in between. Chrome rounds frame timestamps to 0.1 ms, so a 60 Hz frame arrives 16.4 to 16.9 ms after the last, and the time left in the accumulator sat on a step boundary: about 45 % of frames took 1 or 3 steps instead of 2, moving the car 0.6 m or 1.7 m instead of 1.2 m at 250 km/h. `tickSpan` gives a frame within `TICK_SNAP` (0.5 ms) of whole steps exactly those steps, and `centreRemainder` keeps the time left half a step from either boundary (not during crash slow motion). 60, 30 and 120 Hz frames now get the same steps every time; 75, 144 and 165 Hz keep their measured time.
    - **A shader that linked mid-drive.** The town material's program linked the first time a town came into sight (about 1.25 km), stalling one frame for 0.11 to 0.12 s. The warm-up (`warmDevice`) compiles every material it finds in the scene, but town blocks are merged only when needed, so it never found this one. A hidden stand-in (`villageStandIn`) with a block's vertex layout carries the material at load. No other program links during a full drive.
    - **Measured and left alone.** On that GPU, Auto quality is GPU-bound (about 12 ms a frame, 17 to 22 ms in forests) and runs at 52 to 55 fps; Low holds 60 fps; the 30 FPS limit is steady. Traffic and the converted bodies made no measurable difference: the Falco R ran as fast as the LaFerrari. Each dynamic-resolution step resizes the canvas, which waits 40 to 70 ms for a busy GPU. Holding the canvas size and reconstructing below it removed those waits in a headless test, but cost 1.3 ms a frame and made no difference in a real window, so the resolution code is unchanged.
35. **Exhaust pops, bangs and flames** (`src/afterfire.js`, `src/sonic-power.js`, `src/exhaust-flames.js`). They come from every drivable car: the Verona cars in every build and the converted cars in your private copy. They are heard and seen only and have no effect on the car. Settings › Driving › **Exhaust pops** (`prefs.pops`) turns all of it off.
    - **When it happens.** `Afterfire` follows the gearbox each frame, in simulation time. Exhaust heat follows the load (throttle × revs), rising with a time constant of `HEAT_RISE` (1.3 s) and cooling with `HEAT_FALL` (3.2 s). A lift-off above 0.38 of the redline starts a crackle that dies away over `LIFT_FADE` (1.25 s). The crackle is strongest from 0.75 of the redline and with a hot exhaust, and a turbo car crackles at 0.6 of the level. The game eases the throttle shut over a few frames, so a lift is a throttle below 0.15 within `LIFT_MEMORY` (0.35 s) of one above 0.45. A full-throttle upshift above 0.7 of the redline bangs 9 times in 10 (the ignition cut). A downshift bangs about half the time (the blip). Holding the limiter bangs every 0.11 to 0.2 s. Bangs are at least `BANG_GAP` (70 ms) apart. Nothing happens in reverse, in a wreck or at the finish.
    - **Sound.** Engine-sound packet slots 111 (crackle), 112 (bang count) and 113 (bang strength) carry it to the worklet. `PowerUnit.pop` sends a pulse through one bank's exhaust tract (`port[side].pipe` and the bark response) and adds a snap that decays in 2.1 ms. A crackle draws pops at random; a bang is one strong pop. With no crackle and no bang the output is sample for sample what it was before.
    - **Flames.** `ExhaustFlames` draws them with the crash fire's cloud and glow shaders (`exhaustPasses` in `src/crash-shaders.js`), so no new shader program is built. A bang lights 2 to 4 clouds and a glow at each outlet, then keeps feeding the flame there as a jet for `JET_TIME` (70 ms for the weakest bang, 170 ms for the strongest) at `JET_RATE` (70 clouds a second). The gas leaves at 7 to 13 m/s and each cloud burns for 70 to 130 ms, so a strong bang shows flame for about 0.2 s. A pipe that exits upward sends its flame up at half that speed, bent back by the air over the car. A pipe narrower than `FLAME_BORE` (45 mm) still shows a flame that size. A crackle sends a short tongue of flame now and then. The flames are kept in the body's frame and placed from `car.shell` every frame, so they stay at the pipes at any speed.
    - **Where the pipes are.** `model.exhaust` lists 1 to 8 outlets as `[x, y, z, radius]` in the body frame (m, +z behind the car). An optional fifth value runs from 0 (out of the back) to 1 (straight up), for pipes that exit through the top of the bodywork. The Verona cars' outlets are measured from `art/Verona.blend`. For a converted car, the importer measures the model's `exhaust` part (`outlets` in `art/import_glb.py`), and the converter copies the result into the spec. A part whose rear end is more than 0.45 m ahead of the tail and above 0.7 m counts as a top exit. A body with no outlets gets two pipes low at the tail (`fallbackOutlets`). To measure the outlets again without rebuilding the bodies, run `blender -b --factory-startup --python art/coachwork.py -- import outlets` (add slot numbers to limit it), then `node tools/forza-to-strada.mjs`.
36. **Cockpit choice and right-hand drive** (`tools/forza-to-strada.mjs` `lineupFrom`, `src/cockpit.js`). A car's `cockpit` is one of Strada's three interiors. A car entry in your index may choose it (`cockpit`: 0 Corsa 6S, 1 Falco R, 2 Strale 82). Otherwise the car keeps its Verona base's interior, as before. Every cockpit draws its rev counter from the car's own limit, so any of them suits any engine.
    - **Right-hand drive** (`driverSide: 'right'`; the converter also reads `right-hand drive` and `RHD`). The left-hand cabin is drawn mirrored: `root.scale.x` is −1, so everything the shaders work out in cabin coordinates still holds, and world-to-cabin rotation (`carInverse`) passes through the mirror too. The steering wheel turns the other way in cabin coordinates, so the same way on screen. The right paddle still changes up. The head sways the same way in the world. The garage photo seat moves across, and so does the lens focus point.
    - **What is read stays readable.** `mirrorIslands` finds each connected piece of a readable material (`READABLE`: the instrument and navigation screens, legends, the shift strip and the clock or load dial). It stores umin + umax + 1 of that piece in `mirrorU`, and the vertex shader samples the texture mirrored back across the piece. Every instrument panel is centred on the driver (x = −0.345 m). Each moving needle therefore moves across that line and swings the other way, so it stays on its dial. A wing mirror shows the side of the car it is on, and every mirror shows the view the right way round.
    - **Still mirrored.** The order of the centre-console switches, the Strale 82's gear gate and the pedals stay mirrored, but every label reads normally. A knocked wing mirror folds the head on the other side, because the hinge follows the cabin's own sides.
