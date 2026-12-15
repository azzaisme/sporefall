// Match the skills CLI v2 lock format for these UTF-8, regular-file-only skills.
import {createHash} from "node:crypto"
import {readFileSync, readdirSync} from "node:fs"
import {join, sep} from "node:path"
import {strict as assert} from "node:assert"
const {skills,version}=JSON.parse(readFileSync(new URL("../skills-lock.json",import.meta.url)))
const names=Object.keys(skills).filter(n=>n.startsWith("opengame-"))
assert.equal(version,2)
assert.equal(names.length,43)
const base=process.argv[2]||".agents/skills"
let total=0
for(const name of names){
  const pin=skills[name]
  assert.match(name,/^opengame-[a-z0-9-]+$/)
  assert.equal(pin.source,"opengamehq/opengame")
  assert.equal(pin.commit,"069c09c57d6dbf159be2bdcc43ccc2dcbe1dd16f")
  const dir=join(base,name)
  const paths=readdirSync(dir,{recursive:true,withFileTypes:true}).filter(e=>!e.isDirectory()).map(e=>{
    assert(e.isFile(),e.name)
    return join(e.parentPath,e.name).slice(dir.length+1).split(sep).join("/")
  }).sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))
  assert(paths.includes("SKILL.md"),name)
  const hash=createHash("sha256")
  for(const path of paths){
    const body=Buffer.from(readFileSync(join(dir,path),"utf8").replaceAll("\r\n","\n"))
    hash.update(path+"\0"+body.length+"\0").update(body)
    total++
  }
  assert.equal(hash.digest("hex"),pin.computedHash,"Changed OpenGame files in "+name)
}
console.log("Verified",names.length,"pinned OpenGame skills,",total,"files")
