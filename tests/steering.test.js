// The Off assist and speed-sensitive steering (src/chassis.js). The two
// test cars are made-up copies of a Verona car in slots 3 and 4, which only
// local cars may take; Node runs each test file in its own process.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cars,setup,applyCar} from '../src/cars/index.js'
import {validateCar} from '../src/cars/schema.js'

const copy=(slot,speedSensitive)=>{
  const car=structuredClone(cars[1])
  Object.assign(car,{id:'steer-test-'+slot,source:'local',slot,displayName:'Steer '+slot})
  car.steering={...car.steering,speedSensitive}
  return car
}
applyCar(copy(3,false))
applyCar(copy(4,true))

const {Drive,TICK}=await import('../src/drive.js')
const {benchRoad}=await import('../src/route.js')
const {STEER_CALM_FROM}=await import('../src/chassis.js')
const LANE=1.38

function start(slot,assist,curvature=0){
  benchRoad(curvature)
  const s=new Drive(()=>{})
  s.trafficEnabled=false;s.assist=assist;s.wetness=0
  s.select(slot);s.reset(0,'drive')
  return s
}
// Up to speed on a straight road, holding the lane.
function upTo(s,kmh){
  for(let t=0;s.vel*3.6<kmh&&t<60;t+=TICK)
    s.tick({throttle:1,turn:Math.max(-1,Math.min(1,-.35*(s.l-LANE)-2.2*s.yaw))})
}
// A 0.1 s tap of full steering, then hands off for 1.1 s: sideways travel.
function tap(slot,kmh){
  const s=start(slot,'sport')
  upTo(s,kmh)
  const l0=s.l
  for(let t=0;t<1.2;t+=TICK)s.tick({throttle:.55,turn:t<.1?1:0})
  return s.l-l0
}

test('With the assist off, a car with no input leaves the bend; Tour and cruise follow it',()=>{
  const drift=(assist,cruise=false)=>{
    const s=start(1,assist,1/150)
    if(cruise)s.toggleCruise()
    let worst=0
    for(let t=0;t<8;t+=TICK){
      s.tick(cruise?{}:{throttle:s.vel*3.6<60?.6:0,turn:0})
      worst=Math.max(worst,Math.abs(s.l-LANE))
    }
    return worst
  }
  assert.ok(drift('off')>2,'Off should not follow the bend')
  assert.ok(drift('tour')<1.2,'Tour should follow the bend')
  assert.ok(drift('off',true)<1.5,'cruise should still steer with the assist off')
})

test('Speed-sensitive steering softens a tap at speed and leaves low speed alone',()=>{
  assert.equal(setup[3].speedSteer,undefined)
  assert.equal(setup[4].speedSteer,true)
  for(const slot of [0,1,2])assert.equal(setup[slot].speedSteer,undefined)
  const fast=[tap(3,250),tap(4,250)]
  assert.ok(Math.abs(fast[1])<.75*Math.abs(fast[0]),`${fast[1]} m is not well below ${fast[0]} m`)
  // Below STEER_CALM_FROM nothing changes: the same car, the same path.
  // Start well below it, as the car speeds up during the tap.
  const kmh=STEER_CALM_FROM*3.6*.35
  assert.equal(tap(4,kmh),tap(3,kmh))
})

test('steering.speedSensitive must be true or false when present',()=>{
  const car=copy(5,true)
  assert.deepEqual(validateCar(car),[])
  car.steering.speedSensitive='yes'
  assert.ok(validateCar(car).includes('steering.speedSensitive must be true or false'))
})
