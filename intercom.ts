// The intercom lives on the native-resolution effects canvas above the HDR chain.
const headers = ['LAST LIGHT   /   DISTRESS SIGNAL','VANTA   /   SEARCH CALLED OFF','SAFEHAVEN   /   DESCENT'];
export const knocks = [1.9,2.1,2.31,2.84,3.06] as const;
export function caption(t:number) {
  return t<1.88?'Wait. Listen.':t<3.83?'[Three knocks, then two.]':t<5.25?'That’s Mara.':t<7.45?'I’d know that daft little knock anywhere.':'';
}
function filaments(c:CanvasRenderingContext2D,x:number,y:number,length:number,h:number,phase:number) {
  if(Math.abs(length)<50)return;
  c.save();c.translate(x,y);
  const grad=c.createLinearGradient(0,0,length,0);
  grad.addColorStop(0,'#d42d7100');grad.addColorStop(.24,'#f02b7b');
  grad.addColorStop(.74,'#fa79ac');grad.addColorStop(1,'#65f6da');
  c.strokeStyle=grad;
  for(let j=0;j<3;j++){
    c.lineWidth=j===0?1.15:.64;
    const s=(j%2?-1:1)*h*(.72-j*.09), u=length*(1-.157*j);
    c.beginPath(); c.moveTo(0,h*.1);
    c.bezierCurveTo(u*.31,-s,u*.29,s,u*.49,0);
    c.bezierCurveTo(u*.65,-s*.64,u*.72,s*.76,u,phase*h);
    c.stroke();
    c.shadowBlur=8;c.fillStyle=c.shadowColor=j?'#ff659e':'#85fff0';
    c.beginPath();c.arc(u,phase*h,j?1:1.8,0,7);c.fill();c.shadowBlur=0;
    phase*=-.65;
  }
  c.restore();
}
export function filmFrame(c:CanvasRenderingContext2D,t:number,subtitle:string,reduced:boolean){
  const {width:w,height:h}=c.canvas,top=Math.max(32,h*.056),id=t<4?0:t<7.45?1:2;
  const size=Math.max(14,Math.min(w*.028,h*.031));
  c.font='500 '+size+'px "Space Grotesk"';
  const lines=[''];
  for(const word of subtitle.split(' ')){
    const i=lines.length-1, next=(lines[i]+' '+word).trim();
    if(c.measureText(next).width>w*.8&&i===0)lines.push(word);
    else lines[i]=next;
  }
  const bottom=Math.max(size*(lines.length+1.1),h*.074);
  c.fillStyle='#020613';c.fillRect(0,0,w,top);c.fillRect(0,h-bottom,w,bottom);
  c.fillStyle='#4acbc580';c.fillRect(0,top-1,w,1);c.fillRect(0,h-bottom,w,1);
  c.fillStyle='#89ffed';c.textBaseline='middle';c.textAlign='left';
  c.font='500 '+Math.max(13,Math.min(w*.026,h*.030))+'px "Barlow Condensed"';
  c.letterSpacing=Math.max(.7,w*.0011)+'px';
  c.fillText(headers[id],w*.035,top*.49,w*.28);
  c.letterSpacing='0px';
  filaments(c,w*.329,top*.49,w*.083,top,-.12);
  filaments(c,w*.847,top*.49,-w*.226,top,.08);
  if(!id)knocks.forEach((beat,j)=>{
    const pulse=reduced?0:Math.max(0,1-Math.abs(t-beat)*5);
    c.fillStyle=t>=beat?'#ffce52':'#655637';c.shadowColor='#ffbc25';c.shadowBlur=pulse*11;
    c.fillRect(w*(.447+j*.019+(j>=3?.018:0)),top*.38,w*.012,top*.24);
    c.shadowBlur=0;
  });
  const gap=Math.max(0,.5*w-.5*Math.min(.84*w,Math.max(...lines.map(line=>c.measureText(line).width)))-w*.047);
  const l=Math.min(.237*w,gap);
  filaments(c,0,h-bottom*.53,l,bottom,-.17);
  filaments(c,w,h-bottom*.53,-l,bottom,.14);
  c.textAlign='center';c.fillStyle='#fff3de';c.font='500 '+size+'px "Space Grotesk"';
  lines.forEach((line,i)=>c.fillText(line,w*.5,h-bottom*.51+(i-(lines.length-1)*.5)*size*1.12,w*.84));
}
