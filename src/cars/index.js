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
export const activeWings=cars.map(car=>car.aero.activeWing===true)
// A local car with its own body (model.body) lists it here by slot:
// {url, info}, where url is the packet path without '.car' and info is the
// body's sidecar. Empty in every build, so the Verona bodies load.
export const bodies=[]

// Puts a car into its slot, replacing every derived table entry in place so
// that modules holding these arrays see the change. A slot past the end adds
// a car; one that would leave a gap takes the next free slot instead.
export function applyCar(car){
  assertCar(car)
  if(car.slot>cars.length){
    console.warn(`${car.id} asks for slot ${car.slot}; it takes slot ${cars.length}, the next free one.`)
    car={...car,slot:cars.length}
  }
  const slot=car.slot,d=derive(car)
  cars[slot]=car
  lineup[slot]=d.lineup
  setup[slot]=d.setup
  upshift[slot]=d.upshift
  skimStart[slot]=d.skimStart
  patchHubs[slot]=d.patch
  brakeSets[slot]=d.brakeSet
  raceNumbers[slot]=d.raceNumber
  engineSounds[slot]=d.sound
  soundCharacters[slot]=car.audio.character
  activeWings[slot]=car.aero.activeWing===true
  return slot
}

// Local only: private cars converted from your own game files
// (tools/forza-to-strada.mjs) replace the slots before the game starts, in
// the dev game and in the private build (tools/local-build.mjs, mode
// "private"). Vite writes DEV and MODE into a build as constants, so the
// public build drops this branch and src/cars/local.js. Node has no
// import.meta.env.
if(import.meta.env&&(import.meta.env.DEV||import.meta.env.MODE==='private')){
  const {loadLocalCars}=await import('./local.js')
  await loadLocalCars(applyCar,bodies)
}
