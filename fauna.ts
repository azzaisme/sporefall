import {grid,spindle} from './surface'
import {collar} from './plumage'
import {visibility} from './occlusion'
import type {Shape} from "./art"
import {v,add,mul,sub,cross,unit,tau,X,Z,up,type Vec} from "./vectors"
import {lobe,hook,petal,cell,mix,region,radial,PI,sin,cos,amber,ice,berry} from "./sculpt"
import {exposed,shoulder} from "./armour.ts"

const shell=0x28214b,black=0x0f081f,pink=0xc11359,blue=0x2148bf,deep=0x211233,ivory=0xffdaa6,chartreuse=0xc0de22,
      bone=0xd8b98f,ochre=0xc27a2a,moss=0x495329,leaf=0x7a9219,wine=0x7b0a37,red=0xdb172d,gold=0xff8b0a
const signs=[-1,1]
function lens(g:Shape,o:Vec,r:number,c:number,aspect=1,tilt=0,pupil=false){
 lobe(g,o,r*1.34,r*aspect*1.39,r*.64,black,0,tilt)
 lobe(g,add(o,Z,r*.25),r*1.13,r*aspect*1.1,r*.55,0x49445c,.08,tilt)
 region(g,53,()=>lobe(g,add(o,Z,r*.39),r,r*aspect,r*.54,c,.77,tilt,c===0xff7f09?40:18))
 if(pupil)lobe(g,add(o,Z,r*.902),r*.081,r*aspect*.83,.047,black,0,tilt,10)
 lobe(g,add(o,v(-.27,.26*aspect,.915),r),r*.135,r*.125,r*.061,0xffffdf,1,0,7)
}
// A skewed hexagonal shoulder and a fractured, sloping termination.
export function prism(g:Shape,base:Vec,tip:Vec,r:number,purple=false){
 const a=unit(sub(tip,base)),x=unit(cross(a,Math.abs(a.z)<.89?Z:up)),y=cross(a,x)
 const point=(i:number,t:number)=>add(add(mix(base,tip,t),x,r*cos(i*PI/3)),y,r*sin(i*PI/3))
 region(g,purple?55:54,()=>{
  for(let i=0;i<6;i++){
   const A=point(i,0),B=point(i+1,0),C=point(i+1,.76+.066*cos(i+1)),D=point(i,.76+.066*cos(i))
   const n=sub(mix(A,B,.5),base),c=purple?0x9729ff:0x14dafe
   g.tri(A,B,C,n,c,.135,.62+.22*sin(i));g.tri(A,C,D,n,c,.11,.84+.14*sin(i))
   g.tri(D,C,tip,add(n,a,r*.37),purple?0xe97aff:0x89fbff,.23,.75+.25*sin(i))
   if(i===1||i===4)g.sweep([A,D,tip],[r*.028,r*.043,.002],[purple?0xf191ff:0xc5ffff],.73,3)
  }
 })
}
export function flower(g:Shape){
 region(g,2,()=>{
  for(let j=0;j<3;j++){
   const t=j*tau/3
   hook(g,radial(t,.012,-.798),radial(t+2,.161,-.476),v(0,-.192),.015,.052,[gold,wine,ochre],.19)
   lobe(g,radial(t,.013,-.796),.021,.064,.021,gold,.98,0,8)
   hook(g,radial(t,.011,.469),radial(t-.6,.133,.674),radial(t,.011,.729),.039,.004,wine)
  }
  lobe(g,v(),.36,.34,.36,wine)
  region(g,85,()=>lobe(g,v(0,.079),.367,.478,.367,0xff8206,.91,0,26))
  for(let i=0;i<6;i++){
     const t=i*PI/3
     hook(g,radial(t,.129,-.248),radial(t,.61,-.073),radial(t+.34,.286,.41),.076,.013,[0x7b0649,berry,0xff4e5a],.083,12)
  }
  for(let k=0;k<11;k++){
    const t=k*tau/11
    hook(g,radial(t,.126,-.25),radial(t,.52,.077),radial(t+.36,.025,.586),.036,.003,0xffce35,.98)
    hook(g,radial(t,.12,-.34),radial(t,.534,-.18),radial(t+.34,.299,.277),.043,.004,pink,.11)
  }
 })
 region(g,56,()=>{
  for(let j=0;j<7;j++){
   const t=j*tau/7
   hook(g,radial(t,.083,-.369),radial(t,.567,.042),radial(t+.213,.116,.633),.016,.009,[0xc72a67,0xff8426],.387,13)
   petal(g,v(0,-.39),radial(t,.603,.001),radial(t+.52,.124,.576),.113,j%2?berry:0x941249,0xff6788,.13,radial(t+PI/2,1,0))
  }
 })
}
const spiderFeet=[[1.47,1.16],[2.06,.44],[1.83,-.52],[1.19,-1.06]]
const heavyFeet=[[2.27,.995],[.936,-.83]]
const ramFeet=[[1.034,.572],[.926,-1.201]]
export const soles=(strain:number)=>strain===5?spiderFeet:strain===8?heavyFeet:strain===7?ramFeet:null

function spider(g:Shape){
 lobe(g,v(0,1,-.346),.994,.621,.852,shell,0,0,20)
 lobe(g,v(0,1.24,.142),.803,.415,.593,0x2f3577,0,0,20)
 lobe(g,v(0,.806,.446),.628,.495,.31,black)
 for(const s of signs){
  spiderFeet.forEach(([x,z],k)=>region(g,60+2*k+(s>0?1:0),()=>{
   const a=v(s*.64,.87,-.29*k+.19),b=v(s*(1.14+.109*k),1.311-.094*k,.59-k*.491),c=v(s*(x*.75+.33),.766,z*.88),d=v(s*x,-.016,z)
   hook(g,a,v(s*1,.854,b.z),b,.132,.115,[wine,deep])
   lobe(g,b,.156,.156,.154,wine,.1,0,16)
   for(const t of [.336,.4,.902]){
     const p=mix(b,c,t)
     g.tube(p,mix(b,c,t+.055),t<.6?.203:.162,t<.6?.202:.166,0xff1267,.38,13)
   }
   for(let j=0;j<3;j++){
     const t=j*.25
     scute(g,add(mix(b,c,t),Z,.122),add(mix(b,c,t+.22),Z,.209),add(mix(b,c,t+.414),Z,.091),.184-.019*j,.063,j===1?0x14215b:0x1e36a1,j===2?pink:0x494699,X)
   }
   g.sweep([b,mix(b,c,.17),mix(b,c,.61),mix(b,c,.87),c,mix(c,d,.09),mix(c,d,.43),mix(c,d,.53),d],[.097,.193,.174,.13,.135,.166,.136,.123,.009],[shell,blue,shell,pink,black,blue,0x262452,black],.035,9,.083)
  }))
  for(let j=0;j<6;j++){
   const x=.19+j*.165
   prism(g,v(s*(x*.662),1.306,-.383),v(s*(x*1.294+.12),2.197-.118*j+.214*sin(j*3.36),-.428),.046+(j%2)*.015)
  }
  for(let j=0;j<2;j++)lens(g,v(s*(.296-.057*j),1.253+.173*j,.751-.086*j),.088-j*.018,ice)
  for(let k=0;k<3;k++){
    scute(g,v(.081*s,1.491,.42-k*.206),v(.431*s,1.75,.441-k*.24),v(.752*s,1.376,.344-k*.22),.163,.103,0x152285,0x338ed1,Z)
  }
  region(g,16,()=>{
   hook(g,v(s*.613,1.022,.38),v(s*.726,.534,.86),v(s*.34,.472,.883),.161,.074,[blue,blue,shell,pink])
   hook(g,v(s*.353,.503,.838),v(s*.55,.663,.982),v(s*.47,.791,.997),.064,.004,ivory)
  })
 }
 lens(g,v(0,1.289,.755),.135,ice,.94)
 for(let i=-3;i<=3;i++){
  const t=i/3,x=t*.342
  lobe(g,v(x*.81,.76,.679-t*t*.047),.041,.245-.062*t*t,.074,i%2?0xff9402:0xe32a01,i%2?.9:.4,0,9)
  for(const dir of signs)region(g,dir<0?34:2,()=>{
    const y=.781+dir*(.308-.071*t*t),z=.861-.093*t*t
    lobe(g,v(x,y,z-.039),.076,.051,.085,0x430e2a,.072,0,10)
    hook(g,v(x,y,z),v(x,y-dir*.086,z+.061),v(x*(.86+.094*sin(i*3.4+dir)),y-dir*(.133+.086*cos(i*2)**2),z+.005),.059,.003,0xffdbad,.029,10)
  })
 }
}
function bruiser(g:Shape){
 lobe(g,v(0,1.836,-.221),1.84,.929,1.225,shell,0,0,22)
 lobe(g,v(0,1.691,.661),1.126,.804,.792,deep,0,0,19)
 for(let k=-6;k<=6;k++){
  const x=k/6
  prism(g,v(x*1.166,2.186,-.384),v(x*1.902,4.79-1.63*Math.abs(x)+.236*sin(k*2.21),-.478+.213*sin(k)),.386-.157*Math.abs(x))
  prism(g,v(x,2.127,.183),v(1.657*x,2.799+.466*cos(2*x)+.178*sin(k),.318),.185)
 }
 for(const s of signs){
  for(let j=0;j<5;j++){
    const t=j*.276
    scute(g,v(s*(.091+t*.28),2.288,.497),v(s*(.318+t),2.48-.276*t,1.013),v(s*(.647+t),1.753+.277*t,.991-.339*t),.366,.172,0x2b2659,0x8d5673)
    scute(g,v(.987*s,1.93-j*.168,.014),v(1.167*s,1.453-j*.139,1.178),v(.11*s,.936-j*.084,1.113),.294,.169,0x272041,0x703340)
  }
  region(g,s>0?63:62,()=>{
    hook(g,v(.868*s,1.282,-.686),v(1.187*s,.532,-1),v(.94*s,.177,-.83),.469,.315,shell)
    for(let k=-1;k<=1;k++)lobe(g,v(.942*s+k*.253,.142,-.732),.182,.207,.37,deep,0,0,10)
  })
  region(g,s>0?61:60,()=>{
   const mid=v(2.256*s,1.276,.46)
   lobe(g,v(2.386*s,1.299,.625),.89,1.14,.843,0x32155b,0,.312*s,22)
   for(let j=0;j<4;j++){
     const t=j*.358
     scute(g,v((2.297+t*.231)*s,2.213-t,.423),v((3.029+t*.32)*s,2.267-t,1.032),v((2.825+t*.216)*s,1.447-t,1.095),.416,.293,j%2?0x343687:0x472482,0x937cff)
   }
   lobe(g,v(1.71*s,1.97,.1),.76,.677,.744,shell)
   lobe(g,mid,.79,1.062,.722,shell,0,s*.358,18)
   lobe(g,v(2.266*s,.477,.93),.791,.532,.638,deep)
   for(let k=-1;k<=1;k++){
    lobe(g,v(s*(2.25+k*.441),.343,1.231-.114*k*k),.328,.328,.503,0x35244b,0,.177*s,9)
    petal(g,v(s*(2.21+k*.442),.092,1.629),v(s*(2.21+k*.44),.64,1.61),v(s*(2.3+k*.423),.74,1.14),.279,shell,0x7b5148,.02,X)
   }
   for(let k=0;k<4;k++){
     const t=k*.254
     scute(g,v((1.557+t)*s,2.31,.443),v(s*(1.792+t),2.25,.988),v(s*(1.836+t),1.828,1.162),.324,.14,k%2?0x253054:0x3b3464,0x7d6596)
     scute(g,v((1.581+t)*s,.788,1.093),v(s*(1.813+t),.693,1.539),v(s*(1.948+t),.542,1.498),.283,.095,0x272044,0x876754)
   }
   // A raised uneven rind around a recessed violet bed, with inwards-pointing druse.
   const o=add(mid,Z,.837)
   for(let j=-1;j<2;j++){
     const x=(2.347+j*.437)*s, z=1.405-.121*j*j
     lobe(g,v(x,.297,z),.268,.278,.445,0x252152,0,.17*s,16)
     scute(g,v(x,.624,z-.111),v(x,.571,z+.534),v(x-.081*s,.08,z+.418),.246,.182,0x20204a,0x623f5e)
     for(const f of signs)hook(g,v(x,.563,z+.13),v(x+f*.154,.423,z+.518),v(x+f*.123,.092,z+.459),.036,.008,0x403363)
   }
   lobe(g,o,.47,.694,.174,0x47148d,.271,s*.56)
   const rim=(a:number,r:number,h:number)=>{
     const f=r*(1+.088*cos(a*7)+.12*sin(3*a))
     return add(o,v(s*(.612*cos(a)-.353*sin(a))*f,.571*sin(a)*f,h+.07*sin(a*5)))
   }
   for(let k=0;k<13;k++){
     const a=tau*k/13, offset=.27*sin(k*13.79)
     const root=rim(a,1.21,-.218)
     const peak=rim(a-.136,1.135,.361+.061*cos(k*7))
     const lip=rim(a+.216,.831+offset*.37,.284)
     scute(g,root,peak,lip,.206,.117,k%2?0x282359:0x472071,0x9558cf,unit(sub(lip,rim(a+.14,.831+offset*.37,.284))))
     if(k%3===0)prism(g,root,add(peak,v(.062*s,.125,.044)),.089,true)
     for(let m=0;m<(g.coarse?2:6);m++){
       const a1=a+.081*m
       const from=rim(a1,.871-.047*m,.011)
       prism(g,from,rim(a1+.134,.571-.062*m+offset*.44,.182+.078*sin(k*13+m*3)),.093-.005*m,true)
     }
   }
  })
  for(let k=0;k<3;k++)petal(g,v(1.06*s,1.76,-.59+k*.45),v(1.391*s,3.265,-.393+k*.46),v(2.354*s,2.062,k*.387),.408,k%2?wine:pink,0xff655e,.055,Z)
  for(let i=0;i<3;i++){
    const t=i*.231
    scute(g,v(s*(1.099+t),2.387,.146),v(s*(1.371+t),2.957,.591),v(s*(1.819+t),2.098,.74),.336,.242,i%2?0x830a3a:0xb61055,0xf25a5d,X,.049)
    scute(g,v(.191*s,2.193+t*.3,1.118-t),v(s*(.466+t),2.469+t*.423,1.513-t*.62),v(s*(.906+t),1.867+t*.31,1.17-t*.189),.31,.134,0x332252,0x8a4955)
  }
  scute(g,v(.084*s,2.051,1.448),v(.474*s,2.273,1.779),v(.912*s,1.716,1.39),.248,.133,0x382050,0xbb7561)
  hook(g,v(.219*s,1.343,1.377),v(.417*s,1.14,1.74),v(.102*s,1.014,1.737),.173,.016,[0xb91625,0xce370b,0xf35904],.48)
 }
 lens(g,v(0,1.653,1.413),.449,0x15e7f9,.355,0,true)
 for(const s of signs){
   for(let j=0;j<3;j++){
     const t=.196*j
     scute(g,v(.016*s,1.79+t,1.711-t),v((.386+t)*s,1.862+t,1.776-t),v((.781+t)*s,2.048+t,1.324-t),.162,.097,0x231957,0xae5671)
     prism(g,v((.374+t)*s,2.217,.622),v((.562+t)*s,2.857+.142*cos(j*7),1.013),.181)
   }
   scute(g,v(.019*s,1.401,1.369),v(.702*s,1.272,1.677),v(.672*s,1.669,1.379),.219,.19,0x301e59,0x912853)
 }
 scute(g,v(0,2.577,.646),v(0,2.103,1.793),v(0,1.707,1.817),.393,.188,0x363059,0xa45a3f)
 for(let k=0;k<3;k++)petal(g,v(-.938,1.897+k*.136,1.035),v(0,1.856+k*.31,2.046-.276*k),v(.938,1.897+k*.136,1.035),.189+k*.03,shell,0x995638,.01)
}

// Model-space fitting keeps the threatening features over the existing
// target volume. Leave the lower sting, hovering feet and horn tips free.
function seat(g:Shape,strain:number){
 for(let i=0;i<g.p.length;i+=3){
   const x=g.p[i],y=g.p[i+1],z=g.p[i+2]
   if(strain===6){
     const fit=Math.min(1,Math.max(0,(y-.24)/.79))
     const forward=Math.min(1,Math.max(0,(z+.1)*2))
     const part=g.uv[i/3*2]
     const wing=part>=70&&part<=75
     const shoulder=wing?Math.max(0,1-(Math.abs(x)-.17)*1.51):1
     g.p[i+1]+=fit*shoulder*(.059+.093*forward)
     g.p[i+2]-=.04*forward
     // Inverse-transpose of the local fit. Ease the derivative at clamp
     // boundaries so that the transition does not cut a line across the face.
     const ramp=(a:number)=>Math.min(1,Math.max(0,a*13),Math.max(0,(1-a)*13))
     const dH=(.059+.093*forward)*shoulder*ramp(fit)/.79
     const dz=2*ramp(forward)
     const ny=g.n[i+1]/(1+dH)
     if(wing&&shoulder>0&&Math.abs(x)>.17)g.n[i]+=1.51*Math.sign(x)*fit*(.059+.093*forward)*ny
     g.n[i+1]=ny
     g.n[i+2]=(g.n[i+2]-.093*fit*shoulder*dz*ny)/(1-.04*dz)
   }else{
     const drop=strain===9?.127:.194
     const weight=Math.max(0,1-Math.abs(y-3.04)/1.12)*Math.max(0,Math.min(1,(1.51-Math.abs(x))*1.31))
     g.p[i+1]-=weight*drop
   }
 }
}

export function animal(g:Shape,strain:number,i:number,mask:number){
 switch(strain){
   case 5:spider(g);break
   case 6:scout(g);seat(g,strain);break
   case 7:ram(g);break
   case 10:oracle(g);seat(g,strain);break
   case 9:vesper(g);seat(g,strain);break
   case 8:bruiser(g);break
 }
 dorsal(g,strain)
 visibility(g,strain-2)
 for(let slot=0;slot<2;slot++){
   const s=slot?1:-1,r=strain===10?.215:i===4?.372:strain===6?.124:.207,o=v(...shoulder(i,slot))
   if(strain===6)o.z-=.082
   if(exposed(mask,slot)){
    region(g,17,()=>lobe(g,add(o,Z,r*.7),r*.8,r*.7,r*.6,ice,.9))
    continue
   }
   region(g,18+slot,()=>{
    if(strain===9||strain===10){
      // The detachable guard is a single leaf at the real hit socket.
      const c=strain===9?wine:0x14582d
      lobe(g,o,r*.66,r*.64,r*.46,c,.028,-s*.45)
      petal(g,add(o,v(-s*.23,.283,0)),add(o,v(.22*s,.18,.23)),add(o,v(.202*s,-.39,.06)),.204,c,strain===9?amber:lime)
      return
    }
    if(strain===8){
       scute(g,add(o,v(-.391*s,.231,.004)),add(o,v(.119*s,.679,.27)),add(o,v(.631*s,-.319,.234)),.401,.258,0x9b123f,0xe96257)
       scute(g,add(o,v(.002*s,.311,.086)),add(o,v(.691*s,.391,.467)),add(o,v(.526*s,-.289,.254)),.308,.099,0xc01755,0xed6856)
       return
    }
    if(strain===5){
       const h=(x:number,y:number,z:number)=>add(o,v(s*x,y,z),r)
       lobe(g,h(0,0,.36),.19,.169,.177,deep)
       for(const d of signs){
        const p=h(-.73,d*.186,1.11),q=h(.19,d*1.133,1.118),u=h(1.077,d*.125,1.046)
        g.sweep([p,q,u],[.073,.098,.067],[0x808d12,0xc3d830],.012,5)
        g.tri(q,h(.31,d*1.384,.324),u,Z,0xb4c629,.03)
       }
       return
    }
    if(strain===6){
      // Curve each detachable guard back into the socket. Leaving the
      // root open exposes the inside of the opposite shoulder in profile.
      for(let k=0;k<5;k++){
        const a=add(o,v(-.076*s,.108,.017))
        const b=add(o,v(.112*s,.107-k*.037,.091))
        const c=add(o,v(s*(.121-k*.013),.068-k*.074,.022))
        const root=unit(sub(b,a)),steps=g.coarse?7:17,pts=[],radii=[]
        for(let j=0;j<6;j++){
          const ang=PI*j/12
          pts.push(add(a,root,-.055*cos(ang)))
          radii.push(.0004+.0526*sin(ang))
        }
        for(let j=0;j<=steps;j++){
          const t=j/steps
          pts.push(mix(mix(a,b,t),mix(b,c,t),t))
          radii.push(.0005+.0525*Math.pow(1-t*t,.72))
        }
        spindle(g,pts,radii,g.coarse?7:20,0x9b2423,.025)
      }
      return
    }
    const col=moss
    lobe(g,add(o,Z,r*.42),r*1.11,r,r*.64,deep,0,s*.442,9)
    for(const t of signs){
     const a=add(o,v(-s*.7,t*.205,.83),r), b=add(o,v(s*.528,t*1.479,1.396),r),d=add(o,v(s*1.294,t*.082,.75),r)
     petal(g,a,b,d,.388*r,col,ochre,.083)
    }
    hook(g,add(o,v(s*.72,-.488,.813),r),add(o,v(s*1.37,.186,.97),r),add(o,v(s*1.044,1.327,.55),r),.433*r,.011,col,.072,4)
   })
 }
}


// Curved airfoil. Membrane and rim share the same deforming local coordinates.
export function wings(g:Shape,queen:boolean){
 for(const s of signs)for(let k=0;k<(queen?1:2);k++){
  const root=queen?v(.51*s,2.29,-.396):v(s*.172,1.043-k*.108,-.115-k*.102)
  const tip=queen?v(2.68*s,1.984,-.661):v(s*(k?1.52:1.804),k?.811:1.74,k?-.174:-.023)
  const point=(t:number,q:number)=>{
    const r=(queen?.298:k?.191:.245)*Math.pow(Math.max(.0000001,sin(PI*t)),.482)*(.49+.958*t)
    return add(mix(root,tip,t),v(-s*q*r*(k?.02:.53),q*r+sin(t*PI)*(queen?.186:k?-.009:.074),.099*(1-q*q)*sin(t*PI)))
  }
  const res=g.coarse?14:76, chord=g.coarse?4:16
  // Cluster sections near the rounded tip. The rim follows the same stations.
  const station=(j:number)=>.5-.5*cos(j*PI/res)
  region(g,70+k+Number(queen)*2,()=>{
    const rows=Array.from({length:res+1},(_,j)=>Array.from({length:chord+1},(_,i)=>point(station(j),2*i/chord-1)))
    grid(g,rows,0xffb344,.12,()=>1,Z)
  })
  region(g,73+k+Number(queen)*2,()=>{
   for(const q of (queen?[-1,0,1]:[-1,.19,1])){
    const line=Array.from({length:res+1},(_,i)=>point(station(i),q))
    spindle(g,line,line.map((_,i)=>(.013-.0111*station(i))*(q===1?1:.61)),g.coarse?4:8,q===0?gold:pink,.236)
   }
   if(!queen&&!g.coarse){
     for(let j=0;j<14;j++){
        const t=.094+.063*j
        lobe(g,point(t,j%3===1?-1:1),.006+.002*sin(j*8),.009,.006,amber,.931,0,8)
     }
   }
   if(queen&&!g.coarse)for(let j=1;j<8;j++)for(const q of signs){
    const t=j/9
    g.sweep([point(t,0),point(t+.058,.5*q),point(t+.101,q)],[.006,.004,.002],[gold],.44,3)
   }
   if(queen)for(const t of [.694,.92]){
    const a=point(t,-1),b=add(a,up,-.24*t)
    g.tube(a,b,.013,.006,amber,.32)
    lobe(g,b,.031,.061,.031,amber,.63,0,8)
   }
  })
 }
 if(!queen){
   seat(g,6)
   if(!g.coarse)region(g,88,()=>{
     for(const s of signs)for(let i=0;i<21;i++){
       const a=sin(i*32.9+s*.9),t=.5+.5*cos(i*11.23)
       const dust=v(s*(.51+.96*t),.756+.443*a,-.46-.58*t+.132*cos(i))
       const r=.0026+.0021*sin(i*24)**2
       g.orb(dust,r,r,amber,.73,4)
     }
   })
 }
}
function scout(g:Shape){
 lobe(g,v(0,.943),.331,.324,.366,wine)
 region(g,76,()=>{
    const pts=[],rr=[]
    for(let j=0;j<=56;j++){
      const t=j/56
      pts.push(v(.042*sin(4.11*t),.937-.815*t+.057*sin(t*PI),-.199-1.285*sin(t*1.87)))
      const r=.066*(1.-t)+.274*Math.pow(Math.max(0,sin(PI*Math.pow(t,1.46))),2.12)
      rr.push((r*(1+.044*cos(18.85*t)))+.003)
    }
    const bands=[0,21,28,34,40,45,50,56]
    const hot=pts.slice(1).map((_,i)=>i>=50||bands.findIndex(x=>x>i)%2===0)
    spindle(g,pts,rr,g.coarse?16:56,hot.map(h=>h?0xff8508:0x680a18),hot.map(h=>h?.482:.001),.005)
    hook(g,pts[50],v(.021,.141,-1.397),v(.034,.021,-1.288),.054,.001,0xffa907,.958,11)
 })
 collar(g)
 lobe(g,v(0,1.139,.34),.332,.282,.303,0x8e1128,.02,.18)
 for(const s of signs)scute(g,v(0,1.03,.687),v(.068*s,1.491,.617),v(.173*s,1.584,.331),.111,.042,0xad1430,0xff753e)
 for(const s of signs){
  region(g,77,()=>{
   const p=v(s*.764,1.683+.056*s,.521)
   hook(g,v(s*.13,1.228,.459),v(s*.347,2.077,.633),p,.012,.006,0xa22033,.16,27)
   const q=add(p,v(.069*s,-.029,.042))
   hook(g,p,add(p,v(.041*s,.007,.027)),q,.009,.037,0xff7707,.59)
   lobe(g,q,.047,.084,.049,0xffa824,.91,s*.918,22)
   lobe(g,add(q,v(-s*.013,.028,.044)),.008,.014,.007,0xfffee3,1,s*.918,8)
  })
  lens(g,v(s*.164,1.15,.533),.119,0xff7f09,1.296,-s*.731)
  hook(g,v(.036*s,1.014,.58),v(.173*s,1.332,.748),v(.296*s,1.251,.387),.023,.002,0x9c1a30,.017,14)
  petal(g,v(.012*s,1.116,.685),v(.103*s,1.478,.499),v(.437*s,1.418,.223),.095,red,0xff7492,.103)
  for(let k=0;k<3;k++)region(g,78,()=>{
   const a=v(.173*s,.903,.22-.158*k)
   const b=k===2?v(s*.538,.815,-.623):v(s*(.447-k*.014),.847-.176*k,.761-.419*k)
   const c=add(b,v(s*(k===2?.185:.084),k===2?-.121:-.132,k===2?-.212:.141))
   // A continuous knee, tibia and terminal claw. Share the tangent at
   // the pigment boundary and roll the proximal bulb up over its socket.
   const ctrl=add(mix(b,c,.48),up,.086)
   const handle=add(c,unit(sub(c,ctrl)),.115)
   const end=add(c,v(-.071*s,-.207,k===2?-.077:.163))
   const steps=g.coarse?8:22
   const limb=[],radii=[],pigment=[]
   const root=unit(sub(ctrl,b))
   for(let j=0;j<6;j++){
     const arc=j*PI/12
     limb.push(add(b,root,-.061*cos(arc)))
     radii.push(.0002+.064*sin(arc))
     pigment.push(0x9c1528)
   }
   for(let j=0;j<steps;j++){
     const t=j/steps
     limb.push(mix(mix(b,ctrl,t),mix(ctrl,c,t),t))
     radii.push(.064-.033*t*t+.004*sin(PI*t))
     pigment.push(0xa81729)
   }
   for(let j=0;j<=steps;j++){
     const t=j/steps
     limb.push(mix(mix(c,handle,t),mix(handle,end,t),t))
     radii.push(.0004+.0306*Math.pow(1-t,1.1))
     pigment.push(0x601323)
   }
   spindle(g,limb,radii,g.coarse?8:24,pigment,.027,.009)
   for(let j=0;j<3;j++){
     const f=.261*j
     const m=mix(b,c,f)
     hook(g,m,add(m,up,-.014),add(m,v(s*.018,-.077,-.024)),.023,.0004,0x7a0d20,.021,4)
   }
   hook(g,a,add(mix(a,b,.5),up,-.14),b,.041,.048,0x680b24,.013,9)
   

  })
 }
 hook(g,v(0,1.116,.586),v(0,1.053,.761),v(0,.902,.714),.081,.004,0x59121b,.028,14)
 petal(g,v(0,1.013,.686),v(0,1.448,.619),v(0,1.595,.265),.092,red,ochre)
}
function vesper(g:Shape){
 lobe(g,v(0,.587,-.253),2.374,1.027,1.51,wine,0,0,28)
 lobe(g,v(0,1.664,.182),.656,1.375,.625,deep,0,0,20)
 hook(g,v(0,1.91),v(0,2.832,.233),v(0,3.27,.221),.293,.189,wine)
 hook(g,v(0,1.521,-.548),v(0,3.13,-.736),v(0,3.821,-.644),.274,.163,deep)
 for(let j=-5;j<=5;j++){
  const a=j*.298
  const p=v(1.335*sin(a),2.922+1.493*cos(a),-.654)
  hook(g,v(0,2.694,-.633),add(p,up,-.46),p,.075,.052,wine,.03,4)
  region(g,87,()=>cell(g,p,.281,.231+.06*sin(j),gold,0x711608,.23))
 }
 lobe(g,v(0,2.992,.556),.391,.487,.34,deep,.03)
 for(const s of signs){
   for(let j=0;j<3;j++){
     const f=.183*j
     scute(g,v(.09*s,2.32+f,.82),v(s*(1.046+f),2.451+f,1.231-f),v((1.751-f*.32)*s,2.031+f*3.6,.259),.379,.173,j%2?wine:pink,gold,up,.049)
     scute(g,v(.048*s,2.579+f,.876),v(.303*s,2.921+f,.931),v(.666*s,3.321+f,.693),.179,.079,0xb7134a,0xff8037)
   }
   for(let j=0;j<7;j++){
     const x=.338*j
     scute(g,v(.163*s,1.46,.676),v((x+.58)*s,1.836-x*.156,1.29-x*.129),v((x+.395)*s,1.338-.117*x,1.431-x*.27),.396,.121,j%2?wine:0xbe1248,0xff9432,X,.075)
   }
 }
 scute(g,v(0,3.441,.627),v(0,2.889,1.226),v(0,2.388,1.094),.116,.058,wine,gold)

 petal(g,v(0,2.544,.709),v(0,3.109,.817),v(0,3.627,.14),.14,red,amber)
 region(g,85,()=>lobe(g,v(0,3.899,-.186),.286,.316,.211,gold,.74))
 for(const s of signs){
  for(let k=0;k<3;k++)lens(g,v(s*(.164+.046*k),2.886+.136*k,1.034-.052*k),.104,amber,.543,s*.641,true)
  for(let j=0;j<3;j++){
   const y=2.813+j*.131
   petal(g,v(.061*s,y-.077,.747),v(.204*s,y+.063,.789),v(.421*s,y+.264,.54),.057,red,gold)
  }
  for(let j=0;j<5;j++){
   const a=j*.523-.56
   petal(g,v(0,2.418,.057),v(1.234*s,3.083,.113),v(s*1.569*cos(a),2.709+1.152*sin(a),-.116+.461*cos(a)),.389,j%2?pink:wine,gold,.047)
  }
  for(let j=0;j<6;j++)petal(g,v(0,.11+.329*j,1.276-.106*j),v(.146*s,.646+.369*j,1.469-.131*j),v(s*(1.237-.125*j),.913+.31*j,.665-.057*j),.306,j%2?wine:0x9f063d,ochre)
  for(let j=0;j<5;j++){
    const t=j*.273
    scute(g,v(s*.049,.142+t,1.441),v(s*(.539-t*.123),.752+t,1.559-t*.16),v(s*(.774-t*.134),.799+t,1.247),.219,.12,j%2?0x820c37:0xa00c58,gold)
    scute(g,v(s*(1.11+t*.459),.712,.551),v(s*(1.617+t*.531),.236,1.241-t*.312),v(s*(2.384+t*.134),.138,1.155-t*.488),.196,.054,0x861034,0xf97719,up)
  }
  region(g,87,()=>{for(let x=1;x<=6;x++)for(let j=0;j<(x>5?1:2);j++){
   const a=x*.278,y=.334+j*.622+x%2*.311
   const p=v(2.087*s*sin(a),y,1.451*cos(a)-.044-.071*j)
   const axis=v(s*sin(a),0,cos(a))
   cell(g,p,.374,.274+.028*sin(x),0xff9824,(x+j)%3?0xe95904:0xff9c12,.31+.204*cos(x*4),axis)
   const resin=add(p,axis,.062+.026*sin(x))
   lobe(g,resin,.284,.287,.119,(x+j)%3?0xe66008:gold,.694,0,11)
   const bead=add(resin,axis,.121)
   for(let q=0;q<3;q++)lobe(g,add(bead,v(.063*s*q,.12*sin(q*2+x),0)),.021,.035,.021,amber,.77,0,7)
   if(j===0&&x%2===0)hook(g,bead,add(bead,up,-.158),add(bead,up,-.409),.033,.015,gold,.51)
   lobe(g,add(p,v(.12*s,.074,.137)),.044,.072,.046,gold,.74,0,7)
  }})
  for(let k=0;k<6;k++){
   const a=k*.346
   petal(g,v(.443*s,1.64,.306),v(1.443*s,1.748,.443+cos(a)),v(2.337*s*sin(a),1.127+.085*cos(k*3),1.46*cos(a)-.23),.349,wine,gold,.054)
   petal(g,v(.712*s,.782,.571),v(1.569*s,.119,.657+cos(a)),v((1.091+1.435*sin(a))*s,.097,1.308*cos(a)-.095),.251,0xb0104a,ochre,.037)
  }
  for(let k=0;k<2;k++){
   const a=v(.889*s,2.19,-.22),b=v(s*(1.627+.189*k),3.411+.53*k,-.321)
   hook(g,a,v(b.x,2.135,-.29),b,.062,.026,wine)
   lobe(g,b,.16,.239,.157,berry,.162,-s*.413)
   for(let j=-1;j<=1;j++)hook(g,b,v(b.x+.163*j,b.y+.063,b.z+.19),add(b,v(.108*j,.291,.083)),.083,.004,pink,.23,4)
  }
  for(let j=0;j<6;j++){
    const t=.164+j*.249
    const a=v(.491*s,.843,-.227)
    const b=v(2.389*s*sin(t),.46,1.516*cos(t))
    const c=v(2.61*s*sin(t),.108+.073*sin(t*6),1.891*cos(t))
    scute(g,a,b,c,.427,.196,j%2?0x920632:0x710928,0xff8241,X,.034)
  }
  for(let j=0;j<4;j++){
    const a=.284+j*.312
    scute(g,v(.016*s,2.927,.287),v(1.289*sin(a)*s,3.973-j*.118,.47),v(1.465*sin(a)*s,3.025+.803*cos(a),.096),.262,.108,0xd30954,0xff9a29,X,.068)
  }
  region(g,79,()=>{
   const a=v(.358*s,2.38,.368),b=v(1.187*s,1.324,1.092),c=v(.743*s,2.377,1.517),d=v(.164*s,1.265,1.755)
   hook(g,a,v(1.213*s,2.184,.629),b,.153,.079,wine)
   hook(g,b,v(1.131*s,1.784,1.201),c,.082,.156,red)
   scute(g,b,v(1.011*s,2.013,1.46),c,.195,.116,0x991238,gold)
   scute(g,c,v(.489*s,2.11,1.73),d,.139,.075,0x840b3f,gold)
   petal(g,c,v(.428*s,1.991,1.71),d,.206,wine,gold,.055)
   for(let j=1;j<=6;j++){
    const o=add(mix(c,d,j/8),v(-.093*s,0,.123))
    g.tube(o,add(o,v(.146*s,-.08,.027)),.086,.003,gold,.362)
   }
  })
 }
}

const lime=0xccff21
function shelf(g:Shape,o:Vec,r:number){
 lobe(g,o,r,.273*r,r*.764,pink,.076,-.18,10)
 for(let j=-3;j<=3;j++){
  const edge=add(o,radial(j*.416,r*.797,-r*.15))
  g.tube(add(o,up,-.262*r),edge,r*.059,.001,j%2?gold:berry,.376,3)
 }
}
function fossil(g:Shape,a:Vec,b:Vec,c:Vec,r:number,s=.006){
 region(g,80,()=>hook(g,a,b,c,r,s,[bone,0xc89e72,bone,0xf7d6af],.037,9,.104))
}
function maskFace(g:Shape,h:number,z:number,oracle:boolean){
 const length=oracle?.919:.639
 lobe(g,v(0,h,z),.368,.476,.34,black)
 for(const s of signs){
  const p=(x:number,y:number,d:number)=>v(x*s,y+h,d+z)
  fossil(g,p(.294,.313,.015),p(.394,-.094,.266),p(.018,-length,.531),.133,.021)
  fossil(g,p(.068,.39,.174),p(.013,-.15,.391),p(.028,-length,.537),.098,.011)
  fossil(g,p(.074,.226,.196),p(.342,.213,.321),p(.438,.355,.203),.102)
  lens(g,p(.187,.027,.398),oracle?.078:.073,0xb4f412,.583,s*.561,true)
  fossil(g,p(.024,-.059,.381),p(.198,.156,.433),p(.434,.167,.167),.061)
  fossil(g,p(.239,-.121,.329),p(.035,-.146,.381),p(.051,-.33,.467),.054)
  lobe(g,p(.084,-length*.611,.433),.029,.128,.039,black,.0,-.23*s,9)
  for(let j=0;j<4;j++)lobe(g,p(.35-j*.019,.274-j*.066,.253),.013+j*.002,.027,.012,0x45222c,0,s*.23,7)
 }
 if(oracle)lens(g,v(0,h+.216,z+.289),.067,lime,1.26,0,true)
}
function ram(g:Shape){
 lobe(g,v(0,.918,-.576),.738,.655,1.066,0x213221,0,0,19,.23)
 lobe(g,v(0,1.037,.054),.882,.793,.743,0x263622)
 for(const s of signs){
   for(let j=0;j<8;j++){
     const zz=.524-j*.253
     fossil(g,v(.141*s,1.769,zz),v(1.163*s,1.893,zz-.222),v(.853*s,.883+.089*cos(j),zz-.256),.099,.056)
     if(j%2===0)shelf(g,v(.67*s,1.698,zz-.217),.129)
   }
 }
 lobe(g,v(0,1.012,.531),.54,.57,.575,black)
 maskFace(g,.897,.731,false)
 // Interlocking frontal scutes continue over the horn roots.
 for(const s of signs){
   for(let j=0;j<3;j++){
     const x=.075+.127*j
     fossil(g,v(.082*s,1.03,.996),v(x*s,1.489,1.134-j*.08),v((x+.153)*s,1.49,.546),.093-.012*j,.045)
     shelf(g,v(s*(.297+.046*j),1.23+.074*j,.931-j*.049),.094-.018*j)
   }
   fossil(g,v(.357*s,.87,.965),v(.462*s,1.208,.962),v(.58*s,1.394,.746),.091)
   for(let j=0;j<5;j++){
    const z=.054-.289*j
    fossil(g,v(.037*s,1.731,z),v(.926*s,1.976,z-.115),v(.827*s,1.01,z-.14),.082,.034)
    if(j%2===0)shelf(g,v(.498*s,1.751,z),.143)
   }
 }
 fossil(g,v(0,1.167,.887),v(0,1.701,.48),v(0,1.881,-.934),.133,.071)
 for(const s of signs){
  ramFeet.forEach(([x,z],j)=>region(g,60+2*j+Number(s>0),()=>{
    const a=v(s*.48,.966,z-.175),b=v(s*(x-.132),.644,z-.198),c=v(s*x,.213,z)
    hook(g,a,b,c,  .357,.226,0x32402a,.02)
    for(const h of [.012,.148])hook(g,add(c,v(-s*.155,.072+h,.031)),add(c,v(0,.233+h,.325)),add(c,v(s*.254,h,-.079)),.052,.039,bone)
    lobe(g,c,.221,.247,.227,black)
    for(let j=0;j<(g.coarse?5:28);j++){
      const t=j*2.4
      const root=add(c,radial(t,.213,.569+.083*cos(j)))
      const tip=add(c,radial(t+.218,.309,.193+.056*sin(j*3)))
      hook(g,root,add(mix(root,tip,.46),radial(t,.081,.02)),tip,.078,.006,[moss,0x273323,0x59432c],0,6)
    }
    for(const k of signs)hook(g,add(c,X,.064*k),add(c,v(.1*k,-.06,.172)),add(c,v(.163*k,-.19,.312)),.174,.14,0x856646,.009,8,.103)
    if(!j)shelf(g,add(c,v(s*.163,.139,.172)),.138)
  }))
  for(let i=0;i<6;i++){
    const z=.266-i*.312,y=1.616-.034*i
    fossil(g,v(0,y,z),v(s*1.231,y+.451,z-.154),v(s*(.767-.017*i), .61+.081*sin(i),z+.04),.101-.006*i,.012)
    fossil(g,v(0,y,z),v(s*.06,y+.259,z),v(s*.091,y+.334,z-.26),.118)
    if(i%2===0)shelf(g,v(.632*s,y-.086,z-.07),.142)
  }
  // Elliptical horn with an open return curl. Scutes taper away at the tip.
  region(g,81,()=>{
   const points=[],radii=[]
   for(let j=0;j<=86;j++){
    const a=j/86,t=-.931+a*5.862,r=.473-a*.257
    points.push(v(s*(.927+r*sin(t)),1.068+cos(t)*r*.841,.639+.31*sin(a*2.33)))
    radii.push(.17*(1-.856*a)*(.982+.072*cos(j*PI+.46*sin(j))+.057*cos(a*31)))
   }
   g.sweep(points,radii,[0x7e4927,0x87553c,0x895437,0x50311c],.018,19,.059)
  })
  for(let j=0;j<6;j++){
    const x=.402+.061*j
    scute(g,v(.413*s,1.244,.398),v(x*s,1.354-.156*j,.933),v((x+.018)*s,1.056-.119*j,1.148-.057*j),.113,.074,0x921046,0xf0277e)
    shelf(g,v(s*(.435+.025*j),1.14-.078*j,.977-j*.031),.107+.016*cos(j*3))
  }
  fossil(g,v(.289*s,.821,.786),v(.531*s,.277,1.23),v(.288*s,.151,1.423),.119)
  for(let j=0;j<4;j++)shelf(g,v(s*(.361+.084*sin(j)),.921+j*.112,.822),.087+.035*cos(j))
 }
 shelf(g,v(0,1.54,.734),.214)
}
function oracle(g:Shape){
 lobe(g,v(0,2.309),.774,.851,.684,0x122822)
 lobe(g,v(0,1.58,.113),.367,.607,.329,0x70870c,.096)
 mantle(g)
 for(const s of signs)region(g,82,()=>{
   for(let j=0;j<5;j++){
     const h=j*.105
     scute(g,v(s*.064,2.773,.681),v(s*(1.067+h),2.258+h,.982),v(s*(1.523+h),2.279+h,.354),.237,.133,j%2?0x0d3725:0x125032,0xc6d92b,up,.026)
     hook(g,v(.469*s,2.006+h,.637),v(s*(.951+h),1.289+h,.812),v(s*(1.837+h),2.304+h,.399),.037,.015,[0x870b34,0xdb0954,0xff2571],.193,19)
   }
 })
 maskFace(g,3.027,1.124,true)
 for(const s of signs){
   fossil(g,v(.247*s,2.937,.52),v(.412*s,3.221,1.067),v(.219*s,3.312,1.324),.198,.064)
   hook(g,v(.133*s,2.948,1.098),v(.519*s,1.69,1.213),v(.022*s,1.12,1.051),.134,.038,[wine,0xab6148,wine],.113,19,.11)
   for(let k=0;k<4;k++){
      const y=2.436-k*.218
      scute(g,v(.097*s,y+.297,.686),v(.513*s,y+.143,.996),v(.274*s,y-.388,1.137),.189,.212,k%2?0x9d3341:0x6e3025,0xc59153)
   }
 }
 for(const s of signs){
  const p=(x:number,y:number,d=0)=>v(x*s,y,d)
  fossil(g,p(.167,2.942,.622),p(.645,3.936,.262),p(1.33,3.333,.298),.182,.091)
  fossil(g,p(.208,3.072,.418),p(.17,3.928,.206),p(.581,4.242,.143),.113)
  fossil(g,p(1.13,3.398,.276),p(1.967,3.092,.229),p(2.373,3.941,.106),.157,.022)
  for(let k=0;k<4;k++){
   const x=.47+.427*k,h=3.372+.153*sin(k*2.11),t=.259*sin(k*2+s)
   fossil(g,p(x,h,.339),p(x+.268,h+.451,.278),p(x+.091,h+.751+t,.153),.101)
   fossil(g,p(x+.165,h+.275,.282),p(x+.537,h+.514,.21),p(x+.42,h+.684+t,.143),.069)
   if(k%2)shelf(g,p(x+.28,h+.435,.295),.132)
   fossil(g,p(x,h+.054,.346),p(x+.276,h+.355,.471),p(x+.424,h+.005,.263),.058,.021)
   if(k>1){
     fossil(g,p(x+.15,h+.233,.269),p(x+.463,h+.012,.364),p(x+.588,h+.257,.271),.064)
     shelf(g,p(x+.18,h+ .529,.209),.117)
   }
   if(k>0)shelf(g,p(x+.034,h,.392),.084)
  }
  hook(g,p(1.723,3.387,.256),p(2.712,4.048,.652),p(2.133,2.723,.73),.031,.013,ochre,.236,16)
  hook(g,p(1.601,3.21,.254),p(2.607,3.966,.619),p(2.133,2.723,.73),.013,.007,pink,.3,14)
  region(g,82,()=>{
   for(let j=0;j<4;j++){
    const z=.533-.401*j
    petal(g,p(0,3.028,z*.357),p(.724,1.793,z),p(1.96-.184*j,2.301+.181*j,z),.516,0x105330,0xb7d62d,.065,Z)
    for(let i=0;i<=13;i+=g.coarse?3:1){
     const u=i/13
     hook(g,p(.235,2.493,z),p(1.195,1.352+.036*sin(i),z+.183),p(1.855-j*.157,2.286+.161*j,z+.638*(u-.5)),.024,.021,[0x5e0d39,pink,0xff4381],.224,8)
    }
    hook(g,p(.125,2.904,z),p(1.013,2.116,z+.219),p(1.86-j*.14,2.279+j*.16,z+.056),.024,.006,lime,.318)
   }
  })
  region(g,83,()=>{
   // Heavier roots arch in front of the gill curtain, returning in loose curls.
   for(let j=0;j<3;j++){
    const t=.114*s+j*.176+.136*sin(7*j+s),xx=.823+j*.513+.133*cos(4*j+s)
    const path=[p(.122,2.563,.719),p(.207,1.964,.902),p(.239,1.731,1.061),p(.431+j*.123,1.434,1.161),p(xx*.81,1.132+.124*j,.879),p(xx*1.138,1.11+t,.85+.273*sin(j+s)),p(xx+.388,.844+t,.722+.274*cos(j+s)),p(xx+.365,.56+t,.756),p(xx+.173,.467+t,.775),p(xx-.033,.498+t,.827),p(xx-.093,.649+t,.884)]
    const smooth:Vec[]=[],radii:number[]=[]
    for(let k=0;k<path.length-1;k++){
      const p0=path[Math.max(0,k-1)],p1=path[k],p2=path[k+1],p3=path[Math.min(path.length-1,k+2)]
      for(let q=0;q<4;q++){
        const x=q/4,y=x*x,z=y*x
        const point=mix(p1,p2,3*y-2*z)
        smooth.push(add(add(point,sub(p2,p0),.5*(x-2*y+z)),sub(p3,p1),.5*(z-y)))
        radii.push((.162-.021*j)*(1-(k+x)/10)+.006)
      }
    }
    g.sweep(smooth,radii,[0x762336,0x862945,0x872b39,0x803b32],.062,14,.139)
    for(const f of signs){
      const tendon=smooth.map((x,k)=>add(x,v(f*.65*sin(k*.287+.64),.477*cos(k*.247),.694),radii[k]))
      g.sweep(tendon,radii.map(a=>a*.278),[0xcf8e55,0xae6c4a],.075,6)
    }
    g.sweep(smooth.map((x,k)=>add(x,Z,radii[k]*.935)),radii.map(a=>a*.203),[bone],.111,5)
    shelf(g,smooth[20],.074)
   }
   for(let j=0;j<(g.coarse?4:8);j++){
    const a=j*.752+s*.637,pts=[],radii=[]
    for(let k=0;k<=22;k++){
     const u=k/22,r=.185+.122*j
     pts.push(p(.176+r*(1-cos(u*5.824+a))*.58+u*j*.177,2.097-u*(1.772+.15*cos(a))+.235*sin(7*u+a)*u+j*.055,.462*cos(a)+.269*sin(u*7+a)+.246))
     radii.push((j%2?.128:.044)*(1-.985*u))
    }
    g.sweep(pts,radii,j%2?[0x6d192c,wine,0x6a2837,0xa26349,0x6a2837,deep]:[pink,ochre],.097,8,.113)
    if(j%3===1)shelf(g,pts[13],.083)
   }
  })
 }
}

function mantle(g:Shape){
 // Folded bell with outer tissue, a rolled lip, and radiating lamellae.
 const pt=(a:number,t:number,lower=0)=>{
   const ridge=.269*sin(7*a+t*.861)+.171*cos(a*5-t*.792)
   const radius=(.34+1.848*t)*(.989+ridge*.57)
   const p=radial(a,radius,3.049-.813*sin(2.147*t)+ridge*t-lower-.151*t*cos(a)+.276*sin(a)**4*t)
   p.z*=.532
   return p
 }
 region(g,82,()=>{
  const count=g.coarse?60:144
  const rings=g.coarse?9:20
  const folds=Array.from({length:rings+1},(_,k)=>Array.from({length:count},(_,j)=>pt(j*tau/count,k/rings)))
  grid(g,folds,0x11673b,.051,()=>1,up,true)
  for(let j=0;j<count;j++){
   const a=j*tau/count,b=a+tau/count
   g.tube(pt(a,1),pt(b,1),.016,.016,0xe5d54e,.37,4)
   const edge=pt(a,1),root=pt(a,.253,.825)
   const btm=add(mix(edge,root,.581),up,-.512-.156*sin(a*7))
   const A=pt(a,.694,.059)
   g.tri(root,A,btm,Z,0x8a0c42,.076);g.tri(A,edge,btm,Z,0xa10849,.092)
   hook(g,root,add(btm,up,-.365),edge,.028,.013,[0x801049,0xfb135f,0xfe63a8],.199,6)
   if(j%12===0)hook(g,pt(a,.18),pt(a,.49),edge,.008,.003,lime,.32)
  }
 })
}

// Continue the visual hierarchy around the rear pole so flanking reveals
// scutes, a hive, or vertebrae instead of the underlying volume.
function dorsal(g:Shape,strain:number){
 if(strain===6||strain===10)return
 if(strain===7){
   for(const s of signs){
     for(let j=0;j<4;j++){
       const y=.74+j*.189
       fossil(g,v(s*.092,y+.127,-1.648),v(s*.591,y+.273,-1.604),v(s*.612,y-.168,-1.089),.063,.012)
       if(j%2)shelf(g,v(s*.219,y,-1.603),.091)
     }
     hook(g,v(s*.085,1.4,-1.356),v(.238*s,.983,-1.819),v(.038*s,.516,-1.534),.115,.049,moss)
   }
   return
 }
 if(strain===9){
   for(let k=-5;k<=5;k++){
     const t=k*.275,axis=v(sin(t),0,-cos(t))
     const dome=(h:number,f:number)=>v(sin(t)*2.28*f,h,-.253-cos(t)*1.504*f)
     cell(g,dome(.688+Math.abs(k%2)*.206,.916),.304,.236,ochre,k%3?0x721729:gold,k%3?.112:.446,axis)
     petal(g,v(0,1.321,-.69),dome(1.585,.805),dome(1.101,1),.298,k%2?wine:pink,ochre,.071,unit(cross(axis,up)))
     petal(g,dome(.43,.952),dome(.27,1.092),dome(.125,.894),.242,wine,ochre,.054,unit(cross(axis,up)))
   }
   return
 }
 const heavy=strain===8,r=heavy?1.794:.961,h=heavy?1.65:1,z=heavy?-.221:-.346
 for(let j=-3;j<=3;j++){
    const a=j*.349
    const pos=(y:number,f:number)=>v(sin(a)*r*f,h+y*r,z-cos(a)*r*f*(heavy?.71:.92))
    const u=v(cos(a),0,sin(a))
    for(let k=0;k<2;k++){
      const y=.47-.399*k
      petal(g,pos(y,.744),pos(y-.153,1.293),pos(y-.489,1.043),r*.222,k?0x271652:0x243b88,0x5ea6bd,.04,u)
    }
    if(!g.coarse||j%2===0)prism(g,pos(.227,.769),pos(.67+.148*cos(a*5),.97),r*.064)
 }
}

// Rounded chitin shield. u runs across the curved section, t follows the keel.
// Separate shoulders, worn rim and a return underneath give it visible thickness.
function scute(g:Shape,a:Vec,b:Vec,c:Vec,w:number,h:number,paint:number,rim:number,axis=X,lum=.012){
 const m=g.coarse?6:16,steps=g.coarse?6:24
 const at=(t:number,u:number)=>{
   const v0=mix(mix(a,b,t),mix(b,c,t),t)
   const shoulder=Math.pow(Math.max(0,sin(Math.PI*t)),.53)*(.67+.74*t)
   const breadth=shoulder*(1+.043*sin(t*18+u*6+a.y*17))+.009
   const rise=(.59*(1-u*u)+.37*(1-Math.sqrt(.006+u*u))+.04*cos(11*u+t*4))*breadth
   return add(add(v0,axis,w*u*breadth),Z,h*rise)
 }
 const row:Vec[][]=[],edge:Vec[][]=[[],[]]
 for(let j=0;j<=steps;j++){
   const t=.5-.5*cos(j*PI/steps)
   const r=Array.from({length:m+1},(_,k)=>at(t,2*k/m-1))
   row.push(r);edge[0].push(r[0]);edge[1].push(r[m])
 }
 grid(g,row,paint,lum,(j,k)=>{
   const t=.5-.5*cos(j*PI/steps),u=2*k/m-1
   return .48+.44*t+.12*(1-Math.abs(u))+.063*sin(t*21+u*6)
 },Z)
 for(const p of edge)spindle(g,p,p.map((_,j)=>.005+.031*w*sin(j*PI/steps)),g.coarse?4:8,rim,lum+.056)
 if(!g.coarse){
   const spine=row.map(r=>r[m/2])
   spindle(g,spine,spine.map((_,j)=>w*.029*sin(PI*j/steps)+.001),7,rim,lum+.035)
   const back=row.map((r,j)=>r.map((p,k)=>{
     const u=2*k/m-1
     return add(mix(r[0],r[m],k/m),Z,-h*(1-u*u)*sin(j*PI/steps))
   }))
   grid(g,back,paint,0,(_,i)=>.37+.11*Math.abs(2*i/m-1),mul(Z,-1))
 }
}
