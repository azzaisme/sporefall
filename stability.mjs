import {chromium} from "@playwright/test"
import assert from "node:assert/strict"
const browser=await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox","--enable-unsafe-swiftshader"]})
try{
 const p=await browser.newPage({viewport:{width:768,height:432},deviceScaleFactor:1.25})
 p.setDefaultTimeout(180000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(-400))})
 await p.addInitScript(()=>localStorage.setItem("sporefall-prefs",JSON.stringify({Quality:0,"Adaptive resolution":false,"Sun shafts":false})))
 await p.goto((process.env.BASE||'http://localhost:5182')+'/?qa#capture')
 for(const name of ["Start contract","Begin descent"])await p.getByText(name).click()
 await p.locator("main.off").waitFor({state:"attached"})
 const sample=async cmds=>p.evaluate(async cmds=>{
   for(const cmd of cmds)window.qa(cmd)
   window.qa('still')
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
   const canvas=document.querySelector("#game"),gl=canvas.getContext("webgl2")
   const bounds=[...document.querySelectorAll("#hud aside,.brand,.threat")].map(a=>a.getBoundingClientRect()).filter(b=>b.width>0&&(b.left<-1||b.top<-1||b.right>innerWidth+1||b.bottom>innerHeight+1))
   return {...window.qa('resources'),bounds,gl:gl.getError(),size:[canvas.width,canvas.height]}
 },cmds)
 for(const [width,height,q] of [[1280,720,1],[1920,1080,2],[2560,1440,0],[2560,1080,0],[896,504,3],[768,432,0]]){
   await p.setViewportSize({width,height})
   const state=await sample(['preset:'+q])
   console.log(width,height,q,JSON.stringify(state))
   assert.equal(state.gl,0);assert.deepEqual(state.bounds,[])
 }
 const start=Date.now()
 let n=0
 do{
  const state=await sample(n%10?['advance']:['retryAudit','advance'])
  if(n%10===0)console.log((Date.now()-start)/1000,n,JSON.stringify(state))
  assert.equal(state.gl,0);assert.deepEqual(errors,[]);assert.deepEqual(state.bounds,[])
  n++
  await p.waitForTimeout(1800)
 }while(Date.now()-start<600000)
 console.log("soak",n,Date.now()-start)
 assert.deepEqual(errors,[])
}finally{await browser.close()}
