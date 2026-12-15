import * as pc from "playcanvas"
import {random} from "./rules.ts"

// Grow once on a torus. Each runner has a fleshy body, satellite fibres
// and daughter hyphae. RG encodes relief slope, B thickness, A diffusion.
export function growColony(){
 const size=1024,rand=random("Sporefall / rhizomorphs")
 const index=(x:number,y:number)=>(x&1023)+((y&1023)<<10)
 const field=new Float32Array(size*size),halo=new Float32Array(field.length)
 function dab(x:number,y:number,r:number){
   const reach=Math.ceil(r*1.8)
   for(let j=Math.floor(y)-reach;j<=y+reach;j++)for(let i=Math.floor(x)-reach;i<=x+reach;i++){
     const d=((x-i)**2+(y-j)**2)/(r*r),k=index(i,j)
     if(d<1)field[k]=Math.max(field[k],Math.sqrt(1-d)*Math.min(1,.48+r*.12))
     if(d<3)halo[k]=Math.max(halo[k],(1-d/3)**2)
   }
 }
 function grow(x:number,y:number,a:number,r:number,len:number,order:number){
   let bend=0,branch=8+rand()*22
   for(let t=0;t<len;t+=1.16){
     bend=.93*bend+(rand()-.5)*(.021+.009*(2-order))
     a+=bend+.008*Math.sin(.072*t)
     const dx=Math.cos(a),dy=Math.sin(a)
     x+=dx*1.16;y+=dy*1.16
     const width=r*(.92+.13*Math.sin(t*.063)+.09*Math.sin(t*.19))*Math.min(1,3*(1-t/len)+.06)
     dab(x,y,Math.max(.58,width))
     if(order===2){
       const off=width*(1.62+.56*Math.sin(.045*t))
       dab(x-dy*off,y+dx*off,Math.max(.68,width*.22))
       dab(x+dy*off,y-dx*off,Math.max(.66,width*.15))
     }
     if(order&&t>branch){
       branch=t+18+rand()*57
       dab(x,y,width*1.36)
       grow(x,y,a+(rand()<.5?-1:1)*(.42+rand()*.81),Math.max(.85,width*.48),order===2?85+rand()*230:22+rand()*52,order-1)
     }
   }
 }
 for(let j=0;j<9;j++)grow(rand()*size,rand()*size,j*2.4,3.1+rand()*4.6,960+rand()*510,2)
 const data=new Uint8Array(size*size*4)
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const i=index(x,y)
   data[i*4]=128+126*(field[index(x-1,y)]-field[index(x+1,y)])
   data[i*4+1]=128+126*(field[index(x,y-1)]-field[index(x,y+1)])
   data[i*4+2]=field[i]*255
   data[i*4+3]=halo[i]*255
 }
 return data
}

export function colonyMap(device:pc.GraphicsDevice){
 const map=new pc.Texture(device,{width:1024,height:1024,format:pc.PIXELFORMAT_RGBA8,mipmaps:true,anisotropy:4})
 const bytes=map.lock() as Uint8Array
 bytes.set(growColony())
 map.unlock()
 return map
}
