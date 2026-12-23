import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive,TICK} from '../src/drive.js'
import {setup,torqueAt} from '../src/chassis.js'
import {lineup} from '../src/motor.js'
import {balanceFor,rollShare} from '../src/cars/derive.js'
import {benchRoad,heading,curve,grade,altitude,bank} from '../src/route.js'
import {circle,circleSummary} from '../tools/car-bench.mjs'

const {PI,abs,sin}=Math

// Runs car 0 with its setup temporarily changed, then restores it.
function drive(change,seconds,input){
  const saved={...setup[0]}
  Object.assign(setup[0],change)
  try{
    const s=new Drive(()=>{})
    s.trafficEnabled=false
    s.assist='sport'
    s.wetness=0
    s.select(0)
    s.reset(0,'drive')
    const trace=[]
    for(let i=0;i<Math.round(seconds/TICK);i++){
      s.tick(typeof input==='function'?input(i*TICK):input)
      trace.push({vel:s.vel,rot:s.rot,ay:s.ay,steer:s.steer,front:abs(s.frontSlip),rear:abs(s.rearSlip),load:s.driveLoad,launch:s.launch})
    }
    return trace
  }finally{
    for(const key of Object.keys(setup[0]))if(!(key in saved))delete setup[0][key]
    Object.assign(setup[0],saved)
  }
}

test('Pulling away builds drive at the launch rate until the first lift, then at the engine\'s own',()=>{
  // Full throttle from rest, a lift at 4 s, full throttle again at 5 s.
  const input=t=>({throttle:t<4||t>=5?1:0})
  const at=(trace,t)=>trace[Math.round(t/TICK)-1]
  const split=drive({launch:1.5,delivery:.07},6,input),slow=drive({launch:1.5,delivery:1.5},6,input)
  assert(at(split,.5).load<.4,'the launch builds slowly: '+at(split,.5).load.toFixed(2))
  assert(at(split,3.9).launch&&!at(split,4.9).launch,'the lift ends the launch')
  // The launch alone sets the run to the lift, so a bench launch is unchanged.
  assert.equal(at(split,3.9).vel,at(slow,3.9).vel)
  assert(at(split,5.3).load>.8,'out of a corner drive builds at once: '+at(split,5.3).load.toFixed(2))
  assert(at(slow,5.3).load<.4,'a slow engine stays slow: '+at(slow,5.3).load.toFixed(2))
  // A car without a launch rate keeps its one rate.
  const one=drive({launch:undefined,delivery:.07},1,input),same=drive({launch:.07,delivery:.07},1,input)
  assert.equal(at(one,.9).vel,at(same,.9).vel)
})

test('A torque table is interpolated and held flat beyond its ends',()=>{
  const curve={rpm:[1000,3000,6000],torque:[200,400,300]}
  assert.equal(torqueAt(curve,500),200)
  assert.equal(torqueAt(curve,2000),300)
  assert.equal(torqueAt(curve,4500),350)
  assert.equal(torqueAt(curve,9000),300)
})

test('A measured curve equal to the shared shape drives the same',()=>{
  // Tabulate the Corsa's analytic engine as N·m against rpm.
  const cfg=setup[0],power=lineup[0].power*745.7,omega=cfg.redline*PI/30
  const rpm=[],torque=[]
  for(let r=0;r<=cfg.redline;r+=5){
    const load=r/cfg.redline
    rpm.push(r)
    torque.push(power*(.735+.465*sin(Math.min(Math.max((load+.13)*2.522,0),PI)))*cfg.boost/omega)
  }
  const shape=drive({},8,{throttle:1})
  const table=drive({curve:{rpm,torque}},8,{throttle:1})
  for(const t of [2,4,6,8]){
    const a=shape[Math.round(t/TICK)-1].vel,b=table[Math.round(t/TICK)-1].vel
    assert.ok(abs(a-b)/a<.002,`at ${t} s: shape ${a}, table ${b}`)
  }
})

test('More front roll stiffness gives understeer, more rear gives oversteer',()=>{
  const cfg=setup[0],track=2*.842
  // Springs split like the weight, and no bars, give a neutral car.
  const neutral=rollShare({front:cfg.front,rear:1-cfg.front},{front:0,rear:0},{front:track,rear:track})
  assert.ok(abs(neutral-cfg.front)<1e-12)
  // Understeer angle on a flat 100 m circle at slowly rising speed:
  // road-wheel angle minus wheelbase over radius, at 0.6 g.
  const understeer=balance=>{
    const saved={...setup[0]}
    if(balance)setup[0].balance=balance
    try{
      return circleSummary(circle(0,{assist:'sport',to:30}),[.6]).understeer[0]
    }finally{
      delete setup[0].balance
      Object.assign(setup[0],saved)
      benchRoad(null)
    }
  }
  const base=understeer(null)
  const front=understeer(balanceFor(1.12,.91,track,track))
  const rear=understeer(balanceFor(.9,1.07,track,track))
  assert.ok(front>base*1.2&&base>rear*1.2,`understeer angle at 0.6 g: front-stiff ${front}, neutral ${base}, rear-stiff ${rear}`)
})

test('The bench road can be put back to the real route',()=>{
  const sample=()=>{
    const out=[]
    for(let d=-1600;d<=25600;d+=7.3)out.push(heading(d),curve(d),grade(d),altitude(d),bank(d))
    return out
  }
  const before=sample()
  benchRoad(1/100)
  assert.notDeepEqual(sample(),before)
  benchRoad(null)
  const after=sample()
  for(let i=0;i<before.length;i++)assert.ok(abs(after[i]-before[i])<1e-9,`sample ${i}: ${before[i]} became ${after[i]}`)
})

test('Rotating inertia slows acceleration but not top speed',()=>{
  // Car 0 on the flat straight, with and without spinning parts that add
  // 30 % effective mass in every gear.
  const run=spinMass=>{
    const saved={...setup[0]}
    if(spinMass)setup[0].spinMass=spinMass
    try{
      benchRoad(0)
      const s=new Drive(()=>{})
      s.trafficEnabled=false
      s.select(0)
      s.reset(0,'drive')
      const speeds=[]
      for(let i=0;i<Math.round(90/TICK);i++){
        s.tick({throttle:1,turn:-.35*(s.l-1.38)-2.2*s.yaw})
        if(i===Math.round(6/TICK))speeds.push(s.vel)
      }
      speeds.push(s.vel)
      return speeds
    }finally{
      delete setup[0].spinMass
      Object.assign(setup[0],saved)
      benchRoad(null)
    }
  }
  const [early,top]=run(null),[heavyEarly,heavyTop]=run(setup[0].gears.map(()=>1.3))
  assert.ok(heavyEarly<early*.95,`speed after 6 s: ${heavyEarly} with inertia, ${early} without`)
  assert.ok(abs(heavyTop-top)<.3,`speed after 90 s: ${heavyTop} with inertia, ${top} without`)
})

test('Body damping scales the damping of pitch, roll and heave',()=>{
  const bump=(damping)=>{
    const trace=[]
    const saved={...setup[0]}
    if(damping)setup[0].damping=damping
    try{
      const s=new Drive(()=>{})
      s.trafficEnabled=false
      s.select(0)
      s.reset(0,'drive')
      for(let i=0;i<Math.round(3/TICK);i++)s.tick({throttle:1})
      for(let i=0;i<Math.round(1.5/TICK);i++){s.tick({brake:1});trace.push(s.pitch)}
    }finally{delete setup[0].damping;Object.assign(setup[0],saved)}
    // Oscillation left after the initial dive: spread of the last second.
    const tail=trace.slice(-120)
    return Math.max(...tail)-Math.min(...tail)
  }
  const soft=bump(.7),hard=bump(1.3)
  assert.ok(Number.isFinite(soft)&&Number.isFinite(hard))
  assert.ok(hard<soft,`pitch spread: damping 1.3 ${hard}, 0.7 ${soft}`)
})
