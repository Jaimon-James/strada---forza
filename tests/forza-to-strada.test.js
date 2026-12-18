// Tests for tools/forza-to-strada.mjs. Every number here is made up:
// no value from any game database belongs in the repository.
import test from 'node:test'
import assert from 'node:assert/strict'
import {deflateRawSync} from 'node:zlib'
import {CARS,readZipEntry,parseLocators,toCarFrame,tyreRadius,torqueCurveFrom,forwardRatios,
  dampingRatio,describeEngine,globalFactors,convertCar} from '../tools/forza-to-strada.mjs'
import {derive} from '../src/cars/derive.js'
import {validateCar} from '../src/cars/schema.js'
import {cars} from '../src/cars/index.js'

const {PI,abs,max}=Math
const close=(a,b,tolerance=1e-9)=>assert.ok(abs(a-b)<=tolerance*max(1,abs(b)),`${a} is not ${b}`)

// A ZIP archive with one stored and one deflated entry.
function makeZip(entries){
  const locals=[],centrals=[]
  let offset=0
  for(const {name,data,deflate} of entries){
    const body=deflate?deflateRawSync(data):data
    const nameBytes=Buffer.from(name)
    const local=Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(deflate?8:0,8)
    local.writeUInt32LE(body.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(nameBytes.length,26)
    const central=Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(deflate?8:0,10)
    central.writeUInt32LE(body.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(nameBytes.length,28)
    central.writeUInt32LE(offset,42)
    locals.push(local,nameBytes,body)
    centrals.push(central,nameBytes)
    offset+=30+nameBytes.length+body.length
  }
  const directory=Buffer.concat(centrals),end=Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10)
  end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16)
  return Buffer.concat([...locals,directory,end])
}

test('The ZIP reader returns stored and deflated entries',()=>{
  const text=Buffer.from('<CarLocators>'+'x'.repeat(500)+'</CarLocators>')
  const zip=makeZip([{name:'readme.txt',data:Buffer.from('hello')},{name:'Locators.xml',data:text,deflate:true}])
  assert.equal(readZipEntry(zip,'readme.txt').toString(),'hello')
  assert.deepEqual(readZipEntry(zip,'Locators.xml'),text)
  assert.equal(readZipEntry(zip,'missing.xml'),null)
  assert.throws(()=>readZipEntry(Buffer.alloc(40),'x'),/not a ZIP/)
})

test('Locators move into the car frame: Z flips and the ground drops one ride height',()=>{
  const transform=(x,y,z)=>`<SceneTransform value._11="1" value._41="${x}" value._42="${y}" value._43="${z}" value._44="1"/>`
  const xml=`<CarLocators><Locator><Name value="carLocator_wheelLF"/>\n${transform(-.8,.2,1.3)}</Locator>`+
    `<Locator><Name value="carLocator_wheelLR"/> ${transform(-.8,.2,-1.2)}</Locator></CarLocators>`
  const loc=parseLocators(xml)
  assert.deepEqual(loc.carLocator_wheelLF,{x:-.8,y:.2,z:1.3})
  const frame={frontZ:1.3,rearZ:-1.2,rideFront:.1,rideRear:.14}
  assert.deepEqual(toCarFrame(loc.carLocator_wheelLF,frame),{x:-.8,y:.3,z:-1.3})
  assert.deepEqual(toCarFrame(loc.carLocator_wheelLR,frame),{x:-.8,y:.34,z:1.2})
  close(toCarFrame({x:0,y:0,z:.05},frame).y,.12)
})

test('Tyre radius, gear ratios, damping ratio and engine names',()=>{
  close(tyreRadius(245,35,20),.0127*20+.08575)
  assert.deepEqual(forwardRatios({NumGears:4,GearRatio0:3.1,GearRatio1:3,GearRatio2:2,GearRatio3:1.5,GearRatio4:-1,FinalDriveRatio:4}),
    {gearRatios:[3,2,1.5],finalDrive:4})
  // 50 N/mm and 5 N·s/mm on a 250 kg corner: ζ = 5000 / (2 √(50000 × 250)).
  const corner={DefSpringRate:50,DefDampenBumpRate:5,DefDampenReboundRate:5}
  close(dampingRatio(corner,corner,1000,.5),5000/(2*Math.sqrt(50000*250)))
  assert.equal(describeEngine({config:'F',cylinders:6,aspiration:'Twin Turbo'}),'Twin-turbo flat six')
  assert.equal(describeEngine({config:'V',cylinders:8,aspiration:'Natural'}),'Naturally aspirated V8')
})

test('The torque curve stops at the end marker and the redline and keeps the peak power',()=>{
  const curve=torqueCurveFrom({values:[100,200,300,200,100,-1,999],torqueScale:2,boost:1.5,
    maxRPM:5000,entries:6,redline:3500,peakPower:450*2000*PI/30})
  // Values × 3, cut at 3500 rpm with an interpolated end, then halved so
  // that the peak power is the one asked for.
  assert.deepEqual(curve,[[0,150],[1000,300],[2000,450],[3000,300],[3500,225]])
})

// One made-up car, laid out like the database rows readRaw() returns.
function madeUpRaw({mass=1400,lat=1,downforce=[.4,.6],spring=[60,70],damper=[5,6],cylinders=8,aspiration='Natural'}={}){
  const values=[]
  for(let i=0;i<=40;i++)values.push(i<40?200+i*5-(i>30?(i-30)*25:0):-1)
  const curve={TorqueScale:1,NumTorqueValues:41}
  values.forEach((v,i)=>{curve['v'+i]=v})
  const wheel=(x,z)=>({x,y:.18,z})
  return {
    car:{MediaName:'MADE_UpCar_99',Year:1999,SimPeakPower:3000,SimPeakTorque:4.5,SimPeakTorqueAngVel:500,SimPeakAngVel:700,
      FrontTireWidthMM:235,FrontTireAspect:40,FrontWheelDiameterIN:19,RearTireWidthMM:285,RearTireAspect:35,RearWheelDiameterIN:19,
      BodyAeroForwardDownforceFront:downforce[0],BodyAeroForwardDownforceRear:downforce[1],SimLatGees60MPH:lat,SimLatGees120MPH:lat*1.05,
      SimBrakeDistance60MPH:35,SimBrakeDistance100MPH:95,SimTopSpeed:80,FrontStockRideHeight:.12,RearStockRideHeight:.13,
      WeightDistribution:.45,'Time:0-60-sec':4,'Time:0-100-sec':9,'TopSpeed-mph':180},
    body:{Wheelbase:2.5,Length:4.4,Width:1.9,Height:1.2,ModelFrontTrackOuter:1.85,ModelRearTrackOuter:1.9},
    weight:{Mass:mass,CMBackFront:.45,CMHeight:.45},
    engine:{MomentInertia:.2},cam:{RedlineRPM:7800,TorqueCurveMaxRPM:8000,NumRPMEntriesArray:41},curve,boost:null,
    trans:{NumGears:7,GearRatio0:3,GearRatio1:3.2,GearRatio2:2.2,GearRatio3:1.7,GearRatio4:1.35,GearRatio5:1.1,GearRatio6:.9,FinalDriveRatio:3.9,GearShiftTime:.12,MomentInertia:.01},
    diff:{RearToqueSplit:.5},brakes:{FrontBrakeSizeMM:380,RearBrakeSizeMM:350},
    springF:{DefSpringRate:spring[0],DefDampenBumpRate:damper[0],DefDampenReboundRate:damper[0]*1.5},
    springR:{DefSpringRate:spring[1],DefDampenBumpRate:damper[1],DefDampenReboundRate:damper[1]*1.5},
    arbF:{DefSwaybarStiffness:20},arbR:{DefSwaybarStiffness:10},
    driveType:{DriveType:'RWD'},placement:{EnginePlacement:'Mid'},config:{EngineConfig:'V'},
    cylinders:{Number:cylinders},aspiration:{Aspiration:aspiration},
    locators:{carLocator_wheelLF:wheel(-.9,1.3),carLocator_wheelRF:wheel(.9,1.3),carLocator_wheelLR:wheel(-.95,-1.2),
      carLocator_wheelRR:wheel(.95,-1.2),carLocator_headlightL:{x:-.6,y:.25,z:2.1}}
  }
}

test('The global factors keep the Verona means of grip, downforce and body damping',()=>{
  const raws=[madeUpRaw({lat:.9,downforce:[.2,.3]}),madeUpRaw({lat:1.05,downforce:[.5,.9],damper:[7,8]}),
    madeUpRaw({lat:1.1,mass:1200,spring:[45,55],damper:[4,4.5]})]
  const factors=globalFactors(raws)
  const specs=raws.map((raw,i)=>convertCar(raw,CARS[i],factors))
  const mean=f=>(f(0)+f(1)+f(2))/3
  close(mean(i=>specs[i].tyres.grip),mean(i=>cars[i].tyres.grip),1e-9)
  close(mean(i=>derive(specs[i]).setup.aero),mean(i=>derive(cars[i]).setup.aero),1e-9)
  close(mean(i=>specs[i].suspension.bodyDamping),1,1e-9)
})

test('Hand tuning replaces the slot value and is listed as estimated',()=>{
  const factors={INERTIA_K:.757,GRIP_SCALE:1.1,AERO_SCALE:2e-4,DAMPING_SCALE:1.5}
  const hand={...CARS[2],tuning:{responseTime:.9}}
  const car=convertCar(madeUpRaw({aspiration:'Twin Turbo'}),hand,factors)
  assert.equal(car.engine.responseTime,.9)
  assert.ok(car.estimated.includes('engine.responseTime (tuned with the bench)'))
  assert.ok(!car.fromSlot.includes('engine.responseTime'))
  assert.equal(car.audio.turbo,cars[2].audio.turbo)
})

test('A converted car is a valid definition with the slot body, sound character and measured balance',()=>{
  const raw=madeUpRaw()
  const factors={INERTIA_K:.757,GRIP_SCALE:1.1,AERO_SCALE:2e-4,DAMPING_SCALE:1.5}
  const car=convertCar(raw,CARS[1],factors)
  assert.deepEqual(validateCar(car),[])
  const slot=cars[1]
  assert.equal(car.source,'local')
  assert.equal(car.model.standIn,true)
  assert.equal(car.model.packet,slot.model.packet)
  assert.equal(car.dimensions.wheelbase,2.5)
  close(car.dimensions.track.front,1.85-.235)
  close(car.mass.yawInertia,.757*(4.4**2+1.9**2)/12*1400)
  // Peak power of the curve is SimPeakPower × 100 W.
  close(Math.max(...car.engine.torqueCurve.map(([rpm,t])=>t*rpm*PI/30)),300000)
  assert.ok(car.engine.torqueCurve.at(-1)[0]===7800)
  assert.deepEqual(car.drivetrain.gearRatios,[3.2,2.2,1.7,1.35,1.1,.9])
  assert.equal(car.tyres.grip,1.1)
  assert.equal(car.tyres.corneringStiffness,slot.tyres.corneringStiffness)
  assert.equal(car.audio.character,1)
  assert.equal(car.audio.turbo,0)
  assert.equal(car.audio.spacing.length,8)
  assert.equal(car.audio.teeth.length,6)
  assert.equal(car.aero.activeWing,false)
  close(car.drivetrain.rotatingInertia,.21)
  close(car.tyres.wheelInertia,12*(car.tyres.front.radius**2+car.tyres.rear.radius**2)/2)
  // The 458 slot has no hand tuning, so its response time is the slot's.
  assert.equal(car.engine.responseTime,slot.engine.responseTime)
  assert.deepEqual(car.locators.carLocator_wheelLF,{x:-.9,y:.3,z:-1.3})
  // Without a published road test, the game's figures stand in and say so.
  assert.match(car.reference.sources.lateralG,/game figure/)
  assert.equal(car.reference.lateralG,1)
  const d=derive(car)
  assert.ok(d.setup.curve&&d.setup.balance)
  // Spinning parts add most effective mass in first gear.
  const r=car.tyres.rear.radius
  close(d.setup.spinMass[0],1+(.21*(3.2*3.9/r)**2+4*car.tyres.wheelInertia/r**2)/1400)
  assert.ok(d.setup.spinMass.every((k,i)=>i===0||k<d.setup.spinMass[i-1]))
  assert.equal(d.setup.boost,1)
  // More front roll stiffness than front weight: the front axle loses grip first.
  assert.ok(d.setup.balance.front>1&&d.setup.balance.rear<1)
})
