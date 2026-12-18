# Strada car system notes

Phase 1 investigation for the data-driven car roster. No game code was changed.

- Source: upstream `Leonxlnx/Strada`, branch `main`, commit `49c6e86`, checked out on 2026-12-18.
- Paths are relative to the repository root. `file.js:123` means a line number in that file.
- **Car frame** means Strada's body space: metres, +X right, +Y up, +Z toward the **rear**, origin on the ground. The front axle has a negative Z.

## 0. Baseline

| Check | Result |
| --- | --- |
| `npm ci` | OK |
| `npm test` | 400 tests, 400 pass, 0 fail, about 30 s |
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

The overall ratio is redline (rad/s) × rear rolling radius ÷ gear speed. The implied engine torque is `power × 745.7 × boost ÷ ω_redline × shape`. Its power peak is 13–17 % below the garage figure, so `power` acts as a scale constant rather than as the true peak of the simulated curve. This matters in Phase 4.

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

These fields can be stored in a spec, but they must be reduced to the existing parameters (Phase 4). Otherwise new simulation code is needed, which the brief rules out.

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

## 6. Plan for Phases 2–5

### Phase 2: data-driven definitions, Verona cars only, no change in behaviour

1. **Record a golden trace first**, from the unchanged code. For each car, run several scripted input sequences through the headless `Drive` class: launch, braking, slalom, Tour and Sport assists, dry and wet. Save `d, l, vel, sideVel, yaw, rot, rpm, gear` every 0.25 s to `tests/fixtures/verona-golden.json`. The new test requires a match within 1e-9.
2. Add `src/cars/schema.js` (JSDoc types and `validateCar()`) and `src/cars/verona-corsa-6s.json`, `verona-falco-r.json` and `verona-strale-82.json`.
3. Use **two layers** in each definition:
   - The physical sections in SI units, as listed in the brief. For the Verona cars these hold the derived values from §3.3, listed in `estimated`.
   - A `sim` block with Strada's own parameters, holding **exactly today's numbers**. The game reads `sim`. Phase 4 adds the step that fills `sim` from the physical sections when a car has no `sim` block.
4. Add a `style` block: shell family for shader and trim heuristics (`corsa`, `falco`, `strale`, `generic`), cockpit (0–2), engine sound base plus overrides, lamp covers and allowed liveries.
5. Add `src/cars/index.js`, which builds the roster and keeps `lineup` and `setup` as derived exports so existing imports and tests still work. Then replace each per-car table from §2 with a lookup into the definition.
6. Keep the numeric ids 0–2 for the Verona cars, because saves, ghosts, private drive and the traffic variants 3–5 depend on them. Add a string `id` and move saved paints and designs to be keyed by it, while still reading old saves.

Files: new `src/cars/*` and `tests/cars.test.js`. Changed: `motor.js`, `chassis.js`, `drive.js`, `ride.js`, `thermals.js`, `casing.js`, `contact.js`, `crash-bodies.js`, `flex.js`, `glazing.js`, `rolling.js`, `torn-tread.js`, `damage.js`, `sonic-power.js`, `sonic-state.js`, `sonic-cues.js`, `engine.js`, `menu.js`, `main.js`.

Risks:

- **JSON in both Vite and plain Node tests.** This needs `import … with {type:'json'}`. Node 24 supports it, and I will confirm that the Vite 7 build accepts it before relying on it. Fallback: the same definitions as `.js` modules.
- **Exact equality.** Reordering any floating-point expression changes results at about 1e-15. Formulas will be moved verbatim, and the golden test will catch drift.
- **Audio worklet isolation** (§5): engine data must travel in the bank.
- **Id collisions.** `variant` values 3–5 already mean the traffic cars in about ten places, so local cars must not get numeric ids 3–5.

### Phase 3: local car loader (dev only)

1. Add `local-assets/` to `.gitignore`, except `local-assets/README.md`.
2. Add `vite.config.js`; the project has none today. It contains one plugin with `apply: 'serve'` that answers `GET /@local-cars/index.json` by scanning `local-assets/cars/*/spec.json`. It uses no glob imports, so nothing can be bundled. Client code runs only under `import.meta.env.DEV && import.meta.env.VITE_LOCAL_CARS === '1'`. Vite replaces that with `false` in builds, so the branch is removed.
3. Add `src/cars/local.js`. It fetches the index, validates each spec, loads `model.glb` with `GLTFLoader` (already in the `three` package; Draco or KTX2 only if a file needs it) and converts it to the same `data` object as an STR1 packet:
   - Fix axes and scale from the spec. Merge the body meshes into one geometry in the car frame, origin on the ground.
   - Build the finish attribute from a material map: `spec.model.materials`, with defaults matched by common names (paint/body, glass/window, chrome, rubber/tyre, light/lamp, carbon). Print unmapped materials to the console.
   - Find the FL, FR, RL and RR wheel nodes by name or by the spec mapping. Read the hub offset, radii and axle Z from their bounds, and use one wheel as the wheel master, as STR1 does.
   - Use `model-lite.glb` if supplied, otherwise simplify at load time, for the puddle reflection and the ghost.
4. **Rendering:** reuse `Motor` and its shader, so lighting, rain, dirt and reflections match. Add a `generic` style flag that turns off Verona-only coordinate rules (headlamp optics, window-pane cabin view, livery stripes). **GLB textures are not used** on this path, because the car shader has no texture input.
5. **Damage:** simplified mode as described in §4.
6. **Cockpit:** `spec.cockpit` picks interior 0, 1 or 2. Hood and bumper camera offsets are derived per car from the model's size.
7. **Solo only:** local cars are hidden in private drive and the race grid. Ghosts for them are not saved, or saved under their string id.
8. **Leak check:** add `tools/check-local-assets.mjs` to `npm test`. It fails if any of these is true:
   - `git ls-files` lists anything under `local-assets/` other than the README.
   - A tracked file or a file in `dist/` or `play/` has a model or game-data extension (`.glb`, `.gltf`, `.carbin`, and other Forza formats).
   - A file in `dist/`, `play/` or `public/` has the same SHA-256 as any file in `local-assets/`.
   - A built bundle contains the string `local-assets`.
9. **Performance:** report triangles and draw calls per car. The budget is one Verona hero car: about 123k body triangles, 4 × about 10k wheel triangles and about 10 draws including the reflector.

Risks: models with axes other than Y-up or +Z forward; wheels merged into the body; arbitrary material names; flipped normals; cars larger than the damage clamp; lost texture detail (badges, grilles); the time it takes to simplify a large model at load.

### Phase 4: handling from real data

- **Mapper from physical to `sim`**, with every formula documented here, for example:
  - gear speeds from ratios, final drive and tyre radius
  - `aero` from ClA
  - `inertia` from Izz, or estimated from length and width
  - `spring` from spring rate and sprung mass
  - grip and `corner` from tyre width and compound
- **Torque curve:** for local cars only, replace `power × shape` with the spec curve, and build a curve from the power and torque peaks when only peaks are given. The Verona formula stays.
- **Top speed:** derive it from power, CdA and gearing instead of entering it, so that the benchmark's top speed is a real result.
- **`tools/car-bench.mjs`:** a headless benchmark. A Node module hook substitutes a flat straight or a constant 100 m radius road for `route.js`, so no game code changes. Reference figures come from `spec.reference`.
- **Risks:** the arcade terms (Tour grip +6.5 %, stability control, the fixed 16.42 m/s² brake request) limit how close real data can get. Braking distance within 10 % needs per-car brake and grip values. Steady-state cornering on a 100 m radius needs the steering assist off.

### Phase 5: map sections, design only

Write `docs/MAP_SECTIONS_PLAN.md` from `route.js`, the landscape worker's 80 m packets and the terrain tables (`crinale.mjs`, `riva.mjs`, `relief.mjs`). No code.

## 7. Conflicts with the brief that need a decision

1. **Named panels and pivots.** Strada has none, and damage keys on material slots. Proposal: the spec `model` section names only wheels, plus an optional steering wheel and brake discs. A material map replaces `damagePanels`.
2. **"Exactly the same values" with an SI-only schema.** Several parameters (`corner`, `delivery`, `boost`, `spring`) have no SI source. Proposal: the two-layer spec (`sim` plus physical sections).
3. **Top speed is an input.** Proposal: derive it from the spec in Phase 4.
4. **Origin.** The brief says the centre of the wheelbase; Strada uses the middle of the body length, with the front axle at about −1.2 m. Proposal: follow Strada's convention, because the shared camera offsets and the damage clamp assume it. Axle positions still come from the wheels.
5. **GLB textures are dropped** so the cars match the art style. Possible later: an optional texture for badges and grilles, blended into the paint slot. This needs extra shader work.
6. **Private drive, the AI race grid and ghosts accept only Verona ids** (the server validates 0–2). Proposal: local cars are solo only, in free drive and in time trials without saved ghosts.
7. **Cameras and the cockpit eye are shared by all cars.** Proposal: per-car hood, bumper and mirror camera offsets in Phase 3. The exterior is hidden in the driver's view, so a reused cockpit is fine there.
8. **The repository.** The workspace was empty, so upstream `main` was checked out here with `origin` pointing at upstream. If your fork has changes, point `origin` at it before Phase 2.
