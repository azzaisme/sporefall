"""From the unpacked 0.45 review, run python3 verify.py."""
from pathlib import Path
import hashlib, json
from PIL import Image
def frame(p):
    j=json.loads(p.read_text())
    assert not j['errors'],j['errors']
    assert j['device']=='webgl2' and j['dpr']==1
    with Image.open(p.with_suffix('.png')) as im:
        assert im.size==(j['widthCSS'],round(j['widthCSS']*9/16))
        im.verify()
    return j
frames=[]
sources=lambda f:hashlib.sha256(f.with_suffix('.png').read_bytes()).digest()
for i in range(1,10):
    a,b=[next(Path(d).glob(f'{i:02}*-1280.json')) for d in ['before','after']]
    frames.append((a,b))
frames.append((Path('ultra/before.json'),Path('ultra/after.json')))
for a,b in frames:
    A,B=frame(a),frame(b)
    for key in ('quality','device','seed','scale','camera','rotation','fov','tick','activeWorld','enemies','bloom','shafts','ao','width','height','timeScale','hud'):
        assert A.get(key)==B.get(key),(b,key,A.get(key),B.get(key))
    assert sources(a)!=sources(b)
    print(b.stem,'matched view, quality, tick, lighting settings and actor pose')
assert B['quality']==3 and B['widthCSS']==1920 and B['width']==2880
for angle in ['side','noBloom','three']:
    C=frame(next(Path('ultra').glob('*'+angle+'*.json')))
    assert C['quality']==3 and C['bloom']==(angle!='noBloom')
    if angle=='noBloom':assert C['camera']==B['camera']
    else:assert C['camera']!=B['camera']
print('Matched 9 High pairs, 1 Ultra High pair and checked 3 additional Ultra views')
