import assert from 'node:assert/strict'
import { createServer } from 'vite'
const root=process.env.ROOT||process.cwd()
const app=await createServer({root,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true}})
try {
 const {Shape,v}=await app.ssrLoadModule('/art.ts')
 const {lobe,petal,hook}=await app.ssrLoadModule('/sculpt.ts')
 const {wings,animal}=await app.ssrLoadModule('/fauna.ts')
 const {collar}=await app.ssrLoadModule('/plumage.ts')
 const checks=[
  ['head',g=>lobe(g,v(0,1.139,.34),.332,.282,.303,0x8e1128,.02,.18)],
  ['petal',g=>petal(g,v(.012,1.116,.685),v(.103,1.478,.499),v(.437,1.418,.223),.095,0xdb172d,0xff7492,.103)],
  ['foreleg',g=>hook(g,v(.173,.903,.22),v(.31,.735,.49),v(.447,.847,.761),.041,.048,0x680b24,.013,9)],
  ['collar',collar],
  ['membrane',g=>wings(g,false)],
  ['scout',g=>{g.kind=2;animal(g,6,0,0)}]
 ]
 for(const [name,build] of checks){
   const g=new Shape()
   build(g)
   const points=new Map()
   let normalSeams=0,paintSeams=0,min=Infinity,max=0
   for(let j=0;j<g.p.length/3;j++){
     if(name==='membrane' && ![70,71].includes(g.uv[2*j]))continue
     const pos=g.p.slice(j*3,j*3+3).map(x=>Math.round(x*1e6)).join()
     const n=g.n.slice(j*3,j*3+3), len=Math.hypot(...n)
     min=Math.min(min,len);max=Math.max(max,len)
     const color=g.c.slice(j*4,j*4+4).map(x=>Math.round(x)).join()
     const previous=points.get(pos)
     if(previous){
       const dot=previous.n.reduce((sum,k,i)=>sum+n[i]*k,0)
       if(dot < .9999*len*Math.hypot(...previous.n))normalSeams++
       if(previous.color!==color)paintSeams++
     }else points.set(pos,{n,color})
   }
   console.log(name,{points:points.size,normalSeams,paintSeams,min,max})
   if(process.env.ROOT)continue
   assert(min>.65&&max<1.5 && points.size>0,name)
   assert(g.indices.every(i=>i>=0&&i<g.p.length/3))
   if(['head','petal','foreleg','membrane'].includes(name)){
      assert.equal(normalSeams,0,name)
      assert.equal(paintSeams,0,name)
   }
 }
}finally{await app.close()}
