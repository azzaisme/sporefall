import {v,add,unit,mul,cross,sub,type Vec} from "./vectors.ts"

type Kind="jump"|"run"|"slide"|"land"|"slam"|"tap"
type Mote={p:Vec,velocity:Vec,normal:Vec,age:number,life:number,r:number,stone:boolean}
const motes:Mote[]=[]
export const dustCount=()=>motes.length
let travel=0
export function clearDust(){motes.length=travel=0}
export function scatter(p:Vec,normal:Vec,kind:Kind,forward:Vec,right:Vec,velocity:Vec,quality:number){
 const count={tap:5,run:13,slide:9,jump:34,land:26,slam:44}[kind]
 const cap=[40,66,92,128][quality]
 const tap=kind==="tap",moving=kind==="run"||kind==="slide"
 const strength=tap?.33:kind==="slam"?1.5:1
 for(let i=0;i<Math.ceil(count*[.54,.8,1,1.25][quality]);i++){
   const side=(i%2?1:-1)
   const kick=kind==="jump"
   const lead=tap?.1:moving?.88:kick?1:.65
   const out=add(mul(forward,lead+Math.random()*.38),right,side*(.34+Math.random()*.44))
   const start=add(add(p,out,tap?.09:.53+Math.random()*.45),normal,.06)
   // The leading fan carries boot velocity so it rises into peripheral
   // vision. Keep the larger, slow rolling clouds near the ground.
   const speed=mul(out,(moving?6.3:kick?9:6)*strength)
   speed.addScaled(normal,(kick?6.8:kind==="slide"?1.45:3.3)*strength+Math.random()*2.6*strength)
   if(!tap)speed.addScaled(velocity,1.12)
   if(motes.length>=cap)motes.shift()
   motes.push({p:start,velocity:speed,normal,age:0,life:(.26+Math.random()*.29)*Math.min(1,strength+.38),
     r:strength*(.09+Math.random()*.185),stone:i%2===0})
 }
}
export function footstep(distance:number,slide:boolean){
 travel+=distance
 const step=slide?.78:1.46
 if(travel<step)return false
 travel%=step
 return true
}
export function tickDust(dt:number){
 for(let i=motes.length-1;i>=0;i--){
   const m=motes[i]
   m.age+=dt
   if(m.age>=m.life){motes.splice(i,1);continue}
   m.p.addScaled(m.velocity,dt)
   m.velocity.mulScalar(Math.exp(-dt*(m.stone?1.2:1.82))).addScaled(m.normal,-dt*(m.stone?21:5))
 }
}
type Project=(p:Vec)=>Vec
export function drawDust(ctx:CanvasRenderingContext2D,eye:Vec,aim:Vec,project:Project){
 ctx.save()
 const {width,height}=ctx.canvas
 for(const m of motes){
   const depth=sub(m.p,eye).dot(aim)
   if(depth<.48)continue
   const {x,y}=project(m.p),t=m.age/m.life
   const r=Math.min(height*.13,height*m.r*(.48+1.45*t)/depth)
   if(y>height+r||x< -r||x>width+r||y< -r)continue
   ctx.globalAlpha=(1-t)*Math.min(1,t*8)*Math.min(1,Math.max(0,(y/height-.42)*4))
   if(m.stone){
     ctx.fillStyle=m.r>.14?"#ffd696":"#f69cbb"
     ctx.beginPath()
     const s=Math.min(3.4,r*.15)
     ctx.moveTo(x-s,y);ctx.lineTo(x+s,y-s);ctx.lineTo(x,y+1.3*s);ctx.fill()
     ctx.fillStyle="#79465c";ctx.fillRect(x-s*.6,y,s*.91,s*.74)
   }else{
     const fog=ctx.createRadialGradient(x,y,0,x,y,r)
     fog.addColorStop(0,"#f5bf9f9a")
     fog.addColorStop(.45,"#bd878c56")
     fog.addColorStop(1,"#91678b00")
     ctx.fillStyle=fog;ctx.fillRect(x-r,y-r,2*r,2*r)
   }
 }
 ctx.restore()
}
export function sparkle(ctx:CanvasRenderingContext2D,p:Vec,n:Vec,r:number,time:number,project:Project){
 const a=unit(cross(n,Math.abs(n.y)>.96?v(1):v(0,1))),b=cross(n,a)
 ctx.save()
 ctx.globalCompositeOperation="lighter"
 for(let j=0;j<(r<.5?5:16);j++){
   const u=(time*.72+j*.618+p.x*.29+p.z*.15)%1
   const f=u<0?u+1:u
   const angle=j*2.4+f*.5
   const q=add(add(add(p,a,r*.91*Math.cos(angle)),b,r*.91*Math.sin(angle)),n,r*(2.26*f-.95))
   const {x,y}=project(q)
   const flash=Math.sin(f*Math.PI)**7
   ctx.globalAlpha=flash*.86
   ctx.fillStyle="#9ce7ff"
   const len=j%4?1:1+flash*3
   ctx.fillRect(x-len,y-.6,2*len,1.2);ctx.fillRect(x-.6,y-len,1.2,2*len)
 }
 ctx.restore()
}
