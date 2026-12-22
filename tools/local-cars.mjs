// Local only. Rebuilds the local cars from your files in one go:
//   1. node tools/forza-to-strada.mjs     a spec for every car in your index
//   2. Blender, art/import_glb.py          a body for each model you supplied
//   3. node tools/forza-to-strada.mjs     each spec now uses its body
//   4. node tools/local-check.mjs          what will load in each slot
//
//   npm run local:cars                only bodies missing or older than their model
//   npm run local:cars -- --all       every body
//   npm run local:cars -- 3 7         those slots
//
// Blender is BLENDER if set, else blender on the PATH, else the newest copy
// in %LOCALAPPDATA%\Programs\Blender\. Everything read and written is in
// forza/ and local-assets/, which git ignores (tools/check-local-assets.mjs).
import {existsSync,readdirSync,readFileSync,statSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'

const root=join(dirname(fileURLToPath(import.meta.url)),'..')
const cars=join(root,'local-assets','cars')
const models=join(root,'forza','converted')
const args=process.argv.slice(2)

function run(command,list,what){
  console.log(`\n> ${what}`)
  const result=spawnSync(command,list,{cwd:root,stdio:'inherit'})
  if(result.error)throw new Error(`${what}: ${result.error.message}`)
  if(result.status!==0)throw new Error(`${what} stopped with exit code ${result.status}`)
}

export function findBlender(env=process.env){
  if(env.BLENDER)return env.BLENDER
  const onPath=spawnSync(process.platform==='win32'?'where':'which',['blender'],{encoding:'utf8'})
  if(onPath.status===0&&onPath.stdout.trim())return onPath.stdout.trim().split(/\r?\n/)[0]
  const folder=join(env.LOCALAPPDATA??'','Programs','Blender')
  if(!env.LOCALAPPDATA||!existsSync(folder))return null
  // Folder names such as blender-5.2.3-windows-x64: newest version first.
  const version=name=>(name.match(/(\d+)\.(\d+)(?:\.(\d+))?/)??[]).slice(1).map(Number)
  const copies=readdirSync(folder).filter(name=>existsSync(join(folder,name,'blender.exe')))
    .sort((a,b)=>{const x=version(a),y=version(b);for(let i=0;i<3;i++)if((x[i]??0)!==(y[i]??0))return (y[i]??0)-(x[i]??0);return 0})
  return copies.length?join(folder,copies[0],'blender.exe'):null
}

const time=path=>existsSync(path)?statSync(path).mtimeMs:0

// Slots whose body is missing or older than its model or the importer.
export function staleSlots(index,{carsFolder=cars,modelsFolder=models,tools=[join(root,'art','import_glb.py'),join(root,'art','coachwork.py')]}={}){
  const importer=Math.max(...tools.map(time))
  return index.filter(({id})=>{
    const full=join(modelsFolder,id+'.glb')
    if(!existsSync(full))return false
    const built=Math.min(...['model.car','model-lite.car','model.json'].map(name=>time(join(carsFolder,id,name))))
    return !built||built<Math.max(time(full),time(join(modelsFolder,id+'_lod2.glb')),importer)
  }).map(({slot})=>slot)
}

function main(){
  run(process.execPath,[join(root,'tools','forza-to-strada.mjs')],'Specs from your index and the database')
  const index=JSON.parse(readFileSync(join(cars,'index.json'),'utf8')).cars
  const asked=args.filter(a=>/^\d+$/.test(a)).map(Number)
  const slots=asked.length?asked:args.includes('--all')?index.filter(({id})=>existsSync(join(models,id+'.glb'))).map(({slot})=>slot):staleSlots(index)
  if(!slots.length)console.log('\nEvery body is newer than its model: nothing to import. --all rebuilds them all.')
  else{
    const blender=findBlender()
    if(!blender)throw new Error('Blender not found. Set BLENDER to blender.exe, or install it in %LOCALAPPDATA%\\Programs\\Blender\\.')
    const names=new Map(index.map(({slot,id})=>[slot,id]))
    console.log(`\nImporting ${slots.length} model${slots.length>1?'s':''}: ${slots.map(s=>`${s} ${names.get(s)??'?'}`).join(', ')}`)
    run(blender,['-b','--factory-startup','--threads','2','--python-exit-code','1','--python',join(root,'art','coachwork.py'),
      '--','import',...slots.map(String)],'Blender: bodies from your models')
    run(process.execPath,[join(root,'tools','forza-to-strada.mjs')],'Specs again, with the new bodies')
  }
  run(process.execPath,[join(root,'tools','local-check.mjs')],'Local check')
}

const isMain=process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])
if(isMain){
  try{main()}catch(error){console.error('\n'+error.message);process.exit(1)}
}
