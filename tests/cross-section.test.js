import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
const {crossSection,stripHeight,paintCover,laneTrack,laneGLSL,MAIN,CAMBER,BARRIER}=await import('../src/cross-section.js')

const root=fileURLToPath(new URL('..',import.meta.url))
function onMap(id,body){
  const out=execFileSync(process.execPath,['--input-type=module','-e',body],{cwd:root,env:{...process.env,STRADA_MAP:id},encoding:'utf8'})
  return JSON.parse(out.trim().split('\n').at(-1))
}
const wide={lanes:3,lane:3.6,median:1.2,shoulder:2.4,dash:[3,12]}

test('The main cross-section keeps the old constants exactly',()=>{
  assert.equal(crossSection(undefined),MAIN)
  assert.equal(MAIN.pave,4.25)
  assert.equal(MAIN.rail,4.68)
  assert.equal(MAIN.widen,0)
  assert.equal(MAIN.barrier,0)
  assert.deepEqual([...MAIN.columns],[0,2.36,3.96,4.585])
  // The strip height is the straight line between columns that the
  // roadworks and the tyre casing used to write out by hand.
  for(const x of [3.96,4.1,4.187,4.4,4.585])
    assert.equal(stripHeight(MAIN,x),-.00117*(3.96*3.96+(x-3.96)*(3.96+4.585)))
  assert.equal(laneTrack(MAIN,2.5),2.5)
})

test('A wide cross-section places its lines, lanes, edge and rail',()=>{
  const w=crossSection(wide)
  assert.equal(w.edgeLine,12)
  assert.equal(w.pave,14.4)
  assert.ok(Math.abs(w.rail-14.83)<1e-12)
  assert.ok(Math.abs(w.widen-10.15)<1e-12)
  assert.deepEqual(w.centres.map(c=>+c.toFixed(6)),[3,6.6,10.2])
  assert.deepEqual(w.lines.map(l=>[l.at,l.dashed]),[[1.2,false],[4.8,true],[8.4,true],[12,false]])
  for(const {at} of w.lines)assert.ok(w.columns.some(c=>Math.abs(c-at)<1e-9||Math.abs(c-at-.023)<1e-9),`a column at the line ${at}`)
  for(let i=1;i<w.columns.length-1;i++)assert.ok(w.columns[i]-w.columns[i-1]<=2.4+1e-9,'columns at most 2.4 m apart in the lanes')
  assert.ok(Math.abs(w.columns.at(-1)-(14.4+.335))<1e-12)
  // A median carries the barrier; a centre line does not.
  assert.equal(w.barrier,.305)
  assert.equal(crossSection({...wide,median:0}).barrier,0)
  // The New Jersey shape: 813 mm tall, 610 mm foot, 152 mm top.
  assert.equal(BARRIER.at(-1)[1],.813)
  assert.equal(2*BARRIER[0][0],.61)
  assert.equal(2*BARRIER.at(-1)[0],.152)
  // The strip follows the camber exactly at every column.
  for(const c of w.columns)assert.ok(Math.abs(stripHeight(w,c)-CAMBER*c*c)<1e-12)
})

test('Paint sits on the lines and dashes leave gaps',()=>{
  const w=crossSection(wide)
  assert.equal(paintCover(w,12,0),1,'solid outer edge line')
  assert.equal(paintCover(w,-1.2,40),1,'solid inner edge line on both sides')
  assert.equal(paintCover(w,4.8,0),1,'dash painted')
  assert.equal(paintCover(w,4.8,6),0,'dash gap')
  assert.equal(paintCover(w,3,0),0,'lane centre clear')
  assert.equal(laneTrack(w,1.2),0)
  assert.ok(Math.abs(laneTrack(w,4.79)-3.937)<.02,'each lane spans the main lane frame')
  assert.equal(laneTrack(w,13),0,'no wheel tracks on the shoulder')
  const glsl=laneGLSL(w)
  for(const at of ['1.2','4.8','8.4','12.'])assert.ok(glsl.includes(`abs(x-${at})`),`the shader paints ${at}`)
})

test('Bad cross-sections are refused',()=>{
  assert.throws(()=>crossSection({...wide,lanes:2.5}),/whole number/)
  assert.throws(()=>crossSection({...wide,lane:9}),/road.lane must be/)
  assert.throws(()=>crossSection({...wide,dash:[5,4]}),/paint shorter than period/)
  assert.throws(()=>crossSection({...wide,median:.4}),/fit the barrier/)
})

test('A wide map moves the edge, verge, signs, hardware and shaders out',()=>{
  const script=`
    const r=await import('./src/route.js')
    const {cuts}=await import('./src/verge-ground.js')
    const {offsets}=await import('./src/crinale.js')
    const {drainLane,buttonLane}=await import('./src/road-detail.js')
    const {roadSigns}=await import('./src/sign-sites.js')
    const {roadData}=await import('./src/road.js')
    const u=new Proxy({},{get:(t,k)=>t[k]??={value:null},has:()=>true})
    const road=(await import('./src/surface.js')).surfaceMaterials(u).road.fragmentShader
    const uv=roadData(400).find(p=>p.name==='road').packet.uv
    const columns=[...new Set(Array.from({length:uv.length/2},(_,i)=>+uv[2*i].toFixed(4)))].sort((a,b)=>a-b)
    console.log(JSON.stringify({pave:r.PAVE,rail:r.RAIL,widen:r.WIDEN,custom:r.customRoad,firstCut:cuts[0],nearFar:offsets[11],
      drainLane,buttonLane,signs:roadSigns.length,closestSign:Math.min(...roadSigns.map(s=>Math.abs(s.x))),
      columns,ownLines:road.includes('paintLines('),oldLines:road.includes('abs(x-3.937)')}))`
  const main=onMap('',script)
  assert.equal(main.widen,0)
  assert.equal(main.custom,false)
  assert.equal(main.firstCut,4.235)
  assert.equal(main.drainLane,4.187)
  assert.deepEqual(main.columns,[-4.585,-3.96,-2.36,0,2.36,3.96,4.585])
  assert.equal(main.ownLines,false)
  assert.equal(main.oldLines,true)
  const prova=onMap('prova',script)
  assert.equal(prova.custom,false,'a map without a cross-section keeps the main road')
  assert.equal(prova.oldLines,true)
  const larga=onMap('larga',script)
  const W=larga.widen
  assert.ok(Math.abs(W-10.15)<1e-9)
  assert.equal(larga.pave,14.4)
  assert.equal(larga.custom,true)
  assert.ok(Math.abs(larga.firstCut-(4.235+W))<1e-9,'the verge starts past the new edge')
  assert.ok(Math.abs(larga.nearFar-(4.54+W))<1e-9,'the far terrain moves out with it')
  assert.ok(Math.abs(larga.drainLane-(4.187+W))<1e-9)
  assert.ok(Math.abs(larga.buttonLane-(4.056+W))<1e-9)
  assert.ok(larga.signs>0&&larga.closestSign>larga.pave,'signs stand past the pavement')
  assert.ok(larga.columns.includes(-14.735)&&larga.columns.includes(14.735)&&larga.columns.includes(4.8))
  assert.equal(larga.ownLines,true)
  assert.equal(larga.oldLines,false)
})

test('A divided road has a median barrier that turns cars and debris back',()=>{
  const script=`
    const r=await import('./src/route.js')
    const {roadData}=await import('./src/road.js')
    const {Drive,TICK}=await import('./src/drive.js')
    const {barrierContact}=await import('./src/contact.js')
    const {ballistic,release,advance}=await import('./src/debris.js')
    const d=410,c=r.roadPoint(d,0,0)
    // Vertices of the barrier's top, 813 mm over the centreline.
    const hard=roadData(400).find(p=>p.name==='hard').packet.position
    let top=0
    for(let i=0;i<hard.length;i+=3)
      if(Math.hypot(hard[i]-c.x,hard[i+2]-c.z)<.4&&Math.abs(hard[i+1]-c.y-.813)<.01)top++
    const drive=()=>{
      const events=[]
      const s=new Drive((kind,data)=>events.push({kind,data}))
      s.trafficEnabled=false
      s.select(0)
      s.reset(d,'drive')
      return {s,hits:()=>events.filter(e=>e.kind==='impact').map(e=>e.data)}
    }
    // A car 55 mm into the barrier's foot, sliding toward it.
    const pressed=[-1,1].map(side=>{
      const {s,hits}=drive()
      Object.assign(s,{vel:25,yaw:0,rot:0,l:side*(r.carriageway.barrier+s.car.edge-.055),sideVel:-side*1.6})
      barrierContact(s)
      const [hit]=hits()
      return {side,gap:Math.abs(s.l)-s.car.edge,sideVel:s.sideVel,vel:s.vel,hit:hit&&{side:hit.side,x:hit.point[0],nx:hit.normal[0],traffic:hit.traffic}}
    })
    // A car steered into it at speed stays on its own side.
    const {s,hits}=drive()
    Object.assign(s,{vel:30,l:3,yaw:-.08})
    let lowest=Infinity
    for(let i=0;i<Math.round(1.5/TICK);i++){
      s.tick({throttle:.3,turn:-.3})
      lowest=Math.min(lowest,s.l-s.car.edge)
    }
    const steered={lowest,l:s.l,hits:hits().length,side:hits()[0]?.side}
    // Chips thrown at the centreline, low and high.
    const chips=[]
    for(const side of [-1,1])for(const y of [.3,1.2]){
      const p=Object.assign(ballistic(),{radius:.011,luminance:1,gravity:0,drag:0,age:0,life:2})
      r.roadPoint(d,side*.8,y,p.p)
      const h=r.heading(d)
      p.v.set(Math.cos(h),0,Math.sin(h)).multiplyScalar(-side*9)
      release(p,d)
      advance(p,.15)
      chips.push({side,y,l:p.ground.l,v:p.v.x*Math.cos(h)+p.v.z*Math.sin(h)})
    }
    console.log(JSON.stringify({barrier:r.carriageway.barrier,top,pressed,steered,chips}))`
  const larga=onMap('larga',script)
  assert.equal(larga.barrier,.305)
  assert.ok(larga.top>=4,'the barrier is in the road mesh')
  for(const {side,gap,sideVel,vel,hit} of larga.pressed){
    assert.ok(hit&&!hit.traffic,'the barrier reports a contact')
    assert.equal(hit.side,-side,'on the side of the car facing the centre')
    assert.ok(hit.x*-side>.8&&hit.nx*-side>.96)
    // The hull stands 11 mm inside the car's edge.
    assert.ok(gap>.305-.015,'pushed out of the foot')
    assert.ok(sideVel*-side<1.6,'the slide toward the barrier is checked')
    assert.ok(vel>23&&vel<=25)
  }
  assert.ok(larga.steered.hits>0&&larga.steered.side===-1)
  assert.ok(larga.steered.l>0&&larga.steered.lowest>.305-.06,'the car never crosses the barrier')
  for(const {side,y,l,v} of larga.chips){
    if(y<.813){
      assert.ok(l*side>.305,'a low chip bounces back')
      assert.ok(v*side>0)
    }else assert.ok(l*side< -.4,'a high chip flies over')
  }
  for(const id of ['','prova']){
    const plain=onMap(id,script)
    assert.equal(plain.barrier,0)
    assert.equal(plain.top,0)
    for(const {hit} of plain.pressed)assert.equal(hit,undefined,'no barrier on an undivided road')
    for(const {side,l} of plain.chips)assert.ok(l*side< -.4,'chips cross the centre line')
  }
})
