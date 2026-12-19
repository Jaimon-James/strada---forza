import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {Euler,Matrix4,Quaternion,Vector3} from 'three'
import {applyCar,bodies} from '../src/cars/index.js'
import {Motor,vehicleData} from '../src/motor.js'
import {Drive} from '../src/drive.js'
import {makeGauge} from './fender-gauge.js'

// Local development only. The original bodies that art/coachwork_local.py
// builds for the local cars must fit their cars as well as the Verona bodies
// fit theirs. Skipped when local-assets/cars has no car with its own body.
const root=new URL('../local-assets/cars/',import.meta.url)
const read=url=>JSON.parse(readFileSync(url,'utf8'))
const entries=existsSync(new URL('index.json',root))?read(new URL('index.json',root)).cars
  .map(({id})=>({id,spec:read(new URL(`${id}/spec.json`,root))}))
  .filter(({id,spec})=>spec.model?.body&&existsSync(new URL(`${id}/${spec.model.body}.car`,root))):[]
const skip=entries.length?false:'no local car has its own body'

const models=[]
if(!skip){
  const original=globalThis.fetch
  globalThis.fetch=async path=>new Response(await readFile(new URL(
    String(path).startsWith('/local-assets/')?'..'+path:'../public/'+path,import.meta.url)))
  try{
    for(const {id,spec} of entries){
      applyCar(spec)
      const url=`/local-assets/cars/${id}/${spec.model.body}`
      bodies[spec.slot]={url,info:read(new URL(`${id}/${spec.model.body}.json`,root))}
      models.push({spec,info:bodies[spec.slot].info,full:await vehicleData(spec.slot),lite:await vehicleData(spec.slot,true)})
    }
  }finally{globalThis.fetch=original}
}

const {abs,max,min,hypot}=Math
const near=(a,b,tol,what)=>assert.ok(abs(a-b)<tol,`${what}: ${a} differs from ${b}`)

test('Each own body matches its spec, its sidecar and its car frame',{skip},()=>{
  for(const {spec,info,full,lite} of models){
    assert.match(info.paint?.hex??'',/^#[0-9a-f]{6}$/,info.design+' carries its design colour')
    assert.ok(typeof info.paint.name==='string'&&info.paint.name.length<24,info.design+' names its colour')
    for(const data of [full,lite]){
      const what=`${info.design}${data.lite?' lite':''}`
      assert.ok(data.local===info,what+' carries its sidecar')
      near(data.offset,spec.model.hubOffset,1e-4,what+' hub')
      near(data.front,spec.model.frontAxle,1e-4,what+' front axle')
      near(data.rear,spec.model.rearAxle,1e-4,what+' rear axle')
      near(data.radius,spec.tyres.rear.radius,1e-4,what+' rear radius')
      near(data.frontRadius,spec.tyres.front.radius,1e-4,what+' front radius')
      data.body.computeBoundingBox()
      const {min:lo,max:hi}=data.body.boundingBox
      near(hi.z,spec.dimensions.tail,.03,what+' tail')
      near(-lo.z,spec.dimensions.nose,.03,what+' nose')
      // A designed body is exactly symmetric; a model you supplied may not
      // be (two different mirrors, say), within a few centimetres.
      const designed=info.source!=='model'
      near(hi.x,-lo.x,designed?.002:.03,what+' symmetry')
      // A mirror reaches past the bodywork beneath it by its arm and housing.
      // Measured locally: a design's wing may swell to full width under it.
      const [,y0,y1,z0,z1]=info.housing,q=data.body.attributes.position
      let mirror=0,side=0
      for(let k=0;k<q.count;k++){
        const x=abs(q.getX(k)),y=q.getY(k),z=q.getZ(k)
        if(z<z0||z>z1)continue
        if(y>=y0-.02&&y<=y1+.02)mirror=max(mirror,x)
        else if(y>.3&&y<y0-.06)side=max(side,x)
      }
      if(designed)assert.ok(mirror-side>.08&&mirror-side<.2,`${what}: mirror reaches ${(mirror-side).toFixed(3)} m past the body beneath it`)
      else assert.ok(mirror-side>.01,`${what}: the mirror housing holds no mirror`)
      // A model keeps its own stance: only its splitter may sit this low.
      assert.ok(lo.y>(designed?.1:.03),what+' ground clearance')
      let roof=0
      const p=data.body.attributes.position
      for(let k=0;k<p.count;k++)if(abs(p.getX(k))<.05&&abs(p.getZ(k))<.4)roof=max(roof,p.getY(k))
      near(roof,info.height,.02,what+' roof')
    }
    assert.ok(full.calipers,info.design+' calipers are separable')
  }
})

// The two tests below check the rules a designed body is drawn to. A model
// you supplied keeps its own wheel arches and stance.
const designs=models.filter(({info})=>info.source!=='model')
const skipDesigns=skip||(designs.length?false:'no designed body')

test('Every tyre sits inside the body and clear of its arch',{skip:skipDesigns},()=>{
  for(const {info,full:data} of designs){
    const rim=data.wheel.attributes.position,p=data.body.attributes.position
    let half=0
    for(let j=0;j<rim.count;j++)half=max(half,abs(rim.getX(j)))
    for(const [z,r,hub,scale] of [[data.rear,data.radius,data.offset,1],
      [data.front,data.frontRadius,info.frontHub,info.wheel.frontWidthScale]]){
      const outer=hub+half*scale
      assert.ok(outer<info.halfWidth,`${info.design}: tyre face ${outer} outside ${info.halfWidth}`)
      let arch=Infinity
      for(let j=0;j<p.count;j++){
        if(abs(p.getX(j))<outer-.009||abs(p.getZ(j)-z)>.7)continue
        arch=min(arch,hypot(p.getY(j)-r,p.getZ(j)-z))
      }
      assert.ok(arch>r+.02&&arch<r+.16,`${info.design} arch radius ${arch} around a ${r} m tyre`)
    }
  }
})

test('Headlamps, tail, brake and reversing lamps and the plate sit where the shader lights them',{skip},()=>{
  for(const {info,full,lite} of models){
    for(const data of [full,lite]){
      const {position:p,finish:f}=data.body.attributes
      const found=[new Set(),new Set()]
      for(let i=0;i<p.count;i++){
        const tag=f.getX(i),x=p.getX(i),y=p.getY(i),z=p.getZ(i),side=found[Number(x>0)]
        if(tag===12&&z>1.6&&abs(x)<.31)side.add('plate')
        if(tag===8||tag===9)assert.ok(z>1.6,`${info.design}: tail lamp at z ${z}`)
        if(abs(x)<.31)continue
        if(tag===10){
          if(z<0){
            assert.ok(z< -1.38,`${info.design}: headlamp at z ${z} is not lit as one`)
            side.add('headlamp')
          }else side.add('reverse')
        }
        if(tag===8)side.add('brake')
        if(tag===9)side.add('tail')
      }
      // A model you supplied carries no Strada registration plate. Its tail
      // lamps may also be its brake lamps: the tail finish brightens under
      // braking, so a separate brake-only finish is optional there.
      const model=info.source==='model'
      for(const side of found){
        if(model&&side.has('tail'))side.delete('brake')
        assert.deepEqual(side,new Set(model?['headlamp','reverse','tail']:['plate','headlamp','reverse','brake','tail']),info.design)
      }
    }
  }
})

test('Tyre shoulders clear the fenders of each own body under braking and full lock',{skip:skipDesigns},t=>{
  for(const {info,full:data} of designs){
    const car=new Motor(data,{},'',0),measure=makeGauge(data,info.frontHub),s=new Drive()
    const axles=[{count:0,over:0},{count:0,over:0}],relative=new Matrix4()
    s.trafficEnabled=false
    s.select(data.id)
    for(const [speed,turn,brake,steps] of [[46,0,1,80],[12,-1,.88,55],[12,1,.88,55]]){
      s.reset(0)
      s.vel=speed
      s.rpm=max(970,s.setRatio(true))
      s.assist='sport'
      for(let i=0;i<steps;i++){
        s.tick({throttle:0,turn,hand:0,brake})
        car.pose(s.rearWheel,s.steer,s.pitch,s.roll,s.heave,0,0,0,s.frontWheel,s.ride)
        car.updateMatrixWorld()
        const inverse=car.shell.matrix.clone().invert()
        for(const [n,w] of car.rims.entries()){
          const axle=n<2?data.rear:data.front
          measure(relative.multiplyMatrices(inverse,w.matrix),w.userData.radius,axle,axles[n>>1],n<2?data.offset:info.frontHub)
        }
      }
    }
    t.diagnostic(info.design+' | '+['rear','front'].map((name,i)=>
      `${name} ${axles[i].count} samples, over ${(axles[i].over*1000).toFixed(2)} mm`).join(' | '))
    assert.ok(axles[0].count+axles[1].count>2000,info.design+': too few tyre samples')
    for(const [i,stats] of axles.entries()){
      const name=info.design+(i?' front':' rear')
      assert.ok(stats.over<.003,`${name}: a tyre passes ${(stats.over*1000).toFixed(1)} mm outside its fender`)
    }
    car.material.dispose()
  }
})
