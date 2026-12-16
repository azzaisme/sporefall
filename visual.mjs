import {mkdirSync,writeFileSync,existsSync,readFileSync} from 'node:fs';
const dir='release/visuals/'+(process.env.TAKE||'baseline');
mkdirSync(dir,{recursive:true});
const errors=[];
import {chromium} from '@playwright/test';
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:!process.env.MESA,args:process.env.MESA?['--no-sandbox','--use-gl=angle','--use-angle=gl','--ignore-gpu-blocklist','--disable-software-rasterizer','--disable-background-timer-throttling','--disable-renderer-backgrounding']:['--no-sandbox','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:640,height:360},deviceScaleFactor:1});
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,330))});
 page.setDefaultTimeout(520000);
 await page.addInitScript(q=>localStorage.setItem('sporefall-prefs',JSON.stringify({Quality:q,'Adaptive resolution':false})),Number(process.env.Q??2));
 await page.goto(process.env.BASE+'/?qa#capture');

 await page.waitForFunction(()=>window.qa!==undefined);
 await page.evaluate(async()=>{await document.fonts.ready;window.qa('fixture')});
 const snaps=[
 ['01-Last-Light','stillIntro:3.18'],['02-Vanta','stillIntro:5.92'],['03-Safehaven','stillIntro:9.06'],
 ['04-Rimewing','portrait:9:N:-.358:4.552:1.31:1.25'],
 ['05-Whiteout','portrait:9:B:-.17:7.457:1.268:1.814'],
 ['06-Stingbud','portrait:10:N:1.754:2.782:.941:1.044'],
 ['07-Queen-Vesper','portrait:10:B:-3.741:6.832:1.52:1.965'],
 ['08-Rattleback','portrait:11:N:-1.523:3.562:.948:.949'],
 ['09-The-Sexton','portrait:11:B:1.916:6.746:1.46:1.972']
 ];
 page.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())})
 const finish=process.env.END||process.env.LOCKED
 const batch=process.env.ULTRA?[
   ['06-Stingbud-locked',snaps[5][1]+'|normal',[1920]],
   ['06-Stingbud',snaps[5][1]+'|normal',[1920]]
 ]:process.env.SUITE?snaps.flatMap(([key,pose])=>{
   const id=key.slice(0,2),actor=pose.startsWith("portrait");
   const group=[[key,pose+"|normal",[1280,1672]],[key+"-locked",pose+"|normal",[720]]];
   for(const grade of ["clay","noBloom","unlit","side","rear","lead","trail",...(actor?["hits","ink","three"]:[])]){
     if(!actor&&grade==="three")continue;
     let cmd=pose+"|"+grade;
     if(grade==="ink"){const p=pose.split(":");p[4]=String(Math.max(7.5,+p[4]*1.38));cmd=p.join(":")+"|ink"}
     if(["side","rear","three"].includes(grade))cmd=pose+(actor?":0:":":")+({side:1.38,rear:3.14,three:.68})[grade]+"|normal";
     if(["lead","trail"].includes(grade))cmd=actor?pose+":"+(grade==="lead"?1:10)+"|normal":"stillIntro:"+(Number(pose.split(":")[1])+(grade==="lead"?-.32:.31))+"|normal";
     group.push([key+"-"+grade,cmd,[640]])
   }
   return group
 }):finish?snaps.flatMap(([key,pose])=>{
    const id=key.slice(0,2);
    const out=process.env.LOCKED?[[key+"-locked",pose+"|normal",[720]]]:[];
    if(['04','05','07','08'].includes(id))out.push([key,pose+'|normal',[1280,1672]])
    if(id>='04')out.push([key+'-rear',pose+':0:3.14|normal',[640]])
    if(id==='01')out.push([key+'-side',pose+':-1.27|normal',[640]])
    return out
 }):process.env.SHOTS?JSON.parse(process.env.SHOTS):process.env.STUDY?snaps.flatMap(([name,pose])=>{
   const rows=process.env.STUDY.split(",").map(grade=>[name+'-'+grade,pose+'|'+grade])
   return rows.filter(([key])=>pose.startsWith("portrait")||!/(hits|ink)$/.test(key)).map(([key,cmd])=>{
     const turn={rear:3.14,side:1.38,three:.68}
     const mode=cmd.split('|')[1]
     if(mode==='ink'){
       const parts=pose.split(':')
       parts[4]=String(Math.max(7.5,+parts[4]*1.38))
       return [key,parts.join(':')+'|ink']
     }
     if(mode==='lead'||mode==='trail'){
       if(pose.startsWith("portrait"))return [key,pose+':'+(mode==='lead'?1:10)+'|normal']
       return [key,'stillIntro:'+(Number(pose.split(':')[1])+(mode==='lead'?-.32:.31))+'|normal']
     }
     return [key,mode==='locked'?pose+'|normal':mode in turn?pose+(pose.startsWith('portrait')?':0:'+turn[mode]:':'+turn[mode])+'|normal':cmd]
   })
 }):snaps;
 const sizes=(process.env.W||"1280,1672").split(',').map(Number);
 for(const [key,cmd,custom] of batch){
   if(process.env.ONLY&&!process.env.ONLY.split(',').includes(key.slice(0,2)))continue;
   if(key.endsWith('-high'))await page.evaluate(()=>window.qa('preset:2'))
   let init=true;
   for(const width of custom||sizes){
     const name=dir+'/'+key+'-'+width;
     if(existsSync(name+'.json'))continue;
     console.log(new Date(),key,cmd,width);
     await page.setViewportSize({width,height:width===1672?941:Math.round(width*9/16)});
     let lens=null
     if(process.env.LOCKED&&key.endsWith('-locked')){
       const path=process.env.LOCKED+'/'+key.replace(/-locked$/,'')+'-1280.json'
       const prior=JSON.parse(readFileSync(path))
       lens={at:JSON.parse(prior.camera),rot:JSON.parse(prior.rotation),fov:prior.fov}
     }
     const meta=await page.evaluate(async ([cmd,init,lens])=>{
       const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
       const [pose,grade]=cmd.split('|');
       const result=window.qa(pose);
       window.qa(lens?"lens:"+JSON.stringify(lens):"lens:auto");
       if(grade)window.qa("grade:"+grade);
       await frame();
       if(init){window.qa("still");await frame()}
       const gl=document.querySelector('#game').getContext('webgl2');
       return {cmd,result,renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),...window.qa('record')};
     },[init?cmd:'still',init&&!process.env.QUICK,lens]);
     init=false;
     await page.screenshot({path:name+'.png',timeout:510000});
     if(await page.evaluate(()=>document.body.classList.contains('orbit')))throw Error('Title overlay still present');
     writeFileSync(name+'.json',JSON.stringify({...meta,cmd,browser:browser.version(),widthCSS:width,errors},null,2));
     if(errors.length)throw Error(errors.join('\n'));
   }
 }
 if(finish&&!process.env.ULTRA)console.log("Rig sweep",JSON.stringify(await page.evaluate(()=>qa("rigAudit"))))
}finally{await browser.close()}
