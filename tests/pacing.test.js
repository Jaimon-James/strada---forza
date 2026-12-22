import test from 'node:test'
import assert from 'node:assert/strict'
import {FramePacer,resolutionDelta,tickSpan,centreRemainder} from '../src/pacing.js'
test('The limiter retains the native frame cadence on slow screens and corrects drift at high refresh',()=>{
  const p=new FramePacer()
  for(const limit of [60,0,30])for(const frequency of [21,29,30,45,59.94,60,75,90,120,144,165,240]){
    p.reset()
    let count=0,last=0,slow=0
    for(let i=0;i<Math.round(frequency*18);i++){
      const now=i*1000/frequency+Math.sin(i*1.168)*.543
      if(!p.present(now,limit))continue
      if(i)slow=Math.max(slow,now-last)
      count++
      last=now
    }
    const delivered=count/18,wanted=Math.min(limit||Infinity,frequency)
    assert(Math.abs(delivered-wanted)<.133,frequency+' to '+limit+' produced '+delivered)
    assert(slow<1000/wanted+1000/frequency+1.23)
  }
})
test('Pausing, reopening the page and cutting cameras invalidate the pacing history immediately',()=>{
  const p=new FramePacer()
  assert(p.present(10,30));assert(!p.present(20,30))
  assert(p.present(21,30,true));assert(!p.present(31,30))
  assert(p.present(10240,30));assert(!p.present(10248,30))
  assert(p.present(10255,60));p.reset()
  assert(p.present(10256,60))
})
test('Auto resolution recovers quality when a 30 Hz cap is being met',()=>{
  assert(resolutionDelta({steady:30,seconds:1,lag:30,fast:0},60)<0)
  assert(resolutionDelta({steady:30,seconds:1,lag:0,fast:30},30)>0)
  assert(resolutionDelta({steady:60,seconds:1,lag:0,fast:60},60)>0)
  assert(resolutionDelta({steady:24,seconds:1,lag:20,fast:8},30)<0)
  assert.equal(resolutionDelta({steady:8,seconds:.51,lag:8,fast:0},60),0)
})
test('Rounded 60 Hz timestamps give every frame the same physics ticks',async()=>{
  const {TICK}=await import('../src/drive.js')
  const run=(snap,frequency,count=3000)=>{
    let step=0,last=0,ticks=0
    const seen={}
    for(let i=1;i<=count;i++){
      // Chrome rounds to 0.1 ms; add the jitter measured on a real 60 Hz panel.
      const now=Math.round((i*1000/frequency+Math.sin(i*2.71)*.21)*10)/10
      const raw=(now-last)*.001
      last=now
      const span=snap?tickSpan(raw,TICK):raw
      step+=span
      let n=0
      while(step>=TICK){step-=TICK;n++}
      if(snap&&span!==raw)step=centreRemainder(step,TICK)
      if(i>1)seen[n]=(seen[n]||0)+1
      ticks+=n
    }
    return {seen,ticks}
  }
  // The measured remainder: 0.03 to 0.33 ms, the edge of a tick.
  const old=run(false,60)
  assert(Object.keys(old.seen).length>1,'the old loop should show the uneven frames it fixes')
  for(const frequency of [60,59.94,30,120]){
    const {seen,ticks}=run(true,frequency)
    assert.deepEqual(Object.keys(seen).map(Number),[Math.round(120/frequency)],frequency+' Hz: '+JSON.stringify(seen))
    // Snapping drops the timestamp rounding, never a tick's worth of time per second.
    assert(Math.abs(ticks-3000*120/frequency)<3000*120/frequency*.002,frequency+' Hz ran '+ticks+' ticks')
  }
  // 75, 144 and 165 Hz are not whole ticks: their time passes through unchanged.
  for(const frequency of [75,144,165]){
    const {ticks}=run(true,frequency,2000)
    assert(Math.abs(ticks-2000*120/frequency)<2,frequency+' Hz ran '+ticks+' ticks')
  }
})
test('A whole-tick interval is snapped only within half a millisecond',async()=>{
  const {TICK}=await import('../src/drive.js')
  assert.equal(tickSpan(.0166,TICK),2*TICK)
  assert.equal(tickSpan(.0169,TICK),2*TICK)
  assert.equal(tickSpan(.0335,TICK),4*TICK)
  assert.equal(tickSpan(.0139,TICK),.0139)
  assert.equal(tickSpan(.00694,TICK),.00694)
  assert.equal(tickSpan(.003,TICK),.003)
  assert.equal(centreRemainder(.0001,TICK),TICK/2)
  assert.equal(centreRemainder(TICK*.9,TICK),TICK/2)
  assert.equal(centreRemainder(TICK*.4,TICK),TICK*.4)
  // Slow motion and a finished run can carry more than a tick: leave it.
  assert.equal(centreRemainder(TICK*1.7,TICK),TICK*1.7)
})
