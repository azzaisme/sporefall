import {createServer} from 'vite'
import {writeFileSync,mkdirSync} from 'node:fs'
const app=await createServer({server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true}})
try{
 const {Shape}=await app.ssrLoadModule('/art.ts')
 const {animal,flower}=await app.ssrLoadModule('/fauna.ts')
 const {transmitter,rescueShip}=await app.ssrLoadModule('/hardware.ts')
 mkdirSync('release/sculpts',{recursive:true})
 const parts=[g=>transmitter(g,true),g=>rescueShip(g),flower,...[1,0,2,4,4,4].map((i,k)=>g=>animal(g,k+5,i,0))]
 for(let j=0;j<parts.length;j++){ if(process.env.PART && j!==Number(process.env.PART))continue;
  const g=new Shape()
  g.kind=2;parts[j](g)
  const data=[],map=new Map(),indices=[]
  for(let i=0;i<g.p.length;i+=3){
    const pos=g.p.slice(i,i+3),key=pos.map(v=>Math.round(v*10000)).join('/')
    let id=map.get(key)
    if(id===undefined){id=data.length/6;map.set(key,id);data.push(...pos,...g.c.slice(i/3*4,i/3*4+3))}
    indices.push(id)
  }
  const faces=g.indices.map(i=>indices[i])
  writeFileSync('release/sculpts/'+j+'.bin',Buffer.concat([Buffer.from(new Uint32Array([map.size,faces.length]).buffer),Buffer.from(new Float32Array(data).buffer),Buffer.from(new Uint32Array(faces).buffer),Buffer.from(new Uint32Array(indices).buffer)]))
  console.log(j,map.size,faces.length/3)
 }
}finally{await app.close()}
