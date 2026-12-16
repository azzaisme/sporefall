from pathlib import Path
import json
names=['Last Light','Vanta','Safehaven','Rimewing','Whiteout','Stingbud','Queen Vesper','Rattleback','The Sexton']
slides=[['Stingbud • Ultra High','ultra/before.png','ultra/after.png']]
for i,n in enumerate(names,1):
    slides.append([f'{i:02}  {n}',*[str(next(Path(d).glob(f'{i:02}*1280.png'))) for d in ['before','after']],str(next(Path('targets').glob(f'{i:02}*.png')))])
html="""<!doctype html><html lang="en">
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SPOREFALL · Surface study</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1650px;padding:2.5vw 4vw;background:#070612;color:#fff5e2;font:16px system-ui}
header,nav,footer,.line{display:flex;flex-wrap:wrap;gap:.45rem 1rem;align-items:center}
header{justify-content:space-between} header span,.line b{color:#62ffe1;font:600 .85rem monospace;letter-spacing:.14em}
h1{font-size:clamp(1.55rem,4.8vw,3.7rem);margin:.16em 0;font-style:italic;letter-spacing:-.04em}
button{background:none;border:0;border-bottom:1px solid #3c374d;color:#b9b9ce;font:inherit;cursor:pointer;padding:.55rem 0}
button[aria-pressed=true]{color:#7bffe0;border-color:#7bffe0}button:hover{color:#fff}
.line{margin:18px 0 9px;justify-content:space-between;font-size:.86rem}
main{position:relative;overflow:hidden;aspect-ratio:16/9;background:#130e22}
img{position:absolute;width:100%;height:100%;object-fit:contain}
#past{clip-path:inset(0 calc(100% - var(--stop)) 0 0)}
#bar{width:2px;height:100%;background:#ffedd9;position:absolute;left:var(--stop);box-shadow:0 0 6px #030209;}
#bar::after{content:'↔';position:absolute;left:-18px;top:48%;border-radius:50%;background:#ffedd9;color:#120b11;text-align:center;line-height:36px;width:36px;font-weight:bold}
input{width:100%;height:100%;position:absolute;inset:0;margin:0;opacity:0;cursor:ew-resize}
main:focus-within{outline:2px solid #59fbda}footer{padding:1em 0}a{color:#77eed8;text-decoration-color:#508d91}p{color:#c7c8df}#alt{display:flex;flex-wrap:wrap;gap:1em} [hidden]{display:none!important}
</style>
<header><div><span>VANTA &nbsp; / &nbsp; SURFACE STUDY &nbsp; 0.45</span><h1>Stingbud</h1></div><span id=resolution></span></header>
<nav></nav>
<div class=line><b>← BEFORE 0.44</b><span>Drag to compare</span><b>0.45 AFTER →</b></div>
<main style="--stop:42%"><img id=present alt="Revised model"><img id=past alt="Prior model"><div id=bar></div><input type=range aria-label="Width of original image" value=42></main>
<footer><a id=old>Before PNG</a><a id=fresh>After PNG</a><a id=record>Camera settings</a><a id=target>Concept</a><a href=README.md>Verification log</a></footer>
<div id=alt><a href=ultra/06-Stingbud-three-1280.png>Three-quarter view</a><a href=ultra/06-Stingbud-side-1280.png>Side view</a><a href=ultra/06-Stingbud-noBloom-1280.png>Bloom off</a></div>
<p>All comparisons use matching lenses and poses. The opening shots use the cinematic camera. Creature portraits use a development camera in the running game.</p>
<script>
const shots=DATA, get=id=>document.getElementById(id)
document.querySelector('input').oninput=e=>document.querySelector('main').style.setProperty('--stop',e.target.value+'%')
function choose(i){
 const [name,a,b,ref]=shots[i]
 document.querySelector('h1').textContent=name.split(' •')[0]
 get('resolution').textContent=i?'HIGH / 1280 × 720':'ULTRA HIGH / 1920 × 1080'
 get('past').src=get('old').href=a
 get('present').src=get('fresh').href=b
 get('target').href=ref||shots[6][3]
 get('record').href=b.replace('.png','.json')
 get('alt').hidden=i!==0
 document.querySelectorAll('button').forEach((button,j)=>button.setAttribute('aria-pressed',String(j===i)))
}
shots.forEach(([title],i)=>{const b=document.createElement('button');b.textContent=title;b.onclick=()=>choose(i);document.querySelector('nav').append(b)})
choose(0)
</script></html>"""
Path('index.html').write_text(html.replace("DATA",json.dumps(slides)))
