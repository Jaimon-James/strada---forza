// A private lineup with more than three cars (src/cars/local.js adds them in
// the dev game and the private build). Node runs each test file in its own
// process, so these extra cars stay in this file.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Group} from 'three'
import {cars,lineup,setup,engineSounds,soundCharacters,applyCar} from '../src/cars/index.js'
import {validateCar} from '../src/cars/schema.js'

// Three local cars after the Verona three, each borrowing another car's
// parts. The last one asks for slot 9 and must take slot 5 instead.
const extra=[[1,3],[2,4],[0,9]].map(([from,slot])=>{
  const car=structuredClone(cars[from])
  Object.assign(car,{id:'local-test-'+slot,source:'local',slot,displayName:'Test '+slot})
  car.mass.kg+=100*slot
  return car
})
const warned=[],warn=console.warn
console.warn=line=>warned.push(String(line))
const slots=extra.map(applyCar)
console.warn=warn

// These modules size their tables by the lineup when they load.
const {firstTraffic,isTraffic,variantAt,fetchFleet}=await import('../src/fleet.js')
const {vehicleData}=await import('../src/motor.js')
const {powerBank,PowerUnit}=await import('../src/sonic-power.js')
const {trafficBank}=await import('../src/sonic-traffic.js')
const {engineBank,MotorSynth}=await import('../src/engine.js')
const {drawGrid}=await import('../src/race.js')
const {Drive}=await import('../src/drive.js')
const {GhostLine,Recorder}=await import('../src/trial.js')
const {MotionField}=await import('../src/crash-bodies.js')
const {LENGTH}=await import('../src/route.js')

test('Local cars add slots after the Verona three, in order and without gaps',()=>{
  assert.deepEqual(slots,[3,4,5])
  assert.equal(warned.length,1)
  assert.match(warned[0],/slot 9.*slot 5/)
  assert.equal(lineup.length,6)
  assert.deepEqual(lineup.slice(3).map(c=>c.name),['Test 3','Test 4','Test 9'])
  for(const table of [cars,setup,engineSounds,soundCharacters])assert.equal(table.length,6)
  assert.equal(cars[5].slot,5)
  assert.equal(lineup[4].weight,cars[2].mass.kg+400)
})

test('Only local cars go past slot 2, and slots stop at 63',()=>{
  const verona={...structuredClone(cars[0]),slot:3}
  assert(validateCar(verona).includes('only local cars add slots after 2'))
  const far={...structuredClone(extra[0]),slot:64}
  assert(validateCar(far).includes('slot must be a whole number from 0 to 63'))
  assert.deepEqual(validateCar({...structuredClone(extra[0]),slot:7}),[])
  const odd=structuredClone(extra[0]);odd.model.shell=4
  assert(validateCar(odd).some(p=>p.startsWith('model.shell')))
})

test('Traffic bodies follow the garage cars',async()=>{
  assert.equal(firstTraffic,6)
  assert(!isTraffic(5)&&isTraffic(6)&&isTraffic(8))
  const seen=new Set()
  for(let d=0;d<4000;d+=7)for(const dir of [-1,1])for(const id of [0,1,2])seen.add(variantAt(id,d,dir)-id)
  assert.deepEqual([...seen].sort(),[0,6])
  assert.deepEqual(await fetchFleet(i=>i),[0,1,2,3,4,5,6,7,8])
})

test('Each body says its slot, Verona family, table row and interior',async()=>{
  const original=globalThis.fetch
  globalThis.fetch=async path=>new Response(await readFile(new URL('../public/'+path,import.meta.url)))
  try{
    const added=await vehicleData(4,true)
    assert.deepEqual([added.variant,added.slot,added.id,added.kind,added.cockpit,added.label],[4,4,2,2,2,'Test 4'])
    const full=await vehicleData(3)
    assert.deepEqual([full.variant,full.slot,full.id,full.kind,full.cockpit,full.lite],[3,3,1,1,1,false])
    const van=await vehicleData(8,true)
    assert.deepEqual([van.variant,van.slot,van.id,van.kind,van.label],[8,2,2,5,'Viaggio Borgo Furgone'])
    const verona=await vehicleData(1,true)
    assert.deepEqual([verona.variant,verona.slot,verona.id,verona.kind],[1,1,1,1])
  }finally{globalThis.fetch=original}
})

test('Racer and traffic sounds have one entry per body id',()=>{
  const bank=trafficBank(48000,powerBank(48000))
  assert.equal(bank.length,firstTraffic+3)
  for(const model of bank)assert(model.port.length&&model.spacing.length)
})

// Runs the engine synth for one car at 4000 rpm and part throttle.
function render(synth,slot,packet=synth.target.slice()){
  packet[29]=slot;packet[0]=4000;packet[1]=.8
  synth.set(1);synth.set(packet)
  const L=new Float32Array(128),R=new Float32Array(128)
  let bad=0,peak=0
  for(let block=0;block<120;block++){
    synth.process(L,R)
    for(const v of [...L,...R]){if(!Number.isFinite(v))bad++;else peak=Math.max(peak,Math.abs(v))}
  }
  return {bad,peak}
}

test('Every car in a larger garage makes sound with its own character\'s cabin',()=>{
  const bank=engineBank(48000)
  assert.equal(bank.cars.length,lineup.length)
  for(const slot of lineup.keys()){
    const synth=new MotorSynth(48000,bank),{bad,peak}=render(synth,slot)
    assert.equal(bad,0,'slot '+slot)
    assert.ok(peak>.01,'slot '+slot+' is silent')
    assert.equal(synth.kind,soundCharacters[slot],'slot '+slot)
    assert.equal(synth.power.kind,soundCharacters[slot],'slot '+slot)
    assert.ok(!synth.faults,'slot '+slot+' needed a recovery')
  }
})

test('A non-finite sample is dropped and the engine fades back in',()=>{
  // An engine voice that goes bad once, as the added cars' cabin did.
  class Faulty extends PowerUnit{
    process(L,R,x,dx){super.process(L,R,x,dx);if(!this.failed){this.failed=true;L[5]=NaN}}
  }
  const synth=new MotorSynth(48000,engineBank(48000),Faulty)
  const packet=synth.target.slice()
  packet[0]=4000;packet[1]=.8
  synth.set(1);synth.set(packet)
  const L=new Float32Array(128),R=new Float32Array(128)
  synth.process(L,R)
  assert.equal(synth.faults,1)
  assert.ok([...L,...R].every(v=>v===0))
  const {bad,peak}=render(synth,4)
  assert.equal(bad,0)
  assert.ok(peak>.01)
})

test('Each race draws five different opponents from the whole lineup',()=>{
  let seed=7
  const rng=()=>(seed=(seed*16807)%2147483647)/2147483647
  const seen=new Set()
  for(let i=0;i<20;i++){
    const ids=drawGrid(rng).map(e=>e.carId)
    assert.equal(new Set(ids).size,5)
    for(const id of ids){assert(id>=0&&id<lineup.length);seen.add(id)}
  }
  assert(seen.size===lineup.length,'every car races sooner or later')
})

test('A ghost from an added car loads, and one from an unknown car does not',()=>{
  const s=new Drive();s.reset(0,'trial')
  const recorder=new Recorder(s)
  s.started=true
  for(const [clock,d] of [[1,18],[2,36],[900,LENGTH]]){Object.assign(s,{d,runTime:clock,penalty:0});recorder.tick(s)}
  assert.equal(new GhostLine(recorder.bytes(5)).id,5)
  assert.throws(()=>new GhostLine(recorder.bytes(6)))
})

test('A crash hull takes the slot car\'s length and the family\'s roof',()=>{
  const field=new MotionField()
  const car=new Group()
  car.shell=new Group();car.add(car.shell);car.rims=[]
  for(const [data,roof] of [[{variant:4,slot:4,id:2,kind:2},1.274],[{variant:7,slot:1,id:1,kind:4},1.647],[{id:0},1.313]]){
    car.data=data
    field.sample(car,{d:0,vel:0},null,.016)
    assert.equal(field.items[0].roof,roof)
  }
})
