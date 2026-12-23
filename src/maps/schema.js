// The shape of a map (src/maps/). route.js builds its tables from it.
//
// {
//   id:       'prova', lower case, used in ?map= and in the save keys
//   name:     shown in the game
//   length:   drivable metres, start to finish, a whole number of stages
//   stage:    metres per stage; stage i starts at i·stage
//   stages:   [{name, label, start}], one per stage
//   finish:   the finish's name
//   features: optional {tunnels, bridges, towns, creeks, forests}, each a
//             sorted list of [d0, d1] station ranges, as in route.js
//   profile(): {heading:[[d, a]], elevation:[[d, y]], altitude?(d, y)}
//             spline nodes for the heading in radians and the height in
//             metres, by distance along the road. They must reach from
//             -pad to length + pad + 10. altitude, if given, adds detail
//             to the spline height y.
//   terrain(d, l, road): ground height at (d, l). road holds route.js's
//             altitude, bank, heading, smooth, noise, clamp, mix, PAVE, RAIL.
//   road:     optional cross-section {lanes, lane, median, shoulder, dash}
//             (src/cross-section.js); without it, the main route's
//   flags:    optional {traffic, rival}, the systems this map turns on
// }
import {glyphs} from '../sign-type.js'
import {crossSection} from '../cross-section.js'

export const ROUTE_PAD=1600

const fail=(map,text)=>{throw new Error(`Map "${map?.id}": ${text}`)}
const number=x=>typeof x==='number'&&Number.isFinite(x)

export function checkMap(map){
  if(!map||typeof map!=='object')fail(map,'not an object')
  if(typeof map.id!=='string'||!/^[a-z0-9-]+$/.test(map.id))fail(map,'id must be lower-case letters, digits and dashes')
  for(const key of ['name','finish'])if(typeof map[key]!=='string'||!map[key])fail(map,`${key} must be a name`)
  if(!number(map.stage)||map.stage<200)fail(map,'stage must be at least 200 m')
  if(!number(map.length)||map.length<500||map.length>40000)fail(map,'length must be 500-40000 m')
  if(map.length%map.stage)fail(map,'length must be a whole number of stages')
  if(!Array.isArray(map.stages)||map.stages.length!==map.length/map.stage)fail(map,'stages must list one entry per stage')
  // The sign atlas (src/sign-layout.js) has six direction plates and twelve
  // distance inserts, two of them fixed: the main route uses them all.
  if(map.stages.length>6)fail(map,'at most 6 stages: the sign atlas has six direction plates')
  if((map.features?.tunnels?.length??0)>10)fail(map,'at most 10 tunnels: the sign atlas has ten tunnel inserts')
  map.stages.forEach((s,i)=>{
    if(typeof s?.name!=='string'||typeof s.label!=='string')fail(map,`stage ${i} needs a name and a label`)
    if(s.start!==i*map.stage)fail(map,`stage ${i} must start at ${i*map.stage}`)
  })
  // Direction signs show every stage name after the first, and the finish,
  // in capitals (src/sign-layout.js), in the plates' own lettering.
  for(const name of [...map.stages.slice(1).map(s=>s.name),map.finish]){
    const missing=[...new Set(Array.from(name.toUpperCase()).filter(c=>!glyphs.has(c)))]
    if(missing.length)fail(map,`the signs can't draw "${missing.join('')}" in ${name}`)
  }
  for(const [kind,list] of Object.entries(map.features??{})){
    if(!['tunnels','bridges','towns','creeks','forests'].includes(kind))fail(map,`unknown feature list ${kind}`)
    let end=-Infinity
    for(const range of list){
      if(!Array.isArray(range)||!number(range[0])||!number(range[1])||range[0]>=range[1])fail(map,`${kind} holds a bad range`)
      if(range[0]<=end)fail(map,`${kind} must be sorted, with no overlaps`)
      if(range[0]<-ROUTE_PAD||range[1]>map.length+ROUTE_PAD)fail(map,`${kind} must stay on the road`)
      end=range[1]
    }
  }
  if(typeof map.profile!=='function')fail(map,'profile() is missing')
  if(typeof map.terrain!=='function')fail(map,'terrain(d, l, road) is missing')
  if(map.road!=null){
    try{crossSection(map.road)}catch(e){fail(map,e.message)}
  }
  for(const flag of Object.keys(map.flags??{}))if(!['traffic','rival'].includes(flag))fail(map,`unknown flag ${flag}`)
  return map
}

// Spline nodes must be sorted and cover the whole table, padding included.
export function checkProfile(map,profile,pad=ROUTE_PAD){
  for(const kind of ['heading','elevation']){
    const nodes=profile?.[kind]
    if(!Array.isArray(nodes)||nodes.length<2)fail(map,`profile ${kind} needs nodes`)
    for(let i=0;i<nodes.length;i++){
      const [d,v]=nodes[i]
      if(!number(d)||!number(v))fail(map,`profile ${kind} node ${i} is not two numbers`)
      if(i&&d<=nodes[i-1][0])fail(map,`profile ${kind} must be sorted by distance`)
    }
    if(nodes[0][0]>-pad||nodes.at(-1)[0]<map.length+pad+10)fail(map,`profile ${kind} must reach from ${-pad} to ${map.length+pad+10}`)
  }
  if(profile.altitude!=null&&typeof profile.altitude!=='function')fail(map,'profile altitude must be a function')
  return profile
}
