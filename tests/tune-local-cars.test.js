// Tests for tools/tune-local-cars.mjs. Every number here is made up.
import test from 'node:test'
import assert from 'node:assert/strict'
import {fitResponseTime,needsTuning} from '../tools/tune-local-cars.mjs'

test('The response time is found by bisection to within the tolerance',()=>{
  // A launch that takes 2 s plus 0.6 s per second of response time.
  const measure=rt=>2+.6*rt
  const fit=fitResponseTime(measure,2.9)
  assert.ok(fit.reached)
  assert.ok(Math.abs(fit.responseTime-1.5)<.02,String(fit.responseTime))
  assert.equal(fit.measured,measure(fit.responseTime))
  assert.equal(fit.responseTime,+fit.responseTime.toFixed(3))
})

test('A target out of range returns the nearer end and says so',()=>{
  const measure=rt=>2+.6*rt
  const quick=fitResponseTime(measure,1.5)
  assert.equal(quick.responseTime,.05)
  assert.equal(quick.reached,false)
  const slow=fitResponseTime(measure,9)
  assert.equal(slow.responseTime,4)
  assert.equal(slow.reached,false)
})

test('Only cars without a published 0-100 km/h time that have the database time are tuned',()=>{
  assert.equal(needsTuning({reference:{zeroTo100:3,database:{zeroTo60mph:3}}}),false)
  assert.equal(needsTuning({reference:{database:{zeroTo60mph:3}}}),true)
  assert.equal(needsTuning({reference:{database:{}}}),false)
  assert.equal(needsTuning({}),false)
})
