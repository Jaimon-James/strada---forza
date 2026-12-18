import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {checkLocalAssets,pathProblem,LOCAL_TAG} from '../tools/check-local-assets.mjs'

test('No private game data is tracked by git or present in public, src, art, dist or play',()=>{
  const {findings}=checkLocalAssets()
  assert.deepEqual(findings,[],findings.map(f=>f.file+': '+f.problem).join('\n'))
})

test('Private folders, game file types and game file names are recognised from the path',()=>{
  assert.match(pathProblem('forza/cars/POR_911GT2_12.zip'),/forza/)
  assert.match(pathProblem('local-assets/cars/a/spec.json'),/local-assets/)
  assert.match(pathProblem('specs/FER_GTO_84.json'),/specs/)
  assert.match(pathProblem('public/models/body_a.modelbin'),/\.modelbin/)
  assert.match(pathProblem('src/Paint.SWATCHBIN'),/\.swatchbin/)
  assert.match(pathProblem('db/gamedbRC.slt'),/\.slt/)
  assert.match(pathProblem('art/Locators.xml'),/locators\.xml/)
  assert.equal(pathProblem('public/models/0.car'),null)
  assert.equal(pathProblem('docs/CAR_SYSTEM_NOTES.md'),null)
  assert.equal(pathProblem('src/cars/verona-corsa-6s.json'),null)
})

test('Copies, bundles, tagged files and build references are caught in shipping folders',()=>{
  const root=mkdtempSync(path.join(tmpdir(),'strada-guard-'))
  const put=(rel,data)=>{
    const file=path.join(root,rel)
    mkdirSync(path.dirname(file),{recursive:true})
    writeFileSync(file,data)
  }
  try{
    const spec=JSON.stringify({provenance:LOCAL_TAG,mass:1450})
    put('local-assets/cars/demo/spec.json',spec)
    put('forza/cars/demo/hull.dat','private original bytes, long enough to fingerprint')
    put('public/models/demo.json',spec)
    put('art/hull-copy.dat','private original bytes, long enough to fingerprint')
    put('dist/models/body.bin',Buffer.concat([Buffer.from('burG'),Buffer.alloc(60)]))
    put('src/wheel.swatchbin','x')
    put('dist/assets/index.js','fetch("/local-assets/cars/index.json")')
    put('src/main.js','export const fine=true')
    put('play/Strada.html','<html>clean</html>')
    const {findings,notes}=checkLocalAssets(root)
    const problems=file=>findings.filter(f=>f.file===file).map(f=>f.problem).join('; ')
    assert.match(problems('public/models/demo.json'),/local-only tag/)
    assert.match(problems('public/models/demo.json'),/copy of local-assets\/cars\/demo\/spec\.json/)
    assert.match(problems('art/hull-copy.dat'),/copy of forza\/cars\/demo\/hull\.dat/)
    assert.match(problems('dist/models/body.bin'),/ForzaTech bundle/)
    assert.match(problems('src/wheel.swatchbin'),/\.swatchbin/)
    assert.match(problems('dist/assets/index.js'),/refers to local-assets/)
    assert.equal(problems('src/main.js'),'')
    assert.equal(problems('play/Strada.html'),'')
    // The private folders themselves are where these files belong.
    assert.equal(findings.filter(f=>/^(forza|local-assets)\//.test(f.file)).length,0)
    assert.ok(notes.some(note=>/not a git repository/.test(note)))
  }finally{
    rmSync(root,{recursive:true,force:true})
  }
})
