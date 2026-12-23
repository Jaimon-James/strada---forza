import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('..',import.meta.url))
const {maps,requestedMap,chosenMap,WORKER_PREFIX}=await import('../src/maps/index.js')
const {checkMap,checkProfile,ROUTE_PAD}=await import('../src/maps/schema.js')

// Runs a script in a fresh Node with a map chosen: route.js reads the
// choice once, when it loads.
function onMap(id,body){
  const out=execFileSync(process.execPath,['--input-type=module','-e',body],{cwd:root,env:{...process.env,STRADA_MAP:id},encoding:'utf8'})
  return JSON.parse(out.trim().split('\n').at(-1))
}

test('The main route is built exactly as before the map system',{skip:process.env.STRADA_MAP?'a map is chosen':false},async()=>{
  const r=await import('../src/route.js')
  assert.equal(r.mainRoute,true)
  assert.equal(r.mapId,null)
  assert.equal(r.LENGTH,24000)
  assert.equal(r.savePrefix,'strada-passo-sera','saved times and ghosts keep their keys')
  const h=createHash('sha256'),v=new Float64Array(9),p={set(x,y,z){this.x=x;this.y=y;this.z=z;return this}}
  for(let d=-1599;d<=r.LENGTH+1599;d++){
    r.roadPoint(d,0,0,p)
    v.set([p.x,p.y,p.z,r.heading(d),r.grade(d),r.curve(d),r.bank(d),r.altitude(d),0])
    h.update(new Uint8Array(v.buffer))
  }
  // Recorded from the route tables before src/maps/ existed.
  assert.equal(h.digest('hex'),'eb07ab0bf395f2652def9545f45518a2c12ddd2ab9662be6616f75fe17f59948')
  const t=createHash('sha256'),y=new Float64Array(1)
  for(let d=-400;d<=r.LENGTH+400;d+=7)for(const l of [-170,-90,-40,-31,-12,-5,-4.3,0,4.3,5,9,18,26,60,200]){
    y[0]=r.terrainHeight(d,l);t.update(new Uint8Array(y.buffer))
  }
  assert.equal(t.digest('hex'),'81569888fb692de12eb827b815e6f41bc86b30a17ff2f459181accac38e82f13')
})

test('The map choice comes from the address, the worker name or STRADA_MAP',()=>{
  const page=search=>({location:{search}})
  assert.equal(requestedMap(page('?map=prova'),true),'prova')
  assert.equal(requestedMap(page('?map=prova'),false),null,'the public build ignores ?map')
  assert.equal(requestedMap(page('?diagnostics'),true),null)
  const worker=name=>({WorkerGlobalScope:class{},name})
  assert.equal(requestedMap(worker(WORKER_PREFIX+'prova'),false),'prova','the worker hears the map from its name')
  assert.equal(requestedMap(worker(''),false),null)
  assert.equal(requestedMap({process:{versions:{node:'24'},env:{STRADA_MAP:'prova'}}}),'prova')
  assert.equal(requestedMap({process:{versions:{node:'24'},env:{}}}),null)
})

test('An unknown map drives the main route',t=>{
  const warn=t.mock.method(console,'warn',()=>{})
  assert.equal(chosenMap('nowhere'),null)
  assert.equal(chosenMap('constructor'),null)
  assert.equal(warn.mock.callCount(),2)
  assert.equal(chosenMap(null),null)
})

test('Every map passes the map check',()=>{
  for(const map of Object.values(maps)){
    checkMap(map)
    checkProfile(map,map.profile())
  }
})

test('The map check names what is wrong',()=>{
  const map=maps.prova
  const bad=(change,message)=>assert.throws(()=>checkMap({...map,...change}),message)
  bad({id:'Prova'},/lower-case/)
  bad({length:3000},/whole number of stages/)
  bad({stages:map.stages.slice(1)},/one entry per stage/)
  bad({stages:[map.stages[0],{...map.stages[1],start:1500}]},/must start at 1600/)
  bad({finish:'Traguardo'},/can't draw "G"/)
  bad({features:{tunnels:[[900,1000],[950,1100]]}},/sorted, with no overlaps/)
  bad({features:{lakes:[]}},/unknown feature list/)
  bad({terrain:undefined},/terrain/)
  bad({flags:{snow:true}},/unknown flag/)
  bad({length:11200,stage:1600,stages:Array.from({length:7},(_,i)=>({name:'Arrivo',label:'',start:i*1600}))},/at most 6 stages/)
  const short={...map,profile:()=>({...map.profile(),heading:[[-100,0],[200,0]]})}
  assert.throws(()=>checkProfile(short,short.profile()),new RegExp(`from ${-ROUTE_PAD}`))
})

test('A chosen map replaces the route, its lists and its far terrain',()=>{
  const got=onMap('prova',`
    const r=await import('./src/route.js')
    const {surveyCrinale,total}=await import('./src/crinale.js')
    const {faces}=await import('./src/sign-layout.js')
    let k=0,g=0
    for(let d=-1500;d<=r.LENGTH+1500;d++){k=Math.max(k,Math.abs(r.curve(d)));g=Math.max(g,Math.abs(r.grade(d)))}
    const seam=Math.max(...[0,800,1600,2400,3200].map(d=>Math.abs(r.terrainHeight(d,r.PAVE)-(r.roadPoint(d,r.PAVE).y-.038))))
    const far=surveyCrinale()
    console.log(JSON.stringify({main:r.mainRoute,id:r.mapId,save:r.savePrefix,length:r.LENGTH,stage:r.STAGE,
      stages:r.sections.map(s=>s.name),finish:r.finishName,start:r.roadPoint(0).toArray(),
      lists:[r.tunnels,r.bridges,r.towns,r.creeks,r.forests].map(l=>l.length),drift:r.drift(17000,6),
      radius:1/k,grade:g,seam,far:far.length===total&&far.every(Number.isFinite),
      plates:faces.filter(f=>f?.kind==='direction').map(f=>f.label)}))`)
  assert.equal(got.main,false)
  assert.equal(got.id,'prova')
  assert.equal(got.save,'strada-map-prova','a map saves apart from the main route')
  assert.equal(got.length,3200)
  assert.equal(got.stage,1600)
  assert.deepEqual(got.stages,['Pista di Prova','Rettilineo'])
  assert.equal(got.finish,'Arrivo')
  assert.deepEqual(got.start.map(v=>+v.toFixed(6)),[0,40,0])
  assert.deepEqual(got.lists,[0,0,0,0,0],'no main-route features on a map')
  assert.equal(got.drift,0,'no snow drifts from the main route')
  assert.ok(got.radius>=57,`tightest radius ${got.radius} m`)
  assert.ok(got.grade<=.124,`steepest grade ${got.grade}`)
  assert.ok(got.seam<.01,`terrain meets the road edge within ${got.seam} m`)
  assert.ok(got.far,'the far terrain is surveyed from the map')
  assert.deepEqual(got.plates,['RETTILINEO','ARRIVO'])
})

test("A map builds its road and scenery with none of the main route's places",()=>{
  const script=`
    const r=await import('./src/route.js')
    const {roadData}=await import('./src/road.js')
    const {scatter}=await import('./src/scatter.js')
    const {cascadeClearing,FALL}=await import('./src/falls-site.js')
    const {markerSite}=await import('./src/alpine.js')
    const {drainAt}=await import('./src/road-detail.js')
    const kinds=new Set(),counts=[]
    for(let i=-20;i<=Math.ceil(r.LENGTH/r.CHUNK)+20;i++){
      for(const {name} of roadData(i*r.CHUNK))kinds.add(name)
      counts.push(scatter(i).length)
    }
    let poles=0
    for(let d=16000;d<18400;d++)if(markerSite(d))poles++
    console.log(JSON.stringify({main:r.mainRoute,kinds:[...kinds],scattered:counts.reduce((a,b)=>a+b,0),
      clearing:cascadeClearing(FALL,10),poles,drainsPastStella:drainAt(23942)}))`
  const map=onMap('prova',script)
  assert.equal(map.main,false)
  assert.ok(!map.kinds.includes('stream'),'no creek beside the road')
  assert.ok(map.scattered>0,'the map is planted')
  assert.equal(map.clearing,false,'no clearing for the waterfall')
  assert.equal(map.poles,0,'no snow poles from the pass')
  assert.equal(map.drainsPastStella,true,'drains run on past the main route\'s finish plaza')
  if(process.env.STRADA_MAP)return
  const main=onMap('',script)
  assert.equal(main.main,true)
  assert.ok(main.kinds.includes('stream'),'the main route keeps its creek')
  assert.equal(main.clearing,true)
  assert.ok(main.poles>0)
  assert.equal(main.drainsPastStella,false)
})
