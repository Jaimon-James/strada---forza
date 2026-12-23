// Licence guard for private game data. Files from your own copy of Forza
// Horizon 2 (forza/), anything converted from them (local-assets/, specs/
// exports), Assetto Corsa maps you downloaded (no-hesi-maps/, .kn5) and other
// game file types are for local use only. The check fails
// when any of them is tracked by git or reaches a folder that is published
// or built into the game: public/, src/, art/, dist/ and play/.
//
//   node tools/check-local-assets.mjs        (npm test runs it as well)
//
// Detection, per file:
// - private folder names and game file types or names in the path
// - ForzaTech bundles, which start with the bytes "burG"
// - the local-only tag that the converters write into every output
// - byte-identical copies of files in forza/ or local-assets/ (size, then SHA-256)
// - built pages and scripts that refer to the local-assets folder
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {closeSync,existsSync,openSync,readFileSync,readSync,readdirSync,statSync} from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

// Assembled from two parts so the guard and its test never contain the tag.
export const LOCAL_TAG='STRADA-'+'LOCAL-ONLY'
const PRIVATE_ROOTS=['forza','local-assets','no-hesi-maps']
const PRIVATE_FOLDERS=new Set(['forza','local-assets','specs','no-hesi-maps'])
const PRIVATE_TYPES=new Set(['.slt','.modelbin','.swatchbin','.carbin','.gr2','.avpins','.shaderbin','.kn5'])
const PRIVATE_NAMES=new Set(['fh2_car_specs.csv','locators.xml','carattribs.xml','physicsdefinition.bin'])
const SHIPPING=['public','src','art','dist','play']
const BUILT=new Set(['dist','play'])
const SCRIPT_TYPES=new Set(['.js','.mjs','.html','.css','.json'])
const BUNDLE_MAGIC=Buffer.from('burG')
const LOCAL_PATH=Buffer.from('local-assets')
const CONTENT_LIMIT=64*2**20
const MIN_FINGERPRINT=16

export function pathProblem(rel){
  const parts=rel.toLowerCase().split(/[\\/]+/)
  const name=parts[parts.length-1]
  const folder=parts.slice(0,-1).find(part=>PRIVATE_FOLDERS.has(part))
  if(folder)return 'inside a private "'+folder+'/" folder'
  const type=path.extname(name)
  if(PRIVATE_TYPES.has(type))return 'game file type '+type
  if(PRIVATE_NAMES.has(name))return 'game file name '+name
  return null
}

function* walk(dir){
  let entries
  try{entries=readdirSync(dir,{withFileTypes:true})}catch{return}
  for(const entry of entries){
    if(entry.name==='node_modules'||entry.name==='.git')continue
    const full=path.join(dir,entry.name)
    if(entry.isDirectory())yield* walk(full)
    else if(entry.isFile())yield full
  }
}

function startsWith(file,bytes){
  const head=Buffer.alloc(bytes.length),fd=openSync(file,'r')
  try{return readSync(fd,head,0,bytes.length,0)===bytes.length&&head.equals(bytes)}
  finally{closeSync(fd)}
}

const digests=new Map()
function digest(file){
  if(digests.has(file))return digests.get(file)
  const hash=createHash('sha256'),chunk=Buffer.allocUnsafe(1<<22),fd=openSync(file,'r')
  try{
    let n
    while((n=readSync(fd,chunk,0,chunk.length,null))>0)hash.update(chunk.subarray(0,n))
  }finally{closeSync(fd)}
  const value=hash.digest('hex')
  digests.set(file,value)
  return value
}

function git(root,args){
  return execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:256*2**20,stdio:['ignore','pipe','ignore']})
}

export function checkLocalAssets(root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')){
  const findings=[],notes=[]
  const relative=file=>path.relative(root,file).split(path.sep).join('/')
  const report=(file,problem)=>findings.push({file,problem})

  // Index the private originals by size. Hash only when a size matches.
  const bySize=new Map()
  for(const folder of PRIVATE_ROOTS){
    const dir=path.join(root,folder)
    if(!existsSync(dir))continue
    let count=0
    for(const file of walk(dir)){
      const size=statSync(file).size
      if(size<MIN_FINGERPRINT)continue
      if(!bySize.has(size))bySize.set(size,[])
      bySize.get(size).push(file)
      count++
    }
    notes.push(folder+'/: '+count+' private files indexed')
  }
  function copyOf(file,size){
    const candidates=bySize.get(size)
    if(!candidates)return null
    const own=digest(file)
    const original=candidates.find(other=>path.resolve(other)!==path.resolve(file)&&digest(other)===own)
    return original?relative(original):null
  }

  // 1. Files tracked or staged in git.
  if(existsSync(path.join(root,'.git'))){
    let tracked=[]
    try{tracked=git(root,['ls-files','-z']).split('\0').filter(Boolean)}
    catch{notes.push('git is unavailable: tracked-file check skipped')}
    for(const rel of tracked){
      const problem=pathProblem(rel)
      if(problem)report(rel,'tracked by git, '+problem)
      const file=path.join(root,rel)
      if(!existsSync(file))continue
      const size=statSync(file).size
      const original=copyOf(file,size)
      if(original)report(rel,'tracked by git, copy of '+original)
      if(size>=BUNDLE_MAGIC.length&&startsWith(file,BUNDLE_MAGIC))report(rel,'tracked by git, ForzaTech bundle')
    }
    try{
      for(const rel of git(root,['grep','-l','-z','-F',LOCAL_TAG]).split('\0').filter(Boolean))
        report(rel,'tracked by git, contains the local-only tag')
    }catch(error){if(error.status!==1)notes.push('git grep failed: tag check of tracked files skipped')}
    notes.push(tracked.length+' tracked files checked')
  }else notes.push('not a git repository: tracked-file check skipped')

  // 2. Folders that are published, built or bundled.
  for(const top of SHIPPING){
    const dir=path.join(root,top)
    if(!existsSync(dir))continue
    for(const file of walk(dir)){
      const rel=relative(file),size=statSync(file).size
      const problem=pathProblem(rel)
      if(problem)report(rel,problem)
      if(size>=BUNDLE_MAGIC.length&&startsWith(file,BUNDLE_MAGIC))report(rel,'ForzaTech bundle')
      const original=copyOf(file,size)
      if(original)report(rel,'copy of '+original)
      if(size>CONTENT_LIMIT)continue
      const data=readFileSync(file)
      if(data.includes(LOCAL_TAG))report(rel,'contains the local-only tag')
      if(BUILT.has(top)&&SCRIPT_TYPES.has(path.extname(rel).toLowerCase())&&data.includes(LOCAL_PATH))
        report(rel,'built file refers to local-assets')
    }
  }
  return {findings,notes}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const started=performance.now()
  const {findings,notes}=checkLocalAssets()
  for(const note of notes)console.log('  '+note)
  if(findings.length){
    console.error('Private game data found where it must not be:')
    for(const {file,problem} of findings)console.error('  '+file+': '+problem)
    console.error('Move these files back into forza/ or local-assets/ and unstage them (git rm --cached <file>).')
    process.exitCode=1
  }else console.log('Licence guard passed in '+Math.round(performance.now()-started)+' ms.')
}
