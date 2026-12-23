// Flames from the exhaust outlets when the afterfire (src/afterfire.js)
// bangs or crackles. They burn with the crash fire's clouds and glow
// (src/crash-shaders.js). Each flame lives in the body's frame and is placed
// in the world from the body every frame, so it stays at its pipe at any
// speed, blown back by the gas leaving the tailpipe.
import * as T from 'three'
import {exhaustPasses,exhaustLimits} from './crash-shaders.js'
import {random,smooth} from './route.js'

const {max,exp,PI}=Math
const V=T.Vector3
// Gas leaves the pipe at this speed behind the car, m/s, and each puff of
// flame burns for this long, s. A bang is a jet that keeps burning at the
// pipe for JET_TIME (the weakest to the strongest bang), s, fed at JET_RATE
// puffs a second; a crackle is a short tongue.
export const FLAME_SPEED=[7,13],FLAME_LIFE=[.07,.13],JET_TIME=[.07,.17],JET_RATE=70,FLAME_BORE=.045
// Outlets for a body that names none: two pipes low at the tail, m.
export function fallbackOutlets(tail){
  return [[-.45,.3,tail-.04,.05],[.45,.3,tail-.04,.05]]
}

export class ExhaustFlames{
  constructor(scene,u){
    this.root=new T.Group()
    this.root.name='Exhaust flames'
    this.root.visible=false
    // A bang does not light the road: no heat spot.
    this.heat=new T.Vector4(0,0,0,0)
    this.plane=new T.Vector4(0,1,0,0)
    this.draws=exhaustPasses(u,this.heat,this.plane)
    this.root.add(this.draws.clouds.mesh,this.draws.halos.mesh)
    scene.add(this.root)
    this.rng=random(0x7a11f1e)
    this.flames=[]
    this.glows=[]
    this.jets=[]
    this.carry=0
    this.time=null
    this.distance=null
    this.world=new V()
    this.up=new V()
    this.origin=new V()
  }
  reset(){
    this.time=this.distance=null
    this.flames.length=0
    this.glows.length=0
    this.jets.length=0
    this.carry=0
    this.draws.clouds.upload(0)
    this.draws.halos.upload(0)
    this.root.visible=false
  }
  spawn(o,size,power){
    const r=this.rng,[x,y,z,radius,up=0]=o
    if(this.flames.length>=exhaustLimits.clouds)this.flames.shift()
    const speed=FLAME_SPEED[0]+(FLAME_SPEED[1]-FLAME_SPEED[0])*r()
    // Out of the pipe: straight back, or up for a pipe through the bodywork,
    // where the air over the car bends the flame back. A narrow pipe still
    // shows a flame of FLAME_BORE at least.
    const back=1-up,rise=.25+.7*r(),bore=max(radius,FLAME_BORE)
    this.flames.push({
      p:new V(x+(r()-.5)*radius,y+.02*up+(r()-.5)*radius*back,z+.02*back+(r()-.5)*radius*up),
      v:new V((r()-.5)*1.2+x*.6,rise*back+.45*speed*up,speed*back+.35*speed*up),
      radius:bore*(1.6+1.4*r())*size,
      life:FLAME_LIFE[0]+(FLAME_LIFE[1]-FLAME_LIFE[0])*r(),
      age:0,heat:(1.15+.5*r())*power,seed:15*r(),aspect:1.5+.5*r(),angle:(r()-.5)*.3,spin:(r()-.5)*.6
    })
  }
  // outlets: [x, y, z, radius] in the body frame (+Z behind the car).
  // Time is the simulation's, so flames hold still in a held shot.
  update(s,car,afterfire,outlets){
    const shell=car?.shell
    if(!shell||!outlets?.length){if(this.root.visible||this.time!==null)this.reset();afterfire.take();return}
    const t=s.time??0,elapsed=t-(this.time??t)
    // A rewind, a restart or a route jump leaves no flame behind.
    if(this.time!==null&&(elapsed<-1e-5||elapsed>.35||Math.abs(s.d-this.distance)>max(13,elapsed*132+4)))this.reset()
    const dt=max(0,t-(this.time??t))
    this.time=t
    this.distance=s.d
    const r=this.rng
    for(const {strength} of afterfire.take()){
      const time=JET_TIME[0]+(JET_TIME[1]-JET_TIME[0])*strength,size=.85+.7*strength,power=.8+.4*strength
      for(const o of outlets){
        // The first puffs light at once; the jet feeds the rest.
        for(let i=0,n=2+Math.round(2*strength);i<n;i++)this.spawn(o,size,power)
        this.jets.push({o,left:time,size,power,carry:0})
        if(this.glows.length<exhaustLimits.halos)
          this.glows.push({o,age:0,life:time+.05,radius:(.4+.35*strength)*o[3]/.05,power:.35+.5*strength})
      }
    }
    if(dt>0){
      for(const j of this.jets){
        j.carry+=Math.min(dt,j.left)*JET_RATE
        j.left-=dt
        while(j.carry>=1){j.carry--;this.spawn(j.o,j.size*(.8+.2*r()),j.power)}
      }
      this.jets=this.jets.filter(j=>j.left>0)
      // A crackling pipe shows a short tongue of flame now and then.
      this.carry+=dt*afterfire.crackle*16
      while(this.carry>=1){
        this.carry--
        if(r()<.65)this.jets.push({o:outlets[Math.floor(r()*outlets.length)],left:.025+.03*r(),size:.5+.35*r(),power:.75,carry:1})
      }
      for(const f of this.flames){f.age+=dt;f.p.addScaledVector(f.v,dt);f.v.multiplyScalar(exp(-2.2*dt))}
      for(const g of this.glows)g.age+=dt
      this.flames=this.flames.filter(f=>f.age<f.life)
      this.glows=this.glows.filter(g=>g.age<g.life)
    }
    const any=this.flames.length>0||this.glows.length>0||this.jets.length>0
    this.root.visible=any
    if(!any){this.draws.clouds.upload(0);this.draws.halos.upload(0);return}
    shell.updateWorldMatrix(true,false)
    const m=shell.matrixWorld
    // The road beneath the car: the body's own ground plane.
    this.up.setFromMatrixColumn(m,1).normalize()
    this.origin.setFromMatrixPosition(m)
    const floor=-this.up.dot(this.origin)
    this.plane.set(this.up.x,this.up.y,this.up.z,floor)
    const world=this.world
    let a=this.draws.clouds.data,i=0
    for(const f of this.flames){
      const t=f.age/f.life
      const heat=f.heat*(1-smooth(.084,.8,t))
      if(heat<.082)continue
      world.copy(f.p).applyMatrix4(m)
      world.toArray(a,i)
      a[i+3]=f.radius*(.541+.61*Math.sin(t*PI))
      a[i+4]=f.seed;a[i+5]=f.age;a[i+6]=f.aspect;a[i+7]=f.angle+f.age*f.spin
      a[i+8]=.95*smooth(0,.061,t)*(1-smooth(.514,1,t))
      a[i+9]=heat;a[i+10]=.35;a[i+11]=1
      a[i+12]=this.up.x;a[i+13]=this.up.y;a[i+14]=this.up.z;a[i+15]=floor
      i+=16
    }
    this.draws.clouds.upload(i/16)
    a=this.draws.halos.data;i=0
    for(const g of this.glows){
      const t=g.age/g.life,[x,y,z,,up=0]=g.o
      world.set(x,y+.03*up,z+.03*(1-up)).applyMatrix4(m)
      world.toArray(a,i)
      a[i+3]=g.radius*(.886+.31*t)
      a[i+4]=g.power*(1-t)*(1-t);a[i+5]=1
      i+=6
    }
    this.draws.halos.upload(i/6)
  }
  dispose(){
    this.reset()
    this.root.removeFromParent()
    this.draws.clouds.dispose()
    this.draws.halos.dispose()
  }
}
