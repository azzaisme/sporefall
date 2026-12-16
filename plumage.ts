import {grid} from './surface'
import type {Shape} from './art'
import {v,add,unit,sub,cross,tau,mul} from './vectors'
import {mix,region,radial,sin,cos} from './sculpt'

// Imbricated lanceolate tufts. The broad face follows the thorax.
// Each tuft splays into a fan of finer, individually bent guard hairs.
export function collar(g: Shape) {
  region(g,86,()=>{
    const whorls=g.coarse?3:5
    for(let j=0;j<whorls;j++){
      const count=g.coarse?10:15+j%2
      const h=j/(whorls-1)
      for(let i=0;i<count;i++){
        const id=j*73+i*41,a=tau*(i+.44*j+.1*sin(id))/count
        const T=radial(a+1.57,1,0)
        const front=Math.max(0,cos(a))
        const y=1.156-.197*h-.1*front
        const reach=.465+.043*sin(3*h)+.027*cos(id*5)-.091*front
        const c=[0xff7244,0xe64030,0xb71c25,0x971421,0x711225][Math.round(h*4)]
        const root=radial(a,.155+.071*h,y)
        const high=radial(a+.11,.377+.06*h,y+.13-.137*h)
        const tip=radial(a+.213+.094*sin(id*3),reach,y+.119-.286*h+.052*sin(id*9))
        tip.z-=.116
        const path=(t:number)=>mix(mix(root,high,t),mix(high,tip,t),t)
        const sweep=(t:number)=>unit(sub(path(t+.02),path(t-.02)))
        const face=(t:number)=>unit(cross(sweep(t),T))
        const at=(t:number,u:number,layer:number)=>{
          const w=Math.pow(Math.max(.00001,sin(t*Math.PI)),.73)*(.72+.54*t)
          return add(add(path(t),T,w*.102*u),face(t),w*layer)
        }
        const steps=g.coarse?4:12,edges=g.coarse?6:14
        const rows=[],nn=[]
        for(let k=0;k<=steps;k++){
          const t=k/steps,line=[],norm=[]
          for(let m=0;m<edges;m++){
            const b=m*tau/edges
            line.push(at(t,cos(b),sin(b)*.068))
            norm.push(unit(add(add(mul(T,.64*cos(b)),face(t),sin(b)),sweep(t),.44*t*t)))
          }
          rows.push(line);nn.push(norm)
        }
        grid(g,rows,c,.016,(j,m)=>.59+.46*j/steps+.044*sin(id+m*tau/edges*3),T,true,nn)
        if(g.coarse)continue
        // Tufts have a convex surface. Offset each fibre from that surface
        // then let it curl back to form the broken feathered edge.
        for(let f=0;f<25;f++){
          const u=f/12.5-.96,r=id+f*17.36
          const loft=.072*Math.sqrt(1-u*u)+.006*sin(r)+.003
          const length=.998+.087*cos(r*3.13)+.053*Math.abs(u)
          // Fixed sections carry the same tangent frame and width through
          // both adjacent segments. The tips sweep away from the clump.
          const fibre=(t:number)=>{
            const q=t*length, bend=t*t*t
            const p=at(Math.min(q,.89),u*(1+.19*t),loft)
            const curl=add(add(p,sweep(.89),Math.max(0,q-.89)*.39),T,.023*sin(r)*bend)
            return add(curl,face(.89),(.015+.018*cos(3*r))*bend)
          }
          const strip=[],normals=[]
          for(let k=0;k<=7;k++){
            const t=.14+.86*k/7, p=fibre(t)
            const w=(.0041+.001*cos(r))*Math.pow(1.01-t,.57)
            const n=unit(add(face(Math.min(.89,t)),T,u*.93))
            const side=unit(cross(unit(sub(fibre(t+.01),fibre(t-.01))),n))
            strip.push([add(p,side,-w),add(p,side,w)])
            normals.push([n,n])
          }
          grid(g,strip,c,.024,(j)=>.72+.16*cos(r*4)+.08*h+.31*j/7,T,false,normals)
        }
      }
    }
  })
}
