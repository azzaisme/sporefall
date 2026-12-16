import {createServer} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const app=await createServer({server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true}})
try{
 const {Shape,model,mushroom,v,up}=await app.ssrLoadModule('/art.ts')
 const {wings}=await app.ssrLoadModule('/fauna.ts')
 const baked=JSON.parse(readFileSync('occlusion.json'))
 Shape.prototype.mesh=function(){return this}
 for(const [tag,i,id] of [['beacon',0,0],['terminal',0,0],['ship',0,1],['crown',0,2],...[1,0,2,4,4,4].map((k,j)=>['enemy',k+20*(5+j),3+j])]){
   for(let mask=0;mask<(tag==='enemy'?4:1);mask++){
     const g=model(tag,i+mask*5),bytes=Buffer.from(baked[id],'base64')
     const entries=new Map()
     for(let j=0;j<g.p.length;j+=3){
       const uv=g.uv[j*2/3+1]
       if(uv>-10)continue
       const key=g.p.slice(j,j+3).map(x=>Math.round(x*1e4)).join('/')
       if(!entries.has(key))entries.set(key,entries.size)
       const k=entries.get(key)
       assert.equal(Math.round((-10-uv)*255),bytes[k])
     }
     assert(entries.size>bytes.length*.85)
     assert(g.p.every(Number.isFinite)&&g.n.every(Number.isFinite))
     console.log(tag,i,mask,entries.size,bytes.length,'valid samples')
   }
 }
 const extras=[]
 const parts=[['Rimewing cap',g=>mushroom(g,v(0,.925,-.156),up,1.747,0x1569bf,true)],['Stingbud wings',g=>wings(g,false)],['Queen wings',g=>wings(g,true)]]
 for(const [name,make] of parts){
   const g=new Shape();make(g)
   extras.push({name,p:g.p,c:g.c,f:g.indices})
 }
 mkdirSync('release/sculpts',{recursive:true})
 writeFileSync('release/sculpts/extras.json',JSON.stringify(extras))
}finally{await app.close()}
