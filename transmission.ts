import * as pc from "playcanvas"
import {Shape,entity,v,add,up,cyan,ink,pink,gold,tau} from "./art"

// Close-up sets outside the playable belt. No collision bodies or simulation clocks.
export class Transmission {
  private rig = new pc.Entity("Last Light signal")
  private prop:pc.Entity
  private focus=v()
  private origin=v(0,132,0)
  private lights:pc.Entity[]=[]
  private staticPose:boolean
  constructor(public chapter:number,parent:pc.Entity,reduced:boolean){
    this.staticPose=reduced
    parent.addChild(this.rig)
    this.rig.setPosition(this.origin)
    const set=new Shape(),prop=new Shape()
    set.kind=prop.kind=3
    const brass=0xb37942, ivory=0xe1d6ba
    // Ribbed pressure window and console rim, looking out toward the nebula.
    for(let j=0;j<28;j++){
      const angle=j*tau/28
      const at=(a:number,r:number,z:number)=>v(Math.cos(a)*r,.64+Math.sin(a)*r,z)
      for(const r of [1.55,1.82,2.1,2.4])
        set.tube(at(angle,r,-1.9),at(angle+tau/28,r,-1.9),.18,.18,j%3?ink:0x434051,0,7)
      set.tube(at(angle,1.39,-1.81),at(angle+.19,1.39,-1.81),.017,.017,j%4?cyan:gold,.56,5)
    }
    set.tube(v(0,-.35),v(0,0),2.62,2.55,0x302c3a,0,44)
    for(const r of [.87,.89,1.07])set.ring(v(0,.008),r,.012,brass,42)
    if(chapter===1){
      set.tube(v(0,.006),v(0,.061),.61,.67,ivory,0,44)
      set.tube(v(0,.05),v(0,.72),.34,.405,ivory,0,44)
      set.ring(v(0,.72),.4,.023,brass,48)
      set.tube(v(0,.721),v(0,.726),.38,.38,0x36160a,0,44)
      set.ring(v(0,.18),.352,.016,0x199ea8,44)
      set.sweep([v(.33,.57),v(.6,.65),v(.72,.45),v(.63,.22),v(.33,.18)],[.053,.067,.064,.059,.046],[ivory],0,10)
      // The crystal Dev keeps by the window.
      set.tube(v(-.9,.03,-.64),v(-.99,.47,-.71),.19,.135,0x1288ae,.47,6)
      set.tube(v(-.99,.47,-.71),v(-1.03,.71,-.75),.135,0,cyan,.86,6)
      prop.tube(v(),v(-.16,.64,.08),.021,.031,0xc9c0b8,0,10)
      prop.orb(v(-.16,.65,.08),.047,.083,brass,0,12)
      this.focus=v(0,.63,0)
    }else if(chapter===2){
      // One amber light per occupied berth. The membrane feeds a shared air line.
      for(let i=0;i<47;i++){
        const a=tau*i/47
        const pin=v(Math.cos(a)*.78,.04,Math.sin(a)*.78)
        set.tube(pin,add(pin,up,.09),.035,.034,gold,.86,7)
      }
      for(const side of [-1,1]){
        const x=.27*side
        prop.kind=2
        prop.sweep([v(x,.17),v(x,.29),v(x,.64),v(x,.97),v(x,1.08)],[.058,.21,.259,.153,.018],[0x691445,0xb7316a,0xf3476c,0xff864b],.36,18,.16)
        for(let j=0;j<9;j++){
          const a=j*tau/9
          const at=(y:number,r:number)=>v(x+r*Math.cos(a),y,r*Math.sin(a))
          prop.sweep([at(.05,.32),at(.34,.23),at(.65,.267),at(.99,.14),v(0,1.16)],[.029,.016,.012,.019,.024],[cyan,0x88164f,pink],.49,6)
        }
      }
      set.tube(v(0,1.15),v(0,1.86),.078,.097,ink,0,12)
      for(let j=0;j<8;j++)set.ring(v(0,1.18+.08*j),.091,.011,cyan,14)
      this.focus=v(0,.58)
    }else{
      // Winch. The moving drum strains against living strands fixed to the deck.
      for(let j=0;j<16;j++){
        const a=j*tau/16
        const q=v(0,Math.cos(a)*.38,Math.sin(a)*.38)
        prop.tube(add(q,v(-.57)),add(q,v(.57)),.081,.081,j%4?0x474355:gold,.04,7)
      }
      for(const side of [-1,1]){
        const x=side*.6
        prop.tube(v(x),v(x*1.18),.51,.47,brass,0,28)
        set.tube(v(x*1.24),v(x*1.24,.76),.136,.126,ink,0,10)
      }
      for(let j=-3;j<=3;j++){
        const x=j*.137
        const vine=[v(1.68*x,.01,.95),v(x+.17*Math.sin(j*4),.14,.59),v(x+.13*Math.sin(j),.44,.54),v(x-.09,.72,.52),v(x-.16*Math.cos(j),1,.45),v(x,1.24,.17),v(x+.1*Math.sin(j),1.23,-.22),v(x*1.4,.86,-.56),v(x*1.4,.03,-.99)]
        set.sweep(vine,[.014,.074,.047,.062,.064,.095,.065,.048,.025].map(r=>r*(j%2?.55:1)),[0x631445,pink,0xad2056,0x661438],.28,9)
        if(j%2)set.sweep([vine[2],v(x-.14,.57,.59),v(x-.23,.84,.55),vine[5]],[.012,.021,.008,.004],[0xff9c58,pink],.9,6)
      }
      this.focus=v(0,.72,.12)
    }
    entity(set.mesh(),this.rig)
    this.prop=entity(prop.mesh(),this.rig)
    for(let i=0;i<3;i++){
      const wave=new Shape()
      wave.ring(v(),1,.014,chapter===1?gold:cyan,42)
      this.lights.push(entity(wave.mesh(),this.rig))
    }
  }
  draw(seconds:number,cam:pc.Entity,ctx:CanvasRenderingContext2D,subtitles:boolean){
    const chapter=this.chapter,t=this.staticPose?2.7:seconds
    const u=Math.min(1,t/6.6),pan=u*u*(3-2*u)
    const tap=Math.max(0,...[.64,.91,1.18,1.86,2.13].map(k=>1-Math.abs(t-k)/.14))
    const breath=.5-.5*Math.cos(t*1.88)
    if(chapter===1){
      this.prop.setLocalPosition(-.24,.72,.08)
      this.prop.setLocalEulerAngles(0,0,10+tap*15)
    }else if(chapter===2){
      this.prop.setLocalScale(.9+breath*.13,.94+breath*.06,.86+breath*.19)
    }else{
      this.prop.setLocalPosition(0,.72,0)
      this.prop.setLocalEulerAngles(Math.sin(t*4)*6-11*Math.sin(t*1.4),0,0)
    }
    this.lights.forEach((e,j)=>{
      const phase=(t*.8+j/3)%1,r=chapter===1?.1+phase*.26:.09
      e.enabled=chapter!==3
      e.setLocalPosition(0,chapter===1?.731:1.17+.58*phase,0)
      e.setLocalScale(r,r*(1-phase),r)
    })
    const from=chapter===2?v(-1.14+pan*1.96,2.71-pan*1.75,2.3):v(-1.31+pan*1.95,1.69-.38*pan,3.22-.83*pan)
    cam.setPosition(add(this.origin,from))
    cam.lookAt(add(this.origin,this.focus),up)
    cam.camera!.fov=chapter===1?36:43
    const W=ctx.canvas.width,H=ctx.canvas.height,h=H*.108
    ctx.save()
    ctx.fillStyle="#060617"
    ctx.fillRect(0,0,W,h);ctx.fillRect(0,H-h,W,h)
    ctx.fillStyle="#8ffef0";ctx.textBaseline="middle"
    ctx.font="800 "+Math.max(13,H*.033)+"px Barlow Condensed"
    ctx.fillText(["","LAST LIGHT    /    GALLEY","LAST LIGHT    /    47 BERTHS OCCUPIED","LAST LIGHT    /    CRADLE WINCH"][chapter],.045*W,h*.5,W*.7)
    ctx.fillStyle="white"
    if(subtitles)ctx.fillText(["","MARA   ·   Leave the kettle on.","INEZ   ·   They’re breathing for us.","SOL   ·   That’s the cable. See what’s wrapped round it?"][chapter],.045*W,H-h*.5,W*.9)
    ctx.restore()
  }
  destroy(){this.rig.destroy()}
}
