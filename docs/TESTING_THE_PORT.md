# Testing the car port

How to run and test the final version of the Forza Horizon 2 car port.

## What the final version is

There are two versions, by design:

| Version | Cars | Who sees it |
|---|---|---|
| **Local dev game** (`npm run local`) | your three local cars in Strada's three slots | only you, on this computer |
| **Production build** (`npm run build`, `npm run portable`) | the three original Verona cars | everyone else |

The local cars use your private files in `local-assets/`. Those files never go into a build, `git` or `play/`, and `npm test` checks that.

| Slot | Shown as | Body | Starts in | Cockpit, instruments and engine-sound character |
|---|---|---|---|---|
| 0 | Porsche 911 GT2 RS | Orbita GT | Quartz blue | Corsa 6S |
| 1 | Ferrari 458 Speciale | Vela 8 | Sunset orange | Falco R |
| 2 | Ferrari 288 GTO | Raffica 85 | Alpine white | Strale 82 |

The bodies are original Strada-style designs. Only their size and wheel positions come from each car. Handling and performance come from your local specs (Phase 3). Grip stays at Strada's level, and acceleration is tuned towards the real cars.

## Start it

```
npm run local
```

This checks `local-assets/` (`tools/local-check.mjs`), lists what each slot will load, then starts the dev server and opens the game in your browser. If something is missing or out of date, it names the command that fixes it, and does not start.

The same game without the check: `npm run dev`, then open http://127.0.0.1:5173/.

Add `?verona` to the address (http://127.0.0.1:5173/?verona) to drive the original cars in the same dev game.

Needs: Node 24, a browser with WebGL 2 (Chrome or Edge), and `local-assets/` as written by the converter and the body build.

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
- [ ] Chase views show the new body, with all four tyres inside the wheel arches, including at full steering lock.
- [ ] Cockpit view uses the slot's Verona interior, lowered where the new roof is lower.

**Lamps and weather:**
- [ ] Headlamps light in tunnels and at night. Brake lamps light under braking, and reversing lamps when reversing.
- [ ] Rain: the windows and the paint get wet as they do on the Verona cars.

**Damage:**
- [ ] Hit a barrier: the body dents, and lamps, mirrors and glass break as on the Verona cars.

**Ghost and time trial:**
- [ ] A time trial saves a ghost, and the ghost replays as the same local car.

**Production build** (optional):
- [ ] `npm run build`, then `npm run preview`: the Verona cars, and no requests to `local-assets/`.
- [ ] `npm run portable`: the single file in `play/` runs with the Verona cars.

## After changing something

| You changed | Run |
|---|---|
| a body design in `art/coachwork_local.py` | `blender -b --factory-startup --python art/coachwork.py -- 3 4 5`, then `node tools/forza-to-strada.mjs` |
| the converter or its car table | `node tools/forza-to-strada.mjs` |
| game code | nothing; the dev server reloads |

Then `npm run local` again. Ids 3, 4 and 5 are slots 0, 1 and 2, and you can build one at a time. Blender 5.2 is the portable copy in `%LOCALAPPDATA%\Programs\Blender\`.

Before you commit: `npm test`. It also runs the licence guard, `tools/check-local-assets.mjs`.

## Known limitations

All are explained in `docs/CAR_SYSTEM_NOTES.md` §8:
- In a private drive, your partner sees your car's colour as the nearest of Strada's 8, and, on a production build, your car as a Verona car.
- Liveries other than Plain are off for the new bodies. They follow the Verona panel layout.
- Distant-car copies and crash debris use the slot's Verona shapes.
- Where the steered front tyre needs it, a body can be a few centimetres wider than the real car.
- Map sections are deferred (`docs/MAP_SECTIONS_PLAN.md`).
