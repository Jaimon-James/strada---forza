import test from 'node:test'
import assert from 'node:assert/strict'
import {colours,ownPaint,paintChoices,nextPaint,sharedPaint,nearestPaint} from '../src/motor.js'

// Node has no import.meta.env, so no own body is loaded here: the palette and
// the picker must behave exactly as they did before own bodies existed.
test('Without own bodies the paint palette, picker and partner paint are unchanged',()=>{
  assert.equal(colours.length,8)
  assert.ok(ownPaint.every(o=>o===undefined))
  for(let id=0;id<3;id++){
    assert.deepEqual(paintChoices(id),[0,1,2,3,4,5,6,7])
    for(let current=0;current<8;current++)for(const step of [-1,1]){
      assert.equal(nextPaint(id,current,step),(current+step+8)%8)
    }
  }
  for(let i=0;i<8;i++)assert.equal(sharedPaint(i),i)
})

test('A design colour is sent to a partner as the closest Strada colour',()=>{
  for(const [i,[,hex]] of colours.entries())assert.equal(nearestPaint(hex,colours),i)
  const named=hex=>colours[nearestPaint(hex,colours)][0]
  assert.equal(named('#c01808'),'Vermilion')
  assert.equal(named('#1c4f90'),'Riviera')
  assert.equal(named('#e6e6e3'),'Porcelain')
})
