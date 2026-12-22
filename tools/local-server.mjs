// Serves your private copy of the game at http://127.0.0.1:5180/, to this
// computer only. Pages come from local-build/ and the converted cars from
// local-assets/, read as they are on disk. The build is redone first when
// the game's code is newer than it, also when the page is reloaded.
//   node tools/local-server.mjs          start it (a second start just exits)
//   node tools/local-server.mjs --open   and open the game in the browser
//   node tools/local-server.mjs --log    write messages to temp/local-server.log
// Set STRADA_PORT to use another port.
import {createServer} from 'node:http'
import {createReadStream,existsSync,statSync,appendFileSync,mkdirSync} from 'node:fs'
import {join,normalize,extname,sep} from 'node:path'
import {spawn} from 'node:child_process'
import {root,out,stale,buildPrivate} from './local-build.mjs'

const port=Number(process.env.STRADA_PORT)||5180
const address=`http://127.0.0.1:${port}/`
const args=new Set(process.argv.slice(2))
const assets=join(root,'local-assets')
const types={
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg',
  '.svg':'image/svg+xml','.ico':'image/x-icon','.mp3':'audio/mpeg','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'
}
function say(line){
  const text=new Date().toISOString().slice(0,19).replace('T',' ')+'  '+line
  if(!args.has('--log'))return console.log(text)
  mkdirSync(join(root,'temp'),{recursive:true})
  appendFileSync(join(root,'temp','local-server.log'),text+'\n')
}
function openBrowser(){
  const [command,list]=process.platform==='win32'?['cmd',['/c','start','',address]]:
    process.platform==='darwin'?['open',[address]]:['xdg-open',[address]]
  spawn(command,list,{detached:true,stdio:'ignore'}).unref()
}
// The file for a request path, kept inside local-build/ or local-assets/.
function fileFor(pathname){
  let path=decodeURIComponent(pathname)
  let base=out
  if(path.startsWith('/local-assets/')){base=assets;path=path.slice('/local-assets'.length)}
  if(path.endsWith('/'))path+='index.html'
  const file=normalize(join(base,path))
  return file.startsWith(base+sep)?file:null
}
let building=null
async function rebuild(){
  building??=buildPrivate(say).catch(error=>say('Build failed: '+error.message)).finally(()=>{building=null})
  return building
}
async function handle(req,res){
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'}).end();return}
  const {pathname}=new URL(req.url,address)
  if(pathname==='/'||pathname==='/index.html'){if(building||stale())await rebuild()}
  else if(building)await building
  let file
  try{file=fileFor(pathname)}catch{res.writeHead(400).end();return}
  if(file&&existsSync(file)&&statSync(file).isDirectory())file=join(file,'index.html')
  if(!file||!existsSync(file)){res.writeHead(404,{'Content-Type':'text/plain'}).end('Not found');return}
  const info=statSync(file),size=info.size
  const headers={
    'Content-Type':types[extname(file).toLowerCase()]??'application/octet-stream',
    'Cache-Control':'no-cache','Last-Modified':info.mtime.toUTCString(),'Accept-Ranges':'bytes',
    'X-Content-Type-Options':'nosniff'
  }
  const since=Date.parse(req.headers['if-modified-since']??'')
  if(since>=Math.floor(info.mtimeMs/1000)*1000&&!req.headers.range){res.writeHead(304,headers).end();return}
  // One byte range, for the music player.
  const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range??'')
  let start=0,end=size-1,status=200
  if(range&&(range[1]||range[2])){
    start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]))
    end=range[1]&&range[2]?Math.min(Number(range[2]),size-1):size-1
    if(start>end||start>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`}).end();return}
    status=206;headers['Content-Range']=`bytes ${start}-${end}/${size}`
  }
  headers['Content-Length']=end-start+1
  res.writeHead(status,headers)
  if(req.method==='HEAD'||!size)return res.end()
  createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res)
}

const server=createServer((req,res)=>handle(req,res).catch(error=>{
  say('Request failed: '+error.message)
  if(!res.headersSent)res.writeHead(500).end()
  else res.destroy()
}))
server.on('error',async error=>{
  if(error.code!=='EADDRINUSE'){say('Server error: '+error.message);process.exit(1)}
  // Another copy already serves the port: open it if asked, and stop here.
  const running=await fetch(address,{method:'HEAD'}).then(r=>r.ok,()=>false)
  if(running){
    if(args.has('--open'))openBrowser()
    process.exit(0)
  }
  say(`Port ${port} is used by another program. Set STRADA_PORT to another port.`)
  process.exit(1)
})
if(stale())await rebuild()
server.listen(port,'127.0.0.1',()=>{
  say(`Strada (private) at ${address}  ·  this computer only`)
  if(args.has('--open'))openBrowser()
})
