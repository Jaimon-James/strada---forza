// Records how the three Verona cars behave today, so that moving their
// values into car definitions can be proven not to change anything.
//
//   node tools/record-verona-golden.mjs          write tests/fixtures/verona-golden.json
//   node tools/record-verona-golden.mjs --check  compare without writing
//
// Run it only from code whose behaviour is known to be right: the fixture
// it writes becomes the reference that tests/verona-equivalence.test.js
// holds every later change to.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Drive,TICK} from '../src/drive.js'
import {setup,upshift} from '../src/chassis.js'
import {skimStart,patchOf} from '../src/ride.js'
import {lineup} from '../src/motor.js'
import {brakeSets} from '../src/thermals.js'
import {raceNumbers} from '../src/livery.js'
import {powerBank} from '../src/sonic-power.js'
import {engineBank} from '../src/engine.js'

const root=join(dirname(fileURLToPath(import.meta.url)),'..')
export const FIXTURE=join(root,'tests','fixtures','verona-golden.json')

// Each scenario is a list of [until seconds, input] phases.
export const SCENARIOS=[
  {name:'launch, sport, dry',assist:'sport',wetness:0,seconds:12,phases:[[12,{throttle:1}]]},
  {name:'launch then brake, sport, wet',assist:'sport',wetness:1,seconds:9,
    phases:[[5,{throttle:1}],[9,{brake:1}]]},
  {name:'slalom, tour, dry',assist:'tour',wetness:0,seconds:10,
    phases:[[10,t=>({throttle:.75,turn:.8*Math.sin(2.2*t)})]]},
  {name:'slalom, sport, wet',assist:'sport',wetness:1,seconds:10,
    phases:[[10,t=>({throttle:.7,turn:.65*Math.sin(1.7*t)})]]},
  {name:'handbrake turn, sport, dry',assist:'sport',wetness:0,seconds:8,
    phases:[[4,{throttle:.6}],[5.5,{turn:1,hand:1,throttle:.3}],[8,{throttle:.5,turn:-.5}]]},
]
export const FIELDS=['d','l','vel','sideVel','yaw','rot','steer','rpm','gear','driveLoad','pitch','roll','heave']
const SAMPLE=60 // ticks between samples: 0.5 s

function inputAt(phases,t){
  for(const [until,input] of phases)if(t<until)return typeof input==='function'?input(t):input
  return {}
}

export function runScenario(car,scenario){
  const s=new Drive(()=>{})
  s.trafficEnabled=false
  s.assist=scenario.assist
  s.wetness=scenario.wetness
  s.select(car)
  s.reset(0,'drive')
  const samples=[]
  const ticks=Math.round(scenario.seconds/TICK)
  for(let i=0;i<ticks;i++){
    s.tick(inputAt(scenario.phases,i*TICK))
    if((i+1)%SAMPLE===0)samples.push(FIELDS.map(k=>s[k]))
  }
  return samples
}

// A stable digest of any mix of objects, arrays, typed arrays and numbers.
function feed(hash,value){
  if(ArrayBuffer.isView(value)){
    hash.update(value.constructor.name+':'+value.length+':')
    hash.update(Buffer.from(value.buffer,value.byteOffset,value.byteLength))
  }else if(Array.isArray(value)){
    hash.update('['+value.length+':')
    for(const item of value)feed(hash,item)
  }else if(value&&typeof value==='object'){
    const keys=Object.keys(value).sort()
    hash.update('{'+keys.join(',')+':')
    for(const key of keys)feed(hash,value[key])
  }else if(typeof value==='function')hash.update('fn')
  else hash.update(typeof value+':'+String(value)+';')
}
export function digest(value){
  const hash=createHash('sha256')
  feed(hash,value)
  return hash.digest('hex')
}

export function snapshot(){
  return {
    tables:{lineup,setup,upshift,skimStart,patches:lineup.map((_,id)=>patchOf(id)),brakeSets,raceNumbers},
    audio:{powerBank:digest(powerBank(48000)),engineBank:digest(engineBank(48000))},
    traces:[0,1,2].map(car=>SCENARIOS.map(scenario=>({car,scenario:scenario.name,samples:runScenario(car,scenario)}))),
  }
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  const data=snapshot()
  const text=JSON.stringify(data)+'\n'
  if(process.argv.includes('--check')){
    const same=readFileSync(FIXTURE,'utf8')===text
    console.log(same?'Matches the recorded fixture.':'Differs from the recorded fixture.')
    process.exitCode=same?0:1
  }else{
    mkdirSync(dirname(FIXTURE),{recursive:true})
    writeFileSync(FIXTURE,text)
    console.log('Wrote',FIXTURE,(text.length/1024).toFixed(1),'kB')
  }
}
