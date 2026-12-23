// Pista Larga: the test road of src/maps/prova.js, built as a divided road
// with three lanes each way, a median and wide shoulders. It tests wide
// cross-sections (src/cross-section.js). Open it with ?map=larga.
import prova from './prova.js'

export default {
  ...prova,
  id:'larga',
  name:'Pista Larga',
  stages:[
    {name:'Pista Larga',label:'Wide test road',start:0},
    {name:'Rettilineo',label:'Back straight',start:1600}
  ],
  road:{lanes:3,lane:3.6,median:1.2,shoulder:2.4,dash:[3,12]}
}
