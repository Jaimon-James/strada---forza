import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {cars,lineup,setup} from '../src/cars/index.js'
import {validateCar} from '../src/cars/schema.js'
import {derive,gearSpeed,overallRatios,bodyFrequencyScale,springRatesFor,aeroFor,liftAreaFor,round,upshiftFactors,
  FULL_THROTTLE_SHIFT,SHIFT_FLOOR} from '../src/cars/derive.js'

const clone=x=>structuredClone(x)

test('The three Verona definitions are valid and fill their own slots',()=>{
  assert.equal(cars.length,3)
  for(const [slot,car] of cars.entries()){
    assert.deepEqual(validateCar(car),[],car.id)
    assert.equal(car.slot,slot)
    assert.equal(car.source,'strada')
  }
  assert.deepEqual(lineup.map(c=>c.name),['Corsa 6S','Falco R','Strale 82'])
})

test('Each definition matches the header of its body packet',()=>{
  for(const car of cars){
    const bytes=readFileSync(new URL(`../public/models/${car.model.packet}.car`,import.meta.url))
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    assert.equal(String.fromCharCode(...bytes.subarray(0,4)),'STR1')
    const [hub,radius,frontRadius,rear,front,tail]=[0,1,2,3,4,5].map(i=>view.getFloat32(4+4*i,true))
    assert.equal(hub,Math.fround(car.model.hubOffset),car.id+' hub offset')
    assert.equal(radius,Math.fround(car.tyres.rear.radius),car.id+' rear radius')
    assert.equal(frontRadius,Math.fround(car.tyres.front.radius),car.id+' front radius')
    assert.equal(rear,Math.fround(car.model.rearAxle),car.id+' rear axle')
    assert.equal(front,Math.fround(car.model.frontAxle),car.id+' front axle')
    assert.equal(tail,Math.fround(car.dimensions.tail),car.id+' tail')
  }
})

test('The SI conversions invert exactly after rounding',()=>{
  const speeds=[72,113,159,204,248,283,318]
  const ratios=overallRatios(7850,.352,speeds)
  assert.deepEqual(ratios.map(g=>round(gearSpeed(7850,.352,g,1))),speeds)
  // A gearbox with a final drive gives the same speeds as its overall ratios.
  assert.equal(round(gearSpeed(7850,.352,ratios[0]/3.5,3.5)),72)
  for(const scale of [.873,1,1.115])assert.equal(round(bodyFrequencyScale(springRatesFor(scale,1430,.438),1430)),scale)
  assert.equal(round(aeroFor(liftAreaFor(.000196,1430),1430)),.000196)
  // About 2.5 Hz in heave for scale 1.
  const rates=springRatesFor(1,1000,.5)
  assert.ok(Math.abs(Math.sqrt(2*(rates.front+rates.rear)/1000)/(2*Math.PI)-2.506)<.001)
})

test('The validator explains what is wrong',()=>{
  const car=clone(cars[0])
  car.slot=3
  car.mass.frontShare=1.4
  car.drivetrain.gearRatios=[3,3.5]
  car.audio.teeth=[1,2,3]
  car.audio.gain=[1]
  car.model.rearAxle=2
  delete car.brakes
  assert.deepEqual(validateCar(car),['brakes section is missing'])
  car.brakes=clone(cars[0].brakes)
  const problems=validateCar(car)
  for(const expected of ['only local cars add slots after 2','mass.frontShare must be a fraction',
    'drivetrain.gearRatios must fall from first to top gear','audio.teeth must have one value per forward gear',
    'audio.gain must have one value per cylinder','model axles must lie one wheelbase apart (within 5 cm)'])
    assert.ok(problems.includes(expected),'missing: '+expected+' in '+problems.join('; '))
  assert.deepEqual(validateCar(null),['the definition is not an object'])
})

test('A torque-curve car changes up where the next gear pulls harder, never later than before',()=>{
  // Made-up curves. Flat torque: the next gear only wins inside the limiter's cut.
  const ratios=[3,2,1.5]
  const flat=upshiftFactors([[1000,400],[8000,400]],8000,ratios)
  assert.equal(flat.length,2)
  // Torque that falls away high up: the change comes sooner.
  const falling=upshiftFactors([[1000,400],[6000,400],[8000,200]],8000,ratios)
  for(const [i,k] of falling.entries()){
    assert.ok(k<=1&&k>=SHIFT_FLOOR/FULL_THROTTLE_SHIFT-1e-9,String(k))
    assert.ok(k<flat[i],`gear ${i+1}: ${k} is not below ${flat[i]}`)
  }
  // The Verona cars have no curve and keep Strada's own shift points.
  for(const slot of [0,1,2])assert.equal(setup[slot].upshiftAt,undefined)
})

test('A car with a real gearbox and torque curve derives Strada values',()=>{
  // Made-up figures in the shape of a database car, not game data.
  const car=clone(cars[2])
  Object.assign(car,{id:'example-v8',source:'local',displayName:'Example V8',make:'Example',year:1990,description:'Twin-turbo V8'})
  car.engine={type:'curve',power:300000,redline:7500,torqueScale:1,responseTime:.2,
    torqueCurve:[[1000,300],[4000,500],[7000,410],[7500,380]],cylinders:8,layout:'V',aspiration:'twin-turbo',position:'mid'}
  car.drivetrain={gearRatios:[3.5,2.3,1.6,1.25,1],finalDrive:3,frontTorqueShare:0,upshiftTime:.16}
  car.tyres.rear.radius=.34
  car.performance.topSpeed=300/3.6
  car.audio={...car.audio,spacing:Array(8).fill(1),gain:Array(8).fill(1),mountArm:Array(8).fill(0),runner:Array(8).fill(0)}
  assert.deepEqual(validateCar(car),[])
  const d=derive(car)
  assert.equal(d.lineup.power,round(300000/745.7))
  assert.equal(d.lineup.speed,300)
  assert.equal(d.setup.gears.length,5)
  // Top gear: 7500 rpm through 1 × 3 on a 0.34 m tyre is 320.4 km/h.
  assert.ok(Math.abs(d.setup.gears[4]-320.44)<.01,String(d.setup.gears[4]))
  assert.equal(d.sound.rpm,7500)
  car.engine.torqueCurve=[[2000,400],[1000,300]]
  assert.ok(validateCar(car).includes('engine.torqueCurve rpm must increase'))
})

test('The roster exports are derived, not copied',()=>{
  for(const [i,car] of cars.entries())assert.deepEqual(setup[i],derive(car).setup)
})
