// Explicit opt-in only. Never replace user-edited or newer global skills.
import {existsSync, mkdirSync, cpSync} from "node:fs"
import {homedir} from "node:os"
import {join} from "node:path"
import {execFileSync} from "node:child_process"
import lock from "../skills-lock.json" with {type:"json"}
const dest=join(homedir(),".agents","skills")
const verify=(base)=>execFileSync(process.execPath,["scripts/check-skills.mjs",base],{stdio:"inherit"})
verify(".agents/skills")
mkdirSync(dest,{recursive:true})
for(const name of Object.keys(lock.skills).filter(n=>n.startsWith("opengame-"))){
 const dir=join(dest,name)
 if(!existsSync(dir))cpSync(join(".agents","skills",name),dir,{recursive:true,force:false,errorOnExist:true})
}
verify(dest)
