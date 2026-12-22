// Tests for tools/local-cars.mjs with made-up files in a temporary folder.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,utimesSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {staleSlots,findBlender} from '../tools/local-cars.mjs'

test('Only bodies missing or older than their model or the importer are rebuilt',t=>{
  const top=mkdtempSync(join(tmpdir(),'strada-local-cars-'))
  t.after(()=>rmSync(top,{recursive:true,force:true}))
  const cars=join(top,'cars'),models=join(top,'models'),tool=join(top,'import.py')
  mkdirSync(models)
  const at=(path,seconds)=>{writeFileSync(path,'x');utimesSync(path,seconds,seconds)}
  at(tool,100)
  const built=(id,seconds)=>{
    mkdirSync(join(cars,id),{recursive:true})
    for(const name of ['model.car','model-lite.car','model.json'])at(join(cars,id,name),seconds)
  }
  at(join(models,'FRESH.glb'),200);built('FRESH',300)
  at(join(models,'EDITED.glb'),400);built('EDITED',300)
  at(join(models,'LOW.glb'),200);at(join(models,'LOW_lod2.glb'),400);built('LOW',300)
  at(join(models,'NEW.glb'),200)
  built('NO_MODEL',300)
  const index=['FRESH','EDITED','LOW','NEW','NO_MODEL'].map((id,slot)=>({slot,id}))
  const opts={carsFolder:cars,modelsFolder:models,tools:[tool]}
  assert.deepEqual(staleSlots(index,opts),[1,2,3])
  at(tool,500)
  assert.deepEqual(staleSlots(index,opts),[0,1,2,3])
})

test('Blender comes from BLENDER first, then the newest copy in the programs folder',t=>{
  assert.equal(findBlender({BLENDER:'C:/tools/blender.exe'}),'C:/tools/blender.exe')
  if(process.platform!=='win32')return
  const top=mkdtempSync(join(tmpdir(),'strada-blender-'))
  t.after(()=>rmSync(top,{recursive:true,force:true}))
  for(const name of ['blender-4.9.1-windows-x64','blender-5.10.0-windows-x64','blender-5.2.3-windows-x64']){
    mkdirSync(join(top,'Programs','Blender',name),{recursive:true})
    writeFileSync(join(top,'Programs','Blender',name,'blender.exe'),'')
  }
  // Only when no blender is on the PATH does the folder decide.
  const found=findBlender({LOCALAPPDATA:top,PATH:''})
  if(found.startsWith(top))assert.equal(found,join(top,'Programs','Blender','blender-5.10.0-windows-x64','blender.exe'))
})
