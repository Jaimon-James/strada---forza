import {lineup} from './cars/index.js'

// Local road traffic shares the three collision footprints, wheel offsets and
// swept chassis envelopes. Variant determines just the mesh, paint and roof.
// Keep its random stream independent of the traffic and time-trial simulation.
// Body ids (variants): the garage cars keep their slot, 0 to lineup.length-1,
// and the local traffic vehicles follow them. Traffic vehicle j borrows the
// footprint of garage car j, and its packet is public/models/<3+j>.car.
export const firstTraffic=lineup.length
export const isTraffic=variant=>variant>=firstTraffic
export const localVehicles=[
  'Viaggio Livia Turismo','Viaggio Rocca Q4','Viaggio Borgo Furgone'
]
const localPaint=[
  [0,4,0,5,6,7,3,5], [0,4,4,5,0,6,3,1], [4,4,2,6,1,3,4,4]
]
export function variantAt(id,d,direction){
  let x=Math.imul(Math.round(d*8)^(direction>0?0x4ab08325:0x688fd9dd),0x6b43a9b5)
  x=Math.imul(x^x>>>16,0x21f0aaad)
  return id+((x>>>0)<0xb3333333?firstTraffic:0)
}
export function localTint(id,variant,base){
  return variant===id?base:localPaint[id][base]
}
export const fleetKey=t=>t.variant??t.id
export function fetchFleet(load){
  return Promise.all(Array.from({length:firstTraffic+localVehicles.length},(_,i)=>load(i,true)))
}
