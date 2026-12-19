// Keyboard bindings. Each action keeps up to two KeyboardEvent.code values,
// saved in prefs.keys. Escape always pauses and backs out of menus, and the
// menus keep their own fixed keys, so only the keys below can be assigned.
export const actions=[
  ['throttle','Accelerate'],['brake','Brake / Reverse'],['left','Steer left'],['right','Steer right'],
  ['hand','Handbrake'],['downshift','Shift down'],['upshift','Shift up'],['recover','Recover & repair'],
  ['camera','Camera'],['lookLeft','Look left'],['lookRight','Look right'],['back','Look back'],
  ['pilot','Cruise'],['photo','Photo mode'],['hud','Toggle HUD'],['sound','Sound on / off'],
  ['next','Next song'],['full','Fullscreen']
]
export const defaultKeys={
  throttle:['KeyW','ArrowUp'],brake:['KeyS','ArrowDown'],left:['KeyA','ArrowLeft'],right:['KeyD','ArrowRight'],
  hand:['Space'],downshift:['KeyZ'],upshift:['KeyX'],recover:['KeyR'],
  camera:['KeyC'],lookLeft:['KeyQ'],lookRight:['KeyE'],back:['KeyB'],
  pilot:['KeyV'],photo:['KeyP'],hud:['KeyH'],sound:['KeyM'],
  next:['KeyN'],full:['KeyF']
}
// Actions that last while the key is down; the rest fire once per press.
export const held=new Set(['throttle','brake','left','right','hand','lookLeft','lookRight','back'])
const symbols={
  ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',Space:'Space',ShiftLeft:'Left Shift',ShiftRight:'Right Shift',
  Backquote:'`',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Backslash:'\\',IntlBackslash:'\\',
  Semicolon:';',Quote:'\'',Comma:',',Period:'.',Slash:'/',Insert:'Ins',Home:'Home',End:'End',PageUp:'PgUp',PageDown:'PgDn',
  NumpadAdd:'Num +',NumpadSubtract:'Num -',NumpadMultiply:'Num *',NumpadDivide:'Num /',NumpadDecimal:'Num .'
}
const printed=/^(Key|Digit|Backquote|Minus|Equal|Bracket|Backslash|IntlBackslash|Semicolon|Quote|Comma|Period|Slash)/
export const assignable=code=>typeof code==='string'&&(/^(Key[A-Z]|Digit\d|Numpad\d)$/.test(code)||Object.hasOwn(symbols,code))

// The browser's layout map names keys as printed on the player's keyboard
// (KeyW is Z on AZERTY). Without it, names follow the US layout.
let layout=null
export function readLayout(done){
  try{navigator.keyboard?.getLayoutMap?.().then(map=>{layout=map;done?.()},()=>{})}catch{}
}
export function keyLabel(code){
  const typed=printed.test(code)?layout?.get(code):''
  if(typed&&typed.trim()&&!/[<>&"]/.test(typed))return typed.toUpperCase()
  if(code.startsWith('Key'))return code.slice(3)
  if(code.startsWith('Digit'))return code.slice(5)
  return symbols[code]??(code.startsWith('Numpad')?'Num '+code.slice(6):code)
}
const copy=keys=>Object.fromEntries(actions.map(([id])=>[id,[...(keys?.[id]||[])]]))
export const freshKeys=()=>copy(defaultKeys)

// Saved bindings come from localStorage: keep known actions and assignable
// codes, at most two each and every code once. An action the save lacks
// takes its default keys where they are still free.
export function savedKeys(data){
  const saved=data&&typeof data==='object'&&!Array.isArray(data)?data:{}
  const out={},used=new Set()
  const take=(id,list)=>{
    out[id]=[]
    for(const code of list)if(assignable(code)&&!used.has(code)&&out[id].length<2){out[id].push(code);used.add(code)}
  }
  for(const [id] of actions)if(Object.hasOwn(saved,id)&&Array.isArray(saved[id]))take(id,saved[id])
  for(const [id] of actions)if(!out[id])take(id,defaultKeys[id])
  return copy(out)
}
// Put a code in one slot of an action. An action that already used the code
// takes this slot's old key in its place (a swap), or loses the code when the
// slot was empty. Returns the bindings and the other action that changed.
export function assign(keys,id,slot,code){
  const next=copy(keys),mine=next[id],old=mine[slot]
  let moved=null
  if(old===code)return {keys:next,moved}
  for(const [other,list] of Object.entries(next)){
    const at=list.indexOf(code)
    if(at<0)continue
    if(other!==id)moved=other
    if(old)list[at]=old
    else list.splice(at,1)
  }
  mine[Math.min(slot,mine.length)]=code
  return {keys:next,moved}
}
export function clearKey(keys,id,slot){
  const next=copy(keys)
  next[id].splice(slot,1)
  return next
}
// code -> action, for the keyboard handler.
export function keyActions(keys){
  const map=new Map()
  for(const [id,list] of Object.entries(keys))for(const code of list)map.set(code,id)
  return map
}
export const actionName=id=>actions.find(([key])=>key===id)?.[1]??id
export const keyName=(keys,id)=>keys?.[id]?.length?keyLabel(keys[id][0]):''
export const keyNames=(keys,id)=>(keys?.[id]||[]).map(keyLabel).join(' and ')
// Help text names keys as {action}; an action without a key points to Controls.
export const withKeys=(text,keys)=>text.replace(/\{(\w+)\}/g,(_,id)=>keyName(keys,id)||'a key set in Controls')
// The loading screen's key hints.
export function labelKeys(root,keys){
  for(const kbd of root?.querySelectorAll?.('kbd[data-key]')??[])kbd.textContent=keyName(keys,kbd.dataset.key)||'—'
}
