// Pista di Prova: a short invented test road for the map system. A few
// open bends on a low rise, over gently rolling ground. It holds no
// landmarks, so it shows what a map without the main route's places looks
// like. Open it with ?map=prova in the dev game.
const LENGTH=3200

export default {
  id:'prova',
  name:'Pista di Prova',
  length:LENGTH,
  stage:1600,
  stages:[
    {name:'Pista di Prova',label:'Test road',start:0},
    {name:'Rettilineo',label:'Back straight',start:1600}
  ],
  finish:'Arrivo',
  features:{},
  flags:{},
  profile:()=>({
    // Heading in radians. The tightest bend, near 2400 m, has a radius of
    // about 280 m, far wider than the main route's tightest (57 m).
    heading:[
      [-1700,0],[-200,0],[0,0],[320,0],[520,.36],[820,.38],[1040,-.08],[1280,-.46],[1480,-.47],
      [1760,-.02],[2280,0],[2480,.55],[2700,.58],[2920,.04],[3400,0],[LENGTH+1800,0]
    ],
    elevation:[[-1700,40],[0,40],[600,44],[1400,38.5],[2200,46],[LENGTH,40],[LENGTH+1800,40]]
  }),
  // Flat to just past the rail, then a shallow valley floor that rises
  // towards low hills on both sides.
  terrain(d,l,{altitude,bank,smooth,noise,clamp,PAVE}){
    const a=Math.max(0,Math.abs(l)-PAVE)
    const road=altitude(d)+bank(d)*clamp(l,-32,32)-.038
    const verge=smooth(.6,3,a)*.02*a
    const hills=smooth(6,60,a)*(.06*a+3*noise(d*.004,l*.01)+1.2)
    return road+verge+hills
  }
}
