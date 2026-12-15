// Instrument self-tests are independent of the browser checks on the real game.
import {strict as assert} from "node:assert"
import {selfTest as audio} from "./.agents/skills/opengame-audio/helpers/audio-chain.js"
import {selfTest as feel} from "./.agents/skills/opengame-game-feel/helpers/spring.js"
import {createLightPool,measurePool,selfTest as lighting} from "./.agents/skills/opengame-lighting/helpers/light-pool.js"
import {createLoadingCount} from "./.agents/skills/opengame-loading/helpers/loading-count.mjs"
import {createLandingPacer} from "./.agents/skills/opengame-performance/helpers/landing-pacer.mjs"
import {assessEvidence} from "./.agents/skills/opengame-verification/helpers/browser-evidence.mjs"
import {runSceneAudit,stairScene} from "./.agents/skills/opengame-scene-audit/helpers/scene-audit.js"
for(const [name,check] of Object.entries({audio,feel,lighting})){
 const report=check()
 assert(report.examined>0 && report.ok, name+": "+report.failures)
 console.log(name,report.examined,"helper checks passed")
}
for(const size of [4,7,10]){
 const m=measurePool(()=>createLightPool({size,hysteresis:1.32,fadeSeconds:.16}))
 console.log(size,"local lights",m)
 assert(m.reassignments>0)
 assert.equal(m.litTeleports+m.pops+m.countChanges,0)
}
const stairs=runSceneAudit(stairScene(),{only:["stairs"]})
assert(stairs.ok && !runSceneAudit(stairScene(.17,.9),{only:["stairs"]}).ok)
const progress=createLoadingCount({stages:[{name:"shell"},{name:"game"}]})
progress.report("shell",1)
const partial=progress.truth()
progress.report("shell",0)
assert.equal(progress.truth(),partial)
progress.report("game",1)
assert(progress.truth()<100)
progress.ready()
assert.equal(progress.truth(),100)
let time=0,resolve
const pacer=createLandingPacer({now:()=>time,maxInFlight:1})
pacer.begin()
pacer.submitted(new Promise(r=>resolve=r))
time=80
assert(!pacer.canBegin())
resolve()
await Promise.resolve()
assert(pacer.canBegin()&&pacer.stats().p95===80)
const criteria={movementMin:.25,frameP95MsMax:50}
const stationary={before:[0,0,0],after:[0,0,0],framesMs:[16],pageErrors:[]}
assert(!assessEvidence(stationary,criteria).ok)
assert(!assessEvidence({...stationary,after:[1,0,0],framesMs:[90]},criteria).ok)
assert(assessEvidence({...stationary,after:[1,0,0]},criteria).ok)
console.log("Stairs fixture, loading, frame pacing and browser evidence controls passed")

// Additional portable diagnostics from the art-style kit. Fixture coverage
// does not imply a brush effect in the PlayCanvas rendering pipeline.
for (const file of ["brush-check.mjs","brush-core.js","brush-hud.js"]){
  const tool=await import("./.agents/skills/opengame-brush-stroke-shader-style/helpers/"+file)
  const check=tool.selfTest()
  assert(check.examined>0 && check.ok,JSON.stringify(check.failures))
  console.log(file,check.examined,"fixture checks passed")
}
