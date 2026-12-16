import { chromium } from "@playwright/test"
import assert from "node:assert/strict"
import { mkdirSync } from "node:fs"
import { assessEvidence } from "./.agents/skills/opengame-verification/helpers/browser-evidence.mjs"
const dir="release/access"
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME||"/usr/bin/chromium",args:["--no-sandbox","--enable-unsafe-swiftshader"]})
try{
const page=await browser.newPage({viewport:{width:800,height:450},reducedMotion:'reduce'})
const errors=[]
page.on("pageerror",e=>errors.push(e.message))
page.on("console",e=>{if(e.type()==="error")errors.push(e.text().slice(0,200))})
page.setDefaultTimeout(120000)
await page.addInitScript(()=>{
  localStorage.setItem("sporefall-prefs",JSON.stringify({Quality:0,"FPS overlay":true}))
  window.pad={connected:true,index:0,buttons:Array.from({length:16},()=>({pressed:false})),mapping:"standard",axes:[0,0,0,0]}
  Object.defineProperty(navigator,"getGamepads",{value:()=>[window.pad]})
  // Observe the actual mix after the master compressor, not a file download count.
  const connect=AudioNode.prototype.connect
  window.peak=0
  AudioNode.prototype.connect=function(dest,...rest){
    if(dest instanceof AudioDestinationNode){
      const meter=this.context.createAnalyser()
      meter.fftSize=4096
      connect.call(this,meter)
      const samples=new Float32Array(meter.fftSize)
      setInterval(()=>{
        meter.getFloatTimeDomainData(samples)
        for(const x of samples)window.peak=Math.max(window.peak,Math.abs(x))
      },30)
    }
    return connect.call(this,dest,...rest)
  }
})
await page.goto((process.env.BASE||"http://localhost:5182")+"/?qa#capture")
const wait=cls=>page.locator("main."+cls).waitFor({state:"attached"})
const key=k=>page.keyboard.press(k)
const focus=()=>page.evaluate(()=>document.activeElement.innerText)
const qa=cmd=>page.evaluate(c=>window.qa(c),cmd)
const shot=name=>page.screenshot({path:dir+"/"+name+".jpg",quality:93})
const tap=i=>page.evaluate(async i=>{
  const tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  window.pad.buttons[i].pressed=true;await tick()
  window.pad.buttons[i].pressed=false;await tick()
},i)
await wait("title")
await key("ArrowDown");await key("ArrowDown");await key("Enter")
await wait("settings")
assert(await page.getByLabel("Reduced motion",{exact:true}).isChecked())
assert(await page.getByLabel("Hide HUD").evaluate(n=>document.activeElement===n))
assert(await page.locator(".settings-actions button").evaluateAll(bs=>bs.every(b=>b.getBoundingClientRect().bottom<=innerHeight)))
await shot("settings")
await page.getByRole("button",{name:"Keyboard controls"}).focus()
await key("Enter")
await key("ArrowDown")
assert.match(await focus(),/left/i)
await key("Enter");await key("V")
assert.match(await focus(),/left\s+v/i)
await key("Enter");await key("A")
await key("Escape");assert.match(await focus(),/keyboard controls/i)
await key("Escape")
await wait("title")
await tap(0);await wait("brief");await tap(9);await wait("off");console.log("Controller passed descent")
await qa("photo-0")
await qa("still"); await page.locator(".tutorial[data-step=crystal]").waitFor(); assert.match(await page.locator("#hud .hint").innerText(), /LT/)
const rect=async()=>page.evaluate(async()=>{
  window.qa("still")
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  const box=s=>document.querySelector("#hud "+s).getBoundingClientRect()
  return {radio:box(".radio").bottom,health:box(".bl").top}
})
for(const [width,height] of [[800,450],[960,540],[640,360]]){
 await page.setViewportSize({width,height})
 const {radio,health}=await rect()
 console.log(width,radio,health);assert(radio<health && radio<height/2+58,"Radio overlaps controls at "+width)
 assert.doesNotMatch(await page.locator("#hud").innerText(),/sporefall/i)
 const top=await page.locator("#hud").evaluate(h=>[".obj",".tr"].map(s=>h.querySelector(s).getBoundingClientRect().top))
 assert(Math.abs(top[0]-top[1])<1)
 await shot("hud-"+width)
}
await key("h");await qa("still")
await page.waitForFunction(()=>!document.querySelector("#hud").childElementCount)
await shot("clean")
await key("h");await qa("still")
await page.locator("#hud .bl").waitFor()
await key("p");await wait("pause");await tap(9);await wait("off")
const before=await qa("cut:reset")
const framesMs=await page.evaluate(async()=>{
 const times=[]
 window.pad.axes[1]=-1
 for(let i=0;i<6;i++){
   window.qa("still")
   const now=performance.now()
   await new Promise(r=>requestAnimationFrame(r))
   times.push(performance.now()-now)
 }
 window.qa("advance")
 window.pad.axes[1]=0
 return times
})
const after=await qa("cut:0")
const evidence=assessEvidence({before:before.position,after:after.position,framesMs,pageErrors:errors},{movementMin:.25,frameP95MsMax:30000})
console.log("Simulated pad movement and software frame watchdog",evidence)
assert(evidence.ok)
await tap(12)
assert.equal((await qa("cut:0")).pods,1)
await tap(7)
await page.evaluate(()=>{window.pad.connected=false})
await wait("pause")
assert.match(await page.locator("main").innerText(),/controller disconnected/i)
const peak=await page.evaluate(()=>window.peak)
console.log("Master output absolute peak",peak)
assert(peak>0 && peak<=1)
await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException("Full","QuotaExceededError")}})
await page.getByRole("button",{name:"Settings"}).click()
await page.getByLabel("Bloom").click()
await page.locator("#save-alert").waitFor()
assert.deepEqual(errors,[])
console.log("Keyboard, rebinding, HUD, gamepad, storage error and audio checks passed")
}finally{await browser.close()}
