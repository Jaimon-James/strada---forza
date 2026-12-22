// Windows: makes your private copy open from a link, with no command to run.
//   Start-up:  starts tools/local-server.mjs, hidden, when you log in, so
//              http://127.0.0.1:5180/ opens at any time (bookmark it).
//   Desktop:   "Strada (private)" starts the server if needed and opens it.
// The launcher files go in %LOCALAPPDATA%\Strada; nothing goes in the repo.
//   node tools/local-install.mjs           add both and start the server now
//   node tools/local-install.mjs --remove  take both away and stop the server
import {mkdirSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {root} from './local-build.mjs'

if(process.platform!=='win32'){
  console.log('This installer is for Windows. Elsewhere, run: npm run local:serve')
  process.exit(1)
}
const remove=process.argv.includes('--remove')
const home=join(process.env.LOCALAPPDATA,'Strada')
const script=join(home,'strada-private.vbs')
const ps=command=>spawnSync('powershell',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8'})
const quoted=text=>"'"+text.replaceAll("'","''")+"'"
const desktop=ps("[Environment]::GetFolderPath('Desktop')").stdout.trim()
const startup=join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs','Startup')
const links=[join(startup,'Strada private server.lnk'),join(desktop,'Strada (private).lnk')]

// Stops a running tools/local-server.mjs, found by its command line.
const stopServer=()=>ps(`Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object {$_.CommandLine -like '*local-server.mjs*'} | ForEach-Object {Stop-Process -Id $_.ProcessId -Force}`)

if(remove){
  for(const link of links)rmSync(link,{force:true})
  stopServer()
  rmSync(home,{recursive:true,force:true})
  console.log('Removed the start-up entry and the desktop link, and stopped the server.')
  process.exit(0)
}

mkdirSync(home,{recursive:true})
// wscript runs this without a window. "open" also opens the browser.
const vb=text=>'"'+text.replaceAll('"','""')+'"'
writeFileSync(script,[
  "' Strada private copy, made by tools/local-install.mjs. To take it away:",
  "'   node tools/local-install.mjs --remove",
  'Set shell=CreateObject("WScript.Shell")',
  `shell.CurrentDirectory=${vb(root)}`,
  'extra=""',
  'If WScript.Arguments.Count>0 Then extra=" --open"',
  `shell.Run ${vb('"'+process.execPath+'" tools\\local-server.mjs --log')}&extra, 0, False`
].join('\r\n'))

const browsers=[
  join(process.env.ProgramFiles??'','Google','Chrome','Application','chrome.exe'),
  join(process.env['ProgramFiles(x86)']??'','Google','Chrome','Application','chrome.exe'),
  join(process.env.LOCALAPPDATA,'Google','Chrome','Application','chrome.exe'),
  join(process.env['ProgramFiles(x86)']??'','Microsoft','Edge','Application','msedge.exe')
]
const icon=browsers.find(existsSync)
const shortcut=(path,args,description)=>ps([
  `$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${quoted(path)})`,
  `$s.TargetPath=${quoted(join(process.env.SystemRoot,'System32','wscript.exe'))}`,
  `$s.Arguments=${quoted(vb(script)+args)}`,
  `$s.WorkingDirectory=${quoted(root)}`,
  `$s.Description=${quoted(description)}`,
  icon?`$s.IconLocation=${quoted(icon+',0')}`:'',
  '$s.Save()'
].filter(Boolean).join('; '))
for(const [path,args,description] of [
  [links[0],'','Starts the private Strada server at login (this computer only)'],
  [links[1],' open','Opens Strada with your private cars']
]){
  const result=shortcut(path,args,description)
  if(result.status!==0){console.error('Could not write '+path+'\n'+result.stderr);process.exit(1)}
}
// Start it now, so the link works before the next login.
spawnSync(join(process.env.SystemRoot,'System32','wscript.exe'),[script],{stdio:'ignore'})
console.log(`Added:
  ${links[0]}
  ${links[1]}
The server starts at every login and serves http://127.0.0.1:5180/ to this computer only.
To take both away: node tools/local-install.mjs --remove`)
