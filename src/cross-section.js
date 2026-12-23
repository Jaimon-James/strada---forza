// The road's cross-section, in metres from the centreline. Lanes run on
// both sides of it: traffic in the direction of travel keeps to +l,
// oncoming traffic to -l (src/traffic.js).
//
// A map may give road:{lanes, lane, median, shoulder, dash} (src/maps/):
//   lanes     lanes each way
//   lane      lane width
//   median    centreline to the inner edge line; 0 puts a dashed centre
//             line on the centreline instead. Any other median has a
//             concrete barrier on the centreline (BARRIER), so it must
//             leave room for the barrier's foot
//   shoulder  paved width beyond the outer edge line
//   dash      [paint length, period] of the dashed lines
//
// The main route is one lane each way. Its numbers are written out in
// MAIN rather than derived, so it keeps every bit of its old constants.
// Everything past the edge (kerb, rails, verge, scenery) moves out by
// widen = pave - 4.25, which is exactly 0 on the main route.
export const CAMBER=-.00117

// The median barrier: the published New Jersey concrete shape, 813 mm
// tall, 610 mm across the foot and 152 mm across the top. Points go up
// one face as [offset from the centreline, height]; the foot starts a
// little below the road so no seam shows. Cars and debris meet the foot.
export const BARRIER=Object.freeze([[.305,-.04],[.305,.076],[.127,.33],[.076,.813]].map(p=>Object.freeze(p)))
const FOOT=BARRIER[0][0]

export const MAIN=Object.freeze({
  lanes:1,lane:3.937,median:0,shoulder:.313,dash:Object.freeze([3.4,9]),
  edgeLine:3.937,pave:4.25,rail:4.68,widen:0,barrier:0,
  centres:Object.freeze([2.033]),
  lines:Object.freeze([Object.freeze({at:0,dashed:true}),Object.freeze({at:3.937,dashed:false})]),
  // Road mesh columns on one side; the strip mirrors them.
  columns:Object.freeze([0,2.36,3.96,4.585]),
  field:Object.freeze({mid:0,half:2.87,pair:2.85})
})

const LIMITS={lanes:[1,5],lane:[2.75,4.5],median:[0,6],shoulder:[.2,4]}

export function crossSection(road){
  if(!road)return MAIN
  const r={lanes:MAIN.lanes,lane:MAIN.lane,median:MAIN.median,shoulder:MAIN.shoulder,dash:MAIN.dash,...road}
  for(const [key,[lo,hi]] of Object.entries(LIMITS)){
    const v=r[key]
    if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)throw Error(`road.${key} must be ${lo}-${hi}`)
  }
  if(!Number.isInteger(r.lanes))throw Error('road.lanes must be a whole number')
  if(r.median>0&&r.median<2*FOOT)throw Error(`road.median must be 0, or at least ${2*FOOT} to fit the barrier`)
  if(!Array.isArray(r.dash)||r.dash.length!==2||!(r.dash[0]>0&&r.dash[1]>r.dash[0]))throw Error('road.dash must be [paint, period], paint shorter than period')
  const edgeLine=r.median+r.lanes*r.lane
  const pave=edgeLine+r.shoulder
  const lines=[]
  if(r.median>0)lines.push({at:r.median,dashed:false})
  else lines.push({at:0,dashed:true})
  for(let k=1;k<r.lanes;k++)lines.push({at:r.median+k*r.lane,dashed:true})
  lines.push({at:edgeLine,dashed:false})
  // A column at each line keeps the paint on flat facets; the mesh steps
  // across wide lanes at no more than 2.4 m.
  const columns=[0]
  for(const {at} of lines){
    const last=columns.at(-1),target=at===edgeLine?edgeLine+.023:at
    if(target<=last)continue
    const steps=Math.ceil((target-last)/2.4)
    for(let i=1;i<=steps;i++)columns.push(last+(target-last)*i/steps)
  }
  columns.push(pave+.335)
  // A closed road's field of cars (a race, a two-player drive) spreads
  // across one carriageway: mid is its middle, half how far a car's
  // centre may go either side, 1.38 m in from the pavement edge as on
  // the main route, and pair the same for the two-player start.
  const inner=r.median>0?FOOT:-pave
  const half=(pave-inner)/2-1.38
  return Object.freeze({
    lanes:r.lanes,lane:r.lane,median:r.median,shoulder:r.shoulder,dash:Object.freeze([...r.dash]),
    edgeLine,pave,rail:pave+.43,widen:pave-MAIN.pave,
    // Half the barrier's foot, the face cars and debris meet; 0 for none.
    barrier:r.median>0?FOOT:0,
    centres:Object.freeze(Array.from({length:r.lanes},(_,i)=>r.median+(i+.5)*r.lane)),
    lines:Object.freeze(lines.map(line=>Object.freeze(line))),
    columns:Object.freeze(columns),
    field:Object.freeze({mid:(inner+pave)/2,half,pair:half-.02})
  })
}

// The lane whose centre is nearest offset l, counting out from the
// centreline on either side.
export function nearestLane(section,l){
  const x=Math.abs(l),c=section.centres
  let best=0
  for(let i=1;i<c.length;i++)if(Math.abs(x-c[i])<Math.abs(x-c[best]))best=i
  return best
}

// Height of the road mesh above the centreline profile at offset l: the
// camber CAMBER·l² sampled at the columns, straight between them, as the
// strip in src/road.js is built.
export function stripHeight(section,l){
  const x=Math.abs(l),c=section.columns
  let i=1
  while(i<c.length-1&&c[i]<x)i++
  const a=c[i-1],b=c[i],t=Math.min(1,(x-a)/(b-a))
  return CAMBER*(a*a+t*(b*b-a*a))
}

// Paint cover under a 150 mm tread at offset l, distance d: 1 on a line.
// The main route's own formula stays in src/ride.js.
export function paintCover(section,l,d){
  const x=Math.abs(l),[paint,period]=section.dash
  const dash=Math.abs(((d+5)%period+period)%period-period*.5)
  let cover=0
  for(const line of section.lines){
    const on=1-smoothstep(.019,.151,Math.abs(x-line.at))
    cover=Math.max(cover,line.dashed?on*(1-smoothstep(paint*.5-.07,paint*.5+.08,dash)):on)
  }
  return cover
}
function smoothstep(a,b,x){
  const f=Math.min(1,Math.max(0,(x-a)/(b-a)))
  return f*f*(3-2*f)
}

// Offset across one lane, in the main route's lane frame: 0 at the lane's
// inner line, 3.937 at its outer one. The wheel-track wear and the lamp
// pool repeat in every lane this way. Medians and shoulders read 0.
export function laneTrack(section,x){
  if(section===MAIN)return x
  if(x<section.median||x>section.edgeLine)return 0
  return (x-section.median)%section.lane*(MAIN.lane/section.lane)
}

// GLSL for a custom cross-section, matching laneTrack and paintCover.
// The main route's shaders keep their own text.
export const glslFloat=x=>{const s=String(+x.toFixed(6));return /[.e]/.test(s)?s:s+'.'}
const g=glslFloat
export function laneGLSL(section){
  const [paint,period]=section.dash
  const solid=section.lines.filter(l=>!l.dashed).map(l=>g(l.at))
  const dashed=section.lines.filter(l=>l.dashed).map(l=>g(l.at))
  const each=(list,body)=>list.map(at=>body(at)).join('\n  ')
  return /*glsl*/`
float laneTrack(float x){
  if(x<${g(section.median)}||x>${g(section.edgeLine)})return 0.;
  return mod(x-${g(section.median)},${g(section.lane)})*${g(MAIN.lane/section.lane)};
}
float dashGap(float d,float aa){
  return 1.-smoothstep(${g(paint*.5-.008)},${g(paint*.5+.02)}+aa,abs(mod(d+5.,${g(period)})-${g(period*.5)}));
}
float paintLines(float x,float d,float fw,float aa){
  float lines=0.,broken=dashGap(d,aa);
  ${each(solid,at=>`lines=max(lines,1.-smoothstep(.049-fw*.52,.06+fw*.54,abs(x-${at})));`)}
  ${each(dashed,at=>`lines=max(lines,(1.-smoothstep(.05-fw*.45,.062+fw*.57,abs(x-${at})))*broken);`)}
  return lines;
}
float paintMark(float x,float d){
  float mark=0.,dash=step(abs(mod(d+5.,${g(period)})-${g(period*.5)}),${g(paint*.5+.01)});
  ${each(solid,at=>`mark=max(mark,step(abs(x-${at}),.057));`)}
  ${each(dashed,at=>`mark=max(mark,step(abs(x-${at}),.057)*dash);`)}
  return mark;
}
`
}
