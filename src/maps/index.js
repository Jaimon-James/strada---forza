// Maps other than the 24 km Passo di Sera route. route.js reads the choice
// once, when it loads, and builds its tables from the chosen map, so every
// constant other modules read at load time (LENGTH, sections, the feature
// lists) is already the map's.
//
// How the choice arrives:
//   the game:           ?map=<id> in the address, in the dev game and the
//                       private build only (the public build ignores it)
//   the scenery worker: its name, 'strada-map:<id>' (src/landscape.js). A
//                       worker can't see the page's address.
//   Node tools, tests:  STRADA_MAP=<id>
// With no choice, or an unknown id, route.js builds the main route as before.
import {checkMap} from './schema.js'
import prova from './prova.js'
import larga from './larga.js'

export const maps=Object.fromEntries([prova,larga].map(map=>[map.id,map]))
export const WORKER_PREFIX='strada-map:'

// Vite writes DEV and MODE into a build as constants. Node has no
// import.meta.env.
const unlocked=()=>!!(import.meta.env?.DEV||import.meta.env?.MODE==='private')

export function requestedMap(scope=globalThis,open=unlocked()){
  if(scope.process?.versions?.node)return scope.process.env?.STRADA_MAP||null
  if(typeof scope.WorkerGlobalScope!=='undefined'){
    const name=String(scope.name||'')
    return name.startsWith(WORKER_PREFIX)?name.slice(WORKER_PREFIX.length)||null:null
  }
  if(!open||!scope.location)return null
  return new URLSearchParams(scope.location.search).get('map')||null
}

export function chosenMap(id=requestedMap()){
  if(!id)return null
  const map=Object.hasOwn(maps,id)?maps[id]:null
  if(!map){
    console.warn(`Unknown map "${id}", driving the main route. Maps: ${Object.keys(maps).join(', ')}`)
    return null
  }
  checkMap(map)
  return map
}
