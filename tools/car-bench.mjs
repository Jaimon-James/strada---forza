// Measures each car on flat test roads and prints the results beside
// reference figures, so that converted cars can be tuned against them.
//
//   node tools/car-bench.mjs            the cars as the game loads them
//   node tools/car-bench.mjs --local    also the private specs in local-assets/cars
//   node tools/car-bench.mjs --json     machine-readable output
//
// Runs, all dry, with the default 'tour' assist and the automatic gearbox:
//   straight  full throttle from rest: 0-60 mph, 0-100 km/h, 0-200 km/h, top speed
//   braking   full brake from 100 km/h to rest: distance
//   circle    a 100 m radius circle at slowly rising speed: the highest
//             lateral acceleration held in lane, and the understeer angle
//             (road-wheel angle minus wheelbase over radius) at 0.3 g and 0.6 g
//
// The roads come from benchRoad() in src/route.js, so nothing here depends
// on the game's route. Reference figures come from each definition's
// `reference` block (real-world figures, with sources).
import {existsSync,readFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Drive,TICK} from '../src/drive.js'
import {benchRoad} from '../src/route.js'
import {cars,applyCar,setup} from '../src/cars/index.js'
import {GRAVITY} from '../src/cars/derive.js'

const root=join(dirname(fileURLToPath(import.meta.url)),'..')
const LANE=1.38 // lateral offset a reset car starts at, metres
const {abs,max,min,hypot}=Math

function start(slot,curvature,assist='tour'){
  benchRoad(curvature)
  const s=new Drive(()=>{})
  s.trafficEnabled=false
  s.assist=assist
  s.wetness=0
  s.select(slot)
  s.reset(0,'drive')
  return s
}

// Holds the starting lane: proportional on lateral offset and heading,
// plus an integral term that supplies the steady steering a circle needs.
// Positive turn moves the car towards positive l.
function laneKeeper(){
  let sum=0
  return (s,dt)=>{
    const error=s.l-LANE
    sum=max(-40,min(40,sum+error*dt))
    return max(-1,min(1,-.35*error-2.2*s.yaw-.18*sum))
  }
}

// stopAt (km/h) ends the run once the car reaches it.
export function straight(slot,{assist='tour',limit=150,stopAt=Infinity}={}){
  const s=start(slot,0,assist),keep=laneKeeper()
  let t=0,to60mph=null,to100=null,to200=null,top=0,since=0
  while(t<limit&&s.d<23000){
    s.tick({throttle:1,turn:keep(s,TICK)})
    t+=TICK
    const kmh=s.vel*3.6
    if(to60mph==null&&kmh>=60*1.609344)to60mph=t
    if(to100==null&&kmh>=100)to100=t
    if(to200==null&&kmh>=200)to200=t
    if(kmh>top+.05){top=kmh;since=t}
    if(kmh>=stopAt)break
    if(t-since>8)break
  }
  return {to60mph,to100,to200,top}
}

export function braking(slot,{assist='tour',from=100}={}){
  const s=start(slot,0,assist),keep=laneKeeper()
  let t=0
  while(s.vel*3.6<from&&t<60){s.tick({throttle:1,turn:keep(s,TICK)});t+=TICK}
  const v0=s.vel,d0=s.d
  while(s.vel>.05&&t<90){s.tick({brake:1,turn:keep(s,TICK)});t+=TICK}
  // Scale for the overshoot past the start speed in the last tick.
  return {distance:(s.d-d0)*(from/3.6/v0)**2}
}

// Drives the circle at a target speed that rises by `ramp` m/s each second.
// Returns samples of [lateral g, understeer angle in radians, lane error].
export function circle(slot,{assist='tour',radius=100,ramp=.15,from=12,to=60}={}){
  const s=start(slot,1/radius,assist),keep=laneKeeper()
  const wb=setup[slot].wb
  const samples=[]
  let t=0,target=from,behind=0
  // Settle at the first speed before ramping.
  while(s.vel<from&&t<20){s.tick({throttle:.5,turn:keep(s,TICK)});t+=TICK}
  for(let settle=0;settle<4;settle+=TICK){
    s.tick({throttle:max(0,min(1,.25+.4*(from-s.vel))),turn:keep(s,TICK)});t+=TICK
  }
  while(target<to){
    target+=ramp*TICK
    const gap=target-s.vel
    const throttle=max(0,min(1,.3+.6*gap)),brake=gap<-1?min(1,-.3*gap):0
    s.tick({throttle,brake,turn:keep(s,TICK)})
    t+=TICK
    const r=radius-s.l
    const g=s.vel*s.vel/r/GRAVITY
    samples.push([g,s.steer-wb/r,s.l-LANE,abs(s.yaw)])
    behind=gap>1.5?behind+TICK:0
    if(abs(s.l-LANE)>2.5||behind>2)break
  }
  return samples
}

// The highest lateral g held for one second with the car within a metre of
// its lane, and the understeer angle (degrees) at the given lateral g.
export function circleSummary(samples,at=[.3,.6]){
  const window=Math.round(1/TICK)
  let held=0
  for(let i=window;i<=samples.length;i++){
    const part=samples.slice(i-window,i)
    if(part.every(x=>abs(x[2])<1))held=max(held,min(...part.map(x=>x[0])))
  }
  const understeer=at.map(g=>{
    const near=samples.filter(x=>abs(x[0]-g)<.02&&abs(x[2])<1)
    return near.length?near.reduce((sum,x)=>sum+x[1],0)/near.length*180/Math.PI:null
  })
  return {held,understeer}
}

export function bench(slot){
  return {...straight(slot),...braking(slot),...circleSummary(circle(slot))}
}

function loadLocal(){
  const index=join(root,'local-assets','cars','index.json')
  if(!existsSync(index))return []
  const loaded=[]
  for(const entry of JSON.parse(readFileSync(index,'utf8')).cars??[]){
    loaded.push(JSON.parse(readFileSync(join(root,'local-assets','cars',entry.id,'spec.json'),'utf8')))
  }
  return loaded
}

const pct=(value,reference)=>value==null||!reference?'':` (${value>reference?'+':''}${(100*(value/reference-1)).toFixed(1)}%)`
const fmt=(value,digits=1)=>value==null?'-':value.toFixed(digits)

function report(car,result){
  const ref=car.reference??{}
  // A reference whose source is the game's own figure is marked "game".
  const kind=key=>/^game/.test(ref.sources?.[key]??'')?' game':''
  const top=ref.topSpeed?ref.topSpeed*3.6:null
  const lines=[
    `slot ${car.slot}: ${car.make} ${car.displayName}${car.model?.standIn?' (stand-in body)':''}`,
    `  0-100 km/h   ${fmt(result.to100,2)} s`+(ref.zeroTo100?`   ref${kind('zeroTo100')} ${fmt(ref.zeroTo100,2)} s${pct(result.to100,ref.zeroTo100)}`:''),
    `  0-200 km/h   ${fmt(result.to200,2)} s`+(ref.zeroTo200?`   ref${kind('zeroTo200')} ${fmt(ref.zeroTo200,2)} s${pct(result.to200,ref.zeroTo200)}`:''),
    `  top speed    ${fmt(result.top)} km/h`+(top?`   ref${kind('topSpeed')} ${fmt(top)} km/h${pct(result.top,top)}`:''),
    `  100-0 km/h   ${fmt(result.distance)} m`+(ref.braking100?`   ref${kind('braking100')} ${fmt(ref.braking100)} m${pct(result.distance,ref.braking100)}`:''),
    `  lateral      ${fmt(result.held,3)} g held on R100`+(ref.lateralG?`   ref${kind('lateralG')} ${fmt(ref.lateralG,3)} g${pct(result.held,ref.lateralG)}`:''),
    `  understeer   ${fmt(result.understeer[0],2)} deg at 0.3 g, ${fmt(result.understeer[1],2)} deg at 0.6 g`,
  ]
  // The database's own figures, for comparison only (mph converted).
  const db=ref.database
  if(db)lines.push(`  database     0-60 mph ${fmt(db.zeroTo60mph,2)} s (bench ${fmt(result.to60mph,2)} s${pct(result.to60mph,db.zeroTo60mph)}), 0-100 mph ${fmt(db.zeroTo100mph,2)} s, `+
    `top ${fmt(db.topSpeedMph*1.609344)} km/h, 60-0 mph ${fmt(db.brake60mph)} m, ${fmt(db.lateralG60mph,3)} g at 60 mph`)
  return lines.join('\n')
}

const isMain=process.argv[1]&&fileURLToPath(import.meta.url)===join(process.argv[1])
if(isMain){
  const json=process.argv.includes('--json')
  const runs=[]
  for(const car of [...cars])runs.push({car,result:bench(car.slot)})
  if(process.argv.includes('--local')){
    for(const car of loadLocal()){
      applyCar(car)
      runs.push({car,result:bench(car.slot)})
    }
  }
  if(json)console.log(JSON.stringify(runs.map(({car,result})=>({slot:car.slot,id:car.id,result,reference:car.reference??{}})),null,1))
  else console.log(runs.map(({car,result})=>report(car,result)).join('\n\n'))
}
