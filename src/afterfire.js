// Afterfire: unburnt fuel lighting in a hot exhaust. It is heard and seen,
// and has no effect on the car. One model decides when it happens, so the
// engine sound and the exhaust flames agree:
//   crackle  0 to 1, how busily the exhaust crackles on a closed throttle
//   bangs    a running count of single bangs, bang the latest one's strength
// Bangs come from the ignition cut of a loaded upshift, the blip of a
// downshift and the rev limiter. Crackle follows a lift-off at high revs,
// strongest when the exhaust is hot from a hard run. A turbocharger takes
// some of the energy out of the gas, so turbo cars crackle less.
import {random,smooth,clamp} from './route.js'

const {exp,max,min}=Math
// Exhaust heat follows the engine's load, rising faster than it cools.
export const HEAT_RISE=1.3,HEAT_FALL=3.2
// A lift-off at high revs starts the crackle, which dies away over this time.
// The pedal is remembered this long, s: the game eases the throttle shut over
// a few frames, so a lift is a fall from a recent open throttle.
export const LIFT_FADE=1.25,LIFT_MEMORY=.35
// The gas never ignites in a cold or quiet exhaust, nor at low revs.
export const CRACKLE_REVS=[.38,.75]
// Single bangs are at least this far apart.
export const BANG_GAP=.07

export class Afterfire{
  constructor(seed=0x5eed1e){
    this.seed=seed
    this.enabled=true
    this.reset()
  }
  reset(){
    this.rng=random(this.seed)
    this.heat=0
    this.lift=0
    this.crackle=0
    this.bangs=0
    this.bang=0
    this.flames=[]
    this.gear=null
    this.throttle=0
    this.recent=0
    this.time=null
    this.carId=null
    this.since=Infinity
    this.limiter=0
  }
  // profile: {redline, turbo}. Time is the simulation's: crash slow
  // motion slows it, and a held shot stops it.
  step(s,profile){
    if(this.time!=null&&(s.time<this.time||s.carId!==this.carId))this.reset()
    const dt=this.time==null?0:Math.min(.1,s.time-this.time)
    this.time=s.time
    this.carId=s.carId
    const rev=clamp(s.rpm/profile.redline,0,1.1),gas=s.throttle||0
    const off=!this.enabled||s.wrecked||s.finished||s.gear<0
    if(dt>0){
      const load=gas*smooth(.25,.9,rev)
      this.heat+=(load-this.heat)*(1-exp(-dt/(load>this.heat?HEAT_RISE:HEAT_FALL)))
      this.lift*=exp(-dt/LIFT_FADE)
      this.recent*=exp(-dt/LIFT_MEMORY)
      this.since+=dt
    }
    this.recent=max(this.recent,gas)
    if(off){
      this.crackle=0
      this.gear=s.gear
      this.throttle=gas
      return
    }
    const r=this.rng
    if(this.recent>.45&&gas<.15&&rev>CRACKLE_REVS[0]){this.lift=1;this.recent=0}
    if(this.gear!=null&&s.gear!==this.gear&&this.gear>0&&s.gear>0){
      if(s.gear>this.gear){
        // The ignition cut of a loaded upshift sends fuel into the pipe.
        if(gas>.55&&rev>.7&&r()<.9)this.fire((.5+.5*smooth(.7,.98,rev))*(.75+.25*min(1,this.heat*1.6)),'shift')
      }else{
        // A blip on the way down adds fuel and leaves the throttle shut.
        this.lift=max(this.lift,.9)
        this.heat=max(this.heat,.4)
        if(rev>.45&&r()<.55)this.fire(.35+.3*rev,'blip')
      }
    }
    // Each cut of the limiter can light what the skipped firing left.
    if(rev>.985&&gas>.8){
      this.limiter-=dt
      if(this.limiter<=0){
        this.limiter=.11+.09*r()
        if(r()<.7)this.fire(.35+.2*r(),'limiter')
      }
    }else this.limiter=0
    const closed=1-smooth(.06,.22,gas)
    this.crackle=closed*smooth(CRACKLE_REVS[0],CRACKLE_REVS[1],rev)*min(1,this.heat*1.7)*
      max(this.lift,.15)*(profile.turbo?.6:1)
    this.gear=s.gear
    this.throttle=gas
  }
  fire(strength,kind){
    if(this.since<BANG_GAP)return
    this.since=0
    this.bangs++
    this.bang=clamp(strength,0,1)
    if(this.flames.length<16)this.flames.push({strength:this.bang,kind})
  }
  // The flames take the bangs since they last drew.
  take(){
    const out=this.flames
    this.flames=[]
    return out
  }
  // Packet slots 111 to 113 of src/sonic-state.js.
  write(p){
    p[111]=this.crackle
    p[112]=this.bangs
    p[113]=this.bang
  }
}
