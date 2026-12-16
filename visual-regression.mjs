import {mkdirSync,writeFileSync,existsSync} from 'node:fs';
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
 const run=cmd=>page.evaluate(cmd=>qa(cmd),cmd);
 const assert=(await import('node:assert/strict')).default;
 const report=await page.evaluate(()=>{
   const result=[];
   for(const t of [.35,2.6,3.12,6.12,8.6]){
     qa('stillIntro:'+t);
     document.querySelector('main.opening button').click();
     const s=qa('record');
     if(s.state!=='play'||s.world!==0||document.querySelector('main.opening'))throw Error('Stale opening '+t);
     result.push([t,s.player]);
   }
   return result;
 });
 console.log('skip',report);
 assert.equal(new Set(report.map(row=>row[1])).size,1);
 await page.bringToFront();
 await page.evaluate(()=>document.querySelector('#game').requestPointerLock());
 console.log('rigs',JSON.stringify(await run('rigAudit')));
 console.log('routes',await run('routeAudit'));
 console.log('restarts',await run('retryAudit'),await run('retryAudit'));
 for(const id of [9,10,11]){
   for(const action of ['patterns','arrive','boss','finish']){
     const s=await run('outer:'+action+':'+id);
     console.log(id,action,s.phase??s.boss,s.cleared);
     if(action==='finish')assert(s.cleared);
   }
 }
 await run('cut:reset');
 console.log('radial lap', (await run('lap')).state);
 const win=await run('order:345:0:VANTA-07');
 assert.equal(win.state,'lift');
 console.log('mining, three hearts, travel',win.state);
 await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Bypass the roots')).click());
 // The browser restores mouse capture asynchronously after the lift choice.
 await page.waitForFunction(() => document.pointerLockElement === document.querySelector("#game") && window.qa("record").state === "play", undefined, { timeout: 30000 });
 console.log('extraction',(await run('defend')).state);
 await run('liftEnd');
 await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Main menu')).click());
 await page.locator('main.title').waitFor({state:'attached'});
 await run('fixture');await run('cut:reset');
 console.log('returned to menu, loss',(await run('loss')).state);
 assert.deepEqual(errors,[]);
 console.log('PASS');
}finally{await browser.close()}
