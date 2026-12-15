// The standard mapping uses positions, independent of controller branding.
type Driver = {
  state:()=>string
  press:(code:string)=>void
  release:(code:string)=>void
  mouse:(button:number, down:boolean)=>void
  turn:(x:number,y:number)=>void
  swap:()=>void
  lost:()=>void
  navigate:(action:string)=>void
  activate:()=>void
}
export function axis(value:number){
  const a=Math.abs(value)
  return a<=.16?0:Math.sign(value)*Math.pow((a-.16)/.84,1.7)
}
const commands=["Space","KeyC","KeyR","Cycle","KeyQ","KeyE","Mine","Fire","Tab","Escape","ShiftLeft","KeyF","KeyF","KeyH","Cycle","Cycle","", "KeyW","KeyS","KeyA","KeyD"]
export function controller(input:Driver){
  let previous=0, index=-1, last=0, active=false
  function button(i:number,down:boolean){
    const code=commands[i]
    if(code==="Mine"||code==="Fire")input.mouse(code==="Fire"?0:2,down)
    else if(code==="Cycle"){if(down)input.swap()}
    else if(code)down?input.press(code):input.release(code)
  }
  function read(){
    let pads
    try{pads=navigator.getGamepads?.()}catch{return} // embedded permissions policy
    if(!pads)return
    const pad=index<0?pads.find(p=>p?.mapping==="standard"):pads[index]
    if(!pad||!pad.connected){
      if(active){active=false;input.lost()}
      index=-1; previous=0;return
    }
    const now=performance.now()
    const dt=Math.min(.055,(now-last)/1000)
    last=now
    let held=0
    for(let i=0;i<16;i++)if(pad.buttons[i]?.pressed)held|=1<<i
    const [x,y,u,v]=pad.axes
    const play=input.state()==="play"
    const base=play?17:12
    if(y<-.38)held|=1<<base
    if(y>.38)held|=1<<(base+1)
    if(x<-.38)held|=1<<(base+2)
    if(x>.38)held|=1<<(base+3)
    const pressed=held&~previous, released=previous&~held
    previous=held
    if(document.hidden)return
    if(pressed || (play&&(axis(u)||axis(v)))){
      index=pad.index
      if(!active){active=true;input.activate()}
    }
    if(!active)return
    if(play){
      for(let i=0;i<commands.length;i++)if(released&(1<<i))button(i,false)
      if(pressed&512)return input.press("Escape")
      if(pressed&256)return input.press("Tab")
      for(let i=0;i<commands.length;i++)if(pressed&(1<<i))button(i,true)
      if(axis(u)||axis(v))input.turn(axis(u)*dt*1350,axis(v)*dt*1050)
    }else{
      const buttons=["accept","back","","","","","","","back","start","","","up","down","left","right"]
      for(let i=0;i<16;i++)if((pressed&(1<<i))&&buttons[i])return input.navigate(buttons[i])
    }
  }
  return {read, active:()=>active, reset(){active=false;index=-1}}
}
