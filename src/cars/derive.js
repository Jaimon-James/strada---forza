// Turns a car definition (src/cars/schema.js), which describes the real
// car in SI units, into the values the simulation, garage and sound use.
// Those keep Strada's own units: km/h at redline per gear, per-kg inertia,
// downforce in g per (m/s)², and so on (docs/CAR_SYSTEM_NOTES.md §3.2).
//
// Every derived number is rounded to 12 significant figures. The Verona
// definitions hold their original values converted to SI, so they derive
// back to exactly the original numbers.

export const GRAVITY=9.81
export const AIR_DENSITY=1.225
export const WATTS_PER_HP=745.7
// Strada's heave stiffness per kg, in s⁻², at body frequency scale 1.
export const HEAVE_STIFFNESS=248

const {PI,sqrt}=Math
export const round=x=>+x.toPrecision(12)
const kmh=metresPerSecond=>metresPerSecond*3.6

// Road speed at redline in one gear, in km/h.
export function gearSpeed(redline,radius,ratio,finalDrive){
  return kmh(redline*PI/30*radius/(ratio*finalDrive))
}

// Overall ratios that reproduce gear speeds given in km/h at redline.
export function overallRatios(redline,radius,speeds){
  return speeds.map(speed=>redline*PI/30*radius/(speed/3.6))
}

// Body frequency scale from the four wheel rates (N/m), as Strada uses it:
// 1 is a heave natural frequency of √248 rad/s, about 2.5 Hz.
export function bodyFrequencyScale(springRate,mass){
  return sqrt(2*(springRate.front+springRate.rear)/(HEAVE_STIFFNESS*mass))
}

// Wheel rates (N/m) for a body frequency scale, split so that both axles
// have the same natural frequency.
export function springRatesFor(scale,mass,frontShare){
  const total=scale*scale*HEAVE_STIFFNESS*mass/2
  return {front:total*frontShare,rear:total*(1-frontShare)}
}

// Downforce area ClA (m²) for Strada's downforce in g per (m/s)², and back.
export const liftAreaFor=(aero,mass)=>aero*mass*GRAVITY*2/AIR_DENSITY
export const aeroFor=(liftArea,mass)=>AIR_DENSITY*liftArea/(2*mass*GRAVITY)

// Front axle share of the roll stiffness from wheel rates and tracks.
export function rollShare(springRate,antiRollBar,track){
  const front=(springRate.front+antiRollBar.front)*track.front**2/2
  const rear=(springRate.rear+antiRollBar.rear)*track.rear**2/2
  return front/(front+rear)
}

// How strongly the roll stiffness split shifts each axle's cornering
// stiffness: an axle carrying 10 % more of the roll moment than of the
// weight loses 5 % of its cornering stiffness (docs/CAR_SYSTEM_NOTES.md §6.6).
export const BALANCE_GAIN=.5
export function balanceFor(front,rear,trackFront,trackRear){
  return {front:round(front),rear:round(rear),
    cornerFront:round(1-BALANCE_GAIN*(front-1)),cornerRear:round(1-BALANCE_GAIN*(rear-1)),trackFront,trackRear}
}

// Simulation inputs that only some cars have. The Verona cars have none,
// so their tables stay exactly as they were.
function extras(car){
  const extra={}
  if(car.engine.type==='curve')extra.curve={
    rpm:car.engine.torqueCurve.map(point=>point[0]),torque:car.engine.torqueCurve.map(point=>point[1])
  }
  const track=car.dimensions.track
  if(track){
    const share=rollShare(car.suspension.springRate,car.suspension.antiRollBar,track),weight=car.mass.frontShare
    extra.balance=balanceFor(share/weight,(1-share)/(1-weight),track.front,track.rear)
  }
  if(car.suspension.bodyDamping!==1)extra.damping=car.suspension.bodyDamping
  // Effective mass of the spinning parts, per gear, as a factor on the car's
  // mass: 1 + (I_crank × (ratio / r)² + 4 × I_wheel / r²) / m.
  const crank=car.drivetrain.rotatingInertia??0,wheel=car.tyres.wheelInertia??0
  if(crank||wheel){
    const r=car.tyres.rear.radius,m=car.mass.kg
    extra.spinMass=car.drivetrain.gearRatios.map(ratio=>
      round(1+(crank*(ratio*car.drivetrain.finalDrive/r)**2+4*wheel/r**2)/m))
  }
  return extra
}

export function derive(car){
  const {engine,drivetrain,mass,tyres,suspension,dimensions,brakes,audio,model}=car
  const radius=tyres.rear.radius
  return {
    lineup:{
      name:car.displayName,year:String(car.year),type:car.description,
      power:round(engine.power/WATTS_PER_HP),weight:mass.kg,
      speed:round(kmh(car.performance.topSpeed)),grip:tyres.grip,
      edge:round(dimensions.width/2),tint:car.paint
    },
    setup:{
      wb:dimensions.wheelbase,radius,front:mass.frontShare,height:mass.cgHeight,
      inertia:round(mass.yawInertia/mass.kg),drive:drivetrain.frontTorqueShare,
      nose:dimensions.nose,tail:dimensions.tail,redline:engine.redline,
      gears:drivetrain.gearRatios.map(ratio=>round(gearSpeed(engine.redline,radius,ratio,drivetrain.finalDrive))),
      corner:tyres.corneringStiffness,aero:round(aeroFor(car.aero.liftArea,mass.kg)),
      delivery:engine.responseTime,spring:round(bodyFrequencyScale(suspension.springRate,mass.kg)),
      brakes:brakes.frontBias,lock:car.steering.maxAngle,boost:engine.torqueScale,
      ...extras(car)
    },
    upshift:drivetrain.upshiftTime,
    skimStart:round(kmh(tyres.aquaplaningSpeed)),
    patch:[model.hubOffset,model.frontAxle,model.rearAxle],
    brakeSet:{
      front:brakes.heatCapacity.front,rear:brakes.heatCapacity.rear,
      skin:brakes.cooling.skin,link:brakes.cooling.link,duct:brakes.cooling.duct,area:brakes.cooling.area,
      soft:brakes.fade.soft,hot:brakes.fade.hot,loss:brakes.fade.loss
    },
    raceNumber:car.raceNumber,
    sound:{
      rpm:engine.redline,lag:audio.lag,turbo:audio.turbo,spacing:audio.spacing,
      gain:audio.gain,mountArm:audio.mountArm,runner:audio.runner,teeth:audio.teeth
    },
  }
}
