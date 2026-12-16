import type { Shape } from './art'
import { type Vec, add, sub, unit, cross, mul, Z, up, tau } from './vectors'

// A shared vertex carries one normal and pigment through all incident faces.
// This path is for local-space actors. Terrain uses Shape.tri to route chunks.
export function grid(g: Shape, rows: Vec[][], paint: number, light: number,
  shade: (j:number,i:number)=>number, outward: Vec, loop=false,
  normals?:Vec[][], closed=false) {
  const m=rows[0].length, n=rows.length
  const origin=g.p.length/3
  const clamp=(i:number)=>Math.max(0,Math.min(m-1,i))
  const adj=(i:number)=>loop?(i+m)%m:clamp(i)
  const normal=(j:number,i:number)=>{
    const across=sub(rows[j][adj(i+1)],rows[j][adj(i-1)])
    const along=sub(rows[Math.min(n-1,j+1)][i],rows[Math.max(0,j-1)][i])
    return unit(cross(across,along))
  }
  const mid=normal(n>>1,m>>1)
  const sign=mid.dot(normals?.[n>>1][m>>1]??outward)<0?-1:1
  for(let j=0;j<n;j++)for(let i=0;i<m;i++){
    const p=rows[j][i], N=normals?.[j][i]??mul(normal(j,i),sign)
    const k=shade(j,i)
    g.p.push(p.x,p.y,p.z)
    g.n.push(N.x,N.y,N.z)
    g.c.push(Math.min(255,(paint>>16)*k),Math.min(255,(paint>>8&255)*k),Math.min(255,(paint&255)*k),255*light)
    g.uv.push(g.kind,g.link?(p.distance(g.link.a)<p.distance(g.link.b)?g.link.start:g.link.end):Math.min(1,Math.max(0,p.y/2.1)))
    if(!j||(!i&&!loop))continue
    const d=origin+j*m+i,c=d+(i?-1:m-1),a=c-m,b=d-m
    if(!closed || sign>0)g.indices.push(a,b,d,a,d,c)
    if(!closed || sign<0)g.indices.push(a,d,b,a,c,d)
  }
}

// Parallel-transported circular sections. Account for both the taper and
// the fluted cross section when deriving the normal, even at colour seams.
export function spindle(g:Shape, path:Vec[], radii:number[], sides:number, paint:number|number[],
  light:number|number[], flute=0) {
  const rings:Vec[][]=[],normals:Vec[][]=[]
  let x:Vec|undefined
  for(let j=0;j<path.length;j++){
    const a=Math.max(0,j-1), b=Math.min(path.length-1,j+1)
    const axis=unit(sub(path[b],path[a]))
    x=x?unit(add(x,axis,-x.dot(axis))):unit(cross(axis,Math.abs(axis.y)>.9?Z:up))
    const z=cross(axis,x),row=[],nn=[]
    const slope=(radii[b]-radii[a])/Math.max(.00001,path[b].distance(path[a]))
    for(let i=0;i<sides;i++){
      const t=tau*i/sides,f=5*t+4*j/path.length
      const u=add(mul(x,Math.cos(t)),z,Math.sin(t))
      const v=add(mul(x,-Math.sin(t)),z,Math.cos(t))
      const k=1+flute*Math.sin(f)
      row.push(add(path[j],u,k*radii[j]))
      nn.push(unit(add(add(u,v,-flute*5*Math.cos(f)/k),axis,-slope*k)))
    }
    rings.push(row);normals.push(nn)
  }
  const color=(j:number)=>typeof paint==='number'?paint:paint[j%paint.length]
  const glow=(j:number)=>typeof light==='number'?light:light[j%light.length]
  for(let j=0;j<path.length-1;){
    let end=j+1
    while(end<path.length-1&&color(end)===color(j)&&glow(end)===glow(j))end++
    grid(g,rings.slice(j,end+1),color(j),glow(j),()=>1,Z,true,normals.slice(j,end+1))
    j=end
  }
}
