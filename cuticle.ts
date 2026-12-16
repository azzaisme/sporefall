import * as pc from "playcanvas"
import { random } from "./rules.ts"

// Living tissue has soft pigment variation, without the angular Voronoi
// boundaries in the basalt map. All octaves wrap across both tile seams.
// RG stores signed slopes, B the shallow pore mask and A pigment thickness.
export function cuticleMap(device:pc.GraphicsDevice) {
  const size=512, mask=size-1, seed=random("rose cuticle")
  const tex=new pc.Texture(device,{
    name:"Cuticle", width:size,height:size,format:pc.PIXELFORMAT_RGBA8,
    mipmaps:true, minFilter:pc.FILTER_LINEAR_MIPMAP_LINEAR,anisotropy:4
  })
  const pixels=tex.lock() as Uint8Array
  const samples=Float32Array.from({length:size*size},seed)
  const height=new Float32Array(size*size)
  const smooth=(t:number)=>t*t*t*(t*(t*6-15)+10)
  const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
  function noise(x:number,y:number,step:number,offset:number) {
    const ix=Math.floor(x/step)*step, iy=Math.floor(y/step)*step
    const u=smooth((x-ix)/step),w=smooth((y-iy)/step)
    const a=(ix+offset)&mask,b=(a+step)&mask
    const row=(iy&mask)*size,next=((iy+step)&mask)*size
    return lerp(lerp(samples[row+a],samples[row+b],u),lerp(samples[next+a],samples[next+b],u),w)
  }
  const encode=(x:number)=>Math.round(255*Math.max(0,Math.min(1,x)))
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const j=x+y*size
    const big=noise(x,y,64,21), bend=noise(x,y,32,24)-.5
    const px=x+13*bend,py=y+11*big
    const tissue=noise(px,py,16,72),grain=noise(px,py,4,13)
    const pore=smooth(Math.max(0,(grain-.75)*4))
    height[j]=.59*big+.29*tissue+.092*noise(px,py,8,116)+.027*grain-.032*pore
    pixels[4*j+2]=encode(.95-.104*tissue-.23*pore)
    pixels[4*j+3]=encode(.227+.41*big+.13*tissue+.018*grain)
  }
  const h=(x:number,y:number)=>height[(x&mask)+(y&mask)*size]
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const j=4*(x+y*size)
    pixels[j]=encode(.5+1.18*(h(x-1,y)-h(x+1,y)))
    pixels[j+1]=encode(.5+1.18*(h(x,y-1)-h(x,y+1)))
  }
  tex.unlock()
  return tex
}
