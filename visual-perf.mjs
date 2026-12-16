import {mkdirSync,writeFileSync,existsSync} from 'node:fs';
const dir='release/visuals/'+(process.env.TAKE||'baseline');
mkdirSync(dir,{recursive:true});
const errors=[];
import {chromium} from '@playwright/test';
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:!process.env.MESA,args:process.env.MESA?['--no-sandbox','--use-gl=angle','--use-angle=gl','--ignore-gpu-blocklist','--disable-software-rasterizer','--disable-background-timer-throttling','--disable-renderer-backgrounding']:['--no-sandbox','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,330))});
 page.setDefaultTimeout(520000);
 await page.addInitScript(q=>localStorage.setItem('sporefall-prefs',JSON.stringify({Quality:q,'Adaptive resolution':false})),Number(process.env.Q??0));
 await page.addInitScript(()=>{
  const stats=window.counts={draws:0,tri:0}
  const gl=WebGL2RenderingContext.prototype
  for(const method of ["drawElements","drawElementsInstanced","drawArrays","drawArraysInstanced"]){
   const original=gl[method]
   gl[method]=function(...arg){
    stats.draws++
    const n=arg[method.includes("Arrays")?2:1]
    stats.tri+=(arg[0]===4?n/3:arg[0]===5?n-2:0)*(method.endsWith("Instanced")?arg.at(-1):1)
    return original.apply(this,arg)
   }
  }
 })
 await page.goto(process.env.BASE+'/?qa#capture');

 await page.waitForFunction(()=>window.qa!==undefined);
 await page.evaluate(async()=>{await document.fonts.ready;window.qa('fixture')});
 await page.evaluate(()=>document.querySelector('#game').requestPointerLock());
 const results=[]
 for(const state of ['still','contact','flight','arena']){
   const result=await page.evaluate(async state=>{
     const gl=document.querySelector('#game').getContext('webgl2')
     const frame=async()=>{
       window.counts.draws=window.counts.tri=0
       const start=performance.now()
       qa("still")
       await new Promise(requestAnimationFrame)
       const f=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush()
       let status
       do{
         await new Promise(resolve=>setTimeout(resolve,3))
         status=gl.clientWaitSync(f,0,0)
         if(status===gl.WAIT_FAILED||performance.now()-start>90000)throw Error("fence")
       }while(status===gl.TIMEOUT_EXPIRED)
       gl.deleteSync(f)
       return performance.now()-start
     }
     qa(state);await frame();await frame()
     let measured=0;const times=[]
     while(measured<7800||times.length<4){
       let time=await frame();times.push(time);measured+=time
     }
     if(!window.counts.draws)throw Error('Missing render submission')
     return {state,times,measured,...qa("record"),draws:window.counts.draws,primitives:window.counts.tri,renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}
   },state)
   console.log(state,result.times.length,result.measured,result.draws,result.primitives)
   results.push(result)
   await page.screenshot({path:dir+'/'+state+'.png'})
 }
 const samples=results.flatMap(v=>v.times).sort((a,b)=>a-b)
 const report={median:samples[Math.floor(samples.length*.5)],p95:samples[Math.ceil(samples.length*.95)-1],samples:samples.length,results,errors}
 console.log(report.median,report.p95,errors)
 writeFileSync(dir+'/timings.json',JSON.stringify(report,null,2))
 if(errors.length)throw Error(errors.join('\n'))
}finally{await browser.close()}
