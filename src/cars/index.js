// The roster: one car definition per garage slot, and the per-car tables
// the rest of the game reads, derived from those definitions.
import {assertCar} from './schema.js'
import {derive} from './derive.js'
import corsa from './verona-corsa-6s.js'
import falco from './verona-falco-r.js'
import strale from './verona-strale-82.js'

export const cars=[corsa,falco,strale].map(assertCar)
for(const [slot,car] of cars.entries())if(car.slot!==slot)throw new Error(`${car.id} is listed in slot ${slot}`)

const derived=cars.map(derive)
export const lineup=derived.map(d=>d.lineup)
export const setup=derived.map(d=>d.setup)
export const upshift=derived.map(d=>d.upshift)
export const skimStart=derived.map(d=>d.skimStart)
export const patchHubs=derived.map(d=>d.patch)
export const brakeSets=derived.map(d=>d.brakeSet)
export const raceNumbers=derived.map(d=>d.raceNumber)
export const engineSounds=derived.map(d=>d.sound)
export const soundCharacters=cars.map(car=>car.audio.character)
