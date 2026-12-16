import {grid,spindle} from './surface'
import type {Shape} from './art';
import {add, sub, mul, unit, cross, v, X, Z, up, tau, type Vec} from './vectors';
export const {sin,cos,pow,PI}=Math;
export const radial=(t:number,r:number,h:number)=>v(r*sin(t),h,r*cos(t));
export const mix=(a:Vec,b:Vec,t:number)=>a.clone().lerp(a,b,t);
export const ceramic=0xf1dbcc, rubber=0x110f1d, steel=0x413846, safety=0xe95416, amber=0xffab29, ice=0x57eafa, berry=0xd11159;
export function region(g:Shape,tag:number,build:()=>void){
  const previous=g.kind;g.kind=tag;build();g.kind=previous;
}
// Smooth ellipsoid in a rotated orthonormal frame. Normals use inverse radii.
export function lobe(g:Shape,o:Vec,w:number,h:number,d:number,col:number,light=0,tilt=0,sides=14,skew=0){
 const size=Math.max(w,h,d)
 sides=g.coarse?Math.max(6,Math.ceil(sides*.55)):Math.max(sides,size>.26?44:size>.124?32:size>.064?22:size>.034?16:10)
 const rows=Math.max(5,sides>>1),u=v(cos(tilt),sin(tilt),0),a=v(-sin(tilt)*cos(skew),cos(tilt)*cos(skew),sin(skew)),b=cross(u,a);
 const points:Vec[][]=[],normals:Vec[][]=[]
 for(let j=0;j<=rows;j++){
   const lat=j*PI/rows, row:Vec[]=[],nn:Vec[]=[]
   for(let i=0;i<sides;i++){
     const x=sin(lat)*cos(i*tau/sides),y=cos(lat),z=sin(lat)*sin(i*tau/sides)
     row.push(add(add(add(o,u,x*w),a,y*h),b,z*d))
     nn.push(unit(add(add(mul(u,x/w),a,y/h),b,z/d)))
   }
   points.push(row);normals.push(nn)
 }
 grid(g,points,col,light,()=>1,Z,true,normals,true)
}
// Swept quadratic, with its own attachment frame at each end.
export function hook(g:Shape,a:Vec,b:Vec,c:Vec,r:number,s:number,color:number|number[],glow=0,steps=7,flute=.03){
 if(g.coarse)steps=Math.max(3,Math.ceil(steps*.58))
 const size=Math.max(r,s)
 if(!g.coarse && size>.03)steps=Math.ceil(steps*1.65)
 const pts=[],radii=[];
 for(let j=0;j<=steps;j++){
  const t=j/steps;
  pts.push(mix(mix(a,b,t),mix(b,c,t),t));radii.push(s+(r-s)*pow(1-t,.77))
 }
 const sides=g.coarse?5:size>.076?24:size>.029?17:size>.012?11:8
 spindle(g,pts,radii,sides,color,glow,g.coarse?0:flute*.62)
}
// Cupped, keel-backed blade with curled margins. Both faces are visible.
export function petal(g:Shape,a:Vec,b:Vec,c:Vec,width:number,col:number,trim:number,light=.03,across?:Vec){
 const along=unit(sub(c,a)),u=across??unit(cross(along,Math.abs(along.z)>.95?X:Z)),z=unit(cross(u,along));
 const m=g.coarse?6:14, steps=g.coarse?6:24
 const rows:Vec[][]=[]
 for(let j=0;j<=steps;j++){
   const t=.5-.5*cos(PI*j/steps),o=mix(mix(a,b,t),mix(b,c,t),t)
   const r=width*(.006+pow(Math.max(0,sin(t*PI)),.63)*(.73+.42*t))
   const row=[]
   for(let i=0;i<=m;i++){
     const q=i*2/m-1
     row.push(add(add(o,u,q*r),z,(q*q*.44+.15*(1-Math.sqrt(q*q+.012)))*r))
   }
   rows.push(row)
 }
 grid(g,rows,col,light,(j,i)=>.48+.225*(1-cos(j*PI/steps))+.11*Math.abs(i*2/m-1),z)
 for(const i of [0,m])spindle(g,rows.map(row=>row[i]),rows.map((_,j)=>width*(.012+.023*sin(j*PI/steps))),g.coarse?4:8,trim,.35)
}
// Continuous radial cross sections, including return lips and inner walls.
export function lathe(g:Shape,o:Vec,profile:number[][],col:number,l=0,count=48,start=0,span=tau){
 for(let j=1;j<profile.length;j++){
  const [r,y]=profile[j-1],[s,h]=profile[j];
  const normal=(t:number)=>unit(radial(t,h-y,r-s));
  for(let i=0;i<count;i++){
   const a=start+span*i/count,b=a+span/count,N=normal(a),M=normal(b)
   const A=add(o,radial(a,r,y)),B=add(o,radial(b,r,y)),C=add(o,radial(b,s,h)),D=add(o,radial(a,s,h));
   if(r)g.tri(A,B,C,N,col,l,1,[N,M,M],true)
   if(s)g.tri(A,C,D,N,col,l,1,[N,M,N],true)
  }
 }
}
export function belt(g:Shape,o:Vec,r:number,y:number,h:number,c:number,l=0,count=48,start=0,span=tau){
 const m=Math.min(h*.19,r*.075);
 lathe(g,o,[[r-2*m,y],[r,y+m],[r,y+h-m],[r-2*m,y+h],[r-.08,y+h]],c,l,count,start,span)
}
export function cell(g:Shape,o:Vec,r:number,depth:number,c:number,fill:number,lum:number,axis=Z,vertical=up,reverseDepth=0){
 const u=unit(cross(vertical,axis)),y=cross(axis,u)
 // Each sixth starts on a flat, then rolls around one corner. The normals
 // run continuously around the lip and turn back down the recessed cup.
 const count=g.coarse?1:3, points:Vec[]=[], directions:Vec[]=[]
 const xy=(i:number)=>add(mul(u,cos(i*PI/3)),y,sin(i*PI/3))
 for(let j=0;j<6;j++){
   for(let k=0;k<count;k++){
     const n=xy(j+(count===1?0:k/(count-1)-.5))
     directions.push(n)
     points.push(add(mul(xy(j),.78),n,.217))
   }
 }
 const size=points.length
 const ring=(scale:number,z:number)=>points.map(v=>add(add(o,v,r*scale),axis,z))
 const normals=(a:number)=>directions.map(v=>add(mul(v,cos(a)),axis,sin(a)))
 const lip=ring(.982,depth)
 const outer=ring(1,depth-.065*r),base=reverseDepth?ring(1,.065*r-reverseDepth):ring(.962,-r)
 const inner=ring(.803,depth),wall=ring(.77,depth-.066*r)
 const bottom=ring(.655,depth*.107)
 const band=(a:Vec[],b:Vec[],na:Vec[],nb:Vec[],tint:number,lit:number,gain:number)=>{
   for(let i=0;i<size;i++){
     const k=(i+1)%size
     g.tri(a[i],a[k],b[k],na[i],tint,lit,gain,[na[i],na[k],nb[k]])
     g.tri(a[i],b[k],b[i],na[i],tint,lit,gain,[na[i],nb[k],nb[i]])
   }
 }
 const out=normals(0),top=normals(PI*.5),inside=normals(PI)
 // A hive cell is visible on both sides. Build a single wall with a
 // turned lip at each end so adjacent cups never overlap or z-fight.
 if(reverseDepth){
   const reverse=normals(-PI*.5),floor=normals(-PI*.682)
   const lip=ring(.982,-reverseDepth),inner=ring(.803,-reverseDepth)
   const wall=ring(.77,.066*r-reverseDepth),cup=ring(.655,-.107*reverseDepth)
   band(base,lip,out,reverse,c,.242,.98)
   band(lip,inner,reverse,reverse,c,.264,1)
   band(inner,wall,reverse,inside,c,.213,.94)
   band(wall,cup,inside,floor,c,.053,.47)
   for(let i=0;i<size;i++){
     const k=(i+1)%size
     g.tri(o,cup[i],cup[k],reverse[i],fill,lum,.97,[reverse[i],floor[i],floor[k]])
   }
 }
 band(base,outer,out,out,c,.086,.79)
 band(outer,lip,out,top,c,.242,.98)
 band(lip,inner,top,top,c,.264,1)
 band(inner,wall,top,inside,c,.213,.94)
 const floor=normals(PI*.682)
 band(wall,bottom,inside,floor,c,.053,.47)
 for(let i=0;i<size;i++){
   const k=(i+1)%size
   g.tri(o,bottom[i],bottom[k],axis,fill,lum,.97,[axis,floor[i],floor[k]])
 }
}
