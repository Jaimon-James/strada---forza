// Converts cars from your own Forza Horizon 2 files into Strada car
// definitions for local development (docs/CAR_SYSTEM_NOTES.md §6).
//
//   node tools/forza-to-strada.mjs          write local-assets/cars/
//   node tools/forza-to-strada.mjs --dry    print only, write nothing
//   options: --db <gamedbRC.slt>  --cars <folder of car zips>  --out <folder>
//            --index <cars_index.json>  --tuning <tuning.json>
//
// Private launch tuning comes from forza/tuning.json when it exists
// (tools/tune-local-cars.mjs, withTuning below).
//
// The cars are the ones in your forza/converted/cars_index.json, each
// entry an id (the car's MediaName) and a displayName, make first; without
// that file, the three in CARS below. It reads the game database read-only
// through node:sqlite and each car zip's Locators.xml, and writes
// local-assets/cars/<MediaName>/spec.json plus local-assets/cars/index.json,
// which the dev server loads in place of the Verona cars (src/cars/local.js).
//
// Everything it reads and writes is private. forza/ and local-assets/ are
// ignored by git, and tools/check-local-assets.mjs keeps them out of
// commits and builds. This file holds field names, formulas and published
// real-world figures only, never values from the game.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {inflateRawSync} from 'node:zlib'
import {assertCar} from '../src/cars/schema.js'
import {derive,liftAreaFor,round} from '../src/cars/derive.js'
import corsa from '../src/cars/verona-corsa-6s.js'
import falco from '../src/cars/verona-falco-r.js'
import strale from '../src/cars/verona-strale-82.js'

const root=join(dirname(fileURLToPath(import.meta.url)),'..')
const {PI,sqrt}=Math
const VERONA=[corsa,falco,strale]

// The first three cars, which keep slots 0 to 2, and their published
// figures. Braking and lateral grip have no published road test for these
// exact cars except where listed; the converter then uses the game's own
// figure and marks it. Cars from your index past these have no published
// figures here: the database's own stand in (reference.database).
//
// verona: the Verona car each borrows from (veronaFor), its slot's own.
// tuning: values set by hand with tools/car-bench.mjs, so that 0-100 and
// 0-200 km/h come within about 10 % of the published times while the grip
// stays at Strada's level (docs/CAR_SYSTEM_NOTES.md §8, item 20).
// launchResponse is how fast drive builds when pulling away from rest
// (engine.launchResponse, src/chassis.js LAUNCH_SPEED). Every other time
// the throttle opens, a car builds drive at the responseTime of the Verona
// car with its induction (inductionFor); a turbo builds boost more slowly.
export const CARS=[
  {slot:0,verona:0,media:'POR_911GT2_12',make:'Porsche',displayName:'911 GT2 RS',crank:'even',tuning:{launchResponse:.605},
    reference:{zeroTo100:3.5,zeroTo200:9.8,topSpeed:330/3.6,sources:{
      zeroTo100:'Porsche press release, May 2010: https://newswire.ca/news-releases/911-gt2-rs-the-most-powerful-street-legal-porsche-of-all-time-539810871.html',
      zeroTo200:'Porsche press release, May 2010 (as above)',
      topSpeed:'Porsche press release, May 2010 (as above)'}}},
  {slot:1,verona:1,media:'FER_458Speciale_15',make:'Ferrari',displayName:'458 Speciale',crank:'flat-plane',
    reference:{zeroTo100:3.0,zeroTo200:9.1,topSpeed:325/3.6,braking100:29.8,sources:{
      zeroTo100:'Ferrari: https://458speciale.ferrari.com',
      zeroTo200:'Ferrari: https://458speciale.ferrari.com',
      topSpeed:'Ferrari: over 325 km/h',
      braking100:'Auto Bild test, via https://fastestlaps.com/tests/msl2m4m1lblc'}}},
  {slot:2,verona:2,media:'FER_GTO_84',make:'Ferrari',displayName:'288 GTO',crank:'flat-plane',tuning:{launchResponse:1.053},
    reference:{zeroTo100:4.9,zeroTo200:15,topSpeed:305/3.6,sources:{
      zeroTo100:'Secondary sources, no Ferrari sheet found: https://www.auto-data.net/en/ferrari-288-gto-2.9-v8-400hp-43702',
      zeroTo200:'Secondary source: https://www.italpassion.fr/en/cars/ferrari-288-gto/. FastestLaps lists 13.0 s '+
        '(https://fastestlaps.com/models/ferrari-288-gto); a 1985 Auto Motor und Sport test reports 0-100 mph in 10.2 s '+
        '(https://www.autozine.org/Archive/Ferrari/classic/288GTO.html), which fits about 15 s',
      topSpeed:'Secondary sources agree on about 305 km/h: https://en.wikipedia.org/wiki/Ferrari_288_GTO'}}},
]

// Global factors (§6.5). INERTIA_K is fitted to the three Verona cars; the
// others are computed on each run so the three cars in CARS keep the
// Verona cars' average grip, downforce and body damping. They are fitted to
// those three only, so adding cars to your index changes no other car.
export const INERTIA_K=.757
// Rim radius of each Verona car's wheel; art/coachwork.py rotor() draws
// the disc at 0.782 of it.
export const VERONA_RIM_RADIUS=[.262,.273,.221]
const DISC_SHARE=.782
// Wheel, tyre and disc inertia as an equivalent mass at the tyre radius:
// about 1.4 kg·m² per wheel at a 0.34 m radius, typical of performance wheels.
export const WHEEL_INERTIA_MASS=12
const MPH=1.609344

// ---------------------------------------------------------------- ZIP files

// Returns one entry of a ZIP archive as a Buffer. Supports stored and
// deflated entries, which is what the car zips use; not ZIP64.
export function readZipEntry(zip,name){
  let end=-1
  for(let i=zip.length-22;i>=Math.max(0,zip.length-65557);i--){
    if(zip.readUInt32LE(i)===0x06054b50){end=i;break}
  }
  if(end<0)throw new Error('not a ZIP archive (no end of central directory)')
  const count=zip.readUInt16LE(end+10)
  let p=zip.readUInt32LE(end+16)
  for(let n=0;n<count;n++){
    if(zip.readUInt32LE(p)!==0x02014b50)throw new Error('damaged ZIP central directory')
    const method=zip.readUInt16LE(p+10),size=zip.readUInt32LE(p+20),full=zip.readUInt32LE(p+24)
    const nameLength=zip.readUInt16LE(p+28),extra=zip.readUInt16LE(p+30),comment=zip.readUInt16LE(p+32)
    const local=zip.readUInt32LE(p+42)
    const entry=zip.toString('utf8',p+46,p+46+nameLength)
    p+=46+nameLength+extra+comment
    if(entry!==name)continue
    if(zip.readUInt32LE(local)!==0x04034b50)throw new Error(`damaged ZIP entry ${name}`)
    const start=local+30+zip.readUInt16LE(local+26)+zip.readUInt16LE(local+28)
    const data=zip.subarray(start,start+size)
    if(method===0)return Buffer.from(data)
    if(method===8){
      const out=inflateRawSync(data)
      if(out.length!==full)throw new Error(`ZIP entry ${name} inflated to the wrong size`)
      return out
    }
    throw new Error(`ZIP entry ${name} uses unsupported method ${method}`)
  }
  return null
}

// ---------------------------------------------------------------- Locators

// Locator name → translation {x,y,z} in Forza's frame (+Z forward, origin
// at mid body length and at ride height).
export function parseLocators(xml){
  const out={}
  for(const [,name,transform] of xml.matchAll(/<Name value="([^"]+)"\/>\s*<SceneTransform ([^>]+?)\/>/g)){
    const value=key=>Number(transform.match(new RegExp(`value\\._${key}="([^"]+)"`))?.[1])
    out[name]={x:value(41),y:value(42),z:value(43)}
  }
  return out
}

// Forza frame → Strada car frame (§6.1): Z flips, and the ground is one ride
// height below the origin, interpolated linearly between the axles.
export function toCarFrame(point,{frontZ,rearZ,rideFront,rideRear}){
  const f=(point.z-rearZ)/(frontZ-rearZ)
  return {x:round(point.x),y:round(point.y+rideRear+(rideFront-rideRear)*f),z:round(-point.z)}
}

// ---------------------------------------------------------------- Formulas

// Unloaded tyre radius (m) from width (mm), aspect (%) and rim (in).
export const tyreRadius=(width,aspect,rim)=>.0127*rim+width*aspect/100000

// The game's RedlineRPM marks the rev counter. Its engines run on past it:
// the cars whose top speed it limits by gearing reach that speed at 1.1 ×
// RedlineRPM in top gear. Strada's redline is also the limiter, so the
// converter uses the cut-off, but never past the end of the torque curve.
export const LIMITER_OVER_REDLINE=1.1
export function limiterFor({values,maxRPM,entries,redline}){
  const step=maxRPM/(entries-1)
  let last=0
  for(let i=0;i<values.length&&values[i]>=0;i++)last=i*step
  return Math.round(Math.min(redline*LIMITER_OVER_REDLINE,last))
}

// Full-throttle torque curve (§6.4) as [rpm, N·m] pairs up to the redline,
// normalised so that its peak power equals peakPower (W).
export function torqueCurveFrom({values,torqueScale,boost=1,maxRPM,entries,redline,peakPower}){
  const step=maxRPM/(entries-1)
  const points=[]
  for(let i=0;i<values.length;i++){
    const v=values[i]
    if(!(v>=0))break // the negative end marker
    const rpm=i*step,torque=v*torqueScale*boost
    if(rpm<=redline){points.push([rpm,torque]);continue}
    const [r0,t0]=points[points.length-1]
    if(r0<redline)points.push([redline,t0+(torque-t0)*(redline-r0)/(rpm-r0)])
    break
  }
  if(points.length<2)throw new Error('torque curve has fewer than two points below the redline')
  const peak=Math.max(...points.map(([rpm,torque])=>torque*rpm*PI/30))
  const k=peakPower/peak
  return points.map(([rpm,torque])=>[round(rpm),round(torque*k)])
}

// Forward gear ratios and final drive. NumGears counts reverse (GearRatio0).
export function forwardRatios(trans){
  const gearRatios=[]
  for(let i=1;i<trans.NumGears;i++)gearRatios.push(trans['GearRatio'+i])
  return {gearRatios,finalDrive:trans.FinalDriveRatio}
}

// Mean damping ratio over bump and rebound, front and rear, with spring and
// damper rates in N/mm and N·s/mm per wheel (§6.2, units inferred).
export function dampingRatio(springF,springR,mass,frontShare){
  const zeta=(spring,c,corner)=>c*1000/(2*sqrt(spring.DefSpringRate*1000*corner))
  const cornerF=mass*frontShare/2,cornerR=mass*(1-frontShare)/2
  return (zeta(springF,springF.DefDampenBumpRate,cornerF)+zeta(springF,springF.DefDampenReboundRate,cornerF)+
    zeta(springR,springR.DefDampenBumpRate,cornerR)+zeta(springR,springR.DefDampenReboundRate,cornerR))/4
}

const mean=list=>list.reduce((sum,x)=>sum+x,0)/list.length

// Factors that keep the converted cars' mean grip, downforce and body
// damping equal to the Verona cars' (§6.5).
export function globalFactors(raws,verona=VERONA){
  const veronaSetup=verona.map(car=>derive(car).setup)
  const downforce=raw=>(raw.car.BodyAeroForwardDownforceFront+raw.car.BodyAeroForwardDownforceRear)/raw.weight.Mass
  return {
    INERTIA_K,
    GRIP_SCALE:round(mean(verona.map(car=>car.tyres.grip))/mean(raws.map(raw=>raw.car.SimLatGees60MPH))),
    AERO_SCALE:round(mean(veronaSetup.map(setup=>setup.aero))/mean(raws.map(downforce))),
    DAMPING_SCALE:round(1/mean(raws.map(raw=>dampingRatio(raw.springF,raw.springR,raw.weight.Mass,raw.weight.CMBackFront)))),
  }
}

const NUMBERS=['','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve']
export function describeEngine({config,cylinders,aspiration}){
  const lead={Natural:'Naturally aspirated',Turbo:'Turbocharged','Twin Turbo':'Twin-turbo',
    Supercharger:'Supercharged',Supercharged:'Supercharged'}[aspiration]??aspiration
  const layout={V:`V${cylinders}`,W:`W${cylinders}`,I:`inline ${NUMBERS[cylinders]??cylinders}`,
    F:`flat ${NUMBERS[cylinders]??cylinders}`,Rotary:'rotary'}[config]??`${cylinders}-cylinder`
  return `${lead} ${layout}`
}

// Repeats a slot's per-cylinder values to n cylinders.
const perCylinder=(values,n)=>Array.from({length:n},(_,i)=>values[i%values.length])
// The slot's gear-whine teeth, cut or extended to n gears.
function teethFor(teeth,n){
  const out=teeth.slice(0,n)
  while(out.length<n)out.push(out[out.length-1]+(out[out.length-1]-out[out.length-2]))
  return out
}

// ---------------------------------------------------------------- Verona base

// The Verona car a converted car borrows what the database does not give:
// interior, body family (damage and glass rules), engine-sound tracts, brake,
// steering and tyre constants (fromVerona in each spec). A rear engine takes
// the Corsa's, a car from before 1990 the Strale's, any other the Falco's.
// For the three cars in CARS this is their own slot's car.
export function veronaFor({position,year}){
  if(position==='rear')return 0
  return year<1990?2:1
}

// Throttle build-up and turbo sound follow the induction. A car whose base
// breathes as it does keeps the base's; otherwise it takes them from the
// Verona car with the same aspiration, or else any forced (or natural) one.
export function inductionFor(aspiration,base,verona=VERONA){
  const forced=a=>a!=='natural'
  if(forced(verona[base].engine.aspiration)===forced(aspiration))return base
  const same=verona.findIndex(car=>car.engine.aspiration===aspiration)
  return same>=0?same:verona.findIndex(car=>forced(car.engine.aspiration)===forced(aspiration))
}

// Private tuning, forza/tuning.json (tools/tune-local-cars.mjs writes it):
// {cars:{<media>:{launchResponse, ...}}}. It holds values fitted to the
// game's own times, so it stays with the game data. A car tuned in CARS keeps
// that. A file written before launches had their own rate names the value
// responseTime; it was fitted on the same launch, so it is read the same.
export function withTuning(hand,tuned={}){
  if(hand.tuning)return hand
  const launchResponse=tuned[hand.media]?.launchResponse??tuned[hand.media]?.responseTime
  return launchResponse>0?{...hand,tuning:{launchResponse}}:hand
}

// ---------------------------------------------------------------- One car

// raw: the database rows for one car plus its locators (see readRaw).
// hand: one entry of CARS or of lineupFrom. factors: from globalFactors.
export function convertCar(raw,hand,factors){
  const {car,body,weight,engine,cam,curve,boost,trans,diff,brakes,springF,springR,arbF,arbR}=raw
  const mass=weight.Mass,frontShare=weight.CMBackFront
  const values=[]
  for(let i=0;i<curve.NumTorqueValues;i++)values.push(curve['v'+i])
  const power=car.SimPeakPower*100
  const redline=limiterFor({values,maxRPM:cam.TorqueCurveMaxRPM,entries:cam.NumRPMEntriesArray,redline:cam.RedlineRPM})
  const cylinders=raw.cylinders.Number
  const position=raw.placement.EnginePlacement.toLowerCase()
  const aspiration=raw.aspiration.Aspiration.toLowerCase().replace(' ','-')
  const natural=aspiration==='natural'
  const base=hand.verona??veronaFor({position,year:car.Year})
  const verona=VERONA[base],breath=VERONA[inductionFor(aspiration,base)]
  const {gearRatios,finalDrive}=forwardRatios(trans)
  const split=diff.RearToqueSplit>1?diff.RearToqueSplit/100:diff.RearToqueSplit
  const frontTorqueShare={RWD:0,FWD:1,AWD:round(1-split)}[raw.driveType.DriveType]
  const front={radius:round(tyreRadius(car.FrontTireWidthMM,car.FrontTireAspect,car.FrontWheelDiameterIN)),width:car.FrontTireWidthMM/1000}
  const rear={radius:round(tyreRadius(car.RearTireWidthMM,car.RearTireAspect,car.RearWheelDiameterIN)),width:car.RearTireWidthMM/1000}
  const disc={front:brakes.FrontBrakeSizeMM/1000,rear:brakes.RearBrakeSizeMM/1000}
  const veronaDisc=2*DISC_SHARE*VERONA_RIM_RADIUS[base]
  const downforce=(car.BodyAeroForwardDownforceFront+car.BodyAeroForwardDownforceRear)/mass
  const damping=dampingRatio(springF,springR,mass,frontShare)*factors.DAMPING_SCALE
  const audio=verona.audio

  // Locators in Strada's frame; wheel Z gives the axles.
  const loc=raw.locators
  const wheel=k=>loc['carLocator_wheel'+k]
  const frame={frontZ:(wheel('LF').z+wheel('RF').z)/2,rearZ:(wheel('LR').z+wheel('RR').z)/2,
    rideFront:car.FrontStockRideHeight,rideRear:car.RearStockRideHeight}
  const locators=Object.fromEntries(Object.entries(loc).map(([name,point])=>[name,toCarFrame(point,frame)]))

  const reference={...hand.reference,sources:{...hand.reference?.sources}}
  if(reference.braking100==null){
    reference.braking100=round(car.SimBrakeDistance60MPH*(100/(60*MPH))**2)
    reference.sources.braking100='game figure: SimBrakeDistance60MPH, scaled to 100 km/h'
  }
  if(reference.lateralG==null){
    reference.lateralG=round(car.SimLatGees60MPH)
    reference.sources.lateralG='game figure: SimLatGees60MPH'
  }
  reference.database={
    zeroTo60mph:car['Time:0-60-sec'],zeroTo100mph:car['Time:0-100-sec'],topSpeedMph:car['TopSpeed-mph'],
    simTopSpeed:car.SimTopSpeed,brake60mph:car.SimBrakeDistance60MPH,brake100mph:car.SimBrakeDistance100MPH,
    lateralG60mph:car.SimLatGees60MPH,lateralG120mph:car.SimLatGees120MPH
  }

  return assertCar({
    id:car.MediaName,slot:hand.slot,source:'local',
    displayName:hand.displayName,make:hand.make,year:car.Year,
    description:describeEngine({config:raw.config.EngineConfig,cylinders,aspiration:raw.aspiration.Aspiration}),
    // A car past the first three wears its place in the lineup as its number.
    paint:verona.paint,raceNumber:hand.slot<VERONA.length?VERONA[hand.slot].raceNumber:String(hand.slot+1),cockpit:hand.cockpit??verona.cockpit,
    ...(hand.driverSide==='right'?{driverSide:'right'}:{}),
    // The Verona body stands in until a model or designed body replaces it (applyBody).
    model:{...verona.model,standIn:true},
    dimensions:{
      wheelbase:body.Wheelbase,nose:verona.dimensions.nose,tail:verona.dimensions.tail,width:verona.dimensions.width,
      track:{front:round(body.ModelFrontTrackOuter-front.width),rear:round(body.ModelRearTrackOuter-rear.width)},
      real:{length:body.Length,width:body.Width,height:body.Height}
    },
    mass:{kg:mass,frontShare,cgHeight:weight.CMHeight,yawInertia:round(INERTIA_K*(body.Length**2+body.Width**2)/12*mass)},
    engine:{
      type:'curve',power,redline,torqueScale:1,responseTime:breath.engine.responseTime,
      ...(hand.tuning?.launchResponse?{launchResponse:hand.tuning.launchResponse}:{}),
      torqueCurve:torqueCurveFrom({values,torqueScale:curve.TorqueScale,boost:boost?.MaxScale??1,
        maxRPM:cam.TorqueCurveMaxRPM,entries:cam.NumRPMEntriesArray,redline,peakPower:power}),
      peakTorque:car.SimPeakTorque*100,peakTorqueRpm:round(car.SimPeakTorqueAngVel*30/PI),peakPowerRpm:round(car.SimPeakAngVel*30/PI),
      cylinders,layout:{V:'V',W:'W',I:'inline',F:'flat',Rotary:'rotary'}[raw.config.EngineConfig]??raw.config.EngineConfig,
      aspiration,position,crank:hand.crank
    },
    drivetrain:{gearRatios,finalDrive,frontTorqueShare,upshiftTime:trans.GearShiftTime,
      rotatingInertia:round(engine.MomentInertia+trans.MomentInertia)},
    tyres:{front,rear,grip:round(factors.GRIP_SCALE*car.SimLatGees60MPH),
      wheelInertia:round(WHEEL_INERTIA_MASS*(front.radius**2+rear.radius**2)/2),
      corneringStiffness:verona.tyres.corneringStiffness,aquaplaningSpeed:verona.tyres.aquaplaningSpeed},
    suspension:{
      springRate:{front:springF.DefSpringRate*1000,rear:springR.DefSpringRate*1000},
      antiRollBar:{front:arbF.DefSwaybarStiffness*1000,rear:arbR.DefSwaybarStiffness*1000},
      damperRate:{front:{bump:springF.DefDampenBumpRate*1000,rebound:springF.DefDampenReboundRate*1000},
        rear:{bump:springR.DefDampenBumpRate*1000,rebound:springR.DefDampenReboundRate*1000}},
      bodyDamping:round(Math.min(1.4,damping))
    },
    brakes:{
      frontBias:verona.brakes.frontBias,discDiameter:disc,
      heatCapacity:{front:round(verona.brakes.heatCapacity.front*(disc.front/veronaDisc)**2),
        rear:round(verona.brakes.heatCapacity.rear*(disc.rear/veronaDisc)**2)},
      cooling:{...verona.brakes.cooling},fade:{...verona.brakes.fade}
    },
    aero:{liftArea:round(liftAreaFor(factors.AERO_SCALE*downforce,mass)),activeWing:false},
    // Their downforce gives far more grip at speed than Strada's steering
    // was tuned for, so their steering is speed-sensitive (STEER_CALM).
    steering:{maxAngle:verona.steering.maxAngle,speedSensitive:true},
    performance:{topSpeed:hand.reference?.topSpeed??car.SimTopSpeed},
    audio:{
      character:base,lag:audio.lag,turbo:natural?0:breath.audio.turbo,
      spacing:Array(cylinders).fill(1), // even firing, as every engine here fires
      gain:perCylinder(audio.gain,cylinders),mountArm:perCylinder(audio.mountArm,cylinders),
      runner:perCylinder(audio.runner,cylinders),teeth:teethFor(audio.teeth,gearRatios.length)
    },
    locators,
    factors,
    estimated:[
      'mass.yawInertia (INERTIA_K)','drivetrain.rotatingInertia (engine and gearbox, kg·m² assumed)',
      'tyres.wheelInertia (WHEEL_INERTIA_MASS)','mass.cgHeight (assumed from the ground)','dimensions.track (outer track minus tyre width)',
      'engine.redline (LIMITER_OVER_REDLINE × RedlineRPM)','engine.torqueCurve (boost spread evenly over the rpm range)','tyres.grip (GRIP_SCALE)','aero.liftArea (AERO_SCALE)',
      'suspension.springRate (N/mm inferred)','suspension.antiRollBar (unit assumed as springs)','suspension.damperRate (N·s/mm inferred)',
      'suspension.bodyDamping (DAMPING_SCALE)','brakes.heatCapacity (Verona disc scaled by area)','audio.spacing (even firing)',
      'audio.gain, audio.mountArm, audio.runner (Verona values repeated)','audio.teeth (Verona values, cut or extended)',
      ...Object.keys(hand.tuning??{}).map(key=>`engine.${key} (tuned with the bench)`)
    ],
    // Fields borrowed from a Verona car: base from veronaFor, induction from inductionFor.
    fromVerona:{base:verona.id,induction:breath.id,fields:[
      'model','dimensions.nose','dimensions.tail','dimensions.width','engine.responseTime (induction)','tyres.corneringStiffness',
      'tyres.aquaplaningSpeed','brakes.frontBias','brakes.cooling','brakes.fade','steering.maxAngle','audio.character','audio.lag',
      ...(natural?[]:['audio.turbo (induction)']),'paint',...(hand.slot<VERONA.length?['raceNumber']:[]),...(hand.cockpit===undefined?['cockpit']:[])
    ]},
    reference
  })
}

// ---------------------------------------------------------------- Reading

export function readRaw(db,media,carsFolder){
  const one=(sql,...args)=>db.prepare(sql).get(...args)
  const car=one('select * from Data_Car where MediaName=?',media)
  if(!car)throw new Error(`${media} is not in the database`)
  const id=car.Id
  const engineRow=one('select * from List_UpgradeEngine where Ordinal=? and IsStock=1',id)
  const engine=one('select * from Data_Engine where EngineID=?',engineRow.EngineID)
  const cam=one('select * from List_UpgradeEngineCamshaft where EngineID=? and IsStock=1',engine.EngineID)
  let boost=null
  for(const kind of ['TurboSingle','TurboTwin','DSC','CSC']){
    boost??=one(`select * from List_UpgradeEngine${kind} where EngineID=? and IsStock=1`,engine.EngineID)??null
  }
  const drivetrain=one('select * from List_UpgradeDrivetrain where Ordinal=? and IsStock=1',id)
  const suspension=one('select * from List_UpgradeSpringDamper where Ordinal=? and IsStock=1',id)
  const powertrain=one('select * from Powertrains where Id=?',car.PowertrainID)
  const sway=side=>one(`select p.* from List_UpgradeAntiSway${side} u join List_AntiSwayPhysics p
    on p.AntiSwayPhysicsID=u.AntiSwayPhysicsID where u.Ordinal=? and u.IsStock=1`,id)
  const zip=readFileSync(join(carsFolder,media+'.zip'))
  const xml=readZipEntry(zip,'Locators.xml')
  if(!xml)throw new Error(`${media}.zip has no Locators.xml`)
  return {
    car,body:one('select * from Data_CarBody where Id=?',id*1000),
    weight:one('select * from List_UpgradeCarBodyWeight where CarBodyId=? and IsStock=1',id*1000),
    engine,cam,curve:one('select * from List_TorqueCurve where TorqueCurveID=?',cam.TorqueCurveFullThrottleID),boost,
    trans:one('select * from List_UpgradeDrivetrainTransmission where DrivetrainID=? and IsStock=1',drivetrain.DrivetrainID),
    diff:one('select * from List_UpgradeDrivetrainDifferential where DrivetrainID=? and IsStock=1',drivetrain.DrivetrainID),
    brakes:one('select * from List_UpgradeBrakes where Ordinal=? and IsStock=1',id),
    springF:one('select * from List_SpringDamperPhysics where SpringDamperPhysicsID=?',suspension.FrontSpringDamperPhysicsID),
    springR:one('select * from List_SpringDamperPhysics where SpringDamperPhysicsID=?',suspension.RearSpringDamperPhysicsID),
    arbF:sway('Front'),arbR:sway('Rear'),
    driveType:one('select * from List_DriveType where ID=?',powertrain.DrivetrainId),
    placement:one('select * from List_EnginePlacement where ID=?',powertrain.EnginePlacementId),
    config:one('select * from List_EngineConfig where ConfigID=?',engine.ConfigID),
    cylinders:one('select * from List_Cylinders where CylinderID=?',engine.CylinderID),
    aspiration:one('select * from List_Aspiration where AspirationID=?',engine.AspirationID_Stock),
    locators:parseLocators(xml.toString('utf8'))
  }
}

// Checks that would show a wrong unit or a wrong row; returns warnings.
export function crossCheck(raw,def){
  const warnings=[]
  const loc=raw.locators,wb=loc.carLocator_wheelLF.z-loc.carLocator_wheelLR.z
  if(Math.abs(wb-def.dimensions.wheelbase)>.05)warnings.push(`wheel locators are ${wb.toFixed(3)} m apart, the database wheelbase is ${def.dimensions.wheelbase} m`)
  if(Math.abs(raw.car.WeightDistribution-def.mass.frontShare)>.02)warnings.push('CMBackFront differs from WeightDistribution')
  for(const [name,value,lo,hi] of [['front track',def.dimensions.track.front,1.2,2.1],['rear track',def.dimensions.track.rear,1.2,2.1],
    // Seamless gearboxes shift in about 10 ms.
    ['ride height',raw.car.FrontStockRideHeight,.05,.3],['upshift time',def.drivetrain.upshiftTime,.005,1]])
    if(!(value>=lo&&value<=hi))warnings.push(`${name} ${value} is outside ${lo}–${hi}; check the unit`)
  const peak=Math.max(...def.engine.torqueCurve.map(p=>p[1]))
  if(Math.abs(peak/def.engine.peakTorque-1)>.05)warnings.push(`curve peak ${peak.toFixed(0)} N·m differs from SimPeakTorque ${def.engine.peakTorque} N·m by more than 5 %`)
  return warnings
}

// ---------------------------------------------------------------- Command

function option(name,fallback){
  const i=process.argv.indexOf(name)
  return i>0&&process.argv[i+1]?resolve(process.argv[i+1]):fallback
}

// A body from art/coachwork_local.py replaces the slot's Verona stand-in.
// Its sidecar holds the hard points the body was drawn around.
export function applyBody(def,body,file='body'){
  return assertCar({
    ...def,
    model:{packet:def.model.packet,shell:def.model.shell,body:file,
      hubOffset:body.hubOffset,frontAxle:body.frontAxle,rearAxle:body.rearAxle,
      // Outlets art/import_glb.py found on a model's exhaust part, if any.
      ...(Array.isArray(body.exhaust)&&body.exhaust.length?{exhaust:body.exhaust}:{})},
    dimensions:{...def.dimensions,nose:body.nose,tail:body.tail,width:round(2*body.halfWidth)}
  })
}

// One entry like those in CARS for each car in your index (entries: its
// cars, each {id, displayName}, displayName make first, or {id, make,
// displayName}). An entry may also choose its interior: cockpit (0 Corsa 6S,
// 1 Falco R, 2 Strale 82; otherwise its Verona base's) and driverSide
// ('left' or 'right', or written out: 'right-hand drive', RHD). The cars in CARS come first, in their slots, with their
// figures; a car already in the last index.json (previous) keeps its place,
// so its saved colour, ghost and best times stay with it; new cars follow in
// index order. Slots are packed from 0: a car you remove moves later ones up.
export function sideOf(text){
  if(text===undefined||text===null||text==='')return undefined
  const side=String(text).trim().toLowerCase()
  if(/^(left|lhd)\b/.test(side))return 'left'
  if(/^(right|rhd)\b/.test(side))return 'right'
  return null
}
export function lineupFrom(entries,previous=[]){
  const byId=new Map()
  for(const entry of entries){
    if(typeof entry?.id!=='string'||!entry.id)throw new Error('every car in the index needs an id (its MediaName)')
    byId.set(entry.id,entry)
  }
  const order=[]
  const add=id=>{if(byId.has(id)&&!order.includes(id))order.push(id)}
  for(const hand of [...CARS].sort((a,b)=>a.slot-b.slot))add(hand.media)
  for(const {id} of [...previous].sort((a,b)=>a.slot-b.slot))add(id)
  for(const {id} of entries)add(id)
  if(order.length>64)throw new Error(`the index lists ${order.length} cars; the garage holds 64`)
  return order.map((id,slot)=>{
    const entry=byId.get(id)
    if(entry.cockpit!==undefined&&![0,1,2].includes(entry.cockpit))throw new Error(`${id}: cockpit must be 0, 1 or 2`)
    const side=sideOf(entry.driverSide)
    if(side===null)throw new Error(`${id}: driverSide must be 'left' or 'right' (or 'left-hand drive', 'right-hand drive')`)
    const interior={...(entry.cockpit!==undefined?{cockpit:entry.cockpit}:{}),...(side?{driverSide:side}:{})}
    const known=CARS.find(hand=>hand.media===id)
    if(known)return {...known,...interior,slot}
    const words=String(entry.displayName??id).trim().split(/\s+/)
    const make=entry.make??(words.length>1?words.shift():id.split('_')[0])
    return {slot,media:id,make,displayName:words.join(' ')||id,...interior}
  })
}

const readJson=path=>JSON.parse(readFileSync(path,'utf8'))

async function main(){
  const dbPath=option('--db',join(root,'forza','db','gamedbRC.slt'))
  const carsFolder=option('--cars',join(root,'forza','cars'))
  const out=option('--out',join(root,'local-assets','cars'))
  const indexPath=option('--index',join(root,'forza','converted','cars_index.json'))
  const tuningPath=option('--tuning',join(root,'forza','tuning.json'))
  const dry=process.argv.includes('--dry')
  for(const path of [dbPath,carsFolder])if(!existsSync(path))throw new Error(`${path} not found`)
  const entries=existsSync(indexPath)?readJson(indexPath).cars:CARS.map(hand=>({id:hand.media}))
  if(!Array.isArray(entries))throw new Error(`${indexPath} has no cars list`)
  const previousPath=join(out,'index.json')
  const hands=lineupFrom(entries,existsSync(previousPath)?readJson(previousPath).cars??[]:[])
  console.log(`${hands.length} cars from ${existsSync(indexPath)?indexPath:'CARS (no index file)'}`)
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(dbPath,{readOnly:true})
  const raws=hands.map(hand=>readRaw(db,hand.media,carsFolder))
  const tuned=existsSync(tuningPath)?readJson(tuningPath).cars??{}:{}
  if(Object.keys(tuned).length)console.log(`Private tuning for ${Object.keys(tuned).length} cars from ${tuningPath}`)
  const fitted=CARS.map(hand=>raws[hands.findIndex(h=>h.media===hand.media)]??readRaw(db,hand.media,carsFolder))
  db.close()
  const factors=globalFactors(fitted)
  console.log('Global factors:',Object.entries(factors).map(([k,v])=>`${k} ${v}`).join(', '))
  const index=[]
  for(const [i,hand] of hands.entries()){
    let def=convertCar(raws[i],withTuning(hand,tuned),factors)
    // A model you supplied (art/import_glb.py) comes before a designed body
    // (art/coachwork_local.py). Its sidecar is the source of the hard points.
    for(const file of ['model','body']){
      const sidecar=join(out,def.id,file+'.json')
      if(!existsSync(sidecar))continue
      def=applyBody(def,JSON.parse(readFileSync(sidecar,'utf8')),file)
      console.log(`  ${def.id}: using its own ${file==='model'?'model':'body'} (${sidecar})`)
      break
    }
    const d=derive(def)
    console.log(`\nslot ${hand.slot}: ${def.make} ${def.displayName} (${def.id}), ${def.year}, ${def.description}`)
    console.log(`  ${(def.engine.power/1000).toFixed(0)} kW, ${def.engine.peakTorque.toFixed(0)} N·m, redline ${def.engine.redline}, `+
      `${def.drivetrain.gearRatios.length} gears to ${d.setup.gears.map(v=>v.toFixed(0)).join('/')} km/h`)
    console.log(`  ${def.mass.kg} kg, front ${def.mass.frontShare}, grip ${d.lineup.grip}, aero ${d.setup.aero.toExponential(3)}, `+
      `spring scale ${d.setup.spring.toFixed(3)}, damping ${def.suspension.bodyDamping}`)
    const b=d.setup.balance
    console.log(`  balance: front q ${b.front.toFixed(3)} (corner ×${b.cornerFront.toFixed(3)}), rear q ${b.rear.toFixed(3)} (corner ×${b.cornerRear.toFixed(3)})`)
    for(const warning of crossCheck(raws[i],def))console.log('  WARNING: '+warning)
    if(!dry){
      mkdirSync(join(out,def.id),{recursive:true})
      writeFileSync(join(out,def.id,'spec.json'),JSON.stringify(def,null,1)+'\n')
    }
    index.push({slot:def.slot,id:def.id})
  }
  console.log('\nEstimated in every spec: '+convertCar(raws[0],{...hands[0],tuning:undefined},factors).estimated.join('; '))
  if(dry)console.log('\nDry run: nothing written.')
  else{
    writeFileSync(join(out,'index.json'),JSON.stringify({cars:index},null,1)+'\n')
    console.log(`\nWrote ${index.length} specs and index.json to ${out}`)
  }
}

const isMain=process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])
if(isMain)main().catch(error=>{console.error(error.message);process.exit(1)})
