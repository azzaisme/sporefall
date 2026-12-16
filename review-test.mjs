import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createServer} from 'node:http'
import {resolve,sep} from 'node:path'
import {once} from 'node:events'
const root=resolve('release/review')
const server=createServer((req,res)=>{
 const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname)
 if(path.startsWith(root+sep)&&existsSync(path)){
   res.setHeader('Content-Type',path.endsWith('png')?'image/png':'text/html;charset=utf-8')
   return res.end(readFileSync(path))
 }
 res.writeHead(404);res.end()
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
 const page=await browser.newPage({viewport:{width:1360,height:865}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.goto('http://127.0.0.1:'+server.address().port+'/index.html')
 const buttons=await page.locator('nav button').all()
 assert.equal(buttons.length,10)
 for(const [i,button] of buttons.entries()){
   await button.click()
   const [dims,paths]=await page.evaluate(async()=>{
     const dims=await Promise.all([...document.images].map(async img=>{await img.decode();return img.naturalWidth}))
     return [dims,[...document.links].map(link=>link.pathname)]
   })
   assert.deepEqual(dims,i?[1280,1280]:[1920,1920])
   for(const p of paths)assert(existsSync(root+p),p)
 }
 await page.locator('input').press('ArrowRight')
 assert.equal(await page.locator('main').evaluate(el=>el.style.getPropertyValue('--stop')),'43%')
 assert.deepEqual(errors,[])
 console.log('10 matched comparisons, original PNGs, local links and wipe control passed in Chromium')
}finally{await browser.close();server.close()}
