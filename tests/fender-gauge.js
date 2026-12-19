import {Vector3} from 'three'

const {abs,min,max,hypot}=Math

// Project the actual exterior panels onto the y,z plane. Bin triangles
// by height so every measured tyre sample needs only a few candidates.
export function makeGauge(data,frontHub=data.offset){
  const inner=min(data.offset,frontHub)
  const {position:p,finish:f}=data.body.attributes,idx=data.body.index.array
  const point=i=>new Vector3().fromBufferAttribute(p,i)
  const rows=[],row=y=>Math.floor(y*40)
  for(let i=0;i<idx.length;i+=3){
    const j=idx[i],k=idx[i+1],l=idx[i+2]
    if(f.getX(j)!==0||max(p.getX(j),p.getX(k),p.getX(l))<inner+.053)continue
    const a=point(j),b=point(k),c=point(l)
    if(min(a.y,b.y,c.y)>.89||max(abs(a.z),abs(b.z),abs(c.z))<.7)continue
    const y0=row(min(a.y,b.y,c.y)),y1=row(max(a.y,b.y,c.y))
    const z0=min(a.z,b.z,c.z),z1=max(a.z,b.z,c.z)
    const u=b.sub(a),v=c.sub(a),det=u.y*v.z-u.z*v.y
    if(abs(det)<1e-10)continue
    const triangle={a,u,v,z0,z1,d:1/det}
    for(let n=y0;n<=y1;n++)(rows[n]??=[]).push(triangle)
  }
  function panel(y,z){
    let x=0
    for(const {a,u,v,z0,z1,d} of rows[row(y)]??[]){
      if(z<z0||z>z1)continue
      const m=((y-a.y)*v.z-(z-a.z)*v.y)*d,n=(u.y*(z-a.z)-u.z*(y-a.y))*d
      if(m>=0&&n>=0&&m+n<=1)x=max(x,a.x+m*u.x+n*v.x)
    }
    return x
  }
  const tyre=data.wheel.attributes,shoulder=[],q=new Vector3()
  for(let i=0;i<tyre.position.count;i++){
    if(tyre.finish.getX(i)===6&&tyre.position.getX(i)>.1)
      shoulder.push(new Vector3().fromBufferAttribute(tyre.position,i))
  }
  return function measure(transform,r,axle,stats,hub=data.offset){
    for(const p of shoulder){
      q.copy(p).applyMatrix4(transform)
      if(q.y<r-.05||abs(q.x)<hub+.047)continue
      // The folded lip turns back inside the opening at r + 26 mm.
      // Ignore the internal return and points below the visible arch.
      const gap=hypot(max(0,q.y-r),q.z-axle)-r
      if(gap<.026||gap>.153)continue
      const x=panel(q.y,q.z)
      if(!x)continue
      stats.count++
      stats.over=max(stats.over,abs(q.x)-x)
    }
  }
}
