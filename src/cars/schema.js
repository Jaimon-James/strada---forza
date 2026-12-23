// Car definitions describe a real car in SI units, laid out the way a car
// database does (engine, drivetrain, tyres, suspension, ...), so that a
// car from the Forza Horizon 2 database fits without Strada-only units.
// src/cars/derive.js turns a definition into Strada's own values.
//
// Units: m, kg, kg·m², s, m/s, W, N·m, rpm, rad, N/m, N·s/m, J/K, W/K, °C.
// Positions on the body are in Strada's car frame: +X right, +Y up,
// +Z toward the rear, origin on the ground at the middle of the body.

/**
 * @typedef {object} CarDefinition
 * @property {string} id               Stable string id, e.g. 'verona-corsa-6s' or a Forza MediaName.
 * @property {number} slot             Garage slot. Strada's cars hold 0 to 2; local cars may replace them
 *   and add slots from 3 up, one after another. cockpit, audio.character and model.shell pick the
 *   Verona interior, engine sound and body family a car borrows.
 * @property {'strada'|'local'} source 'strada' ships with the game; 'local' is private and dev-only.
 * @property {string} displayName
 * @property {string} make
 * @property {number} year
 * @property {string} description      Engine line shown in the garage.
 * @property {number} paint            Default paint index (motor.js `colours`).
 * @property {string} raceNumber       Number on the race livery.
 * @property {number} cockpit          Interior in cockpit.bin (0–2).
 * @property {'left'|'right'} [driverSide] Where the driver sits; 'right' draws the cockpit
 *   mirrored, with its dials and legends still reading normally. Default 'left'.
 * @property {CarModel} model
 * @property {{wheelbase:number,nose:number,tail:number,width:number,track?:{front:number,rear:number}}} dimensions
 *   m. nose and tail are the body's front and rear extent from the origin.
 *   track (tyre centre to tyre centre, per axle) enables the measured front/rear balance.
 * @property {{kg:number,frontShare:number,cgHeight:number,yawInertia:number}} mass
 *   frontShare is the static front weight fraction, yawInertia is in kg·m².
 * @property {CarEngine} engine
 * @property {CarDrivetrain} drivetrain
 * @property {CarTyres} tyres
 * @property {CarSuspension} suspension
 * @property {CarBrakes} brakes
 * @property {{liftArea:number,activeWing?:boolean}} aero  Downforce area ClA in m².
 *   activeWing: the rear wing extends with speed and tilts under braking (the Corsa's).
 * @property {{maxAngle:number,speedSensitive?:boolean}} steering  Maximum road-wheel angle in rad.
 *   speedSensitive: the wheel turns in more slowly at speed and full lock asks
 *   for less of the downforce's grip (src/chassis.js, STEER_CALM).
 * @property {{topSpeed:number}} performance  Top speed in m/s. Strada derives drag from it.
 * @property {CarAudio} audio
 * @property {string[]} estimated      Fields whose values are estimated, scaled or back-computed.
 * @property {CarReference} reference  Real-world figures for tools/car-bench.mjs.
 */

/**
 * @typedef {object} CarModel
 * @property {number} packet     Body packet in public/models (`<packet>.car`).
 * @property {number} shell      Body family for mesh-specific rules (lamps, glass, trim, livery).
 * @property {number} hubOffset  Half track at the wheel hubs, m.
 * @property {number} frontAxle  Front axle Z in the car frame, m (negative).
 * @property {number} rearAxle   Rear axle Z in the car frame, m.
 * @property {boolean} [standIn] The body is another car's, used as a placeholder;
 *   its axles need not match this car's wheelbase.
 * @property {string} [body]     Local cars only: the car's own body packet in
 *   local-assets/cars/<id>/ (`<body>.car`, `<body>-lite.car`, `<body>.json`),
 *   built by art/coachwork_local.py. Dev builds load it in place of `<packet>.car`.
 * @property {number[][]} [exhaust] Exhaust outlets as [x, y, z, radius] in the body
 *   frame, m (+Z behind the car), where the afterfire's flames leave the pipes.
 *   An optional fifth value turns the flame from straight back (0) to straight up (1).
 */

/**
 * @typedef {object} CarEngine
 * @property {'strada'|'curve'} type  'strada': Strada's analytic torque shape. 'curve': torqueCurve.
 * @property {number} power           W. Rated power: garage figure, force scale for 'strada', drag reference.
 * @property {number} redline         rpm. Also the limiter.
 * @property {number} torqueScale     Multiplies the analytic shape. 1 for 'curve'.
 * @property {number} responseTime    s. Throttle and boost build-up.
 * @property {number} [launchResponse] s. Build-up when pulling away from rest, until the
 *   first lift (src/chassis.js, LAUNCH_SPEED). Defaults to responseTime. When it is the
 *   quicker of the two, the car builds drive at this rate everywhere.
 * @property {number[][]} [torqueCurve]  [rpm, N·m] pairs, for type 'curve'.
 * @property {number} [peakTorque]    N·m.
 * @property {number} [peakTorqueRpm]
 * @property {number} [peakPowerRpm]
 * @property {number} cylinders
 * @property {string} layout          'flat', 'V', 'inline', ...
 * @property {string} aspiration      'natural', 'turbo', 'twin-turbo', ...
 * @property {string} position        'front', 'mid' or 'rear'.
 */

/**
 * @typedef {object} CarDrivetrain
 * @property {number[]} gearRatios       Forward gears, engine turns per output turn.
 * @property {number} finalDrive
 * @property {number} frontTorqueShare  0 for RWD, 1 for FWD.
 * @property {number} upshiftTime       s.
 * @property {number} [rotatingInertia] kg·m². Engine and gearbox, at the crank. With tyres.wheelInertia,
 *   it adds the effective mass of the spinning parts to acceleration in each gear.
 */

/**
 * @typedef {object} CarTyres
 * @property {{radius:number,width?:number}} front  m.
 * @property {{radius:number,width?:number}} rear   m. The rear radius converts gear ratios to speeds.
 * @property {number} grip                Friction multiplier.
 * @property {number} corneringStiffness  Slope of the lateral force curve, 1/rad. The rear axle uses × 1.082.
 * @property {number} aquaplaningSpeed    m/s at which a deep film starts to lift an unloaded tread.
 * @property {number} [wheelInertia]      kg·m² per wheel: wheel, tyre and brake disc.
 */

/**
 * @typedef {object} CarSuspension
 * @property {{front:number,rear:number}} springRate    Wheel rate per wheel, N/m.
 * @property {{front:number,rear:number}} antiRollBar   Wheel rate per wheel, N/m.
 * @property {{front:{bump:number,rebound:number},rear:{bump:number,rebound:number}}} [damperRate]  N·s/m.
 * @property {number} bodyDamping  Multiplier on Strada's body damping; 1 keeps it, at most 1.4.
 */

/**
 * @typedef {object} CarBrakes
 * @property {number} frontBias  Static front share of brake force.
 * @property {{front:number,rear:number}} [discDiameter]  m.
 * @property {{front:number,rear:number}} heatCapacity     J/K per disc.
 * @property {{skin:number,link:number,duct:number,area:number}} cooling
 *   Friction-track fraction, track-to-core conductance (W/K), duct factor, radiating area × emissivity (m²).
 * @property {{soft:number,hot:number,loss:number}} fade  Pad fade start and full fade (°C), maximum loss.
 */

/**
 * @typedef {object} CarAudio
 * @property {number} character  Sound character (0–2): exhaust, intake, mounts and cabin.
 * @property {number} lag        Turbo spool.
 * @property {number} turbo      Turbo amount; 0 without forced induction.
 * @property {number[]} spacing  Firing intervals in units of 720°/cylinders; one per cylinder.
 * @property {number[]} gain     Per-cylinder balance.
 * @property {number[]} mountArm Per-cylinder engine rock.
 * @property {number[]} runner   Per-cylinder intake runner.
 * @property {number[]} teeth    Gear whine tooth counts, one per forward gear.
 */

/**
 * @typedef {object} CarReference
 * @property {number} [zeroTo100]  s, 0–100 km/h.
 * @property {number} [zeroTo200]  s, 0–200 km/h.
 * @property {number} [topSpeed]   m/s.
 * @property {number} [braking100] m, 100–0 km/h.
 * @property {number} [lateralG]   g, steady cornering.
 * @property {Object<string,string>} [sources]  Where each figure comes from.
 */

const finite=x=>typeof x==='number'&&Number.isFinite(x)
const positive=x=>finite(x)&&x>0

/**
 * Lists everything wrong with a definition. An empty list means valid.
 * @param {CarDefinition} car
 * @returns {string[]}
 */
export function validateCar(car){
  const problems=[]
  const need=(ok,message)=>{if(!ok)problems.push(message)}
  if(!car||typeof car!=='object')return ['the definition is not an object']
  const at=path=>path.split('.').reduce((o,k)=>o==null?undefined:o[k],car)
  const number=(path,test=finite,what='a finite number')=>need(test(at(path)),`${path} must be ${what}`)
  const sections=['model','dimensions','mass','engine','drivetrain','tyres','suspension','brakes','aero','steering','performance','audio','reference']
  for(const name of sections)need(at(name)&&typeof at(name)==='object',`${name} section is missing`)
  if(problems.length)return problems

  need(typeof car.id==='string'&&/^[\w.-]+$/.test(car.id),'id must be a word-like string')
  need(Number.isInteger(car.slot)&&car.slot>=0&&car.slot<64,'slot must be a whole number from 0 to 63')
  need(car.source==='local'||car.slot<3,'only local cars add slots after 2')
  need(['strada','local'].includes(car.source),"source must be 'strada' or 'local'")
  for(const key of ['displayName','make','description','raceNumber'])need(typeof car[key]==='string'&&car[key].length>0,`${key} must be text`)
  need(Number.isInteger(car.year),'year must be an integer')
  need(Number.isInteger(car.paint)&&car.paint>=0,'paint must be a paint index')
  need([0,1,2].includes(car.cockpit),'cockpit must be 0, 1 or 2')
  need(car.driverSide===undefined||['left','right'].includes(car.driverSide),"driverSide must be 'left' or 'right'")
  need(Array.isArray(car.estimated)&&car.estimated.every(x=>typeof x==='string'),'estimated must list field paths')

  for(const path of ['model.packet','model.shell'])number(path,x=>[0,1,2].includes(x),'a Verona body, 0, 1 or 2')
  number('model.hubOffset',positive,'positive')
  number('model.frontAxle',x=>finite(x)&&x<0,'negative (the front is −Z)')
  number('model.rearAxle',positive,'positive')
  if(car.model.body!==undefined){
    need(car.source==='local','only local cars have their own body file')
    need(typeof car.model.body==='string'&&/^[\w-]+$/.test(car.model.body),'model.body must be a file name without a folder')
    need(car.model.standIn!==true,'a car with its own body is not a stand-in')
  }
  if(car.model.exhaust!==undefined){
    const list=car.model.exhaust
    need(Array.isArray(list)&&list.length>=1&&list.length<=8,'model.exhaust must list 1 to 8 outlets')
    for(const o of Array.isArray(list)?list:[])need(Array.isArray(o)&&(o.length===4||o.length===5)&&o.every(finite)&&
      Math.abs(o[0])<1.5&&o[1]>0&&o[1]<2&&o[2]>0&&o[2]<3&&o[3]>0&&o[3]<=.3&&(o.length===4||o[4]>=0&&o[4]<=1),
      'each model.exhaust outlet must be [x, y, z, radius] in m, behind the car centre, radius up to 0.3, then optionally a direction from 0 (back) to 1 (up)')
  }
  for(const path of ['dimensions.wheelbase','dimensions.nose','dimensions.tail','dimensions.width'])number(path,positive,'positive')
  if(car.dimensions.track!==undefined)for(const path of ['dimensions.track.front','dimensions.track.rear'])number(path,positive,'positive')
  need(car.model.standIn===true||Math.abs(car.model.rearAxle-car.model.frontAxle-car.dimensions.wheelbase)<.05,
    'model axles must lie one wheelbase apart (within 5 cm)')

  number('mass.kg',x=>finite(x)&&x>300&&x<5000,'a car mass in kg')
  number('mass.frontShare',x=>finite(x)&&x>0&&x<1,'a fraction')
  number('mass.cgHeight',x=>finite(x)&&x>.1&&x<1.5,'a height in m')
  number('mass.yawInertia',positive,'positive (kg·m²)')

  const engine=car.engine
  need(['strada','curve'].includes(engine.type),"engine.type must be 'strada' or 'curve'")
  for(const path of ['engine.power','engine.redline','engine.torqueScale','engine.responseTime'])number(path,positive,'positive')
  if(engine.launchResponse!==undefined)number('engine.launchResponse',positive,'positive')
  number('engine.cylinders',x=>Number.isInteger(x)&&x>0,'a cylinder count')
  if(engine.type==='curve'){
    const curve=engine.torqueCurve
    need(Array.isArray(curve)&&curve.length>=2&&curve.every(p=>Array.isArray(p)&&p.length===2&&finite(p[0])&&p[0]>=0&&finite(p[1])),
      'engine.torqueCurve must be [rpm, N·m] pairs')
    if(Array.isArray(curve))need(curve.every((p,i)=>i===0||p[0]>curve[i-1][0]),'engine.torqueCurve rpm must increase')
  }

  const gears=car.drivetrain.gearRatios
  need(Array.isArray(gears)&&gears.length>0&&gears.every(positive),'drivetrain.gearRatios must be positive ratios')
  if(Array.isArray(gears))need(gears.every((g,i)=>i===0||g<gears[i-1]),'drivetrain.gearRatios must fall from first to top gear')
  number('drivetrain.finalDrive',positive,'positive')
  number('drivetrain.frontTorqueShare',x=>finite(x)&&x>=0&&x<=1,'a fraction')
  number('drivetrain.upshiftTime',positive,'positive')
  for(const path of ['drivetrain.rotatingInertia','tyres.wheelInertia'])
    if(at(path)!==undefined)number(path,x=>finite(x)&&x>=0,'zero or more (kg·m²)')

  for(const path of ['tyres.front.radius','tyres.rear.radius','tyres.grip','tyres.corneringStiffness','tyres.aquaplaningSpeed'])number(path,positive,'positive')
  for(const path of ['suspension.springRate.front','suspension.springRate.rear'])number(path,positive,'positive')
  for(const path of ['suspension.antiRollBar.front','suspension.antiRollBar.rear'])number(path,x=>finite(x)&&x>=0,'zero or more')
  // Strada's body springs are damped at 0.60–0.71 of critical; above 1.4×
  // the pitch spring would be overdamped, which its solver does not handle.
  number('suspension.bodyDamping',x=>positive(x)&&x<=1.4,'between 0 and 1.4')
  number('brakes.frontBias',x=>finite(x)&&x>0&&x<1,'a fraction')
  for(const path of ['brakes.heatCapacity.front','brakes.heatCapacity.rear','brakes.cooling.skin','brakes.cooling.link',
    'brakes.cooling.duct','brakes.cooling.area','brakes.fade.soft','brakes.fade.hot','brakes.fade.loss'])number(path,positive,'positive')
  number('aero.liftArea',x=>finite(x)&&x>=0,'zero or more (m²)')
  need(car.aero.activeWing===undefined||typeof car.aero.activeWing==='boolean','aero.activeWing must be true or false')
  number('steering.maxAngle',x=>finite(x)&&x>0&&x<1,'an angle in rad')
  need(car.steering?.speedSensitive===undefined||typeof car.steering.speedSensitive==='boolean','steering.speedSensitive must be true or false')
  number('performance.topSpeed',x=>finite(x)&&x>20&&x<150,'a top speed in m/s')

  const audio=car.audio
  need([0,1,2].includes(audio.character),'audio.character must be 0, 1 or 2')
  for(const path of ['audio.lag','audio.turbo'])number(path,x=>finite(x)&&x>=0,'zero or more')
  for(const key of ['spacing','gain','mountArm','runner'])
    need(Array.isArray(audio[key])&&audio[key].length===engine.cylinders&&audio[key].every(finite),
      `audio.${key} must have one value per cylinder`)
  need(Array.isArray(audio.teeth)&&Array.isArray(gears)&&audio.teeth.length===gears.length,
    'audio.teeth must have one value per forward gear')
  return problems
}

/** Throws with every problem listed if a definition is invalid. */
export function assertCar(car){
  const problems=validateCar(car)
  if(problems.length)throw new Error(`Car definition ${car?.id??'?'} is invalid:\n- `+problems.join('\n- '))
  return car
}
