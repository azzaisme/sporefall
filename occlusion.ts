import table from './occlusion.json'
import type {Shape} from './art'
// One sample per welded position, in deterministic generator order. Keep the
// mesh's split normals and material seams. The deploy contains no Blender code.
export function visibility(g:Shape,id:number){
 if(g.coarse)return
 const raw=atob(table[id]),map=new Map<number,number>()
 for(let i=0,k=1;i<g.p.length;i+=3,k+=2){
    const x=Math.round(g.p[i]*10000),y=Math.round(g.p[i+1]*10000),z=Math.round(g.p[i+2]*10000)
    const key=(x*1048576+y)*131072+z
    let a=map.get(key)
    if(a===undefined){
      const sample=raw.charCodeAt(map.size)
      a=Number.isFinite(sample)?sample/255:1
      map.set(key,a)
    }
    // Reserve a negative UV interval on these assets. Decode before varying interpolation.
    g.uv[k]=-10-a
 }
}
