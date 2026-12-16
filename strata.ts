import * as pc from "playcanvas"
import {random} from "./rules.ts"
import {sunDirection as sun} from "./sunlight"
// Toroidal warped Voronoi. RG slope, B cavity, A bedding.
export function strataMap(d:pc.GraphicsDevice){
 const size=512,tex=new pc.Texture(d,{width:size,height:size,format:pc.PIXELFORMAT_RGBA8,mipmaps:true,anisotropy:4})
 const bytes=tex.lock() as Uint8Array,rand=random("Columnar jointing")
 const cells=Float32Array.from({length:192},rand),height=new Float32Array(size*size)
 const clip=(x:number)=>Math.min(1,Math.max(0,x))
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
 const i=y*size+x,u=x*Math.PI/256,v=y*Math.PI/256
 const a=x/64+.14*Math.sin(3*v+u)+.036*Math.sin(11*u+7*v)+.009*Math.sin(42*v-15*u)
 const b=y/64+.21*Math.sin(2*u-v)+.055*Math.sin(8*u+11*v)+.014*Math.sin(38*u+9*v)
 let f=10,g=10,bed=0
 for(let j=Math.floor(b)-1;j<=Math.floor(b)+1;j++)for(let k=Math.floor(a)-1;k<=Math.floor(a)+1;k++){
 const id=((j&7)*8+(k&7))*3
 const dist=(a-k-cells[id])**2+(b-j-cells[id+1])**2
 if(dist<f){g=f;f=dist;bed=cells[id+2]}else g=Math.min(g,dist)
 }
 const ridge=Math.sqrt(g)-Math.sqrt(f),rock=clip(ridge*8)
 const lamina=Math.sin(29*v+11*u+3*Math.cos(u*5+v*8)+.7*Math.cos(31*u+4*v))
 height[i]=rock*.62+bed*.18+lamina*.047+rand()*.045+.09*Math.sin(a*6.283)
 bytes[4*i+2]=255*clip(ridge*17);bytes[4*i+3]=255*clip(.12+bed*.7+lamina*.125)
 }
 const h=(x:number,y:number)=>height[(x&511)+(y&511)*512]
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
 const i=(y*size+x)*4
 bytes[i]=255*clip(.5+1.48*(h(x-1,y)-h(x+1,y)))
 bytes[i+1]=255*clip(.5+1.48*(h(x,y-1)-h(x,y+1)))
 }
 tex.unlock();return tex
}
// Fixed belt lighting allows one directional bake per generated planet.
export function shadowAtlas(device:pc.GraphicsDevice,center:pc.Vec3,parts:Iterable<{p:number[],uv:number[],indices?:number[]}>,side=1024){
 const data=new Uint16Array(side*side)
 const right=new pc.Vec3().cross(sun,pc.Vec3.UP).normalize()
 const top=new pc.Vec3().cross(right,sun),point=new pc.Vec3()
 const x=new Float64Array(3),y=x.slice(),z=x.slice()
 for(const {p,uv,indices} of parts)for(let i=0;i<(indices?.length??p.length/3);i+=3){
 if(uv[(indices?indices[i]:i)*2]===6)continue
 for(let j=0;j<3;j++){
 const k=3*(indices?indices[i+j]:i+j)
 point.set(p[k],p[k+1],p[k+2]).sub(center)
 x[j]=(side-1)*.5+side/64*point.dot(right);y[j]=(side-1)*.5+side/64*point.dot(top);z[j]=32768+1024*point.dot(sun)
 }
 const ax=x[1]-x[0],ay=y[1]-y[0],bx=x[2]-x[0],by=y[2]-y[0],det=ax*by-ay*bx
 if(Math.abs(det)<.0001)continue
 const endX=Math.max(x[0],x[1],x[2]),endY=Math.max(y[0],y[1],y[2])
 for(let v=Math.ceil(Math.min(y[0],y[1],y[2]));v<=endY;v++)
 for(let u=Math.ceil(Math.min(x[0],x[1],x[2]));u<=endX;u++){
 const dx=u-x[0],dy=v-y[0],a=(by*dx-bx*dy)/det,b=(ax*dy-ay*dx)/det
 if(a<0||b<0||a+b>1)continue
 if(u<0||v<0||u>=side||v>=side)continue
 const k=u+v*side
 data[k]=Math.max(data[k],z[0]+a*(z[1]-z[0])+b*(z[2]-z[0]))
 }
 }
 const tex=new pc.Texture(device,{width:side,height:side,mipmaps:false,format:pc.PIXELFORMAT_RG8,minFilter:pc.FILTER_NEAREST,magFilter:pc.FILTER_NEAREST})
 const bytes=tex.lock() as Uint8Array
 for(let i=0;i<data.length;i++){bytes[i*2]=data[i]>>8;bytes[i*2+1]=data[i]&255}
 tex.unlock();return tex
}
// Linear radiance encoded over 0..4, filtered by roughness.
export function skyProbe(device:pc.GraphicsDevice){
 const size=64,texture=new pc.Texture(device,{width:size,height:size,cubemap:true,format:pc.PIXELFORMAT_RGBA8,mipmaps:true})
 const ray=new pc.Vec3()
 for(let face=0;face<6;face++){
  const data=texture.lock({face}) as Uint8Array
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const a=(2*i+1)/size-1,b=(2*j+1)/size-1
   const [x,y,z]=[[1,-b,-a],[-1,-b,a],[a,1,b],[a,-1,-b],[a,-b,1],[-a,-b,-1]][face]
   ray.set(x,y,z).normalize()
   const haze=Math.exp(-Math.abs(ray.y+.65*ray.x*ray.z-.09)*13),light=Math.pow(Math.max(0,ray.dot(sun)),42),k=4*(j*size+i)
   data[k]=64*(.054+.27*haze+1.8*light)
   data[k+1]=64*(.089+.06*haze+.56*light)
   data[k+2]=64*(.15+.29*haze+.21*Math.abs(ray.y)+.12*light)
   data[k+3]=255
  }
  texture.unlock()
 }
 return texture
}