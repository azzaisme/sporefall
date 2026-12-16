"""Run from the root of the unzipped review with Python 3, numpy and Pillow."""
from pathlib import Path
from PIL import Image,ImageOps,ImageDraw,ImageFont
import numpy as np
import csv,json
root=Path('.')
records=[]
captions=['Last Light','Vanta','Safehaven','Rimewing','Whiteout','Stingbud','Queen Vesper','Rattleback','The Sexton']
labels=['0.43 baseline','0.44 render','Target']
groups=['before','after','targets']
gaps=['Shards at the edges rise higher and hide more of the right ring.', 'The lower globe is smaller and more landing equipment remains visible.', 'Additional caps overlap at left and the ring crosses the right crystal.', 'The ice crown is smaller and the jaw is more regular.', 'The torso has clearer horizontal ribs and the fists have fewer sharp points.', 'The far wing overlaps the wax. The ruff reads in larger locks and a few hair tips show tiny breaks at this resolution.', 'The buds sit wider and lower to preserve their gameplay positions.', 'The front legs stand straighter and the horns curl lower.', 'The root curls follow more regular arcs. Lanterns keep their combat positions.']
rows=[]
summary=Image.new('RGB',(1440,9*300),(4,7,17))
pen=ImageDraw.Draw(summary)
try:
    font=ImageFont.truetype("DejaVuSans.ttf",17)
except OSError: font=ImageFont.load_default()
for i,title in enumerate(captions,1):
    id=f'{i:02}'
    def pick(group):
        return sorted(Path(group).glob(id+'*.png'))[-1]
    def measure(path):
        im=Image.open(path).convert('RGB')
        r,g,b=im.split()
        y=np.asarray(r,dtype=np.float32)*.2126+np.asarray(g,dtype=np.float32)*.7152+np.asarray(b,dtype=np.float32)*.0722
        values=[*np.percentile(y,[10,50,90]),*[a.mean() for a in np.array_split(y,3)]]
        records.append([path.as_posix(),im.width,im.height,*[round(x,2) for x in values]])
        return im
    for group in groups[:2]:
        measure(next(Path(group).glob(id+'*1280.png')))
    row={g:pick(g).as_posix() for g in groups}
    row['title']=id+' / '+title
    row['gap']=gaps[i-1]
    row['original']=next(Path('current').glob(id+'*.webp')).as_posix()
    measure(Path(row['original']))
    row['studies']={p.stem.rsplit('-',2)[-2]:p.as_posix() for p in sorted(Path('study').glob(id+'*.png'))}
    if id=='06':
        row['studies'].update({'Ultra High · 1080p':'ultra/final.png', 'Locked Ultra · 1080p':'ultra/locked.png', '0.43 Ultra · 1080p':'ultra/first.png'})
        row['early']='ultra/first.png'
    row['raw']=next(Path('iterations/polish').glob(id+'*.png')).as_posix()
    row['studies']['Clean texture · 1008']=next(Path('iterations/clean').glob(id+'*.png')).as_posix()
    rows.append(row)
    for j,g in enumerate(groups):
        im=measure(Path(row[g]))
        summary.paste(ImageOps.contain(im,(480,270)),(480*j,300*(i-1)+28))
        pen.text((480*j+10,300*(i-1)+2),id+'   '+title.upper()+'    /    '+labels[j],fill='#95ffe6' if j==1 else '#eadfd5',font=font)
        if g=='after':
            (root/'details').mkdir(exist_ok=True)
            im.crop((424,205,1248,737)).save('details/'+id+'.png')
summary.save('comparison.jpg',quality=92,subsampling=0)
with open('luma.csv','w') as f:
    out=csv.writer(f)
    out.writerow(['file','width','height','P10','P50','P90','upper','middle','lower'])
    out.writerows(records)
html="""<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><title>SPOREFALL • Render review</title>
<style>
body{background:#050712;color:#f7f1e5;font:16px system-ui;max-width:1600px;margin:auto;padding:2vw}h1{letter-spacing:-.04em;font:italic 900 2.3em system-ui;margin:.1em 0}b,a{color:#79ffdf}a{margin-right:18px}button,select{background:#121628;color:inherit;border:1px solid #38405c;padding:.6em;font:inherit}button[aria-pressed=true]{background:#8effdd;color:#050812}nav,header{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:12px 0}main{position:relative;display:flex;gap:6px}main>img{min-width:0;width:100%;height:auto;object-fit:contain}main.layer img+img{position:absolute;inset:0;height:100%}input{accent-color:#ef5290}output{font-size:.9rem;color:#b1bbd8}footer{margin:1em 0}#label{color:#ffa4c3}</style>
<b>VANTA &nbsp; / &nbsp; VISUAL REVIEW</b><h1>SPOREFALL</h1><nav></nav><header>
<select id=left aria-label="First image"><option value=before>0.43 baseline</option><option value=targets>Art target</option><option value=original>Supplied original</option><option value=raw>Before texture cleanup</option></select>
<span>vs</span><select id=right aria-label="Second image"></select>
<label><input id=mode type=checkbox> Overlay</label><input type=range min=0 max=100 value=50 aria-label="Second image opacity" id=alpha>
<output id=label></output></header><main><img alt="Comparison"><img alt="Game capture"></main>
<p><b>Remaining differences &nbsp;</b><span id=gap></span></p><footer><a id=full>Full-size render</a><a id=crop>Centre crop</a><a id=pose>Render data</a><a href="surface-study.jpg">Texture comparison</a><a href="surface.csv">Sampling data</a><a href=luma.csv>Luma table</a><a href=README.md>Verification log</a><a href=silhouettes.jpg>Combat silhouettes</a><a href="ultra/first.png">0.43 Ultra</a><a href="ultra/locked.png">0.44 Ultra • original camera</a><a href="ultra/final.png">Stingbud · Ultra High 1920 × 1080</a></footer>
<output>Choose Before texture cleanup and Clean texture to compare matching 1008 × 567 captures. The locked view uses the 0.43 camera. Select Locked Ultra in 06 to keep that lens at full resolution. See the verification log for revision details.<br>High • DPR 1 • Seed VANTA-07. The Ultra options in 06 use 1.5× internal resolution. The first three images are cinematic frames. Enemy portraits use live actors and a review camera. The overlay registers frames by their edges. Camera changes may shift the subject.</output>
<script>
const shots=DATA;
let current=0;
const select=(id)=>document.getElementById(id),main=document.querySelector('main'),nav=document.querySelector('nav');
function render(){
 const row=shots[current],a=select('left').value,b=select('right').value,layer=select('mode').checked;
 main.children[0].src=row[a];main.children[1].src=row.studies[b]||row.after;
 select('label').textContent=row.title;select('gap').textContent=row.gap;
 main.classList.toggle('layer',layer);
 select('alpha').disabled=!layer;
 main.children[1].style.opacity=layer?select('alpha').value/100:1;
 select('full').href=main.children[1].src;select('pose').href=main.children[1].src.replace(/png$/,'json');
 select('crop').hidden=b!=='after';select('crop').href='details/'+row.title.slice(0,2)+'.png';
 [...nav.children].forEach((el,i)=>el.setAttribute('aria-pressed',i===current))
}
function go(i){
 const last=select('right').value;current=i;
 const left=select('left');
 if(i===5 && left.options.length===4)left.append(new Option('0.43 Ultra · 1080p','early'));
 if(i!==5 && left.options.length>4){if(left.value==='early')left.value='before';left.remove(4)}
 select('right').replaceChildren(new Option('0.44 render','after'));
 Object.keys(shots[i].studies).forEach(s=>select('right').append(new Option(s,s)));
 if(last in shots[i].studies)select('right').value=last;
 render()
}
select('left').addEventListener('change',()=>{
 if(select('left').value==='raw'){select('right').value='Clean texture · 1008';render()}
});
shots.forEach((row,i)=>{const button=document.createElement('button');button.textContent=row.title;button.onclick=()=>go(i);nav.append(button)});
document.querySelector('header').oninput=render;go(0)
</script></html>"""
Path('index.html').write_text(html.replace('DATA',json.dumps(rows)))
