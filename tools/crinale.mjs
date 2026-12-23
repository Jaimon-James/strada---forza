import {writeFile,readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {pitch,hi,lo,total,surveyCrinale} from '../src/crinale.js'
import {mainRoute} from '../src/route.js'
// Maps are surveyed in the game when they load; only the main route is baked.
assert(mainRoute,'tools/crinale.mjs bakes the main route only: unset STRADA_MAP')
const file=new URL('../public/models/crinale.bin',import.meta.url)
const data=surveyCrinale()
assert.equal(data.length,total)
if(process.argv.includes('--check'))assert.deepEqual(new Int16Array((await readFile(file)).buffer),data)
else await writeFile(file,data)
console.log('Surveyed',total,'points on',1+(hi-lo)/pitch,'cross sections')
