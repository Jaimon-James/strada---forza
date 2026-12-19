// Local only. Checks that local-assets/ holds everything the dev game needs to
// drive the local cars, says what will load in each slot, and names the
// command that fixes anything missing or out of date. It reads the private
// files but prints only file names, design names and the slot's display name.
//
//   npm run local           (runs this, then starts the dev game in a browser)
//   node tools/local-check.mjs
//
// Exit code 1 if a local car would not load. Without local-assets/ it only
// notes that the dev game will run the Verona cars, and exits 0.
import {existsSync,readFileSync,statSync} from 'node:fs'
import {validateCar} from '../src/cars/schema.js'

const root=new URL('../local-assets/cars/',import.meta.url)
const art=new URL('../art/',import.meta.url)
const cockpits=['Corsa 6S','Falco R','Strale 82']
const problems=[],notes=[]
const time=url=>statSync(url).mtimeMs
const read=url=>JSON.parse(readFileSync(url,'utf8'))

if(!existsSync(new URL('index.json',root))){
  console.log('No local-assets/cars/index.json: the dev game will run the three Verona cars.')
  console.log('To add the local cars: node tools/forza-to-strada.mjs')
  process.exit(0)
}

const rows=[]
let index
try{index=read(new URL('index.json',root))}catch(error){problems.push('index.json does not parse: '+error.message)}
const cars=index?.cars??[]
if(index&&cars.length===0)problems.push('index.json lists no cars')
for(const {id,slot} of cars){
  const where=`slot ${slot} (${id})`
  const specUrl=new URL(`${id}/spec.json`,root)
  if(!existsSync(specUrl)){problems.push(`${where}: spec.json is missing. Run node tools/forza-to-strada.mjs`);continue}
  let spec
  try{spec=read(specUrl)}catch(error){problems.push(`${where}: spec.json does not parse: ${error.message}`);continue}
  const errors=validateCar(spec)
  if(errors.length)problems.push(`${where}: spec.json is invalid: ${errors.join('; ')}`)
  if(spec.slot!==slot)problems.push(`${where}: spec.json is for slot ${spec.slot}`)
  let body='Verona body'
  const file=spec.model?.body
  // A model you supplied is rebuilt by the importer; a designed body by its design.
  const imported=file==='model'
  const rebuild=imported?`blender -b --factory-startup --python art/coachwork.py -- import ${slot}`:
    `blender -b --factory-startup --python art/coachwork.py -- ${3+slot}`
  if(file){
    const files=['.car','-lite.car','.json'].map(end=>new URL(`${id}/${file}${end}`,root))
    const missing=files.filter(url=>!existsSync(url))
    if(missing.length){
      problems.push(`${where}: ${missing.map(url=>url.pathname.split('/').pop()).join(', ')} missing. Run ${rebuild}`)
    }else{
      const info=read(files[2])
      body=`${info.design}${info.paint?` in ${info.paint.name}`:''}`
      for(const key of ['hubOffset','frontAxle','rearAxle']){
        if(Math.abs((spec.model[key]??NaN)-info[key])>1e-4){
          problems.push(`${where}: spec.json does not match the rebuilt ${info.design} body. Run node tools/forza-to-strada.mjs`)
          break
        }
      }
      // A newer generator means the body on disk may not be the current design.
      const built=Math.min(...files.map(time))
      const sources=imported?[['art/coachwork.py',new URL('coachwork.py',art)],['art/import_glb.py',new URL('import_glb.py',art)],
        [`forza/converted/${id}.glb`,new URL(`../forza/converted/${id}.glb`,art)]]:
        [['art/coachwork.py',new URL('coachwork.py',art)],['art/coachwork_local.py',new URL('coachwork_local.py',art)]]
      for(const [name,url] of sources){
        if(existsSync(url)&&time(url)>built){
          notes.push(`${where}: ${name} changed after ${info.design} was built. To rebuild: ${rebuild}, then node tools/forza-to-strada.mjs`)
          break
        }
      }
    }
  }
  rows.push([slot,spec.displayName??id,body,cockpits[spec.cockpit]??'?'])
}

if(rows.length){
  console.log('Local cars:')
  for(const [slot,name,body,cockpit] of rows.sort((a,b)=>a[0]-b[0])){
    console.log(`  slot ${slot}  ${name.padEnd(22)} ${body.padEnd(28)} ${cockpit} cockpit`)
  }
}
for(const note of notes)console.log('Note: '+note)
if(problems.length){
  for(const problem of problems)console.error('Problem: '+problem)
  console.error('A slot with a problem keeps its Verona car in the dev game.')
  process.exit(1)
}
console.log('Ready. The dev game runs these cars; add ?verona to the address for the originals.')
