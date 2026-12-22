// Builds your private copy of the game into local-build/ (ignored by git):
// the normal build in Vite's "private" mode, which keeps the loader for the
// converted cars (src/cars/index.js). The cars themselves stay in
// local-assets/ and are read when the game starts, so nothing converted is
// packed into the build. For this computer only: tools/local-server.mjs
// serves it on 127.0.0.1.
//   node tools/local-build.mjs
import {build} from 'vite'
import {existsSync,readdirSync,statSync} from 'node:fs'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'

export const root=join(dirname(fileURLToPath(import.meta.url)),'..')
export const out=join(root,'local-build')
const sources=['src','public','index.html','package.json']

function newest(path){
  if(!existsSync(path))return 0
  const info=statSync(path)
  if(!info.isDirectory())return info.mtimeMs
  let time=info.mtimeMs
  for(const name of readdirSync(path))time=Math.max(time,newest(join(path,name)))
  return time
}
// True when the build is missing or older than the game's code and assets.
export function stale(){
  const page=join(out,'index.html')
  if(!existsSync(page))return true
  const built=statSync(page).mtimeMs
  return sources.some(name=>newest(join(root,name))>built)
}
// Checks the converted cars (tools/local-check.mjs) and builds. A car with a
// problem keeps its Verona car, so the build goes ahead and says so.
export async function buildPrivate(say=console.log){
  const check=spawnSync(process.execPath,[join(root,'tools','local-check.mjs')],{cwd:root,encoding:'utf8'})
  for(const line of (check.stdout+check.stderr).trim().split('\n'))if(line)say(line)
  if(check.status!==0)say('The build goes ahead: a car with a problem keeps its Verona car.')
  const started=Date.now()
  await build({
    root,configFile:false,mode:'private',base:'./',logLevel:'error',
    build:{outDir:out,emptyOutDir:true,chunkSizeWarningLimit:1e5}
  })
  say(`Private build written to local-build/ in ${((Date.now()-started)/1000).toFixed(1)} s.`)
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await buildPrivate()
