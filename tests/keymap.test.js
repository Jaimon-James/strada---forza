import {test} from 'node:test'
import assert from 'node:assert/strict'
import {actions,defaultKeys,held,assignable,assign,clearKey,freshKeys,savedKeys,keyActions,keyLabel,keyName,withKeys} from '../src/keymap.js'

test('Every action has default keys that can be assigned, and no key is used twice',()=>{
  const seen=new Set()
  for(const [id,name] of actions){
    assert(name.length>2,id)
    assert(defaultKeys[id]?.length>=1&&defaultKeys[id].length<=2,id)
    for(const code of defaultKeys[id]){
      assert(assignable(code),code)
      assert(!seen.has(code),code+' is used twice')
      seen.add(code)
    }
  }
  assert.equal(Object.keys(defaultKeys).length,actions.length)
  for(const id of held)assert(defaultKeys[id],id)
  assert.deepEqual(freshKeys(),defaultKeys)
  assert.notEqual(freshKeys().throttle,defaultKeys.throttle)
})

test('Menu, browser and modifier keys cannot be assigned',()=>{
  for(const code of ['Escape','Enter','NumpadEnter','Tab','ControlLeft','AltRight','MetaLeft','F5','CapsLock','Delete','Backspace','constructor','',null,7])
    assert(!assignable(code),String(code))
  for(const code of ['KeyI','Digit7','Numpad4','ShiftLeft','Space','ArrowUp','Comma','Quote','NumpadAdd'])assert(assignable(code),code)
})

test('A key taken from another action swaps with the old key, or leaves the other action without it',()=>{
  const start=freshKeys()
  let {keys,moved}=assign(start,'throttle',0,'KeyS')
  assert.deepEqual(keys.throttle,['KeyS','ArrowUp'])
  assert.deepEqual(keys.brake,['KeyW','ArrowDown'])
  assert.equal(moved,'brake')
  assert.deepEqual(start,defaultKeys,'the input is not changed')
  ;({keys,moved}=assign(start,'recover',1,'Space'))
  assert.deepEqual(keys.recover,['KeyR','Space'])
  assert.deepEqual(keys.hand,[])
  assert.equal(moved,'hand')
  ;({keys,moved}=assign(start,'throttle',0,'ArrowUp'))
  assert.deepEqual(keys.throttle,['ArrowUp','KeyW'],'a key already on the action swaps slots')
  assert.equal(moved,null)
  ;({keys}=assign(start,'camera',1,'KeyC'))
  assert.deepEqual(keys.camera,['KeyC'])
  ;({keys}=assign(start,'camera',1,'KeyI'))
  assert.deepEqual(keys.camera,['KeyC','KeyI'])
  ;({keys}=assign(clearKey(start,'hud',0),'hud',1,'KeyJ'))
  assert.deepEqual(keys.hud,['KeyJ'],'an empty action fills its first slot')
  const map=keyActions(keys)
  assert.equal(map.get('KeyJ'),'hud')
  assert.equal(map.get('KeyH'),undefined)
})

test('Clearing a slot keeps the other key in the first place',()=>{
  const keys=clearKey(freshKeys(),'throttle',0)
  assert.deepEqual(keys.throttle,['ArrowUp'])
  assert.deepEqual(clearKey(keys,'throttle',0).throttle,[])
})

test('Saved bindings drop unknown actions, bad codes and repeats, and fill new actions with free defaults',()=>{
  for(const bad of [undefined,null,'KeyW',[1,2],42])assert.deepEqual(savedKeys(bad),defaultKeys)
  const keys=savedKeys({
    throttle:['KeyI','KeyI','Escape','KeyU','KeyY'],brake:['KeyK','<b>'],left:'KeyJ',right:['KeyL'],
    hand:[],lookLeft:['KeyI'],photo:['Enter'],turbo:['KeyT'],__proto__:{camera:['KeyO']}
  })
  assert.deepEqual(keys.throttle,['KeyI','KeyU'])
  assert.deepEqual(keys.brake,['KeyK'])
  assert.deepEqual(keys.left,['KeyA','ArrowLeft'],'a malformed entry takes the defaults')
  assert.deepEqual(keys.hand,[],'an action the player cleared stays clear')
  assert.deepEqual(keys.lookLeft,[],'a key already used is not given twice')
  assert.deepEqual(keys.photo,[])
  assert.deepEqual(keys.camera,['KeyC'])
  assert.deepEqual(Object.keys(keys),actions.map(([id])=>id))
  assert.deepEqual(savedKeys({lookLeft:['KeyW']}).throttle,['ArrowUp'],'saved keys win over defaults')
})

test('Key names follow the printed key and help text names the bound key',()=>{
  assert.equal(keyLabel('KeyW'),'W')
  assert.equal(keyLabel('Digit4'),'4')
  assert.equal(keyLabel('ArrowLeft'),'←')
  assert.equal(keyLabel('Numpad5'),'Num 5')
  assert.equal(keyLabel('NumpadAdd'),'Num +')
  assert.equal(keyLabel('ShiftRight'),'Right Shift')
  const keys=assign(freshKeys(),'next',0,'Digit9').keys
  assert.equal(keyName(keys,'next'),'9')
  assert.equal(withKeys('Press {next} to skip.',keys),'Press 9 to skip.')
  assert.equal(withKeys('Press {camera}.',clearKey(keys,'camera',0)),'Press a key set in Controls.')
})
