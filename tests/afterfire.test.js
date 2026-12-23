import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Afterfire,BANG_GAP} from '../src/afterfire.js'
import {ExhaustFlames,fallbackOutlets} from '../src/exhaust-flames.js'
import {engineBank,MotorSynth} from '../src/engine.js'
import {cars,setup,lineup} from '../src/cars/index.js'
import {assertCar} from '../src/cars/schema.js'
import {applyBody} from '../tools/forza-to-strada.mjs'

const profile={redline:8000,turbo:false}
// A drive state the model reads: time, revs, throttle, gear.
function car(over={}){return {time:0,carId:0,rpm:2000,throttle:0,gear:3,wrecked:false,finished:false,...over}}
function hold(a,s,seconds,set={},step=1/60){
  Object.assign(s,set)
  for(let t=0;t<seconds;t+=step){s.time+=step;a.step(s,profile)}
}

test('A lift-off at high revs after a hard run crackles; low revs, open throttle or a cold pipe do not',()=>{
  const a=new Afterfire(),s=car()
  hold(a,s,3,{rpm:7200,throttle:1})
  assert.equal(a.crackle,0,'no crackle with the throttle open')
  hold(a,s,.1,{throttle:0})
  assert(a.crackle>.4,'crackle after the lift: '+a.crackle)
  const fresh=a.crackle
  hold(a,s,3)
  assert(a.crackle<fresh*.5,'the crackle dies away')
  hold(a,s,.2,{rpm:2200})
  assert.equal(a.crackle,0,'no crackle at low revs')
  const cold=new Afterfire(),c=car()
  hold(cold,c,.5,{rpm:7200,throttle:0})
  assert(cold.crackle<.05,'a cold exhaust barely crackles: '+cold.crackle)
  // The game eases the pedal shut over several frames.
  const eased=new Afterfire(),e=car()
  hold(eased,e,3,{rpm:7200,throttle:1})
  for(let k=1;k<=12;k++)hold(eased,e,1/60,{throttle:1-k/12})
  assert(eased.lift>.9&&eased.crackle>.4,'an eased lift-off crackles: '+eased.crackle)
  const turbo=new Afterfire(),u=car()
  hold(turbo,u,3,{rpm:7200,throttle:1})
  Object.assign(u,{throttle:0});u.time+=1/60;turbo.step(u,{...profile,turbo:true})
  a.reset();const n=car();hold(a,n,3,{rpm:7200,throttle:1});n.throttle=0;n.time+=1/60;a.step(n,profile)
  assert(turbo.crackle<a.crackle*.7,'a turbo takes energy out of the gas')
})

test('A loaded upshift bangs, a short shift does not, and downshifts can blip',()=>{
  const a=new Afterfire(7),s=car()
  hold(a,s,2,{rpm:7600,throttle:1})
  const before=a.bangs
  hold(a,s,.05,{gear:4})
  assert.equal(a.bangs,before+1,'the ignition cut lit the pipe')
  assert(a.bang>.6)
  assert.deepEqual(a.take().map(f=>f.kind),['shift'])
  assert.deepEqual(a.take(),[],'flames take each bang once')
  hold(a,s,1,{rpm:3800,throttle:.3})
  const quiet=a.bangs
  hold(a,s,.05,{gear:5})
  assert.equal(a.bangs,quiet,'no bang on a gentle short shift')
  // Over many downshifts at speed some pop and the throttle-off crackle starts.
  let blips=0
  for(let i=0;i<40;i++){
    const d=new Afterfire(100+i),c=car({gear:4})
    hold(d,c,1,{rpm:6000,throttle:.9})
    hold(d,c,.05,{gear:3,throttle:0})
    blips+=d.bangs
    assert(d.lift>.8)
  }
  assert(blips>8&&blips<36,'some downshifts pop: '+blips)
})

test('The limiter bangs now and then, never closer than the bang gap, and nothing happens when switched off',()=>{
  const a=new Afterfire(3),s=car()
  let last=-Infinity,gaps=[]
  const take=()=>{if(a.flames.length){gaps.push(s.time-last);last=s.time;a.take()}}
  Object.assign(s,{rpm:8000,throttle:1})
  for(let t=0;t<4;t+=1/120){s.time+=1/120;a.step(s,profile);take()}
  assert(a.bangs>=10&&a.bangs<=36,'limiter bangs: '+a.bangs)
  assert(gaps.slice(1).every(g=>g>=BANG_GAP-1e-9))
  const off=new Afterfire(),o=car()
  off.enabled=false
  hold(off,o,3,{rpm:8000,throttle:1});hold(off,o,.1,{gear:4});hold(off,o,.5,{throttle:0})
  assert.equal(off.bangs,0);assert.equal(off.crackle,0)
  const wreck=new Afterfire(),w=car()
  hold(wreck,w,3,{rpm:7200,throttle:1});hold(wreck,w,.2,{throttle:0,wrecked:true})
  assert.equal(wreck.crackle,0)
})

test('A new car or a rewind starts the afterfire again, and it writes packet slots 111 to 113',()=>{
  const a=new Afterfire(),s=car()
  hold(a,s,2,{rpm:7600,throttle:1});hold(a,s,.05,{gear:4})
  assert(a.bangs>0)
  s.carId=1;s.time+=.01;a.step(s,profile)
  assert.equal(a.bangs,0)
  hold(a,s,2,{rpm:7600,throttle:1});hold(a,s,.05,{gear:5})
  const p=new Float32Array(114)
  hold(a,s,.05,{throttle:0})
  a.write(p)
  assert.equal(p[112],a.bangs);assert(Math.abs(p[113]-a.bang)<1e-6);assert(Math.abs(p[111]-a.crackle)<1e-6)
  s.time-=5;a.step(s,profile)
  assert.equal(a.bangs,0)
})

// The engine sound: off is exactly as before; crackle and bangs are loud,
// finite and use each sound character.
function render(slot,set,seconds=.6){
  const synth=new MotorSynth(48000,bank),p=synth.target.slice()
  p[29]=slot;p[0]=setup[slot].redline*.82;p[1]=p[2]=0;p[3]=.9
  synth.set(1);synth.set(p)
  const L=new Float32Array(128),R=new Float32Array(128),out=[]
  for(let b=0;b<120;b++)synth.process(L,R)
  set(p);synth.set(p)
  for(let b=0;b<Math.round(seconds*375);b++){synth.process(L,R);out.push(...L,...R)}
  return {out,synth}
}
const bank=engineBank(48000)
const peak=a=>a.reduce((m,v)=>Math.max(m,Math.abs(v)),0)
test('Exhaust pops leave the engine untouched when quiet, and crackle and bang through each sound character',()=>{
  for(const slot of [0,1,2]){
    const quiet=render(slot,()=>{}).out
    // A packet without the three new slots renders the very same samples.
    const synth=new MotorSynth(48000,bank),old=new Float32Array(111)
    old.set(synth.target.subarray(0,111))
    old[29]=slot;old[0]=setup[slot].redline*.82;old[3]=.9
    synth.set(1);synth.set(old)
    const L=new Float32Array(128),R=new Float32Array(128),same=[]
    for(let b=0;b<120;b++)synth.process(L,R)
    synth.set(old)
    for(let b=0;b<225;b++){synth.process(L,R);same.push(...L,...R)}
    assert.deepEqual(same,quiet,'slot '+slot+' sounds as before with no afterfire')
    const crackle=render(slot,p=>{p[111]=1}).out,bang=render(slot,p=>{p[112]=1;p[113]=1},.2).out
    for(const out of [crackle,bang])assert(out.every(Number.isFinite))
    assert(peak(crackle)>peak(quiet)*1.8,'slot '+slot+' crackles: '+peak(crackle)+' over '+peak(quiet))
    assert(peak(bang)>peak(quiet)*2,'slot '+slot+' bangs')
    assert(peak(bang)<1,'a bang stays inside the soft limit')
  }
})
test('A bang count that starts again from zero still bangs',()=>{
  const {synth}=render(0,p=>{p[112]=5;p[113]=1},.1),p=synth.target.slice()
  p[112]=0;synth.set(p)
  const before=synth.power.snap
  p[112]=1;p[113]=1;synth.set(p)
  assert(synth.power.snap>before+1,'the new count fired a bang')
})

// The flames.
function stage(){
  const scene=new T.Scene(),u={sun:{value:new T.Vector3(0,1,0)}}
  const body=new T.Group(),shell=new T.Group()
  body.shell=shell;body.add(shell);scene.add(body)
  return {scene,body,fx:new ExhaustFlames(scene,u)}
}
test('Flames burst from every outlet on a bang, stay at the pipes at speed and go out',()=>{
  const {body,fx}=stage(),a=new Afterfire(),outlets=cars[1].model.exhaust,s={time:0,d:0}
  a.fire(1,'shift')
  fx.update(s,body,a,outlets)
  const clouds=fx.draws.clouds.mesh.geometry.instanceCount
  assert(clouds>=outlets.length*3,'clouds '+clouds)
  assert.equal(fx.draws.halos.mesh.geometry.instanceCount,outlets.length)
  assert(fx.root.visible)
  // The car moves at 70 m/s; each flame keeps to its pipe.
  for(let i=1;i<=3;i++){
    s.time+=1/60;s.d+=70/60
    body.position.z-=70/60;body.updateMatrixWorld(true)
    fx.update(s,body,a,outlets)
  }
  const data=fx.draws.clouds.data,n=fx.draws.clouds.mesh.geometry.instanceCount
  assert(n>0)
  for(let k=0;k<n;k++){
    const at=new T.Vector3().fromArray(data,k*16)
    const near=Math.min(...outlets.map(o=>new T.Vector3(o[0],o[1],o[2]).applyMatrix4(body.shell.matrixWorld).distanceTo(at)))
    assert(near<1,'a flame drifted '+near.toFixed(2)+' m from the pipes')
  }
  // A strong bang is still burning at the pipes after 0.15 s, out by 0.5 s.
  for(let i=4;i<=9;i++){s.time+=1/60;fx.update(s,body,a,outlets)}
  assert(fx.draws.clouds.mesh.geometry.instanceCount>=outlets.length,'still burning at 0.15 s')
  for(let i=10;i<=30;i++){s.time+=1/60;fx.update(s,body,a,outlets)}
  assert.equal(fx.draws.clouds.mesh.geometry.instanceCount,0)
  assert.equal(fx.root.visible,false)
  assert.equal(fx.jets.length,0)
})
test('A crackling pipe shows flames now and then; a route jump clears them; upward pipes burn upwards',()=>{
  const {body,fx}=stage(),a=new Afterfire(),s={time:0,d:0}
  a.crackle=1
  let seen=0
  for(let i=0;i<120;i++){s.time+=1/60;fx.update(s,body,a,cars[0].model.exhaust);seen+=fx.flames.length?1:0}
  assert(seen>20,'frames with a flame: '+seen)
  a.fire(1,'shift');fx.update(s,body,a,cars[0].model.exhaust)
  s.d+=500;s.time+=1/60;fx.update(s,body,a,cars[0].model.exhaust)
  assert(fx.flames.length<=4,'the jump cleared the old flames')
  const top=[[0,.9,1,.03,1]],up=new ExhaustFlames(new T.Scene(),{});up.spawn(top[0],1,1)
  assert(up.flames[0].v.y>up.flames[0].v.z,'an upward pipe burns upwards')
  for(const o of fallbackOutlets(2.3))assert(o[2]>2&&o[2]<2.3)
})

test('Every Verona car names its exhaust outlets; the schema checks them and the converter keeps a model\'s',()=>{
  for(const car of cars.slice(0,3)){
    assert(car.model.exhaust.length>=2,car.id)
    for(const [x,y,z,r] of car.model.exhaust){
      assert(z>car.dimensions.tail-.25&&z<=car.dimensions.tail+.05,car.id+' outlet at the tail')
      assert(y>.1&&y<.6&&r>.02&&r<.1&&Math.abs(x)<car.dimensions.width/2)
    }
  }
  const base=structuredClone(cars[1])
  assert.throws(()=>assertCar({...base,model:{...base.model,exhaust:[[0,.3,-1,.05]]}}),/exhaust/)
  assert.throws(()=>assertCar({...base,model:{...base.model,exhaust:[[0,.3,2,.05,2]]}}),/exhaust/)
  assert.throws(()=>assertCar({...base,model:{...base.model,exhaust:[]}}),/exhaust/)
  assertCar({...base,model:{...base.model,exhaust:[[0,.9,1,.03,1]]}})
  const local={...structuredClone(cars[1]),source:'local',id:'local-test'}
  const body={hubOffset:.885,frontAxle:-1.317,rearAxle:1.453,nose:2.3,tail:2.36,halfWidth:1.02,exhaust:[[-.4,.3,2.3,.05],[.4,.3,2.3,.05]]}
  assert.deepEqual(applyBody(local,body,'model').model.exhaust,body.exhaust)
  assert.equal(applyBody(local,{...body,exhaust:undefined},'model').model.exhaust,undefined)
  assert.equal(lineup.length,cars.length)
})
