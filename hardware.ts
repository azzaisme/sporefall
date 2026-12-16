import type {Shape} from "./art"
import {v,add,tau,up} from "./vectors"
import {belt,lathe,amber,ice,rubber,ceramic,safety,steel,radial,region,hook,lobe,PI} from "./sculpt"

export function transmitter(g:Shape,rescue:boolean){
 const c=rescue?0xff8f0f:ice,O=v()
 region(g,3,()=>{
  lathe(g,O,[[1.24,-.42],[1.38,.03],[1.31,.17],[1.12,.24],[.91,.47],[.81,.51],[0,.51]],steel,0,8)
  belt(g,O,.84,.44,.08,rubber)
  for(let j=0;j<24;j++){
    const a=j*PI/12
    for(const h of [.52,1.549,1.833]){
       belt(g,O,.797,h,.057,j%2?rubber:steel,0,3,a-.119,.238)
       g.tube(radial(a,.803,h+.025),radial(a,.826,h+.025),.017,.016,j%3?0xff9e2b:c,.7)
    }
    for(let i=0;i<3;i++){
       const t=a+.067*Math.sin(i+j*.57)
       const y=.599+i*.291+.211*(.5+.5*Math.cos(j*7+i))
       lobe(g,radial(t,.722,y),.008,.034,.008,0xffda6c,1,0,6)
    }
    if(j%3===0){
       g.tube(radial(a,.784,.458),radial(a,.784,1.829),.051,.046,steel)
       g.tube(radial(a,.831,.59),radial(a,.831,1.52),.012,.013,amber,.71)
    }
  }
  belt(g,O,.775,.51,.04,c,1.34)
  for(let i=0;i<12;i++){
   const a=i*tau/12
   lathe(g,O,[[1.44,-.16],[1.44,.06],[1.21,.26],[.93,.51],[.83,.53]],rubber,0,3,a-.102,.204)
   lathe(g,O,[[1.42,.11],[1.22,.29],[.93,.52],[.86,.53]],i%3?safety:steel,0,3,a-.058,.116)
   g.tube(radial(a,1.21,.308),radial(a,1.03,.455),.027,.024,c,.72)
   if(i%2===0)g.tube(radial(a+.16,.77,.51),radial(a+.16,.77,1.69),.051,.048,rubber)
   for(const h of [1.64,1.85]){
    belt(g,O,.886,h,.167,i%4===1?safety:steel,0,5,a-.239,.478)
    belt(g,O,.89,h+.03,.039,rubber,0,4,a-.163,.326)
    for(const b of [a-.19,a+.19])g.tube(radial(b,.88,h+.107),radial(b,.903,h+.107),.024,.021,ceramic,.06)
    if(i%4===0)belt(g,O,.899,h+.09,.045,h>1.7?ice:c,1.26,4,a-.197,.394)
   }
  }
  for(const s of [-1,1]){
   const p=v(.975*s)
   belt(g,p,.13,.03,2.59,rubber,0,8)
   for(const [h,len] of [[.52,.69],[1.24,1.4]]){
    belt(g,p,.143,h,len,ceramic,.016,8)
    g.tube(add(p,v(.065*s,h+.08,.166)),add(p,v(.065*s,h+len-.08,.166)),.014,.014,steel)
    for(const y of [h+.07,h+len-.07])g.tube(add(p,v(0,y,.167)),add(p,v(0,y,.194)),.026,.024,steel)
   }
   for(const h of [.435,1.74])g.tube(v(.74*s,h),v(1.08*s,h),.155,.135,steel)
  }
  belt(g,O,.852,1.59,.429,rubber)
  lathe(g,O,[[.88,2],[.78,2.095],[.39,2.056],[.25,2.114],[0,2.114]],0xd97b11,.65)
  for(const [r,y] of [[.78,2.09],[.66,2.15],[.5,2.248],[.217,2.15]])g.ring(v(0,y),r,.015,c)
  for(let i=0;i<4;i++)g.tube(radial(i*PI/2,.49,2.24),radial(i*PI/2,.78,2.075),.015,.032,steel)
  region(g,50,()=>lathe(g,O,[[.691,.52],[.691,1.604]],c,.11))
  for(let i=0;i<12;i++)for(let j=0;j<3;j++)for(const s of [-1,1]){
   const a=(i+j*.5)*PI/6
   g.tube(radial(a,.734,.54+j*.35),radial(a+s*PI/12,.734,.89+j*.35),.011,.008,rescue?0xffc141:ice,1,4)
  }
  region(g,51,()=>lathe(g,O,[[.05,2.11],[.05,rescue?38:6.6]],c,2,16))
 })
}

export function rescueShip(g:Shape,jet=false){
 const o=v()
 if(!jet)region(g,3,()=>{
   lathe(g,o,[[0,1.14],[1.71,1.14],[2.41,1.46],[2.58,2.72],[1.98,3.54],[0,3.57]],rubber)
   belt(g,o,2.55,1.48,1.19,steel)
   for(let j=0;j<24;j++){
     const a=j*tau/24
     belt(g,o,1.089,4.151,.064,steel,0,4,a-.116,.232)
     belt(g,o,2.579,2.643,.067,j%2?rubber:steel,0,4,a-.119,.238)
     if(j%2===1)g.tube(radial(a,2.555,2.687),radial(a,2,3.509),.039,.044,steel)
     if(j%4===3)g.tube(radial(a,2.337,3.201),radial(a,2.51,3.015),.044,.043,amber,.94)
   }
   const hatch=v(-.31,4.199,.38)
   belt(g,hatch,.33,0,.051,rubber,0,24)
   belt(g,hatch,.297,.048,.034,steel,0,24)
   lathe(g,hatch,[[.237,.084],[0,.084]],ceramic,.012,24)
   lathe(g,o,[[1.99,3.51],[1.62,3.91],[1,4.18],[0,4.18]],steel)
   for(let j=0;j<12;j++){
    const a=j*tau/12
    const pane=(line:number[][],c:number,l=0,arc=.49)=>lathe(g,o,line,c,l,5,a-arc*.5,arc)
    pane([[2.23,1.33],[2.563,1.55],[2.59,2.52],[2.55,2.63]],ceramic,.045,.466)
    pane([[2.56,2.68],[2,3.505]],0x0d2435,.04)
    pane([[2.511,2.819],[2.323,3.113]],j===4?amber:ice,.97,.469)
    pane([[2,3.565],[1.635,3.928],[1.04,4.19]],ceramic,.04,.512)
    pane([[2.585,2.23],[2.592,2.45]],j%3?steel:safety,.02,.18)
    for(const d of [-.191,.191]){
      for(const h of [1.65,2.46])g.tube(radial(a+d,2.565,h),radial(a+d,2.609,h),.034,.032,rubber)
      g.tube(radial(a+d,1.772,3.767),radial(a+d,1.8,3.811),.034,.032,steel)
    }
    if(j%3===0){
     pane([[2.584,1.71],[2.6,1.98]],rubber,0,.29)
     for(let i=0;i<5;i++)belt(g,o,2.612,1.727+i*.049,.023,steel,0,3,a-.136,.272)
    }
    belt(g,o,2.591,2.35,.107,amber,.96,2,a+.236,.052)
   }
   lathe(g,o,[[.995,4.154],[.906,4.238],[.836,4.24],[.832,4.21],[0,4.21]],ceramic,.047)
   g.ring(v(0,1.28),2.078,.046,ice)
   g.ring(v(0,2.65),2.561,.023,safety)
 })
 for(const x of [-1,1])for(const z of [-1,1]){
   const p=v(x*2.34,z===1?0:.38,z*1.69)
   if(jet){
     region(g,52,()=>lathe(g,p,[[.01,-2.3],[.327,-.306],[.354,.13]],ice,1,20))
     continue
   }
   region(g,3,()=>{
    lathe(g,p,[[0,.16],[.55,.16],[.52,.45],[.595,.73],[.69,2.46],[.68,2.71],[.47,3.32],[0,3.33]],rubber,0,32)
    for(const [r,h] of [[.567,.19],[.54,.396],[.581,.626],[.68,.82]])belt(g,p,r,h,.093,h===.19?ice:steel,h===.19?1.36:0,32)
    for(let k=0;k<8;k++){
     const theta=k*PI/4
     lathe(g,p,[[.61,.86],[.694,1.14],[.705,2.53],[.69,2.66]],safety,.08,5,theta-.374,.748)
     lathe(g,p,[[.696,2.69],[.665,2.935],[.472,3.29],[.388,3.36],[0,3.36]],ceramic,.054,5,theta-.381,.762)
     for(const h of [1.21,2.46,2.82])g.tube(add(p,radial(theta,.66,h)),add(p,radial(theta,.718,h)),.027,.028,steel)
    }
    for(let j=-1;j<=1;j++)g.tube(add(p,v(j*.137-.071,1.43,.681)),add(p,v(.07+j*.137,1.67,.682)),.029,.026,ceramic,.28)
    hook(g,add(p,v(0,.73)),v(x*2,.6,z*1.21),v(x*1.54,1.5,z),.082,.077,steel)
   })
 }
}

