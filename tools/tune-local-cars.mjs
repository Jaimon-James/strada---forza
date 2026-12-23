// Fits the launch of each car from your index to the game's own 0-60 mph
// time, for local development only.
//
//   node tools/tune-local-cars.mjs             every car without a published time
//   node tools/tune-local-cars.mjs <id> ...    only these cars (MediaName)
//   options: --no-convert   leave the specs as they are afterwards
//
// The three cars in CARS (tools/forza-to-strada.mjs) are tuned there against
// published road tests. The others have only the database's figures, which
// the converter copies into reference.database of each spec. This varies
// engine.launchResponse (how fast drive builds when pulling away) on the
// car bench until the 0-60 mph time matches, writes the values to forza/tuning.json and runs
// the converter again, which puts them into the specs (withTuning).
//
// Both folders are private: forza/ and local-assets/ are ignored by git and
// kept out of every build (tools/check-local-assets.mjs). Nothing this tool
// measures belongs in the repository.
import {existsSync,readFileSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {applyCar} from '../src/cars/index.js'
import {straight} from './car-bench.mjs'

const root=join(dirname(fileURLToPath(import.meta.url)),'..')
const MPH60=60*1.609344
const {abs}=Math

// Finds the response time at which measure(responseTime) in seconds meets
// target, by bisection. A longer response time gives a slower launch. When
// even the ends of the range miss, it returns the closer end with
// reached false. Results keep three decimals, as the specs do.
export function fitResponseTime(measure,target,{lo=.05,hi=4,tolerance=.01,steps=30}={}){
  const at=x=>{const responseTime=+x.toFixed(3);return {responseTime,measured:measure(responseTime)}}
  const ok=r=>r.measured!=null&&abs(r.measured/target-1)<=tolerance
  const low=at(lo)
  if(low.measured>=target)return {...low,reached:ok(low)}
  const high=at(hi)
  if(high.measured==null||high.measured<=target)return {...high,reached:ok(high)}
  let a=lo,b=hi,best=low
  for(let i=0;i<steps&&b-a>.0015;i++){
    const mid=at((a+b)/2)
    if(abs(mid.measured-target)<abs(best.measured-target))best=mid
    if(abs(mid.measured/target-1)<=tolerance/5)break
    if(mid.measured<target)a=(a+b)/2;else b=(a+b)/2
  }
  return {...best,reached:ok(best)}
}

// Cars the tool tunes: those without a published 0-100 km/h time that have
// the database's 0-60 mph time.
export const needsTuning=spec=>!spec.reference?.zeroTo100&&spec.reference?.database?.zeroTo60mph>0

function main(){
  const folder=join(root,'local-assets','cars'),indexPath=join(folder,'index.json')
  if(!existsSync(indexPath))throw new Error(`${indexPath} not found: run node tools/forza-to-strada.mjs first`)
  const specs=JSON.parse(readFileSync(indexPath,'utf8')).cars
    .map(entry=>JSON.parse(readFileSync(join(folder,entry.id,'spec.json'),'utf8')))
    .sort((a,b)=>a.slot-b.slot)
  // Fill the slots in order first: a car past slot 2 adds a slot.
  for(const spec of specs)applyCar(spec)
  const only=process.argv.slice(2).filter(arg=>!arg.startsWith('--'))
  const chosen=specs.filter(spec=>needsTuning(spec)&&(!only.length||only.includes(spec.id)))
  if(!chosen.length){console.log('No car to tune.');return}

  const tuningPath=join(root,'forza','tuning.json')
  const file=existsSync(tuningPath)?JSON.parse(readFileSync(tuningPath,'utf8')):{}
  const tuned=file.cars??{}
  for(const spec of chosen){
    const target=spec.reference.database.zeroTo60mph
    const measure=launchResponse=>{
      applyCar({...spec,engine:{...spec.engine,launchResponse}})
      return straight(spec.slot,{stopAt:MPH60+1,limit:30}).to60mph
    }
    const now=spec.engine.launchResponse??spec.engine.responseTime,before=measure(now)
    const fit=fitResponseTime(measure,target)
    applyCar(spec)
    tuned[spec.id]={launchResponse:fit.responseTime,zeroTo60mph:{target,bench:+fit.measured.toFixed(3)}}
    console.log(`slot ${String(spec.slot).padStart(2)} ${spec.id.padEnd(22)} 0-60 mph ${before.toFixed(2)} s -> ${fit.measured.toFixed(2)} s `+
      `(target ${target.toFixed(2)} s), launchResponse ${now} -> ${fit.responseTime}`+
      (fit.reached?'':'  NOT REACHED within the range'))
  }
  writeFileSync(tuningPath,JSON.stringify({...file,cars:tuned},null,1)+'\n')
  console.log(`\nWrote ${Object.keys(tuned).length} cars to ${tuningPath}`)
  if(process.argv.includes('--no-convert'))return
  console.log('Running the converter so the specs use it.\n')
  const run=spawnSync(process.execPath,[join(root,'tools','forza-to-strada.mjs')],{stdio:'inherit'})
  if(run.status!==0)process.exit(run.status??1)
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===join(process.argv[1]))main()
