import {segments} from "./fracture.ts"
import {v,sub,type Vec} from "./vectors.ts"

export const tips=segments.filter(s=>s.tip).map(s=>v(...s.end))
const faces:{a:Vec,e:Vec,f:Vec}[][]=tips.map(()=>[])
// One swept bound per prism, built from the same triangles as the ray test.
const bounds=tips.map(tip=>({center:tip.clone().mulScalar(.5),r2:0}))
// Capture actual bevels and faces once. All grades share geometry.
export function indexFaces(id:number,positions:number[],start:number){
 for(let i=start;i<positions.length;i+=9){
   const at=(k:number)=>v(positions[i+k],positions[i+k+1],positions[i+k+2])
   const a=at(0),b=at(3),c=at(6),box=bounds[id]
   for(const p of [a,b,c])box.r2=Math.max(box.r2,sub(p,box.center).lengthSq())
   faces[id].push({a,e:sub(b,a),f:sub(c,a)})
 }
}
export class Deposit {
 payout?:number
 readonly health:number[]
 readonly wear=new Float32Array(12)
 readonly maximum:number[]
 constructor(grade:number){
   const edge=[2,4,6][grade]
   this.maximum=tips.map((_,i)=>i?edge:[20,32,50][grade])
   this.health=this.maximum.slice()
 }
 // Aimed hits stay local. Area moves and precision cuts act on the seam.
 hit(index:number,power:number){
   let damage=0
   const broken:number[]=[]
   for(let j=0;j<this.health.length&&power>0;j++){
     if(!this.health[j]||(index>=0&&j!==index))continue
     const loss=this.health[j]-power<1e-6?this.health[j]:power
     this.health[j]-=loss
     damage+=loss
     power-=loss
     this.wear[j]=1-this.health[j]/this.maximum[j]
     if(!this.health[j])broken.push(j)
   }
   return {damage,broken}
 }
 value(index:number,total:number){
   const side=Math.floor(total/14)
   return index?side:total-10*side
 }
 trace(origin:Vec,dir:Vec){
   let distance=Infinity,index=-1
   const p=v(),q=v(),s=v()
   for(let j=0;j<faces.length;j++){
     if(!this.health[j])continue
     const box=bounds[j]
     s.sub2(box.center,origin)
     const along=s.dot(dir)
     if(s.lengthSq()-along*along>box.r2+1e-6)continue
     for(const {a,e,f} of faces[j]){
       p.cross(dir,f)
       const det=e.dot(p)
       if(Math.abs(det)<1e-9)continue
       s.sub2(origin,a)
       const u=s.dot(p)/det
       if(u<0||u>1)continue
       q.cross(s,e)
       const b=dir.dot(q)/det
       if(b<0||u+b>1)continue
       const t=f.dot(q)/det
       if(t>=0&&t<distance){distance=t;index=j}
     }
   }
   return {distance,index}
 }
}
