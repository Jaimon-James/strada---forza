import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {FIXTURE,FIELDS,SCENARIOS,snapshot} from '../tools/record-verona-golden.mjs'

// The fixture was recorded from the code before the car definitions
// existed. Any change that moves Verona values around must reproduce it.
const golden=JSON.parse(readFileSync(FIXTURE,'utf8'))
const now=snapshot()
const TOLERANCE=1e-9

test('The Verona cars keep exactly the same tables',()=>{
  assert.deepEqual(now.tables,golden.tables)
})

test('The Verona engine sounds keep exactly the same parameters',()=>{
  assert.deepEqual(now.audio,golden.audio)
})

for(const car of [0,1,2])for(const [index,scenario] of SCENARIOS.entries()){
  test(`Verona car ${car} drives the same: ${scenario.name}`,()=>{
    const expected=golden.traces[car][index].samples
    const actual=now.traces[car][index].samples
    assert.equal(actual.length,expected.length)
    for(let i=0;i<expected.length;i++)for(let k=0;k<FIELDS.length;k++){
      const a=actual[i][k],b=expected[i][k]
      assert.ok(Math.abs(a-b)<=TOLERANCE,
        `${FIELDS[k]} at ${(i+1)*.5} s is ${a}, was ${b}`)
    }
  })
}
